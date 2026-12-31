"""The front page, with the client as the gateway patches it (social assistance included)."""
from datetime import datetime,timezone
import json,os,subprocess,sys
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve().parent
fix=json.loads((here/'fixture.json').read_text())
assets=json.loads(subprocess.check_output(['node',str(here/'serve.mjs'),str(here/'site.mjs')]))
patched=subprocess.check_output(['node','--input-type=module','-e','''
import {readFileSync} from 'node:fs'
import handler from './api/catalog-client.mjs'
globalThis.fetch=async()=>new Response(readFileSync('cloudflare/assets/catalog.js','utf8'),{headers:{'content-type':'text/javascript'}})
await handler({method:'GET'},{setHeader(){},status(){return this},end(b){process.stdout.write(b)}})'''],cwd=here.parent).decode()
when=datetime(2026,12,31,12,tzinfo=timezone.utc)
shots=sys.argv[1] if len(sys.argv)>1 else None
def social(n,title):
    text=dict(title=title,criteria='QA',coverage='QA')
    return dict(id='MG-SOC-'+format(n,'032x'),organization='QA',category=1,source='https://aid.example/'+title,validUntil='2027-06-01T00:00:00Z',ka=text,en=text)
def test(browser,lang,width,gateway=True):
    ctx=browser.new_context(viewport={'width':width,'height':760},offline=True,service_workers='block',reduced_motion='reduce',has_touch=width<500,is_mobile=width<500,device_scale_factor=2)
    errors=[]
    def route(r):
        u=urlsplit(r.request.url);full=u.path+('?'+u.query if u.query else '')
        if u.path=='/catalog-v043b.js' and gateway:return r.fulfill(**{**assets[u.path],'body':patched})
        if u.path.startswith('/catalog-') and u.path.endswith('.json'):return r.fulfill(status=503,body='fallback test')
        if u.path=='/mg-api/catalog' and u.query=='kind=social':return r.fulfill(json=[social(1,'Dance'),social(2,'Books')])
        if u.path in ('/mg-api/catalog','/verified-funds-v3.json'):
            return r.fulfill(json={'format':'verified-v1','total':len(fix),'added':len(fix),'sourceCount':len(fix),'records':fix})
        if u.path=='/' and u.query in ('','lang=en'):return r.fulfill(**assets[full])
        if u.path in assets and u.path!='/':return r.fulfill(**assets[u.path])
        if u.path=='/':return r.fulfill(**assets['/?kind=fund&lang=en'])
        errors.append(full);r.abort()
    ctx.route('**/*',route)
    p=ctx.new_page();p.set_default_timeout(3000)
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text) if 'Content Security' in m.text else None)
    p.clock.install(time=when)
    L=p.locator
    start='https://qa.test/'+('?lang=en' if lang=='en' else '')
    search=L('.search input')
    p.goto(start)
    L('.row').first.wait_for(state='attached')
    def shot(name):
        if shots and gateway:p.screenshot(path=f'{shots}/{name}-{lang}-{width}.png')
    def front():
        assert L('#homeLogo:visible').count()==1 and L('.row:visible').count()==0 and not L('header').is_visible()
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    front();shot('home')
    assert p.evaluate('document.documentElement.scrollHeight<=innerHeight')
    assert 'MedGzuri' in p.title() if lang=='en' else p.title().startswith('მედგზური')
    if width>500:assert p.evaluate("matchMedia('(pointer:fine)').matches")
    # Words go to the funding list and stay out of the address.
    search.fill('Banyan')
    search.press('Enter')
    L('.row:visible').first.wait_for()
    assert L('.row').count()==1 and search.input_value()=='Banyan' and 'Banyan' not in p.url and 'kind=fund&lang='+lang in p.url
    p.go_back();front();assert search.input_value()=='Banyan'
    # The logo starts a fresh search.
    p.go_forward();L('.logo').click();front();assert search.input_value()==''
    # Filters open under the buttons and travel to the list.
    assert not L('#filters').is_visible()
    L('#homeFilter').click();shot('filters')
    assert L('#homeFilter').get_attribute('aria-expanded')=='true' and p.evaluate('document.documentElement.scrollWidth<=innerWidth')
    L('[name=intake]').select_option('open')
    L('.homeGo').click()
    L('.row:visible').first.wait_for()
    assert L('.row').count()==1 and L('#filters').is_visible() and L('.homeGo').count()==0
    L('.save').first.click();L('.logo').click();front()
    L('#homeSaved').click();L('.row:visible').first.wait_for();assert L('.row').count()==1
    L('.logo').click();front()
    # Trials keep the words that were typed first.
    search.fill('heart');L('[data-kind=trial]').click();front()
    assert search.input_value()=='heart' and L('[data-kind=trial]').get_attribute('aria-pressed')=='true'
    L('.search button').click();assert 'kind=trial' in p.url and search.input_value()=='heart' and L('nav #trial').is_visible()
    L('.logo').click();front()
    if gateway:
        L('[data-kind=social]').click();front()
        assert not L('#homeFilter').is_visible() and not L('#filters').is_visible()
        search.fill('dan');L('.search button').click()
        L('.soc57 article').first.wait_for()
        assert 'kind=social' in p.url and search.input_value()=='dan' and L('.soc57 article').count()==1
        L('.logo').click();front()
    else:assert not L('[data-kind=social]').is_visible()
    other='ka' if lang=='en' else 'en'
    L('#lang').click();front();assert p.url.endswith('/?lang='+other) and p.locator('html').get_attribute('lang')==other
    # Old links open the catalogue and the card, not the front page.
    for query,seen in (('?kind=fund','.row'),('?kind=fund&id='+fix[0]['id'],'#results article'),('?id='+fix[0]['id']+'&lang=en','#results article'),('?kind=trial&lang=en','nav #trial')):
        p.goto('https://qa.test/'+query);L(seen+':visible').first.wait_for()
        assert L('#homeLogo:visible').count()==0 and L('#homeKinds:visible').count()==0
    assert not errors,errors
    print('PASS front page',lang,width,'gateway' if gateway else 'worker only',flush=True)
    ctx.close()
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/tmp/chromium'),args=['--no-sandbox'])
    for lang,width in (('ka',390),('en',1280),('en',320),('ka',1280)):test(b,lang,width)
    test(b,'ka',1280,False)
    b.close()
