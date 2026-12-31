// Offline v043 Worker contracts. Use node network43.mjs [site.mjs] with Node 22+.
// No network or storage outside this process. All catalogue data are synthetic.
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'

const target=process.argv[2]?pathToFileURL(process.argv[2]):new URL('./site.mjs',import.meta.url)
const start='/catalog-index-v43.json',origin='https://qa.example'
const index=v=>'/catalog-index-v43/'+v+'.json'
const rest=v=>'/catalog-rest-v43/'+v+'.json'
const id=n=>'MG-SYNC-'+n.toString(16).padStart(32,'0')
const whole='/catalog-full-v43.json'
const item=n=>'/catalog-item-v43/'+id(n)+'.json'
const ids=rows=>rows.map(r=>r.id)
const stamp=Date.parse('2026-12-31T12:00:00Z')
let now=stamp
const iso=minutes=>new Date(stamp+minutes*60_000).toISOString()
const mark='TEST_PRIVATE_43'
function make(n,revision=1){
 const url='https://test.example/fund/'+n
 const en={title:'Grant '+n,organization:'Example '+n,coverage:'Travel',criteria:'Adults',
           documents:'Application '+revision,step:'Contact the organisation'}
 const ka={title:'დაფინანსება '+n,organization:'მაგალითი '+n,coverage:'მგზავრობა',criteria:'სრულწლოვნები',
           documents:'განაცხადი '+revision,step:'დაუკავშირდით ორგანიზაციას'}
 const fields=['aidScope','cardType','source_status','original.contact',...Object.keys(en).map(k=>'original.'+k)]
 return {id:id(n),schemaVersion:3,kind:'fund',cardType:'program',revision,source_id:'QA',program_id:'P'+n,
  route_id:'ROUTE',source_status:'CONTACT',verification_status:'Published',approvedRevision:revision,
  verifiedRevision:revision,languageRevision:{ka:revision,en:revision},original_url:url,original:{...en},ka,en,
  aidScope:'patient',health:'OK',last_checked_at:iso(-2),validUntil:iso(60),
  sources:Object.fromEntries(fields.map(k=>[k,url])),contact:{kind:'form',value:url+'/contact',source:url},
  internal:mark}
}
const trial={id:'NCT00000000',revision:1,original_url:'https://test.example/study',published_at:iso(-3),
 last_checked_at:iso(-2),expires_at:null,source_status:'RECRUITING',source_id:'ctg',
 original:{title:'Study',type:'INTERVENTIONAL',country:'US',criteria:'Adults',organization:'Example'},
 ka:{title:'კვლევა',type:'კვლევა',criteria:'სრულწლოვნები'}}
