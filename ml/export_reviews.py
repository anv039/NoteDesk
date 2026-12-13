"""Create a candidate-label CSV from your local synthetic Mongo-backed demo API."""
import csv,json,os,urllib.request
from pathlib import Path
base=os.getenv("APP_URL","http://127.0.0.1:8080")
def api(path,**kwargs):
    with urllib.request.urlopen(urllib.request.Request(base+path,**kwargs),timeout=20) as r:
        return json.load(r)
token=api("/api/login",data=json.dumps({"username":"admin","password":os.environ["ADMIN_PASSWORD"]}).encode(),
          headers={"Content-Type":"application/json"})["token"]
rows=api("/api/notes?status=reviewed",headers={"Authorization":"Bearer "+token})
out=Path("artifacts/candidate-labels.csv")
out.parent.mkdir(exist_ok=True)
with out.open("w",newline="",encoding="utf8") as f:
    w=csv.writer(f);w.writerow(["note_id","text","priority","category","model_version"])
    for n in rows:
        w.writerow([n["_id"],n["text"],n["review"]["priority"],n["review"]["category"],n["prediction"]["version"]])
print("Exported",len(rows),"reviewed synthetic notes to",out)
