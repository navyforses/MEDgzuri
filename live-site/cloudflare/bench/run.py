"""Offline v042/v043 browser benchmark. Requires Python Playwright, Chromium and Node 22+.
CHROMIUM=/tmp/chromium python3 -B run.py /absolute/path/v042.mjs /absolute/path/v043.mjs
Accepts either version on its own. Only generated test data are used.
"""
from pathlib import Path
import os,json,statistics,shutil,subprocess,argparse,time
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit

here=Path(__file__).resolve().parent
def run_worker(site):
    result=json.loads(subprocess.check_output(['node',str(here/'assets.mjs'),str(site.resolve())]))
    print('WORKER',json.dumps(result['meta']),flush=True)
    return result['meta'],result['assets']

def wait_until(p,condition,arg=None):
    until=time.monotonic()+12
    while not p.evaluate(condition,arg):
        if time.monotonic()>until:raise AssertionError(condition)
        p.wait_for_timeout(25)

def test_flow(p,meta,seen):
    n=meta['n']
    modern=meta['version']=='v043'
    def rowid(i):return f'MG-SYNC-{i:032x}'
    def route(i):return '/catalog-item-v43/'+rowid(i)+'.json'
    def row(i):return p.locator('.row').filter(has=p.locator('a[data-id="'+rowid(i)+'"]'))
    def check(count):
        wait_until(p,'n=>document.querySelectorAll(".row").length===n',arg=count)
    search=p.locator('.search input')
    if modern:
        assert not any('/catalog-item-' in x for x in seen),seen
        p.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
        wait_until(p,'document.querySelectorAll(".row").length >= 80')
        assert p.locator('.row').count()==80
        p.evaluate('window.scrollTo(0,0)')
    # Probe tokens appearing ONLY in the last card's document field in each language.
    for prefix in ('DocProbe','ცნობა'):
        search.fill(prefix+str(n-1))
        check(1)
        assert row(n-1).count()==1
    if modern:
        assert not any('/catalog-item-' in x for x in seen),seen
    row(n-1).locator('.open').click()
    p.locator('#kit label').first.wait_for()
    assert 'ცნობა'+str(n-1) in p.locator('#kit label').first.text_content()
    assert p.locator('#results .reach').first.get_attribute('href')==f'https://support.example/program/{n-1}/contact'
    if modern:assert seen.count(route(n-1))==1,seen
    p.locator('#back-list').click()
    check(1)
    assert row(n-1).count()==1
    search.fill('')
    p.locator('#filter').click()
    p.locator('[name=access]').select_option('international')
    check(2)
    p.locator('#filter').click()
    for i in [n-3,n-2]:
        row(i).locator('.tick').click()
    p.locator('#compare').click()
    p.locator('dialog .ready29').nth(1).wait_for()
    content=p.locator('dialog').text_content()
    for i in [n-3,n-2]:
        assert 'ცნობა'+str(i) in content
        if modern:assert seen.count(route(i))==1,seen
    p.keyboard.press('Escape')
    p.locator('#filter').click()
    p.locator('[name=access]').select_option('')
    p.locator('#filter').click()
    wait_until(p,'n=>document.querySelector("#count").textContent.includes(String(n))',arg=n)
    if modern:
        assert sum('/catalog-item-' in x for x in seen)==3,seen
        assert row(1).count()==1
        path=meta['sync']['route']
        # The next visibility events simulate an unchanged, then updated public feed.
        for i in [1,2]:
            with p.expect_response(lambda r:urlsplit(r.url).path==path) as pending:
                p.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            assert json.loads(pending.value.body())['mode']==('same' if i==1 else 'delta')
            p.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))')
            assert seen.count(path)==i,seen
            if i==1:
                assert row(1).count()==1
                assert 'UpdatedProbe' not in row(0).inner_text()
        wait_until(p,'n=>document.querySelector("#count").textContent.includes(String(n))',arg=n-1)
        assert row(1).count()==0
        assert 'UpdatedProbe' in row(0).inner_text()
        assert row(40).count()==1
        search.fill('UpdatedProbe')
        check(1)
        assert row(0).count()==1
        print('PASS unchanged feed, delta update, withdrawal and changed search',flush=True)