let primary=[],funds=[],fault='',calls=0,pages=0,loads=0,reads=0,writes=0,worker,count=0
const events=[],cache=new Map()
function ok(label){console.log('PASS',++count,label)}
function audit(request,where){
 if(request.method!=='GET'||['authorization','cookie','x-test-43'].some(n=>request.headers.has(n))||
   request.url.includes(mark))events.push('Unsafe request to '+where)
}
const memory={
 async match(req){
  reads++
  audit(req,'cache.match')
  const hit=cache.get(req.url)
  if(hit?.expires>now)return new Response(hit.body)
 },
 async put(req,response){
  writes++
  audit(req,'cache.put')
  const ttl=Number(/max-age=(\d+)/.exec(response.headers.get('cache-control'))?.[1])
  const body=await response.text()
  if(!ttl||ttl>300||body.includes(mark)||response.headers.has('set-cookie'))events.push('Invalid cache value')
  cache.set(req.url,{body,expires:now+ttl*1000})
 }
}
const env={CATALOG:{async fetch(req){
 calls++;audit(req,'primary')
 if(req.url!==origin+'/api/catalog')events.push('Unexpected primary route')
 if(fault==='primary')return Response.json([],{status:503})
 if(fault==='shape')return Response.json({})
 return Response.json(primary,{headers:{'Set-Cookie':'private='+mark}})
}}}
async function mock(input,opts){
 pages++
 const req=new Request(input,opts)
 audit(req,'secondary')
 const u=new URL(req.url),q=u.searchParams
 if(u.pathname!=='/rest/v1/medgzuri_verified_fund_catalog'||q.get('order')!=='payload->>id.asc'||
    req.headers.get('prefer')!=='count=exact')events.push('Unknown upstream request')
 const offset=Number(q.get('offset')),limit=Number(q.get('limit'))
 const brief=q.get('select').startsWith('id:')
 const slice=funds.slice(offset,offset+limit)
 const body=slice.map(r=>brief?{id:r.id,revision:String(r.revision),checked:r.last_checked_at,valid:r.validUntil,catalog28:null}
                         :{payload:r,catalog28:null})
 const range=funds.length?offset+'-'+(offset+slice.length-1)+'/'+funds.length:'*/0'
 if(!brief&&fault==='truncated')body.pop()
 if(!brief&&fault==='outage')throw Error('offline simulated outage')
 if(brief&&fault==='drift'&&pages%3===0)body[0].revision='999'
 return Response.json(body,{status:206,headers:{'content-range':fault==='range'?'*/0':range}})
}
async function cold(){
 worker=(await import(target.href+'?isolate='+ ++loads)).default
}
async function ask(path,expect,init={}){
 const pending=[]
 const req=new Request(origin+path,{headers:{cookie:'cookie='+mark,'x-test-43':mark},...init})
 const res=await worker.fetch(req,env,{waitUntil:p=>pending.push(p)})
 await Promise.all(pending)
 const body=await res.text()
 assert.deepEqual(events,[])
 assert.equal(body.includes(mark),false,'No private data in response')
 assert.equal(res.headers.has('set-cookie'),false)
 assert.match(res.headers.get('cache-control'),/no-store/)
 if(typeof expect==='number'){
  assert.equal(res.status,expect,path)
  assert.ok(!body.includes('"records"')&&!body.includes('"row"')&&!body.includes('"mg-v43"'))
  return
 }
 assert.equal(res.status,200,path+' '+body.slice(0,120))
 const data=JSON.parse(body)
 assert.equal(data.format,'mg-v43')
 assert.match(data.mode==='front'?data.prefix:data.version,/^[0-9a-f]{64}$/)
 assert.equal(data.mode,expect)
 return data
}
const originalNow=Date.now,originalFetch=globalThis.fetch,originalCache=globalThis.caches
try{
 Date.now=()=>now
 globalThis.fetch=mock
 globalThis.caches={default:memory}
 await cold()
 const unknown='0'.repeat(64)
 for(const path of [start,whole,item(1),index(unknown),rest(unknown)]){
  await ask(path,404,{headers:{authorization:''}})
  await ask(path,404,{method:'HEAD'})
  await ask(path,404,{method:'POST',headers:{origin}})
 }
 for(const path of ['/catalog-item-v43/invalid.json','/catalog-rest-v43/no.json','/__internal_mg43c/head'])await ask(path,404)
 assert.deepEqual([calls,pages,reads,writes],[0,0,0,0])
 ok('GET-only anonymous routes reject credentials, malformed IDs and private keys')
 funds=[make(1),make(2)]
 const full=await ask(start+'?ignore='+mark,'full')
 assert.deepEqual(ids(full.records),[id(1),id(2)])
 assert.deepEqual([full.total,full.added,full.sourceCount],[2,2,2])
 assert.deepEqual([calls,pages,writes],[1,3,2])
 assert.equal(full.records[0].en.documents,undefined)
 const detail=await ask(item(1),'item')
 assert.equal(detail.row.en.documents,'Application 1')
 assert.equal(detail.version,full.version)
 ok('Full small index, deferred documents and no cookie, query or private field forwarding')
 const oldReads=reads
 const same=await ask(index(full.version),'same')
 assert.equal(same.base,full.version)
 assert.equal(same.records,undefined)
 assert.deepEqual([calls,pages,reads],[1,3,oldReads])
 await cold()
 await ask(index(full.version),'same')
 assert.equal(reads,oldReads+1)
 await ask(start,'full')
 assert.deepEqual([calls,pages,reads],[1,3,oldReads+3])
 ok('Warm memory, cold isolate, pointer-only unchanged check and cached full response')
 now+=51_000
 primary=[trial]
 funds=Array.from({length:45},(_,i)=>make(i+1))
 const first=await ask(start,'first')
 assert.deepEqual([first.total,first.added,first.sourceCount,first.records.length],[46,45,45,40])
 assert.deepEqual(ids(first.records),ids(funds.slice(0,40)))
 assert.equal(calls,2)
 await cold()
 assert.deepEqual(await ask(start,'first'),first)
 const tail=await ask(rest(first.version),'rest')
 assert.equal(tail.version,first.version)
 assert.deepEqual(ids(tail.records),[...ids(funds.slice(40)),trial.id])
 const fallback=await ask(index(unknown),'full')
 assert.deepEqual([...first.records,...tail.records],fallback.records)
 assert.equal(calls,2)
 ok('First 40 and rest match full fallback including the primary study')
 now+=51_000
 funds=[make(1,2),...funds.slice(2),make(46)]
 const delta=await ask(index(first.version),'delta')
 assert.equal(delta.base,first.version)
 assert.deepEqual(delta.removed,[id(2)])
 assert.deepEqual(ids(delta.records),[id(1),id(46)])
 assert.deepEqual(delta.order,[...ids(funds),trial.id])
 assert.equal(delta.records[0].revision,2)
 const revised=await ask(item(1),'item')
 assert.equal(revised.row.en.documents,'Application 2')
 await ask(item(2),404)
 const latest=await ask(rest(first.version),'full')
 assert.equal(latest.version,delta.version)
 assert.deepEqual(ids(latest.records),delta.order)
 assert.equal(calls,3)
 ok('Delta includes edit, removal, insertion, reordering and blocks withdrawn details and mixed-version rest')
 now+=51_000
 primary=[]
 funds=[]
 const empty=await ask(index(delta.version),'delta')
 assert.deepEqual(empty.removed,delta.order)
 assert.deepEqual([empty.total,empty.added,empty.sourceCount,empty.records.length],[0,0,0,0])
 assert.deepEqual((await ask(start,'full')).records,[])
 await ask(item(1),404)
 ok('Authoritative empty catalogue removes every old entry')
 now+=51_000
 funds=[make(1),make(2)]
 primary=[trial]
 const previousWrites=writes
 for(const failure of ['range','truncated','drift','outage','shape','primary']){
  fault=failure
  pages=0
  await ask(start,503)
  assert.equal(writes,previousWrites)
  ok('No partial response or cache write after '+failure)
 }
 fault=''
 primary=[trial,trial]
 await ask(start,503)
 assert.equal(writes,previousWrites)
 primary=[trial]
 const repaired=await ask(start,'full')
 assert.deepEqual(ids(repaired.records),[id(1),id(2),trial.id])
 ok('Duplicate primary IDs fail safely, next clean sync recovers')
 for(const mode of ['unavailable','throwing']){
  globalThis.caches=mode==='unavailable'?undefined:{default:{async match(){throw Error('read')},async put(){throw Error('write')}}}
  await cold()
  const n=calls
  assert.deepEqual(await ask(start,'full'),repaired)
  await ask(index(repaired.version),'same')
  assert.equal(calls,n+1)
  ok('Cache '+mode+' still allows public listing and warm version check')
 }
 globalThis.caches={default:memory}
 now+=610000
 await cold()
 const quick='/catalog-quick-v43.json'
 await ask(quick,404,{headers:{authorization:''}})
 await ask(quick,404,{method:'HEAD'})
 funds=Array.from({length:65},(_,i)=>make(i+1))
 funds[0].contact=null
 const beforeQuick=writes
 const preview=await ask(quick,'front')
 assert.equal(preview.records.length,40)
 assert.equal(preview.records[0].id,id(2))
 assert.equal(preview.version,undefined)
 assert.equal(preview.total,undefined)
 assert.equal(writes,beforeQuick)
 ok('Private and malformed cards excluded, provisional front page never advances a published version')
 const confirmed=await ask(rest(preview.prefix),'tail')
 assert.equal(confirmed.total,65)
 assert.equal(confirmed.records.length,25)
 assert.equal(confirmed.prefix,preview.prefix)
 const hot=await ask(quick,'first')
 assert.deepEqual(hot.records,preview.records)
 assert.equal(hot.version,confirmed.version)
 ok('Fresh provisional first page matches full authoritative load and warm cache')
 now+=61000
 const preview2=await ask(quick,'front')
 funds[1]=make(2,3)
 const alternate=await ask(rest(preview2.prefix),'full')
 assert.equal(alternate.records[0].revision,3)
 assert.equal(alternate.records.length,65)
 ok('Edited first page invalidates the provisional prefix and restarts the full list')
 now+=61000
 fault='truncated'
 const w=writes
 await ask(quick,503)
 assert.equal(writes,w)
 ok('Truncated initial page is not returned or cached')
 fault=''
 funds=Array.from({length:135},(_,i)=>make(i+1))
 for(const [i,row] of funds.entries())if(i%2===0)row.contact=null
 const mixed=await ask(quick,'front')
 assert.deepEqual(ids(mixed.records),Array.from({length:40},(_,i)=>id(2*(i+1))))
 const mixedRest=await ask(rest(mixed.prefix),'tail')
 assert.equal(mixedRest.total,68)
 ok('Forty eligible cards even when every second record in the first 128 fails the contact check')
 now+=61000
 // Large enough for four full pages and two compact ones.
 funds=Array.from({length:1770},(_,i)=>make(i+1))
 primary=[trial]
 const trace=[]
 globalThis.fetch=async(input,opts)=>{
  const q=new URL(input).searchParams
  const kind=q.get('select').startsWith('id:')?(q.get('limit')==='1'?'count':'confirm'):'full'
  trace.push('start '+kind)
  await new Promise(done=>setTimeout(done,kind==='full'?20*(4-q.get('offset')/500):1))
  const answer=await mock(input,opts)
  trace.push('end '+kind)
  return answer
 }
 const [early,all]=await Promise.all([ask(quick,'front'),ask(whole,'full')])
 assert.deepEqual(all.records.slice(0,40),early.records)
 assert.deepEqual(ids(all.records),[...ids(funds),trial.id])
 // The quick page and the opening page are full reads too: five in total.
 assert.equal(trace.filter(x=>x==='start full').length,5)
 assert.ok(trace.indexOf('start confirm')>trace.lastIndexOf('end full'),trace.join())
 assert.deepEqual(await ask(whole,'full'),all)
 assert.deepEqual([...(await ask(start,'first')).records,...(await ask(rest(all.version),'rest')).records],all.records)
 ok('Whole list beside the first page: 1771 records in order, confirmed only after every page arrived')
 // An edit, a withdrawal or an addition during the reads must never be served.
 for(const change of [()=>{funds[1200]=make(1201,2)},()=>funds.splice(1200,1),()=>funds.push(make(1771)),
   ()=>{funds.splice(1200,1);funds.push(make(1772))}]){
  now+=61000
  const steady=funds.slice(),kept=writes
  let done=false
  globalThis.fetch=async(input,opts)=>{
   const q=new URL(input).searchParams
   if(!done&&q.get('select').startsWith('id:')&&q.get('limit')!=='1'){done=true;change()}
   return mock(input,opts)
  }
  await ask(whole,503)
  assert.ok(done)
  assert.equal(writes,kept)
  funds=steady
 }
 ok('Edit, withdrawal, addition and replacement during the reads are all refused')
 globalThis.fetch=mock
 console.log('PASS',count,'v043 network cases, synthetic data only')
}finally{
 Date.now=originalNow
 globalThis.fetch=originalFetch
 if(originalCache===undefined)delete globalThis.caches
 else globalThis.caches=originalCache
}
