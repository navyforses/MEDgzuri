from pathlib import Path
import json,subprocess,os,asyncio
from playwright.async_api import async_playwright
from urllib.parse import urlsplit
here=Path(__file__).resolve().parent
result=json.loads(subprocess.check_output(['node',str(here/'assets.mjs'),str(here.parent/'site.mjs')]))
assets,meta=result['assets'],result['meta']
async def test(b,case):
    ctx=await b.new_context(offline=True,service_workers='block',viewport={'width':390,'height':800},reduced_motion='reduce')
    p=await ctx.new_page()
    p.set_default_timeout(5000)
    errors=[];paths=[]
    ready=asyncio.Event()
    async def route(r):
        u=urlsplit(r.request.url)
        path=u.path
        paths.append(path)
        if path==meta['rest']:
            await asyncio.wait_for(ready.wait(),10)
        if u.netloc=='qa.test' and path in assets:
            await r.fulfill(**assets[path])
        else:
            errors.append(path)
            await r.abort()
    await p.route('**/*',route)
    p.on('pageerror',lambda e: errors.append(str(e)))
    await p.add_init_script("Date.now=()=>Date.parse('2026-12-31T12:00:00Z')")
    await p.goto('https://qa.test/?kind=fund')
    L=p.locator
    await L('.row').nth(39).wait_for()
    assert await L('.row').count()==40
    if case=='search':
        await L('.search input').fill('DocProbe1074')
        assert await L('.row').count()==0 and 'იტვირთება' in await L('#count').inner_text()
    if case=='detail':
        await L('.row .open').first.click()
        assert 'იტვირთება' in await L('#results').inner_text() and await L('#kit').count()==0
    if case=='compare':
        await L('.row .tick').nth(0).click()
        await L('.row .tick').nth(1).click()
        await L('#compare').click()
        assert 'იტვირთება' in await L('dialog').inner_text()
    assert not any('/catalog-item-' in path for path in paths)
    ready.set()
    if case=='search':
        await L('.row').first.wait_for()
        assert await L('.row').count()==1 and '1074' in await L('.row').first.inner_text()
        assert await L('.search input').input_value()=='DocProbe1074'
    if case=='detail':
        await L('#kit label').first.wait_for()
        assert 'ცნობა0' in await L('#kit label').first.inner_text()
    if case=='compare':
        await L('dialog .ready29').nth(1).wait_for()
        assert 'ცნობა1' in await L('dialog').text_content()
        fold=L('dialog details').filter(has_text='ცნობა1').last
        await fold.locator('summary').first.click()
        assert 'ცნობა1' in await L('dialog').inner_text()
    assert not errors,errors
    print('PASS pending rest',case,flush=True)
    await ctx.close()
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/tmp/chromium'),args=['--no-sandbox'])
        for case in ('search','detail','compare'):await test(b,case)
        await b.close()
asyncio.run(main())
