from datetime import datetime,timezone
import json,subprocess,os,shutil
from pathlib import Path
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
here=Path(__file__).resolve().parent
fix=json.loads((here/'fixture.json').read_text())
assets=json.loads(subprocess.check_output(['node',str(here/'serve.mjs'),str(here/'site.mjs')]))
when=datetime(2026,12,31,12,tzinfo=timezone.utc)
def test(browser,lang,width):
    ctx=browser.new_context(viewport={'width':width,'height':750},offline=True,service_workers='block',reduced_motion='reduce')
    errors=[]
    feed=list(fix)
    def route(r):
        u=urlsplit(r.request.url)
        if u.netloc=='qa.test':
            if u.path.startswith('/catalog-') and u.path.endswith('.json'): return r.fulfill(status=503,body='fallback test')
            if u.path=='/verified-funds-v3.json' and width==1280:
                return r.fulfill(status=503,body="temporary unavailability")
            if u.path in ('/mg-api/catalog','/verified-funds-v3.json'):
                assert (width==320 and not u.query and u.path=='/verified-funds-v3.json') or (width==1280 and u.query=='format=verified-v1')
                proof={'format':'verified-v1','total':len(feed),'added':len(feed),'sourceCount':len(feed)}
                if width==320:
                    return r.fulfill(json={**proof,'records':feed})
                return r.fulfill(json=[{**feed[0],'catalogueManifest42':proof},*feed[1:]])
            if u.path in assets:
                return r.fulfill(**assets[u.path])
        errors.append(u.path)
        r.abort()
    ctx.route('**/*',route)
    p=ctx.new_page()
    p.set_default_timeout(2500)
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.clock.install(time=when)
    p.goto('https://qa.test/?kind=fund&lang='+lang)
    L=p.locator
    L('.row').first.wait_for()
    closed='Applications have closed' if lang=='en' else 'განაცხადების მიღება დასრულებულია'
    check='Check intake' if lang=='en' else 'მიღება დააზუსტეთ'
    opened='Open' if lang=='en' else 'მიღება ღიაა'
    link='Contact page' if lang=='en' else 'საკონტაქტო გვერდი'
    def row(i):return L('.row').filter(has=L('a[data-id="'+fix[i]['id']+'"]'))
    def by(i):return row(i).locator('.open')
    assert L('.row').count()==6
    assert closed in row(2).inner_text()
    assert opened in row(4).inner_text()
    assert check in row(5).inner_text()
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    L('.search input').fill(closed)
    assert L('.row').count()==1
    L('.search input').fill('')
    L('#filter').click()
    for val,n in [('open',1),('contact',4),('closed',1),('',6)]:
        L('[name=intake]').select_option(val)
        assert L('.row').count()==n
    L('#filter').click()
    L('.scope-org').click()
    assert closed in L('.orgGrid').inner_text()
    L('.scope-all').click()
    row(2).locator('.tick').click()
    row(4).locator('.tick').click()
    L('#compare').click()
    assert closed in L('dialog').inner_text()
    assert L('dialog .ready29').count()==1
    p.keyboard.press('Escape')
    by(3).click()
    assert link in L('#results .reach').inner_text()
    assert L('#results .reach').get_attribute('href')==fix[3]['contact']['source']
    L('#back-list').click()
    by(2).click()
    def verify_closed():
        assert closed in L('#results article').inner_text()
        assert L('#results #kit').count()==0 and L('#help').is_hidden()
        assert L('#results a[href$="/apply"]').count()==0
        assert L('#results .reach').count()==1
    verify_closed()
    L('#back-list').click()
    by(4).click()
    assert L('#results a[href$="/apply"]').count()==1
    p.clock.fast_forward(601000)
    verify_closed()
    L('#back-list').click()
    assert L('.row').count()==6 and closed in row(4).inner_text()
    feed[:]=feed[1:]
    p.clock.fast_forward(61000)
    L('.row').nth(5).wait_for(state='detached')
    assert row(0).count()==0 and L('.row').count()==5
    assert not errors,errors
    ctx.close()
    print('PASS',lang,width,'retained visible, deadline, text search, intake, organisation, comparison, contact page, closed detail, timer, withdrawal',flush=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or ('/tmp/chromium' if Path('/tmp/chromium').exists() else shutil.which('chromium')),headless=True,args=['--disable-dev-shm-usage','--no-sandbox'])
    for lang in ['ka','en']:
        for width in [320,1280]:test(b,lang,width)
    b.close()
