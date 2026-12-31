// Stage 07. Offline contract checks on the v039 Worker pair and the shipped catalogue logic.
// No credentials, real records, HTTP listeners or third-party packages are needed.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {dirname,resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {runInNewContext} from 'node:vm'

const here=dirname(fileURLToPath(import.meta.url))
const sitePath=process.argv[2]?resolve(process.argv[2]):resolve(here,'site.mjs')
const apiPath=process.argv[3]?resolve(process.argv[3]):resolve(here,'api.mjs')
const checkDigest=(path,expected)=>{
 const digest=createHash('sha256').update(readFileSync(path)).digest('hex')
 assert.equal(digest,expected,'Expected the reviewed site and v039 API. Check provenance before updating the test pin.')
 return digest
}
console.log('Node',process.versions.node,'offline, synthetic fixtures only')
console.log('SITE',checkDigest(sitePath,'3c7c5f6375bd7a196352c948ff9728ba8571aceb22b761cc7ba08c5bd565fb5e'))
console.log('API ',checkDigest(apiPath,'63961be65fe81bf7986c484523738f560e14539e16031b3636f591393bdddbc7'))

const origin='https://qa.example'
const env={SUPABASE_URL:'https://syntheticqa.supabase.co',SUPABASE_PUBLISHABLE_KEY:['sb', 'publishable', ''].join('_')}
const stamp=Date.parse('2026-12-31T12:00:00Z')
const iso=(minutes=0)=>new Date(stamp+minutes*60_000).toISOString()
const internal='QA_HIDDEN_NOTE'
const nativeNow=Date.now,nativeFetch=globalThis.fetch
let current=null,unexpected=0
function refuse(){
 unexpected++
 throw new Error('Unexpected mocked route or malformed request')
}
async function mock(input,params={}){
 if(!current)return refuse()
 const u=new URL(input), h=new Headers(params.headers)
 if(h.has('authorization'))return refuse()
 if(u.origin===env.SUPABASE_URL&&u.pathname==='/rest/v1/rpc/medgzuri_catalog'&&params.method==='POST'&&params.body==='{}'){
   current.primary++
   return current.fault==='baseline'?Response.json({}, {status:503}):Response.json(current.rows)
 }
 if(u.pathname!=='/rest/v1/medgzuri_verified_fund_catalog'||(params.method||'GET')!=='GET'||h.get('prefer')!=='count=exact'||params.redirect!=='manual'||params.cache!=='no-store')return refuse()
 const query=u.searchParams,offset=Number(query.get('offset')),limit=Number(query.get('limit'))
 const brief=query.get('select')?.startsWith('id:payload')
 if(query.get('order')!=='payload->>id.asc'||!Number.isInteger(offset)||offset<0||
  !(brief&&[1,1000].includes(limit)||query.get('select')==='payload,catalog28'&&limit===500))return refuse()
 current.pages++
 if(current.fault==='outage')throw Error('offline outage fixture')
 const total=current.more.length, page=current.more.slice(offset,offset+limit)
 const body=brief?page.map(({payload:r,catalog28})=>({
   id:r.id,revision:String(r.revision),checked:r.last_checked_at,valid:r.validUntil,catalog28
 })):page
 if(current.fault==='changed'&&brief&&current.pages===3)body[0].revision='7'
 const range=total?offset+'-'+(offset+page.length-1)+'/'+total:'*/0'
 return Response.json(body,{status:206,headers:{'content-range':current.fault==='range'?'*/0':range}})
}

