"""Native routing and review integration checks. Run after Start-NoteDesk.cmd."""
import json
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib import request, error

from playwright.sync_api import sync_playwright, expect
from submission import BASE, PASSWORD, ADMIN, ROOT, test_stack, check_database
from smoke import call


class TestRouter(BaseHTTPRequestHandler):
    """Forward regular requests to FastAPI. Only test fixtures inject faults."""
    # The HTTP client can preconnect and leave a spare socket waiting for its first
    # request. Closing the listening socket alone would leave that connection usable.
    timeout = 1

    def log_message(self, *args):
        pass

    def do_POST(self):
        body = self.rfile.read(int(self.headers['Content-Length']))
        text = json.loads(body)['text']
        status = 200
        if text == 'Slow service':
            time.sleep(10)
            return
        if text == 'Invalid prediction':
            data = b'{"priority":"bad","category":"results","version":"v1","score":1,"flagged":false}'
        elif text == 'Malformed JSON':
            data = b'{'
        elif text == 'Service error':
            status, data = 503, b'{}'
        elif text == 'Disconnected':
            self.connection.close()
            return
        else:
            req = request.Request('http://127.0.0.1:8000/predict', data=body,
                                  headers={'Content-Type':'application/json'})
            with request.urlopen(req,timeout=5) as response:
                data = response.read()
        self.send_response(status)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(data)


def login(user):
    password = ADMIN if user == 'admin' else PASSWORD
    return call('/api/login','POST',{'username':user,'password':password})['token']


def review_race(original, staff):
    path = '/api/notes/' + original['_id'] + '/review'
    choices = [dict(priority='routine', category='records'),
               dict(priority='critical', category='results')]
    call(path,'PATCH',choices[0],expected=401)
    call(path,'PATCH',choices[0],staff,403)
    call(path,'PATCH',dict(priority='invalid',category='results'),login('admin'),400)
    assert original in call('/api/notes',token=staff)
    print('PASS 401, 403 and 400 left the open note unchanged', flush=True)

    gate = threading.Barrier(2, timeout=10)
    def review(labels):
        headers = {'Authorization':'Bearer '+login('admin'), 'Content-Type':'application/json'}
        req = request.Request(BASE+path,data=json.dumps(labels).encode(),headers=headers,method='PATCH')
        gate.wait()
        try:
            response = request.urlopen(req,timeout=15)
        except error.HTTPError as exc:
            response = exc
        with response:
            return response.status, labels, json.load(response)

    with ThreadPoolExecutor(2) as pool:
        results = sorted(pool.map(review, choices),key=lambda r:r[0])
    assert [r[0] for r in results]==[200,409], results
    _, labels, winner = results[0]
    assert results[1][2]['error']=='Already reviewed'
    assert winner['status']=='reviewed' and winner['prediction']==original['prediction']
    assert winner['audit'][0]==original['audit'][0] and len(winner['audit'])==2
    review = winner['review']
    assert review==dict(**labels,actor='admin',at=review['at'])
    assert winner['audit'][1]==dict(action='reviewed',**review)
    assert datetime.fromisoformat(review['at']) >= datetime.fromisoformat(original['audit'][0]['at'])
    assert winner in call('/api/notes?status=reviewed',token=login('admin'))
    assert all(row['_id']!=winner['_id'] for row in call('/api/notes',token=staff))
    print('PASS simultaneous PATCH 200 + 409, unchanged suggestion, one decision and two ordered audit events',flush=True)
    return winner


def browser_review(target):
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width':1120,'height':950})
        page.set_default_timeout(15000)
        page.goto(BASE)
        def sign_in():
            page.get_by_label('Username').fill('admin')
            page.get_by_label('Password').fill(ADMIN)
            page.get_by_role('button',name='Sign in').click()
        sign_in()
        card = page.locator('article').filter(has_text=target['text'])
        expect(card).to_have_count(1)
        expect(card).to_contain_text('routine · records')
        page.screenshot(path=str(ROOT/'docs/open-queue.png'),full_page=True)
        card.get_by_label('Reviewed priority').select_option('urgent')
        card.get_by_label('Reviewed category').select_option('scheduling')
        with page.expect_response(BASE+'/api/notes/'+target['_id']+'/review') as saved:
            card.get_by_role('button',name='Save review').click()
        assert saved.value.status==200
        page.reload()
        sign_in()
        page.get_by_role('button',name='reviewed',exact=True).click()
        expect(card).to_contain_text('routine · records')
        expect(card.locator('summary')).to_contain_text('urgent · scheduling')
        card.locator('summary').click()
        expect(card).to_contain_text('reviewed by admin')
        page.screenshot(path=str(ROOT/'docs/reviewed.png'),full_page=True)
        browser.close()
    print('PASS browser correction of both labels, reload, sign-in and reviewed history',flush=True)


def exercise(router):
    staff = login('staff')
    def submit(text):
        return call('/api/notes','POST',{'text':text},staff,201)

    routine = submit('Routine administrative priority. Records filing for the booking desk.')
    urgent = submit('Urgent administrative priority. Scheduling needs to move a booking.')
    critical = submit('Critical administrative priority. Results letter awaiting dispatch.')
    ambiguous = submit('Please check the office inbox.')
    later = submit('Urgent administrative priority. Records copy requested.')
    assert ambiguous['prediction']['flagged'] and ambiguous['prediction']['version']=='explicit-tags-v1'
    rows = call('/api/notes',token=staff)
    assert rows==[critical,ambiguous,urgent,later,routine]
    assert [row['rank'] for row in rows]==[0,0,1,1,2]
    print('PASS real rules, shared flagged/critical band, oldest-first urgent ties, routine last',flush=True)
    browser_review(routine)
    winner = review_race(urgent,staff)
    # A later correction of a rank-0 note, then a rank-1 note, verifies history ordering.
    for source in [critical, later]:
        decision = call('/api/notes/'+source['_id']+'/review','PATCH',
                        dict(priority='routine',category='records'),login('admin'))
        assert call('/api/notes?status=reviewed',token=staff)[0]==decision
    history = call('/api/notes?status=reviewed',token=staff)
    assert [row['_id'] for row in history]==[later['_id'],critical['_id'],winner['_id'],routine['_id']]
    print('PASS reviewed history sorted by latest decision',flush=True)
    for text in ['Invalid prediction','Malformed JSON','Service error','Slow service','Disconnected']:
        if text=='Disconnected':
            router.shutdown()
            router.server_close()
            time.sleep(1.5)  # Let any preconnected handler reach its idle timeout.
        start = time.monotonic()
        result = submit(text)
        elapsed = time.monotonic()-start
        if text=='Slow service':
            assert 7.8 <= elapsed < 10, elapsed
        assert result['prediction']==dict(priority=None,category=None,score=None,flagged=True,version='unavailable'), (text,result)
        assert result['rank']==0 and result['status']=='open'
        rows = call('/api/notes', token=staff)
        assert result in rows
        assert rows==sorted(rows,key=lambda n:(n['rank'],n['createdAt'],n['_id']))
        print(f'PASS {text} ({elapsed:.2f}s) saved 201, unassigned and flagged',flush=True)
    assert submit('Disconnected')['_id']!=result['_id']
    check_database(11)
    print('PASS unkeyed posts are independent, 11 MongoDB records',flush=True)


if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),TestRouter) as router:
        thread = threading.Thread(target=router.serve_forever,daemon=True)
        thread.start()
        try:
            with test_stack(f'http://127.0.0.1:{router.server_port}'):
                exercise(router)
        finally:
            router.shutdown()
