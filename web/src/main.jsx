import React,{useState,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
const priorities=['critical','urgent','routine'];
const examples=['Critical administrative priority. A duplicate records request is blocking the archive task.','Urgent administrative priority. The scheduling desk needs to move a booking.','Routine administrative priority. A results letter needs filing.'];
async function request(path,token,method='GET',body,key) {
  const r=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
  const data=await r.json();
  if(!r.ok) throw Error(data.error || 'Request failed');
  return data;
}
function Card({note,canReview,save,busy,categories}){
  const p=note.prediction;
  const [priority,setPriority]=useState(note.review?.priority||p.priority||'');
  const [category,setCategory]=useState(note.review?.category||p.category||'');
  return <article><small>{new Date(note.createdAt).toLocaleString()} · {note.author}</small><p>{note.text}</p>
    <div>Suggested: <b>{p.priority||'Unassigned'} · {p.category||'Unassigned'}</b></div>
    <small>{p.version} · {p.score===null?'Score unavailable':(p.version==='explicit-tags-v1'?'Rule-match score ':'Routing score ')+p.score.toFixed(2)}{p.flagged?(note.review?' · Originally flagged':' · Needs manual attention'):''}</small>
    {canReview && note.status==='open' && <div className="row">
      <select aria-label="Reviewed priority" value={priority} onChange={e=>setPriority(e.target.value)}><option value="">Select priority</option>{priorities.map(x=><option key={x}>{x}</option>)}</select>
      <select aria-label="Reviewed category" value={category} onChange={e=>setCategory(e.target.value)}><option value="">Select category</option>{categories.map(x=><option key={x}>{x}</option>)}</select>
      <button disabled={busy||!priority||!category} onClick={()=>save(note._id,{priority,category})}>Save review</button></div>}
    {note.review && <details><summary>Reviewed: {note.review.priority} · {note.review.category} — {note.review.actor} · {new Date(note.review.at).toLocaleString()}</summary>
      {note.audit.map((ev,i)=><div key={i}>{ev.action} by {ev.actor} · {new Date(ev.at).toLocaleString()}</div>)}</details>}</article>;
}
function NoteForm({session,busy,run,onSaved}) {
  const [text,setText] = useState('');
  const [error,setError] = useState('');
  const [saved,setSaved] = useState(false);
  const pending = React.useRef(null);
  const length = text.trim().length;
  const options = session.profile==='research'
    ? ['Fictional note: follow-up correspondence awaiting specialty review.']
    : examples;

  function edit(value) {
    setText(value);
    setError('');
    setSaved(false);
  }

  async function submit() {
    setError('');
    const draft = text.trim();
    if (pending.current?.text !== draft)
      pending.current = {text:draft, key:crypto.randomUUID()};
    try {
      await request('notes',session.token,'POST',{text:draft},pending.current.key);
    } catch (err) {
      setError(err instanceof TypeError ? 'Save unconfirmed. Retry this draft when connected.' : err.message);
      return;
    }
    pending.current = null;
    setText('');
    setSaved(true);
    onSaved();
  }

  return <section>
    <h2>Submit a synthetic note</h2>
    {session.profile==='administrative'&&<small>In rules mode, use one priority word and one category word. A score of 1 means both matched. Missing or conflicting tags need manual review. Priority applies to office work only.</small>}
    <label>Example<select disabled={busy} value="" onChange={e=>edit(e.target.value)}>
      <option value="" disabled>Choose sample text</option>
      {options.map(x=><option key={x}>{x}</option>)}
    </select></label>
    <textarea aria-label="Synthetic note" aria-describedby="length" disabled={busy}
      rows="3" value={text} onChange={e=>edit(e.target.value)}/>
    <div className="row">
      <button disabled={busy||!length||length>2000} onClick={()=>run(submit)}>Submit note</button>
      <small id="length" aria-live="polite">{length>2000
        ? 'Remove '+(length-2000)+' characters before submitting.'
        : length+' / 2000 characters'}</small>
      {saved&&<span role="status">Note saved.</span>}
    </div>
    {error&&<p role="alert">{error} Your text is still here.</p>}
  </section>;
}

function App(){
  const [session,setSession]=useState(null),[notes,setNotes]=useState([]),[tab,setTab]=useState('open');
  const [queueError,setQueueError]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[revision,bump]=useState(0),[loading,setLoading]=useState(false);
  useEffect(()=>{let active=true;if(session){setLoading(true);setNotes([]);
    request('notes?status='+tab,session.token).then(rows=>{if(active){setNotes(rows);setQueueError('');}}).catch(e=>{if(active)setQueueError(e.message);}).finally(()=>{if(active)setLoading(false);});}
    return ()=>{active=false;};},[session,tab,revision]);
  async function run(fn){setBusy(true);setMsg('');try{await fn();}catch(e){setMsg(e.message);}finally{setBusy(false);}}
  return <main><header><div><h1>NoteDesk</h1><p>{session?.profile==='research'?'Clinical routing research demo':'Administrative review queue'} · Synthetic notes only</p></div>
    {session&&<button disabled={busy} onClick={()=>{setSession(null);setNotes([]);setQueueError('');setTab('open');setMsg('');}}>Sign out</button>}</header>
    {msg&&<p role="alert">{msg}</p>}
    {!session?<form onSubmit={e=>{e.preventDefault();const body=Object.fromEntries(new FormData(e.target));run(async()=>setSession(await request('login',null,'POST',body)));}}>
      <h2>Sign in</h2><label>Username<input required name="username" autoComplete="username"/></label><label>Password<input required name="password" type="password" autoComplete="current-password"/></label><button disabled={busy}>Sign in</button></form>:
    <><NoteForm session={session} busy={busy} run={run} onSaved={()=>{setTab('open');bump(v=>v+1);}}/>
    <div className="row"><h2>Queue</h2>{['open','reviewed'].map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}<button onClick={()=>bump(v=>v+1)}>Refresh</button></div>
    <small>{tab==='reviewed'?'Most recently reviewed first. Expand a decision for its history.':'Flagged and critical first, then urgent and routine. Oldest first within each group.'}</small>
    {loading?<p>Loading queue…</p>:queueError?<p role="alert">Queue unavailable. {queueError}</p>:!notes.length?<p>No notes in this queue.</p>:notes.map(n=><Card key={n._id} note={n} categories={session.categories} canReview={session.role==='admin'} busy={busy} save={(id,body)=>run(async()=>{await request('notes/'+id+'/review',session.token,'PATCH',body);bump(v=>v+1);})}/>)}</>}
  </main>;
}
createRoot(document.getElementById('root')).render(<App/>);
