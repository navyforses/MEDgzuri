// Run the real Worker against a generated dataset. No external traffic or secret keys.
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
const path=process.argv[2], n=1075, origin='https://qa.test'
const stamp=Date.parse('2026-12-31T12:00:00Z')
let now=stamp
Date.now=()=>now
const iso=minutes=>new Date(stamp+minutes*60_000).toISOString()
const id=i=>'MG-SYNC-'+i.toString(16).padStart(32,'0')
function item(i){
 const url='https://support.example/program/'+i
 const en={title:'Practice grant '+i,organization:'Banyan Fund '+i,
  coverage:'Funding may cover transportation and accommodation during medical care. '.repeat(2),
  criteria:'Assistance is available to patients who must travel to a treatment center outside their city for long-term medical care. '.repeat(2),
  documents:'Proof of enrollment DocProbe'+i,step:'Contact the organisation for details.'}
 const ka={title:'საცდელი პროგრამა '+i,organization:'Banyan ფონდი '+i,
  coverage:'მკურნალობის მისაღებად მგზავრობისა და საცხოვრებლის ხარჯები დაფინანსდება. '.repeat(2),
  criteria:'დახმარება განკუთვნილია პაციენტებისთვის, რომლებსაც ხანგრძლივი მკურნალობისთვის სხვა ქალაქში მგზავრობა სჭირდებათ. '.repeat(2),
  documents:'ჩარიცხვის ცნობა ცნობა'+i,step:'დაუკავშირდით ფონდს.'}
 const special=i===n-3||i===n-2
 if(special){ka.internationalTerms='განაცხადები მიიღება უცხოეთიდანაც.';en.internationalTerms='International applications accepted.'}
 const fields=['aidScope','cardType','source_status','original.contact',...Object.keys(en).map(k=>'original.'+k)]
 if(special)fields.push('access')
 return {payload:{
   id:id(i),schemaVersion:3,kind:'fund',cardType:'program',revision:1,source_id:'QA'+i,
   program_id:'P'+i,route_id:'ROUTE',source_status:'CONTACT',
   verification_status:'Published',approvedRevision:1,verifiedRevision:1,languageRevision:{ka:1,en:1},
   original_url:url,original:{...en},ka,en,aidScope:'patient',health:'OK',last_checked_at:iso(-60),validUntil:iso(60),
   sources:Object.fromEntries(fields.map(k=>[k,url])),contact:{kind:'form',value:url+'/contact',source:url},
   retention:'verified',...(special?{access:'international'}:{})
 },catalog28:null}
}
const data=Array.from({length:n},(_,i)=>item(i))
let calls=0,unexpected=0,primary=0
function deny(){unexpected++;throw Error('Network disabled or unexpected mocked request')}
globalThis.fetch=async (input,params={})=>{
 const u=new URL(input), q=u.searchParams
 if(u.pathname!=='/rest/v1/medgzuri_verified_fund_catalog'||(params.method||'GET')!=='GET'||new Headers(params.headers).has('authorization'))return deny()
 const start=Number(q.get('offset')),size=Number(q.get('limit'))
 const brief=q.get('select')?.startsWith('id:payload')
 if(q.get('order')!=='payload->>id.asc'||!Number.isInteger(start)||start<0||
  !(brief&&[1,1000].includes(size)||q.get('select')==='payload,catalog28'&&[500,128].includes(size)))return deny()
 calls++
 const page=data.slice(start,start+size)
 const body=brief?page.map(({payload:r,catalog28})=>({id:r.id,revision:String(r.revision),checked:r.last_checked_at,valid:r.validUntil,catalog28})):page
 return Response.json(body,{status:206,headers:{'content-range':start+'-'+(start+page.length-1)+'/'+data.length}})
}
const env={CATALOG:{fetch:async req=>{
 if(new URL(req.url).pathname!=='/api/catalog'||req.method!=='GET'||req.headers.has('authorization'))return deny()
 primary++
 return Response.json([])
}}}
const cache=new Map()
const key=r=>typeof r==='string'?r:r.url
globalThis.caches={default:{
 match:async r=>cache.get(key(r))?.clone(),
 put:async (r,v)=>{cache.set(key(r),new Response(await v.arrayBuffer(),{status:v.status,headers:v.headers}))}
}}
const {default:worker}=await import(pathToFileURL(path))
const assets={}
async function load(url){
 const bg=[],start=performance.now()
 const res=await worker.fetch(new Request(origin+url),env,{waitUntil:p=>bg.push(p)})
 const body=await res.text()
 const ms=+(performance.now()-start).toFixed(1)
 await Promise.all(bg)
 assert.equal(res.status,200,url+' '+body.slice(0,100))
 assert.equal(unexpected,0)
 assets[url]={headers:Object.fromEntries(res.headers),body}
 return ms
}
for(const p of ['/','/catalog.css','/icon.svg'])await load(p)
// Earlier builds have no logo files.
for(const [,p] of assets['/'].body.matchAll(/<img[^>]* src="([^"]+)"/g))await load(p)
const version=assets['/'].headers['x-medgzuri-site']
assert.ok(['v042','v043'].includes(version),version)
const modern=version==='v043'
const feed=modern?'/catalog-quick-v43.json':'/verified-funds-v3.json'
await load(modern?'/catalog-v043b.js':'/catalog.js')
const coldMs=await load(feed)
const pagesCold=calls
assert.equal(pagesCold,modern?1:7)
assert.equal(primary,1)
const cold=assets[feed].body
let restBytes=0,rest=null
if(modern){
 assert.equal(JSON.parse(cold).mode,'front')
 // The client requests the whole list beside the first page.
 rest='/catalog-full-v43.json'
 await load(rest)
 assert.equal(JSON.parse(assets[rest].body).mode,'full')
 restBytes=Buffer.byteLength(assets[rest].body)
}
const beforeWarm=calls,warmMs=await load(feed)
if(modern){
 assert.equal(JSON.parse(assets[feed].body).mode,'first')
 assert.deepEqual(JSON.parse(assets[feed].body).records,JSON.parse(cold).records)
 assets[feed].body=cold
}
const pagesWarm=calls-beforeWarm
const pagesRest=calls-pagesCold-pagesWarm
if(modern)for(const i of [0,1,n-3,n-2,n-1])await load('/catalog-item-v43/'+id(i)+'.json')
const pagesDetails=calls-pagesCold-pagesWarm-pagesRest
const sync={}
if(modern){
 const initial={...JSON.parse(cold),version:JSON.parse(assets[rest].body).version}
 assert.equal(initial.mode,'front')
 assert.equal(initial.records.length,40)
 assert.equal(JSON.parse(assets[rest].body).records.length,n)
 assert.deepEqual(JSON.parse(assets[rest].body).records.slice(0,40),initial.records)
 const route='/catalog-index-v43/'+initial.version+'.json'
 await load(route)
 const same=JSON.parse(assets[route].body)
 assert.equal(same.mode,'same')
 assert.equal(same.version,initial.version)
 sync.route=route;sync.sameBytes=Buffer.byteLength(assets[route].body)
 const first=assets[route]
 now+=61_000
 const x=data[0].payload
 for(const locale of ['ka','en','original'])x[locale].title+=' UpdatedProbe'
 x.revision=x.approvedRevision=x.verifiedRevision=x.languageRevision.ka=x.languageRevision.en=2
 data.splice(1,1)
 await load(route)
 const delta=JSON.parse(assets[route].body)
 assert.equal(delta.mode,'delta')
 assert.notEqual(delta.version,initial.version)
 assert.equal(delta.base,initial.version)
 assert.deepEqual(delta.removed,[id(1)])
 assert.deepEqual(delta.records.map(r=>r.id),[id(0)])
 sync.deltaBytes=Buffer.byteLength(assets[route].body)
 assets['@delta']=assets[route];assets[route]=first
}
const meta={version,sha256:createHash('sha256').update(readFileSync(path)).digest('hex'),n,feed,coldMs,warmMs,
 pagesCold,pagesWarm,rest,restBytes,pagesRest,pagesDetails,sync,bytes:Buffer.byteLength(cold),gzipEstimate:gzipSync(cold).length}
process.stdout.write(JSON.stringify({assets,meta}))
