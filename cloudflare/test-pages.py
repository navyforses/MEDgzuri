"""Offline v043 paging tests. Usage: CHROMIUM=/tmp/chromium python test-pages.py [release-directory]"""
from datetime import datetime,timezone
import json,subprocess,os,shutil,copy,sys
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlsplit
here=Path(__file__).resolve().parent
release=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else here
fixture=json.loads((release/'fixture.json').read_text())
assets=json.loads(subprocess.check_output(['node',str(release/'serve.mjs'),str(release/'site.mjs')]))
if len(sys.argv)>2:
    assets['/catalog.js']['body']=Path(sys.argv[2]).read_text()
when=datetime(2026,12,31,12,tzinfo=timezone.utc)
def item(i):
    a=copy.deepcopy(fixture[2 if i==92 else 0])
    a.update(id=f'MG-SYNC-{i:032x}',program_id=f'P{i}',source_id=f'TST-{i}',original_url=f'https://support.example/program/{i}')
    a['contact'].update(source=a['original_url'],value=a['original_url']+'/contact')
    a['sources']={k:a['original_url'] for k in a['sources']}
    for k in ['original','en','ka']:
        a[k]['organization']+=' '+str(i)
        a[k]['title']+=' '+('Zephyrmoon' if i==91 else str(i))
    return a
items=[item(i) for i in range(93)]
def test(browser,lang,width,auto):
    ctx=browser.new_context(viewport={'width':width,'height':750},offline=True,service_workers='block',reduced_motion='reduce')
    errors=[]
    feed=list(items)
    def route(r):
        u=urlsplit(r.request.url)
        if u.netloc=='qa.test':
            if u.path in ('/mg-api/catalog','/verified-funds-v3.json'):
                return r.fulfill(json={'format':'verified-v1','total':len(feed),'added':len(feed),'sourceCount':len(feed),'records':feed})
            if u.path in assets:
                return r.fulfill(**assets[u.path])
            if u.path.startswith('/catalog-') and u.path.endswith('.json'):
                return r.fulfill(status=503,body="old reader fallback")
        errors.append(u.path)
        r.abort()
    ctx.route('**/*',route)
    p=ctx.new_page()
    p.set_default_timeout(2800)
    p.on('pageerror',lambda e: errors.append(str(e)))
    if not auto:p.add_init_script('window.IntersectionObserver=undefined')
    p.clock.install(time=when)
    p.goto('https://qa.test/?kind=fund&lang='+lang)
    L=p.locator
    count=L('#count')
    rows=L('#list .row')
    more=L('#more43')
    def at(i):return L(f'.open[data-id="{items[i]["id"]}"]')
    def row(i):return rows.filter(has=at(i))
    def advance(n,entries):
        if auto:more.scroll_into_view_if_needed()
        else:
            more.focus()
            p.keyboard.press('Enter')
        expect(entries).to_have_count(n)
    expect(rows).to_have_count(40)
    expect(count).to_contain_text('93')
    expect(more).to_contain_text('მეტის ჩვენება' if lang=='ka' else 'Show more')
    assert more.get_attribute('aria-controls')=='list'
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    row(0).locator('.tick').click()
    advance(80,rows)
    if not auto:expect(at(40)).to_be_focused()
    row(53).locator('.save').click()
    row(47).locator('.tick').click()
    L('#compare').click()
    expect(L('dialog article')).to_have_count(2)
    p.keyboard.press('Escape')
    at(53).click()
    expect(more).to_have_count(0)
    p.go_back()
    expect(at(53)).to_be_focused()
    expect(row(53).locator('.save')).to_have_attribute('aria-pressed','true')
    expect(row(47).locator('.tick')).to_have_attribute('aria-pressed','true')
    advance(93,rows)
    expect(more).to_have_count(0)
    if not auto:expect(at(80)).to_be_focused()
    ids=L('.open').evaluate_all('(arr)=>arr.map(a=>a.dataset.id)')
    assert ids==[i['id'] for i in items]
    L('#saved').click()
    expect(rows).to_have_count(1)
    expect(at(53)).to_be_visible()
    L('#saved').click()
    expect(rows).to_have_count(40)
    L('.search input').fill('Zephyrmoon')
    expect(rows).to_have_count(1)
    expect(at(91)).to_be_visible()
    L('.search input').fill('')
    expect(rows).to_have_count(40)
    L('#filter').click()
    L('[name=intake]').select_option('closed')
    expect(rows).to_have_count(1)
    expect(at(92)).to_be_visible()
    L('[name=intake]').select_option('')
    L('#filter').click()
    L('.scope-org').click()
    orgs=L('.orgBox')
    expect(orgs).to_have_count(40)
    expect(count).to_contain_text('93')
    assert more.get_attribute('aria-controls')=='orgGrid43'
    advance(80,orgs)
    org=orgs.nth(52).locator('.orgLinks a').first
    org.click()
    L('#back-list').click()
    expect(org).to_be_focused()
    L('.scope-all').click()
    expect(rows).to_have_count(40)
    assert not errors,errors
    ctx.close()
    print('PASS',lang,width,'scroll' if auto else 'keyboard fallback','40/80/93, search, intake, saved, compare, back/focus, organisations',flush=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or ('/tmp/chromium' if Path('/tmp/chromium').exists() else shutil.which('chromium')),headless=True,args=['--disable-dev-shm-usage','--no-sandbox'])
    for lang in ['ka','en']:
        for width in [320,1280]:
            for auto in [True,False]:test(b,lang,width,auto)
    b.close()
