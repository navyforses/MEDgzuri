// First visit with an empty cache: real Worker, real browser, generated data, simulated upstream delay.
//   node cloudflare/bench/load.mjs before.mjs after.mjs [--runs 3] [--n 1770] [--cpu 4]
// Needs Playwright for Node. Every version gets the same records and the same delays.
import assert from 'node:assert/strict'
import http from 'node:http'
import {createRequire} from 'node:module'
import {gzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const {chromium}=createRequire(import.meta.url)('playwright')

const args=process.argv.slice(2),sites=[]
const option={runs:4,n:1770,cpu:4,rtt:40}
while(args.length){
 const a=args.shift()
 if(a.startsWith('--')){assert.ok(Object.hasOwn(option,a.slice(2)),a);option[a.slice(2)]=Number(args.shift())}
 else sites.push(resolve(a))
}
const {runs,n,cpu,rtt}=option
// Milliseconds before an upstream answers. Assumptions, not measurements of production.
const delay={primary:300,brief:350,full:600,prefix:350,probe:150}
const sleep=ms=>new Promise(done=>setTimeout(done,ms))
const id=i=>'MG-SYNC-'+i.toString(16).padStart(32,'0')
const iso=minutes=>new Date(Date.now()+minutes*60000).toISOString()
function make(i){
 const url='https://support.example/program/'+i
 const en={title:'Practice grant '+i,organization:'Banyan Fund '+i,
  coverage:'Funding may cover transportation and accommodation during medical care. '.repeat(2),
  criteria:'Assistance is available to patients who must travel to a treatment center outside their city. '.repeat(3),
  documents:'Proof of enrollment DocProbe'+i,step:'Contact the organisation for details.'}
 const ka={title:'საცდელი პროგრამა '+i,organization:'Banyan ფონდი '+i,
  coverage:'მკურნალობის მისაღებად მგზავრობისა და საცხოვრებლის ხარჯები დაფინანსდება. '.repeat(2),
  criteria:'დახმარება განკუთვნილია პაციენტებისთვის, რომლებსაც სხვა ქალაქში მგზავრობა სჭირდებათ. '.repeat(3),
  documents:'ჩარიცხვის ცნობა ცნობა'+i,step:'დაუკავშირდით ფონდს.'}
 const keys=['aidScope','cardType','source_status','original.contact',...Object.keys(en).map(k=>'original.'+k)]
 return {payload:{id:id(i),schemaVersion:3,kind:'fund',cardType:'program',revision:1,source_id:'QA'+i,
  program_id:'P'+i,route_id:'ROUTE',source_status:'CONTACT',verification_status:'Published',approvedRevision:1,
  verifiedRevision:1,languageRevision:{ka:1,en:1},original_url:url,original:{...en},ka,en,aidScope:'patient',
  health:'OK',last_checked_at:iso(-60),validUntil:iso(600),sources:Object.fromEntries(keys.map(k=>[k,url])),
  contact:{kind:'form',value:url+'/contact',source:url},retention:'verified'},catalog28:null}
}
const data=Array.from({length:n},(_,i)=>make(i))
let upstream=0
globalThis.fetch=async input=>{
 const u=new URL(input),q=u.searchParams,start=Number(q.get('offset')),size=Number(q.get('limit'))
 assert.equal(u.pathname,'/rest/v1/medgzuri_verified_fund_catalog')
 const brief=q.get('select').startsWith('id:')
 upstream++
 await sleep(brief?(size===1?delay.probe:delay.brief):size===128?delay.prefix:delay.full)
 const page=data.slice(start,start+size)
 return Response.json(brief?page.map(({payload:r,catalog28})=>({id:r.id,revision:String(r.revision),
  checked:r.last_checked_at,valid:r.validUntil,catalog28})):page,
  {status:206,headers:{'content-range':start+'-'+(start+page.length-1)+'/'+n}})
}
const env={CATALOG:{fetch:async()=>{await sleep(delay.primary);return Response.json([])}}}
const cache=new Map(),key=r=>typeof r==='string'?r:r.url
globalThis.caches={default:{match:async r=>cache.get(key(r))?.clone(),
 put:async(r,v)=>{cache.set(key(r),new Response(await v.arrayBuffer(),{headers:v.headers}))}}}

let worker
const server=http.createServer(async(req,res)=>{
 await sleep(rtt)
 const r=await worker.fetch(new Request('http://localhost:'+server.address().port+req.url),env,{waitUntil(){}})
 const headers=Object.fromEntries(r.headers)
 delete headers['content-length']
 res.writeHead(r.status,{...headers,'content-encoding':'gzip'})
 res.end(gzipSync(Buffer.from(await r.arrayBuffer())))
})
await new Promise(done=>server.listen(0,'127.0.0.1',done))
const origin='http://localhost:'+server.address().port
const browser=await chromium.launch()
const median=a=>a.sort((x,y)=>x-y)[Math.floor(a.length/2)]
let serial=0
try{
 for(const site of sites){
  const times=[]
  for(let run=0;run<runs;run++){
   // A new module instance is a new isolate: nothing is warm.
   worker=(await import(pathToFileURL(site).href+'?run='+ ++serial)).default
   cache.clear();upstream=0
   const ctx=await browser.newContext({viewport:{width:390,height:800},reducedMotion:'reduce'})
   const p=await ctx.newPage(),errors=[]
   p.on('pageerror',e=>errors.push(String(e)))
   const cdp=await ctx.newCDPSession(p)
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpu})
   await p.addInitScript(total=>{
    new MutationObserver(()=>{
     if(!window.t1&&document.querySelectorAll('.row').length>=40)window.t1=performance.now()
     if(!window.t2&&document.querySelector('#count')?.textContent.includes(String(total)))window.t2=performance.now()
    }).observe(document,{subtree:true,childList:true,characterData:true})
   },n)
   await p.goto(origin+'/?kind=fund&lang=ka')
   await p.waitForFunction(()=>window.t1&&window.t2,null,{timeout:30000})
   const calls=upstream
   // Words that exist only in one record, in its document field. The first search
   // comes at once on even runs and after a pause on odd runs.
   const find=word=>p.evaluate(async word=>{
    const input=document.querySelector('.search input'),at=performance.now()
    input.value=word
    input.dispatchEvent(new Event('input',{bubbles:true}))
    while(document.querySelectorAll('.row').length!==1){
     if(performance.now()-at>10000)throw Error('No single match')
     await new Promise(requestAnimationFrame)
    }
    return performance.now()-at
   },word)
   if(run%2)await p.waitForTimeout(2500)
   const search=await find('DocProbe'+(n-1)),again=await find('ცნობა'+(n-2))
   times.push({first40:await p.evaluate('window.t1'),fullList:await p.evaluate('window.t2'),[run%2?'searchAfterPause':'searchAtOnce']:search,nextSearch:again,calls,
    resources:await p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>/v43/.test(r.name))
     .map(r=>[new URL(r.name).pathname.slice(0,24),Math.round(r.startTime),Math.round(r.responseEnd),r.encodedBodySize]))})
   assert.deepEqual(errors,[])
   await ctx.close()
  }
  console.log(site,JSON.stringify(Object.fromEntries(['first40','fullList','searchAtOnce','searchAfterPause','nextSearch','calls']
   .map(k=>[k,Math.round(median(times.map(t=>t[k]).filter(x=>x!==undefined)))]))),JSON.stringify(times[0].resources))
 }
}finally{await browser.close();server.close()}
