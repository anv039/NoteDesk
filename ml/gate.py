"""Engineering gates for this synthetic fixture, not clinical validation."""
import argparse,csv,hashlib,json,math,sys,time
from pathlib import Path
from sklearn.metrics import f1_score, recall_score, confusion_matrix
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"inference"))
from engine import OnnxRouter,PRIORITIES,CATEGORIES,PROFILE

def measure(router,rows):
    for row in rows[:3]:
        router.predict(row['text'])
    durations=[]; outputs=[]
    for _ in range(5):
        current=[]
        for row in rows:
            start=time.perf_counter()
            current.append(router.predict(row['text']))
            durations.append(1000*(time.perf_counter()-start))
        outputs=current
    result={}
    for name,labels in [('priority',PRIORITIES),('category',CATEGORIES)]:
        y=[r[name] for r in rows]; pred=[r[name] or "unassigned" for r in outputs]
        result[name+'_f1']=float(f1_score(y,pred,labels=labels,average="macro",zero_division=0))
        result[name+'_confusion']={'labels':labels,'matrix':confusion_matrix(y,pred,labels=labels+['unassigned']).tolist(), 'axes':labels+['unassigned']}
        if name=='priority':
            result['recall_by_priority']=dict(zip(labels,recall_score(y,pred,labels=labels,average=None,zero_division=0).tolist()))
            result['critical_recall']=float(recall_score(y,pred,labels=['critical'],average='macro',zero_division=0))
    result['p95_ms']=sorted(durations)[math.ceil(.95*len(durations))-1]
    result['flagged_fraction']=sum(r['flagged'] for r in outputs)/len(outputs)
    return result

def main():
    args=argparse.ArgumentParser()
    args.add_argument('--max-p95-ms',type=float,default=500)
    opts=args.parse_args()
    folder=Path("models")
    with (folder/"model.int8.onnx").open("rb") as f:
        assert hashlib.file_digest(f,"sha256").hexdigest()==json.loads((folder/"manifest.json").read_text())['sha256']
    with open('artifacts/research/test.csv' if PROFILE=='research' else 'artifacts/data/test.csv',encoding='utf8') as f:
        rows=list(csv.DictReader(f))
    fp=measure(OnnxRouter(folder,'model.fp32.onnx'),rows)
    quant=measure(OnnxRouter(folder),rows)
    report={'fp32':fp,'int8':quant,'synthetic_cases':len(rows)}
    print(json.dumps(report,indent=2))
    Path("artifacts/gate.json").write_text(json.dumps(report,indent=2))
    for key in ['priority_f1','category_f1']:
        if quant[key]<.75 or quant[key]<fp[key]-.05:
            raise SystemExit(f"Failed synthetic {key} gate")
    if quant['critical_recall']<.90 or quant['p95_ms']>opts.max_p95_ms:
        raise SystemExit("Failed synthetic recall or latency budget")
if __name__=="__main__":
    main()