def bench(browser,width,meta,assets,exercise):
    n=meta['n']
    modern=meta['version']=='v043'
    ctx=browser.new_context(viewport={'width':width,'height':800},offline=True,service_workers='block',reduced_motion='reduce')
    errors=[];seen=[]
    def route(r):
        u=urlsplit(r.request.url)
        seen.append(u.path)
        if (u.netloc=='qa.test' and u.scheme=='https' and r.request.method=='GET' and u.path in assets
            and not ('DocProbe' in u.query or 'DocProbe' in u.path)):
            key='@delta' if meta['sync'].get('route')==u.path and seen.count(u.path)==2 else u.path
            return r.fulfill(**assets[key])
        errors.append((r.request.method,u.netloc,u.path))
        r.abort()
    ctx.route('**/*',route)
    p=ctx.new_page()
    p.set_default_timeout(12000)
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.add_init_script("Date.now=()=>Date.parse('2026-12-31T12:00:00Z')")
    p.add_init_script('''{
        const observe=new MutationObserver(()=>{
            if(!window.firstRowTime && document.querySelector(".row")){
                window.firstRowTime=performance.now();
                requestAnimationFrame(()=>requestAnimationFrame(()=>window.firstRowPaint=performance.now()));
            }
            if(!window.totalTime && document.querySelector("#count")?.textContent.includes("TOTAL")){
                window.totalTime=performance.now();
            }
            if(window.totalTime && window.firstRowTime)observe.disconnect();
        });
        observe.observe(document,{subtree:true,childList:true,characterData:true});
    }'''.replace('TOTAL',str(n)))
    try:
        p.goto('https://qa.test/?kind=fund&lang=ka')
        wait_until(p,'window.firstRowPaint && window.totalTime')
        if meta.get('rest'):
            wait_until(p,'path=>performance.getEntriesByType("resource").some(r=>r.name.includes(path))',arg=meta['rest'])
        stats=p.evaluate('''path=>{
           const feed=performance.getEntriesByType("resource").find(r=>r.name.includes(path));
           const rest=performance.getEntriesByType("resource").find(r=>r.name.includes("catalog-rest-v43"));
           return {rows:document.querySelectorAll(".row").length,
            totalAtMs:window.totalTime,
            restResponseMs:rest?.responseEnd||0,
            firstRowMs:window.firstRowTime,
            firstPaintProxyMs:window.firstRowPaint,
            paintAfterResponseMs:window.firstRowPaint-feed.responseEnd,
            elements:document.querySelectorAll("*").length}
        }''',meta['feed'])
        assert stats['rows']==(40 if modern else n),stats
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        assert seen.count(meta['feed'])==1
        if modern:assert seen.count(meta['rest'])==1
        if exercise:test_flow(p,meta,seen)
        assert not errors,errors
        stats.update(width=width,version=meta['version'])
        print('RUN',json.dumps(stats),flush=True)
        if exercise:print('PASS',meta['version'],width,'bilingual document search, last detail, return, international filter, compare', 'scroll+lazy' if modern else '',flush=True)
        return stats
    except Exception:
        print('Failed',meta['version'],width,'paths',seen,'errors',errors,flush=True)
        raise
    finally:
        ctx.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sites',nargs='+',type=Path)
    parser.add_argument('--runs',type=int,default=3)
    args=parser.parse_args()
    assert args.runs>=1
    sites=[run_worker(site) for site in args.sites]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or ('/tmp/chromium' if Path('/tmp/chromium').exists() else shutil.which('chromium')),headless=True,args=['--disable-dev-shm-usage','--no-sandbox'])
        print('Chromium',browser.version,flush=True)
        results=[]
        for i in range(args.runs):
            for width in [390,1280]:
                for meta,assets in (reversed(sites) if i%2 else sites):
                    results.append(bench(browser,width,meta,assets,i==0))
        browser.close()
    for width in [390,1280]:
        for meta,_ in sites:
            points=[x for x in results if x['version']==meta['version'] and x['width']==width]
            print('MEDIAN',json.dumps({'version':meta['version'],**{k:round(statistics.median(x[k] for x in points),1) for k in points[0] if k!='version'}}))