const syntheticURL=i=>'https://support.example/program/'+i
const fields=['title','criteria','organization','coverage']
function supplement(n=1){
 const id='MG-SYNC-'+n.toString(16).padStart(32,'0')
 const url=syntheticURL(n)
 const en={title:'Practice grant',criteria:'For registered participants',organization:'Example',coverage:'Travel'}
 const ka={title:'საცდელი პროგრამა',criteria:'რეგისტრირებული მონაწილეებისთვის',organization:'მაგალითი',coverage:'მგზავრობა'}
 const names=['aidScope','cardType','source_status','original.contact',...fields.map(k=>'original.'+k)]
 return {id,schemaVersion:3,kind:'fund',cardType:'program',revision:1,source_id:'QA',program_id:'P'+n,route_id:'ROUTE',source_status:'CONTACT',
  verification_status:'Published',approvedRevision:1,verifiedRevision:1,languageRevision:{ka:1,en:1},
  original_url:url,original:{...en},ka,en,aidScope:'patient',health:'OK',last_checked_at:iso(-1),validUntil:iso(60),
  sources:Object.fromEntries(names.map(k=>[k,url])),contact:{kind:'form',value:url+'/contact',source:url}}
}
function baseline(overrides={}){
 return {id:'NCT00000000',revision:1,original_url:'https://trial.example/simulation',published_at:iso(-4),
   last_checked_at:iso(-2),source_updated_at:iso(-3),expires_at:null,source_status:'RECRUITING',source_id:'ctg',
   original:{title:'Synthetic study',type:'INTERVENTIONAL',country:'US',criteria:'Adults',organization:'Example'},
   ka:{title:'საცდელი კვლევა',type:'კვლევა',criteria:'სრულწლოვნებისთვის'},...overrides}
}
const pair=(r,catalog28=null)=>({payload:r,catalog28})
const proof=r=>({route:Object.fromEntries(['id','revision','source_id','program_id','route_id','original_url','last_checked_at'].map(k=>[k,r[k]]))})

// Evaluate only the pinned client predicates, never fixture strings or a fetched webpage.
function clientFilter(js){
 const part=(first,last)=>{
  const from=js.indexOf(first),to=js.indexOf(last,from+first.length)
  assert.ok(from>=0&&to>from,'Expected pinned client boundaries')
  return js.slice(from,to)
 }
 return runInNewContext(
   part('const countries = {','const isOrg=')+
   part('const legacy=new WeakSet()','const accepting=')+
   part('function clean(input){','// A refresh')+
   '\ninput=>clean(input.map(adapt))',
   {URL,Date:class extends Date{static now(){return stamp}}},
   {timeout:3000,contextCodeGeneration:{strings:false,wasm:false}})
}
let site,api,display,count=0,rawOnly=0,partial=0
const ids=a=>Array.from(a,r=>r.id)
async function test(name,{rows=[],more=[],fault='',added=0,raw=rows.length+added,visible=raw,check=()=>{},pages}){
 current={rows,more,fault,pages:0,primary:0}
 const binding={CATALOG:{fetch:req=>api.fetch(req,env)}}
 const response=await site.fetch(new Request(origin+'/mg-api/catalog'),binding)
 const h=response.headers
 assert.equal(response.status,fault==='baseline'?503:200,name)
 assert.equal(current.primary,1,name+' primary calls')
 assert.equal(unexpected,0,name+' unexpected request')
 assert.equal(h.get('cache-control'),'private, no-store',name)
 const body=await response.text()
 assert.equal(body.includes(internal),false,name+' public field boundary')
 if(fault){
  assert.equal(h.get('x-mg-catalog-sync'),null,name+' false success stamp')
  assert.equal(h.get('x-mg-catalog-source-count'),null,name+' false source count')
  partial++
 }else{
  assert.equal(h.get('x-mg-catalog-sync'),'ok; count='+added,name)
  assert.equal(h.get('x-mg-catalog-source-count'),String(more.length),name)
 }
 if(pages!=null)assert.equal(current.pages,pages,name+' supplemental page calls')
 if(fault==='baseline'){
  assert.equal(current.pages,0)
  assert.equal(Array.isArray(JSON.parse(body)),false)
 }else{
  const http=JSON.parse(body)
  assert.equal(http.length,raw,name+' raw count')
  if(!fault && raw>0){
    assert.deepEqual(http[0].catalogueManifest42,{format:'verified-v1',added,sourceCount:more.length,total:raw})
    delete http[0].catalogueManifest42
  }else if(http.length)assert.equal(http[0].catalogueManifest42,undefined)
  const view=display(http)
  assert.equal(view.length,visible,name+' visible count')
  assert.equal(new Set(ids(view)).size,visible,name+' visible duplicate')
  if(raw!==visible)rawOnly++
  check(http,view)
 }
 console.log('PASS',String(++count).padStart(2,'0'),name,
  fault==='baseline'?'HTTP=503':'wire='+raw+' visible='+visible,
  fault?'sync=not-success':'supplement='+added,'pages='+current.pages)
 current=null
}

