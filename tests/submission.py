"""Windows Milestone 2 integration test. Uses a temporary database and test-only secrets."""
import os
import secrets
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright, expect
import smoke

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import local

BASE = 'http://127.0.0.1:18080'
DB = 'mongodb://127.0.0.1:27028/submission_test'
PASSWORD = secrets.token_urlsafe()
ADMIN = secrets.token_urlsafe()
TEXT = 'Urgent administrative priority. Scheduling needs to move a fictional booking.'
smoke.BASE = BASE
os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(ROOT / '.local/browsers'))


def check_database(count):
    subprocess.run(['node', '--input-type=module', '-e', """
        import mongoose from 'mongoose';
        import assert from 'node:assert/strict';
        await mongoose.connect(process.argv[1]);
        const n = await mongoose.connection.db.collection('notes').countDocuments();
        await mongoose.disconnect();
        assert.equal(n, Number(process.argv[2]));
    """, DB, str(count)], cwd=ROOT / 'server', check=True)


def api_checks():
    token = smoke.call('/api/login', 'POST', {'username':'staff','password':PASSWORD})['token']
    smoke.call('/api/notes', expected=401)
    for value in ['', '   ', 'x'*2001, None]:
        smoke.call('/api/notes','POST',{'text':value},token,400)
    smoke.call('/api/notes','POST',{'text':'x'*22000},token,413)
    check_database(0)
    text = 'x'*2000
    row = smoke.call('/api/notes','POST',{'text':text},token,201)
    assert row['text']==text and row['author']=='staff' and row['status']=='open'
    assert row['audit'][0]['action']=='submitted'
    check_database(1)
    print('PASS 401, 400, 413, no invalid writes, 2000 accepted with 201 and audit', flush=True)


def browser_checks(p, database):
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width':1080,'height':920})
    page.set_default_timeout(25000)
    page.goto(BASE)

    def login():
        page.get_by_label('Username').fill('staff')
        page.get_by_label('Password').fill(PASSWORD)
        page.get_by_role('button',name='Sign in').click()

    login()
    draft = page.get_by_label('Synthetic note',exact=True)
    submit = page.get_by_role('button', name='Submit note')
    refresh = page.get_by_role('button', name='Refresh')
    draft.fill('   ')
    expect(submit).to_be_disabled()
    draft.fill('x'*2001)
    expect(draft).to_have_value('x'*2001)
    expect(submit).to_be_disabled()
    draft.fill('x'*2000)
    expect(submit).to_be_enabled()
    draft.fill(TEXT)

    # Let the real server commit, then simulate a connection drop before React sees 201.
    committed = []
    def lose_response(route):
        response = route.fetch()
        assert response.status == 201
        committed.append(response.json())
        route.abort()

    page.route('**/api/notes', lose_response, times=1)
    submit.click()
    expect(page.get_by_text('Your text is still here.',exact=False)).to_be_visible()
    expect(draft).to_have_value(TEXT)
    with page.expect_response(BASE+'/api/notes') as retry:
        submit.click()
    assert retry.value.status==200 and retry.value.json()['_id']==committed[0]['_id']
    expect(draft).to_have_value('')
    expect(page.get_by_text(TEXT,exact=True)).to_have_count(1)
    check_database(2)
    print('PASS browser boundaries, lost response, retained draft and one saved copy', flush=True)

    page.reload()
    with page.expect_response(BASE+'/api/notes?status=open') as queue:
        login()
    rows = [r for r in queue.value.json() if r['_id']==committed[0]['_id']]
    assert len(rows)==1 and rows[0]['text']==TEXT
    assert rows[0]['prediction']['priority']=='urgent'
    expect(page.get_by_text(TEXT,exact=True)).to_be_visible()
    page.route('**/api/notes?status=open', lambda r:r.fulfill(status=503,json={'error':'Test outage'}), times=1)
    refresh.click()
    expect(page.get_by_text('Queue unavailable.',exact=False)).to_be_visible()
    refresh.click()
    expect(page.get_by_text(TEXT,exact=True)).to_be_visible()
    expect(page.get_by_role('alert')).to_have_count(0)
    print('PASS reload, new login, matching ID and text, queue error recovery',flush=True)

    client = page.request
    token = client.post(BASE+'/api/login',data={'username':'staff','password':PASSWORD}).json()['token']
    headers = {'Authorization':'Bearer '+token,'Idempotency-Key':'parallel-test'}
    def send(_):
        import json
        from urllib.request import urlopen, Request
        request = Request(BASE+'/api/notes',data=json.dumps({'text':TEXT}).encode(),
                          headers={**headers,'Content-Type':'application/json'})
        with urlopen(request,timeout=20) as response:
            return response.status,json.load(response)['_id']
    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(send,range(2)))
    assert sorted(r[0] for r in results)==[200,201] and results[0][1]==results[1][1]
    assert client.post(BASE+'/api/notes',headers=headers,data={'text':'Changed'}).status==409
    check_database(3)
    print('PASS concurrent retries, independent same-text submission and conflict',flush=True)

    # Stop only this test's separate database.
    local.stop([database])
    draft.fill(TEXT)
    with page.expect_response(BASE+'/api/notes') as failed:
        submit.click()
    assert failed.value.status==503 and 'same submission key' in failed.value.json()['error']
    unkeyed = smoke.call('/api/notes','POST',{'text':TEXT},token,503)
    assert 'Check the queue' in unkeyed['error']
    expect(page.get_by_role('alert')).to_contain_text('Your text is still here.')
    expect(draft).to_have_value(TEXT)
    print('PASS real MongoDB outage returned 503 and preserved text',flush=True)
    browser.close()


@contextmanager
def test_stack(router=local.ROUTER):
    """Run one isolated Express and MongoDB pair for the duration of a test."""
    original_db = local.DB
    assert local.healthy(local.ROUTER,'mode','rules'), 'Start NoteDesk first'
    for port in [27028,18080,19101]:
        try:
            local.listening(port)
        except OSError:
            continue
        raise RuntimeError(f'Test port {port} is busy')
    with TemporaryDirectory(dir=ROOT/'.local') as folder:
        db = subprocess.Popen([ROOT/'.local/mongod.exe','--bind_ip',local.HOST,'--port','27028',
                               '--dbpath',folder,'--wiredTigerCacheSizeGB','0.25',
                               '--logpath',Path(folder)/'test.log'])
        local.DB = DB
        children = [db]
        try:
            local.wait_ready(db,lambda:local.listening(27028),'Test MongoDB')
            env = dict(os.environ, JWT_SECRET=secrets.token_urlsafe(), STAFF_PASSWORD=PASSWORD,
                       ADMIN_PASSWORD=ADMIN, MONGODB_URI=DB, BIND_HOST=local.HOST,
                       NOTE_PROFILE='administrative', PORT='18080', METRICS_PORT='19101',
                       WEB_DIST=str(ROOT/'web/dist'), INFERENCE_URL=router)
            api = subprocess.Popen(['node','index.js'],cwd=ROOT/'server',env=env)
            children.append(api)
            local.wait_ready(api,lambda:local.healthy(BASE,'database',True),'Test Express')
            yield db
        finally:
            try:
                local.stop(children)
            finally:
                local.DB = original_db


def main():
    with test_stack() as db:
        api_checks()
        with sync_playwright() as p:
            browser_checks(p,db)


if __name__ == '__main__':
    main()
