"""Bounded local queue-read benchmark. Start the app and load .env first."""
import concurrent.futures,json,math,os,time
from urllib.request import Request,urlopen
base="http://127.0.0.1:8080/api/"
with urlopen(Request(base+"login",data=json.dumps({"username":"staff","password":os.environ["STAFF_PASSWORD"]}).encode(),
                     headers={"Content-Type":"application/json"}),timeout=15) as r:
    token=json.load(r)["token"]
def read_once(_):
    start=time.perf_counter()
    with urlopen(Request(base+"notes",headers={"Authorization":"Bearer "+token}),timeout=15) as r:
        r.read()
    return (time.perf_counter()-start)*1000
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    results=sorted(pool.map(read_once,range(40)))
print(f"40 authenticated queue reads, four concurrent, p95 = {results[math.ceil(.95*len(results))-1]:.1f} ms")