async function run(){
 Date.now=()=>stamp
 globalThis.fetch=mock
 site=(await import(pathToFileURL(sitePath))).default
 api=(await import(pathToFileURL(apiPath))).default
 const bundle=await site.fetch(new Request(origin+'/catalog.js'),{})
 assert.equal(bundle.status,200)
 assert.equal(bundle.headers.get('x-medgzuri-site'),'v043')
 display=clientFilter(await bundle.text())

 const a=baseline(),b=supplement()
 for(const init of [{method:'POST'},{headers:{authorization:''}},{method:'HEAD'}]){
   const r=await site.fetch(new Request(origin+'/verified-funds-v3.json',init),{})
   assert.ok([403,404].includes(r.status))
   console.log('PASS',++count,'GET-only public feed',r.status)
 }
 for(const route of ['/verified-funds-v3.json','/mg-api/catalog?format=verified-v1'])
 for(const fault of ['','outage','range','changed']){
   current={rows:[a],more:[pair(b)],primary:0,pages:0,fault}
   const r=await site.fetch(new Request(origin+route),{CATALOG:{fetch:req=>api.fetch(req,env)}})
   const obj=await r.json()
   if(!fault){
    assert.equal(obj.format,'verified-v1')
    assert.equal(obj.added,1)
    assert.equal(obj.total,2)
    assert.equal(obj.sourceCount,1)
    assert.deepEqual(ids(obj.records),[a.id,b.id])
    assert.equal(r.headers.get('x-mg-catalog-sync'),'ok; count=1')
   }else{
    assert.ok(Array.isArray(obj))
    assert.deepEqual(ids(obj),[a.id])
    assert.equal(r.headers.get('x-mg-catalog-sync'),null)
   }
   console.log('PASS',++count,'verified-v1 transport',fault||'ok')
   current=null
 }
 await test('empty successful result',{pages:3})
 await test('legacy primary and v3 funding without an international claim',{rows:[a],more:[pair(b)],added:1,pages:3,
  check:(http,view)=>{
   assert.deepEqual(ids(view),[a.id,b.id])
   assert.equal(view[0].kind,'trial')
   assert.equal(view[0].en.title,a.original.title)
   assert.equal(http[1].source_status,'CONTACT')
   assert.equal(Object.hasOwn(http[1],'access'),false)
   assert.deepEqual(http[1].contact,b.contact)
  }})
 const unknown=baseline({id:'EXAMPLE-LEGACY',source_id:'QA',source_status:'OPEN',original:{...a.original,type:'Grant',apply:'https://support.example/form'}})
 await test('legacy funding without mapped contact',{rows:[unknown],visible:0})
 await test('legacy duplicate ID, both suppressed by UI',{rows:[a,structuredClone(a)],visible:0})
 await test('legacy expired at boundary',{rows:[baseline({expires_at:iso(0)})],visible:0})
 await test('legacy missing Georgian criteria',{rows:[baseline({ka:{title:'კვლევა'}})],visible:0})
 await test('legacy missing original English title',{rows:[baseline({original:{...a.original,title:''}})],visible:0})
 await test('new format rejected on legacy path',{rows:[b],raw:0})
 await test('unexpected nested field type rejected on legacy path',{rows:[baseline({ka:{...a.ka,criteria:{notes:internal}}})],raw:0})
 const withNoise=structuredClone(b)
 for(const x of [withNoise,withNoise.ka,withNoise.en,withNoise.original,withNoise.contact,withNoise.sources,withNoise.languageRevision])x.notes=internal
 withNoise.search28={notes:internal}
 await test('public field projection on both providers',{rows:[{...a,notes:internal,ka:{...a.ka,notes:internal},original:{...a.original,notes:internal}}],
   more:[pair(withNoise,{search28:{notes:internal}})],added:1,
   check:r=>assert.deepEqual(r,[a,b])})
 const local=supplement()
 local.access='local';local.residents=['US']
 for(const k of ['access','residents','original.internationalTerms','original.residence'])local.sources[k]=local.original_url
 for(const x of [local.en,local.original])Object.assign(x,{residence:'United States',internationalTerms:'US residents only'})
 Object.assign(local.ka,{residence:'აშშ',internationalTerms:'აშშ-ში მცხოვრებთათვის'})
 await test('residence restriction is retained, no automatic exclusion',{more:[pair(local)],added:1,
  check:r=>assert.deepEqual(r[0].residents,['US'])})
 const org=supplement()
 org.cardType='organization';delete org.program_id
 await test('organisation without a named programme, contact only',{more:[pair(org)],added:1})
 for(const [name,mutate] of [
   ['missing contact',r=>delete r.contact],
   ['contact source mismatch',r=>r.contact.source+='-other'],
   ['localised contact differs',r=>r.ka.contact='https://support.example/different'],
   ['invalid telephone syntax',r=>r.contact={...r.contact,kind:'tel',value:'123'}],
   ['missing evidence for original criteria',r=>delete r.sources['original.criteria']],
   ['missing English coverage',r=>delete r.en.coverage],
   ['missing Georgian title',r=>r.ka.title=' '],
   ['translation revision mismatch',r=>r.languageRevision.ka=2],
   ['expired validity',r=>r.validUntil=iso(0)],
   ['application deadline elapsed',r=>Object.assign(r,{rolling:false,expires_at:iso(-1),timezone:'UTC',sources:{...r.sources,timezone:r.original_url,expires_at:r.original_url}})],
   ['last check is in the future',r=>r.last_checked_at=iso(1)],
   ['unverified international flag',r=>r.access='international'],
   ['open without an application route',r=>r.source_status='OPEN'],
   ['not approved',r=>r.verification_status='Draft']
 ]){
  const child=supplement()
  mutate(child)
  await test('v3 '+name,{more:[pair(child)]})
 }
 const other=supplement(2)
 await test('primary and supplemental URL collide',{rows:[{...a,original_url:b.original_url}],more:[pair(b)]})
 await test('duplicate stable route',{more:[pair(b),pair({...other,program_id:b.program_id})],added:1,check:r=>assert.deepEqual(ids(r),[b.id])})
 const shared={...other,original_url:b.original_url}
 await test('shared URL without route proof',{more:[pair(b),pair(shared)],added:1})
 await test('shared URL with two independently attested routes',{more:[pair(b,proof(b)),pair(shared,proof(shared))],added:2})
 await test('supplement duplicate ID invalidates snapshot',{rows:[a],more:[pair(b),pair(b)],fault:'duplicate',pages:2})
 for(const fault of ['outage','range','changed','baseline']){
  await test(fault+' never receives a successful sync stamp',{rows:[a],more:[pair(b)],fault})
 }
 await test('500-row boundary, early count and confirmation',{rows:[a],more:Array.from({length:501},(_,i)=>pair(supplement(i+1))),added:501,pages:4})

 const expanded=true
 for(const [hours,accepted] of [[1,true],[27,true],[28,expanded],[720,expanded],[721,false]]){
   const item={...supplement(151),last_checked_at:iso(-2),validUntil:iso(hours*60-2)}
   await test('V3 validity '+hours+'h',{more:[pair(item)],added:Number(accepted)})
   assert.equal(display([item]).length,Number(accepted),'client validity '+hours+'h')
 }
 const detail=(n,since,until)=>({...supplement(n),last_checked_at:iso(-since*60),validUntil:iso((until-since)*60)})
 const expired=detail(9888,720,720)
 const blocked=detail(9889,32,720)
 blocked.languageRevision.en=0
 const missing=detail(9890,32,720)
 delete missing.contact
 const deadline=detail(9891,32,720)
 Object.assign(deadline,{rolling:false,expires_at:iso(-5),timezone:'UTC',sources:{...deadline.sources,timezone:deadline.original_url,expires_at:deadline.original_url}})
 const fail=[expired,blocked,missing,deadline]
 await test('expiry, invalid translations, missing contact and closed deadline',{more:fail.map(r=>pair(r))})
 assert.equal(display(fail).length,0)
 const large=Array.from({length:901},(_,i)=>pair(i<29?detail(i+1,1,27):detail(i+1,32,720)))
 await test('synthetic 901, 872 extended and 29 short',{more:large,added:expanded?901:29,pages:4})

 const retained=(n,since=5000)=>({...detail(n,since,27),retention:'verified'})
 const archived=retained(1122)
 const oldOrg={...retained(1123),cardType:'organization'}
 delete oldOrg.program_id
 const open=(n,when,ago)=>{const a=retained(n,ago)
   a.source_status='OPEN'
   a.original.apply=a.original_url+'/apply'
   a.sources['original.apply']=a.original_url
   if(when!=null)Object.assign(a,{expires_at:iso(when),timezone:'UTC',rolling:false,sources:{...a.sources,expires_at:a.original_url,timezone:a.original_url}})
   return a
 }
 const closed=open(1124,-5,2)
 const page=retained(1125)
 page.contact={kind:'page',source:page.original_url,value:page.original_url}
 const live=open(1126,10,48)
 const stale=open(1127,null,48)
 const endedContact={...closed,id:retained(1128).id,source_status:'CONTACT',original:{...closed.original}}
 delete endedContact.original.apply
 for (const [label,card] of Object.entries({archived,oldOrg,closed,page,live,stale,endedContact})){
  await test('retained '+label, {more:[pair(card)],added:1,check:r=>assert.equal(r[0].retention,'verified')})
 }
 for(const [label,fn] of [
  ['unmarked',v=>delete v.retention],
  ['mismatched marker',v=>v.retention='other'],
  ['unchecked',v=>delete v.last_checked_at],
  ['unfinished',v=>v.verification_status='Pending'],
  ['hidden',v=>v.visible=false],
  ['inconsistent dates',v=>v.validUntil=v.last_checked_at],
  ['record health',v=>v.health='error'],
  ['fake contact source',v=>v.contact.source+='/fake'],
  ['non-official URL',v=>v.contact.value='https://other.example/help'],
  ['empty contact path',v=>v.contact.value=v.contact.source=v.sources['original.contact']='https://aid.example/'],
  ['no deadline source',v=>Object.assign(v,{expires_at:iso(-2),timezone:'UTC',rolling:false})],
  ['invalid deadline',v=>Object.assign(v,{expires_at:'invalid',timezone:'UTC',rolling:false,sources:{...v.sources,timezone:v.original_url,expires_at:v.original_url}})],
  ['contact as application',v=>{v.source_status='OPEN';v.original.apply=v.contact.value;v.sources['original.apply']=v.original_url}],
  ['trial',v=>v.kind='trial']
 ]){
   const card=structuredClone(page);fn(card)
   await test('invalid retained '+label,{more:[pair(card)],fault:label==='unchecked'?'incomplete':''})
   assert.equal(display([card]).length,0,label)
 }
 const many=Array.from({length:1040},(_,i)=>pair(retained(i+1)))
 await test('large retained set with an early count, three pages and a confirmation',{more:many,added:1040,pages:6})
 const realistic=Array.from({length:911},(_,i)=>{
   const card=retained(i+1)
   card.ka.coverage='სატესტო დაფინანსება. '.repeat(30)
   card.en.coverage=card.original.coverage='Test coverage. '.repeat(45)
   return pair(card)
 })
 const bytes=Buffer.byteLength(JSON.stringify(realistic))
 assert.ok(bytes>3700000)
 console.log('Offline payload bytes',bytes)
 await test('911 full-size synthetic retained rows',{more:realistic,added:911,pages:4})
 const fixtures=[archived,oldOrg,closed,page,live,stale]
 const labels=['Banyan','Orchid','Maple','Lilac','Cypress','Amber']
 for(const [i,d] of fixtures.entries()){
   for(const k of ['en','ka','original']){
    const lang=k==='ka'
    d[k].title=labels[i]+(lang?' დახმარება':' assistance')
    d[k].organization=labels[i]+(lang?' ფონდი':' Fund')
    d[k].step=lang?'მიმართეთ ფონდს.':'Apply today.'
   }
   d.sources['original.step']=d.original_url
 }
 const {writeFileSync}=await import('node:fs')
 writeFileSync(resolve(here,'fixture.json'),JSON.stringify(fixtures))
 const v2={...b,schemaVersion:2,source_status:'OPEN'}
 delete v2.ka
 await test('incomplete v2 survives transport only',{more:[pair(v2)],added:1,visible:0})
 assert.equal(unexpected,0)
 console.log('PASS',count,'checks; raw/visible differences in',rawOnly,'synthetic cases;',partial,'expected non-success sync cases; unexpected requests',unexpected)
}
try{await run()}finally{Date.now=nativeNow;globalThis.fetch=nativeFetch}
