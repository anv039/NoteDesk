"""Integration demo with an isolated database recommended. Creates synthetic records."""
import json,os,time
from urllib import request,error
from uuid import uuid4

BASE=os.environ.get("APP_URL","http://127.0.0.1:8080")
def call(path,method="GET",data=None,token=None,expected=200):
    headers={"Content-Type":"application/json"}
    if token:
        headers["Authorization"]="Bearer "+token
    body=json.dumps(data).encode() if data is not None else None
    req=request.Request(BASE+path,data=body,headers=headers,method=method)
    try:
        r=request.urlopen(req,timeout=20)
    except error.HTTPError as e:
        r=e
    with r:
        assert r.status==expected,(path,r.status,expected)
        return json.load(r)

def main():
    for i in range(60):
        try:
            if call('/health')['database']: break
        except (OSError,AssertionError): pass
        time.sleep(2)
    else: raise RuntimeError("App did not become ready")
    staff=call('/api/login','POST',{'username':'staff','password':os.environ['STAFF_PASSWORD']})['token']
    admin=call('/api/login','POST',{'username':'admin','password':os.environ['ADMIN_PASSWORD']})['token']
    call('/api/notes',expected=401)
    call('/api/notes','POST',{'text':'  '},staff,400)
    ids=[]
    for line in ['Routine administrative priority. Records filing.', 'Critical administrative priority. Results filing.']:
        n=call('/api/notes','POST',{'text':line+' Demo '+uuid4().hex},staff,201)
        ids.append(n['_id'])
        if os.getenv('EXPECT_RULES','1')=='1':
            assert n['prediction']['version']=='explicit-tags-v1'
        else:
            assert n['prediction']['version'].startswith('synthetic-bert-')
    open_notes=call('/api/notes',token=staff)
    selected=[n['_id'] for n in open_notes if n['_id'] in ids]
    if os.getenv("EXPECT_RULES","1")=="1": assert selected==ids[::-1]
    body={'priority':'urgent','category':'scheduling'}
    path='/api/notes/'+ids[1]+'/review'
    call(path,'PATCH',body,staff,403)
    reviewed=call(path,'PATCH',body,admin)
    assert reviewed['review']['priority']=='urgent' and len(reviewed['audit'])==2
    call(path,'PATCH',body,admin,409)
    assert ids[1] in [n['_id'] for n in call('/api/notes?status=reviewed',token=admin)]
    print("PASS: login, validation, write, queue read, role check, correction, audit and duplicate review")
if __name__=="__main__": main()
