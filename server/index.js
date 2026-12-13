import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import prom from 'prom-client';
import { resolve } from 'node:path';
import { cleanText, validLabels, isPrediction, rank, categories, profile } from './domain.js';

const { JWT_SECRET, STAFF_PASSWORD, ADMIN_PASSWORD, MONGODB_URI, INFERENCE_URL } = process.env;
if (!JWT_SECRET || JWT_SECRET.length < 32 || !STAFF_PASSWORD || !ADMIN_PASSWORD || !INFERENCE_URL || !MONGODB_URI)
  throw new Error('Configure credentials, MongoDB and inference first. See README.');
await mongoose.connect(MONGODB_URI,{serverSelectionTimeoutMS:10000});
const schema = new mongoose.Schema({
  text: {type: String, required: true, trim: true, maxlength: 2000},
  prediction: {type: Object, required: true, validate: isPrediction},
  rank: {type: Number, required: true, min: 0, max: 2},
  status: {type: String, required: true, enum: ['open', 'reviewed']},
  author: {type: String, required: true},
  submissionKey: String, review:Object, audit:[Object]
},{timestamps:true});
schema.index({status:1,rank:1,createdAt:1,_id:1});
schema.index({status:1,'review.at':-1,_id:-1});
// Legacy notes and API clients without keys are outside the unique index.
schema.index({author:1, submissionKey:1}, {
  unique:true, partialFilterExpression:{submissionKey:{$type:'string'}}
});
const Note = mongoose.model('Note',schema);
await Note.init();
const accounts = new Map();
for (const [name,role,password] of [['staff','staff',STAFF_PASSWORD],['admin','admin',ADMIN_PASSWORD]])
  accounts.set(name,{role,hash:await bcrypt.hash(password,10)});

const app = express();
app.disable('x-powered-by');
app.use(express.json({limit:'20kb'}));
prom.collectDefaultMetrics();
const duration = new prom.Histogram({name:'desk_http_seconds',help:'Request duration',labelNames:['status']});
const predictions = new prom.Counter({name:'desk_predictions_total',help:'Prediction mix',labelNames:['priority']});
new prom.Gauge({name:'desk_open_notes',help:'Number of open notes',async collect(){this.set(await Note.countDocuments({status:'open'}));}});
app.use((req,res,next)=>{const end=duration.startTimer();res.on('finish',()=>end({status:String(res.statusCode)}));next();});
// Metrics use an internal listener; compose exposes only the application port.
const telemetry = express();
telemetry.get('/metrics',async(req,res)=>res.type(prom.register.contentType).send(await prom.register.metrics()));
telemetry.listen(Number(process.env.METRICS_PORT || 9101),process.env.BIND_HOST || '0.0.0.0');
app.get('/health', async (_, res) => {
  try {
    if (mongoose.connection.readyState !== 1) return res.status(503).json({database: false});
    await mongoose.connection.db.command({ping: 1}, {timeoutMS: 2000});
    return res.json({database: true});
  } catch {
    return res.status(503).json({database: false});
  }
});
app.post('/api/login',rateLimit({windowMs:60000,limit:20}),async(req,res)=>{
  const {username,password}=req.body || {};
  const account=accounts.get(username);
  if(typeof password!=='string' || !account || !(await bcrypt.compare(password,account.hash)))
    return res.status(401).json({error:'Invalid login'});
  res.json({token:jwt.sign({sub:username,role:account.role},JWT_SECRET,{expiresIn:'2h',algorithm:'HS256'}),role:account.role,categories,profile});
});
app.use('/api',(req,res,next)=>{
  try {req.user=jwt.verify((req.headers.authorization || '').replace(/^Bearer /,''),JWT_SECRET,{algorithms:['HS256']});next();}
  catch {res.status(401).json({error:'Sign in again'});}
});
app.get('/api/notes',async(req,res)=>{
  const status=req.query.status || 'open';
  if(!['open','reviewed'].includes(status)) return res.status(400).json({error:'Unknown queue'});
  const order = status === 'reviewed'
    ? {'review.at':-1, _id:-1}
    : {rank:1, createdAt:1, _id:1};
  res.json(await Note.find({status}).sort(order).lean());
});
app.post('/api/notes',async(req,res)=>{
  const text=cleanText(req.body?.text);
  if(!text) return res.status(400).json({error:'Enter 1–2000 characters of synthetic text'});
  const author = req.user.sub;
  const submissionKey = req.get('Idempotency-Key');
  const replay = saved => saved.text === text
    ? res.status(200).json(saved)
    : res.status(409).json({error:'This submission key already belongs to another note'});
  if (submissionKey !== undefined) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(submissionKey))
      return res.status(400).json({error:'Invalid submission key'});
    const previous = await Note.findOne({author, submissionKey});
    if (previous) return replay(previous);
  }
  let prediction;
  try {
    const response=await fetch(INFERENCE_URL+'/predict',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text}),signal:AbortSignal.timeout(8000)});
    if(!response.ok) throw Error();
    prediction=await response.json();
    if(!isPrediction(prediction)) throw Error();
  } catch {
    prediction={priority:null,category:null,score:null,flagged:true,version:'unavailable'};
  }
  let note;
  try {
    note = await Note.create({
      text, author, submissionKey, prediction, status:'open', rank:rank(prediction),
      audit:[{action:'submitted', actor:author, at:new Date()}]
    });
  } catch (err) {
    // Two concurrent submissions may both pass the earlier lookup.
    if (err.code === 11000 && submissionKey && err.keyPattern?.submissionKey) {
      const winner = await Note.findOne({author, submissionKey});
      if (winner) return replay(winner);
    }
    throw err;
  }
  predictions.inc({priority:prediction.priority || "unassigned"});
  res.status(201).json(note);
});
app.patch('/api/notes/:id/review',async(req,res)=>{
  if(req.user.role!=='admin') return res.status(403).json({error:'Reviewer account required'});
  if(!mongoose.isObjectIdOrHexString(req.params.id)) return res.status(400).json({error:'Invalid note ID'});
  const {priority,category}=req.body || {};
  if(!validLabels(priority,category)) return res.status(400).json({error:'Choose valid review labels'});
  const review={priority,category,actor:req.user.sub,at:new Date()};
  const note=await Note.findOneAndUpdate({_id:req.params.id,status:'open'},{
    $set:{review,status:'reviewed'},$push:{audit:{action:'reviewed',...review}}
  },{new:true});
  if(!note){
    const exists=await Note.exists({_id:req.params.id});
    return res.status(exists?409:404).json({error:exists?'Already reviewed':'Unknown note'});
  }
  res.json(note);
});
app.use('/api',(_,res)=>res.status(404).json({error:'Unknown endpoint'}));
app.use(express.static(resolve(process.env.WEB_DIST || '../web/dist')));
app.use((err,req,res,next)=>{
  const status=err.status===413?413:err.status===400?400:500;
  if (status === 500 && req.method === 'POST' && req.path === '/api/notes')
    return res.status(503).json({error: req.get('Idempotency-Key')
      ? 'Unable to confirm the save. Retry the same draft with the same submission key.'
      : 'Unable to confirm the save. Check the queue before resubmitting to avoid duplicates.'});
  res.status(status).json({error:status===500?'Service error':'Invalid request body'});
});
app.listen(Number(process.env.PORT || 8080),process.env.BIND_HOST || '0.0.0.0');
