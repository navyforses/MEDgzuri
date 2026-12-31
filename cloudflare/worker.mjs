function safeSource(s) {
  if(typeof s!=='string'||!/^https:\/\/[a-z\d.-]+\.[a-z]{2,}(?:[/?#]|$)/i.test(s)||/[\s\\]/.test(s))return false
  try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!/(^|\.)(localhost|local|internal|invalid)$/.test(u.hostname)}catch{return false}
}
function validContact(c){
 return !!c && safeSource(c.source) && typeof c.value==='string' && (
  c.kind==='email' && /^[a-z0-9._+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(c.value) && !/%/.test(c.value) ||
  c.kind==='tel' && /^\+[1-9]\d{6,14}$/.test(c.value) ||
  c.kind==='form' && safeSource(c.value) && new URL(c.value).pathname.length>1)
}
// A public v3 funding record can carry an explicit, reviewed retention policy.
// Age and application deadlines are independent. This never approves a record.
function saved42(r){
 return r?.schemaVersion===3&&r.kind==='fund'&&r.retention==='verified'
}
function contact42(r){
 const c=r.contact
 return validContact(c)||(r.schemaVersion===3&&r.kind==='fund'&&c?.kind==='page'&&
  c.value===c.source&&safeSource(c.value)&&/^\/[^/]/.test(new URL(c.value).pathname))
}
function verifiedCard(r,now=Date.now()){
 try {
  const good=s=>typeof s==='string'&&s.trim().length>0&&!/^(?:unknown|n\/a|tbd|უცნობია|დასაზუსტებელია|[-?.–—]+)$/i.test(s.trim())
  const o=r.original, src=r.sources, org=r.cardType==='organization', rev=r.revision, check=Date.parse(r.last_checked_at), until=Date.parse(r.validUntil)
  if(!(r.schemaVersion===3&&r.kind==='fund'&&['organization','program'].includes(r.cardType)&&
   /^MG-SYNC-[a-f0-9]{32}$/.test(r.id)&&r.source_id!=='ctg'&&good(r.source_id)&&good(r.route_id)&&
   r.verification_status==='Published'&&r.health==='OK'&&r.aidScope==='patient'&&
   Number.isSafeInteger(rev)&&rev>0&&[r.approvedRevision,r.verifiedRevision,r.languageRevision?.ka,r.languageRevision?.en].every(v=>v===rev)&&
   check<=now&&until>check&&(saved42(r)||(until>now&&until-check<=720*3600000))&&
   r.visible!==false&&safeSource(r.original_url)&&
   contact42(r)&&src['original.contact']===r.contact.source&&['aidScope','cardType','source_status'].every(k=>safeSource(src[k]))))return false
  if(o.type==='INTERVENTIONAL'||['form','page'].includes(r.contact.kind)&&r.contact.value===o.apply||[o,r.ka,r.en].some(x=>x.contact!=null&&x.contact!==r.contact.value))return false
  if(org?(r.program_id!=null||r.source_status!=='CONTACT'||r.rolling!=null||r.expires_at!=null):!good(r.program_id))return false
  if(r.source_status==='OPEN'){
   if(!safeSource(o.apply)||!safeSource(src['original.apply']))return false
  }else if(r.source_status!=='CONTACT'||o.apply!=null)return false
  if(r.expires_at!=null){
   if(!(Number.isFinite(Date.parse(r.expires_at))&&(saved42(r)||Date.parse(r.expires_at)>now)&&r.rolling===false&&safeSource(src.expires_at)&&safeSource(src.timezone)&&good(r.timezone)))return false
   new Intl.DateTimeFormat('en',{timeZone:r.timezone})
  }else if(r.rolling!=null&&!(r.rolling===true&&r.source_status==='OPEN'&&safeSource(src.rolling)))return false
  if(r.access!=null&&(!['international','local'].includes(r.access)||!safeSource(src.access)||!good(o.internationalTerms)))return false
  if(r.residents!=null&&!(safeSource(src.residents)&&good(o.residence)&&Array.isArray(r.residents)&&r.residents.length&&r.residents.every(c=>/^[A-Z]{2}$/.test(c))))return false
  if(o.country!=null&&(!/^[A-Z]{2}$/.test(o.country)||!safeSource(src['original.country'])))return false
  if(o.age!=null||r.insurance!=null)return false
  for(const key of ['title','organization','coverage','criteria','amount','internationalTerms','residence','step','documents','disease','type','outOfPocket','insuranceTerms','citizenship']){
   if(['title','organization','coverage','criteria'].includes(key)||[o,r.ka,r.en].some(x=>x[key]!=null)){
    if(![o,r.ka,r.en].every(x=>good(x[key]))||!safeSource(src['original.'+key]))return false
   }
  }
  return true
 } catch {return false}
}

const files=new Map(['/','/dashboard','/catalog.css','/med.css','/catalog.js','/dashboard.js','/icon.svg','/logo.svg','/logo-small.svg','/logo-light.svg'].map(path=>[path,path==='/'?'/index.html':path==='/dashboard'?'/dashboard.html':path]))
files.set('/privacy','/privacy.html')
files.set('/privacy-en','/privacy-en.html')
files.set('/privacy.css','/privacy.css')
files.set('/catalog-v043.js','/catalog.js')
files.set('/catalog-v043b.js','/catalog.js')
const gone=()=>new Response('Not found',{status:404,headers:{'cache-control':'no-store'}})
// Shared transport boundary. No patient information, automatic geolocation or state matching.
function metadata28(card, s, now = Date.now()) {
  const shape=(obj,fields)=>obj && typeof obj==='object' && !Array.isArray(obj) && Object.keys(obj).every(k=>fields.includes(k))
  if (card?.schemaVersion!==3 || card.kind!=='fund' || !shape(s,['id','revision','validUntil','residents','treatment','covered','excluded','age']) ||
      s.id!==card.id || s.revision!==card.revision || !Number.isSafeInteger(s.revision) || s.revision<1) return null
  const ends=Date.parse(s.validUntil)
  if (!(ends>now && ends<=Date.parse(card.validUntil)) || new Date(ends).toISOString()!==s.validUntil) return null
  const validCountries=new Set('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.trim().split(' '))
  const costs=new Set(['rehab','equipment','travel','lodging','medicine'])
  if (Object.keys(s).length<=3) return null
  for(const key of ['residents','treatment','covered','excluded']){
    if(!Object.hasOwn(s,key)) continue
    const list=s[key], allowed=['residents','treatment'].includes(key)?validCountries:costs
    if(!Array.isArray(list)||!list.length||list.length>allowed.size||new Set(list).size!==list.length||
       list.some(value=>!allowed.has(value))) return null
  }
  if(s.residents && card.residents!=null &&
     (!Array.isArray(card.residents)||card.residents.length!==s.residents.length||s.residents.some(x=>!card.residents.includes(x))))return null
  if(s.covered?.some(x=>s.excluded?.includes(x)))return null
  if(Object.hasOwn(s,'age')){
    const a=s.age
    if(!shape(a,['minMonths','maxMonthsExclusive','conditionalFromMonths'])||
      Object.values(a).some(x=>!Number.isInteger(x))||!Number.isInteger(a.minMonths)||
      a.minMonths<0||a.minMonths>1811)return null
    const end=a.maxMonthsExclusive??1812
    if(end<=a.minMonths||end>1812||a.conditionalFromMonths<a.minMonths||a.conditionalFromMonths>=end)return null
  }
  return s
}

function routeProof29(r,marker) {
 if(r?.schemaVersion!==3||r.cardType!=='program'||!marker||typeof marker!=='object')return false
 const keys=['id','revision','source_id','program_id','route_id','original_url','last_checked_at']
 return Object.keys(marker).length===keys.length&&keys.every(k=>marker[k]===r[k])&&
   [r.source_id,r.program_id,r.route_id].every(k=>typeof k==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/.test(k))
}
// Public view of the supplemental provider. Validate the complete source first.
// search28 is copied only from metadata28's independent validation step.
function supplemental38(card){
 const take=(x,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(x,k)&&
   (x[k]===null||['boolean','number','string'].includes(typeof x[k]))).map(k=>[k,x[k]]));
 const obj=take(card,['access','aidScope','approvedRevision','cardType','health','id','kind','last_checked_at',
   'original_url','program_id','revision','rolling','route_id','schemaVersion','source_id','source_status',
   'validUntil','verification_status','verifiedRevision','expires_at','timezone','source_updated_at','published_at']);
 const text=['amount','apply','country','coverage','criteria','disease','documents','insuranceTerms','internationalTerms',
   'organization','outOfPocket','residence','step','title','type','citizenship','contact'];
 const fields={original:text,ka:text,en:text,languageRevision:['ka','en'],contact:['kind','source','value'],
  sources:['access','aidScope','cardType','residents','rolling','source_status','expires_at','timezone',...text.map(x=>'original.'+x)]};
 for(const [k,keys] of Object.entries(fields)){
  if(card[k]&&typeof card[k]==='object')obj[k]=take(card[k],keys);
  else if(card[k]===null)obj[k]=null;
 }
 if(saved42(card))obj.retention='verified';
 if(Array.isArray(card.residents)&&card.residents.every(x=>typeof x==='string'&&/^[A-Z]{2}$/.test(x)))obj.residents=card.residents;
 if(card.search28)obj.search28=card.search28;
 return obj;
}

function combine29(original,pages){
 const ids=new Set(original.map(x=>x?.id)),urls=new Set(original.map(x=>x?.original_url).filter(Boolean))
 const key=x=>JSON.stringify([x.source_id,x.program_id??null,x.route_id])
 const keys=new Set(original.filter(x=>x?.source_id&&x.route_id).map(key))
 const buckets=new Map(),output=[]
 for(const row of pages){
   const item=row?.payload
   if(item?.kind!=='fund'||item.verification_status!=='Published'||item.health!=='OK'||!/^MG-SYNC-[a-f0-9]{32}$/.test(item.id)||(!saved42(item)&&!(Date.parse(item.validUntil)>Date.now()))||
     (item.schemaVersion===3?!verifiedCard(item):item.schemaVersion!==2||item.source_status!=='OPEN'||!validContact(item.contact))||
     ids.has(item.id)||urls.has(item.original_url)) continue
   const {search28:embedded,routeIdentityV1:internal,catalog28:unused,...r}=item
   const stable=key(r)
   if(r.schemaVersion===3&&keys.has(stable))continue
   const extra=metadata28(r,row.catalog28?.search28),proof=routeProof29(r,row.catalog28?.route)
   const prev=buckets.get(r.original_url)
   // Keep v027's first eligible card unless independently reviewed routes share the same source.
   if(prev&&!(proof&&prev.proof&&prev.source===r.source_id))continue
   if(!prev)buckets.set(r.original_url,{source:r.source_id,proof})
   ids.add(r.id)
   if(r.schemaVersion===3)keys.add(stable)
   output.push(supplemental38(extra?{...r,search28:extra}:r))
 }
 return output
}

// Confirm a stable public slice before returning a successful sync stamp.
// Everything here is local to this one request. A failed page never replaces
// a verified list with a partial one on an open page.
async function read34(prefix43=false) {
 const started=Date.now(), budget=9000, cap=10000
 const brief='id:payload->>id,revision:payload->>revision,checked:payload->>last_checked_at,valid:payload->>validUntil,catalog28'
 const full='payload,catalog28'
 const ensure=ok=>{if(!ok)throw Error('Incomplete public catalogue')}
 let count=null
 async function page(select,start,limit){
   const endpoint=new URL('https://cuqzwtzeenynqpitknzz.supabase.co/rest/v1/medgzuri_verified_fund_catalog')
   for(const [key,val] of Object.entries({select,order:'payload->>id.asc',limit,offset:start}))
     endpoint.searchParams.set(key,String(val))
   const remaining=budget-(Date.now()-started)
   ensure(remaining>0)
   const response=await fetch(endpoint,{headers:{apikey:'__HANDOFF_SUPABASE_PUBLISHABLE_KEY__',Prefer:'count=exact'},
     signal:AbortSignal.timeout(remaining),cache:'no-store',redirect:'manual'})
   ensure(response.status===200||response.status===206)
   const range=response.headers.get('content-range')
   const n=range==='*/0'?0:Number(/^(?:0|[1-9]\d*)-(?:0|[1-9]\d*)\/(0|[1-9]\d*)$/.exec(range||'')?.[1])
   ensure(Number.isSafeInteger(n)&&n>=0&&n<=cap)
   if(count===null)count=n
   ensure(n===count&&(start<n||start===0))
   const expected=Math.min(limit,n-start)
   ensure(range===(n===0?'*/0':start+'-'+(start+expected-1)+'/'+n))
   const rows=await response.json()
   ensure(Array.isArray(rows)&&rows.length===expected)
   return rows
 }
 // Check ID, revision, review/expiry timestamps and any routing/search facts.
 // This detects relevant changes but cannot guarantee a database transaction.
 function signature(r,isFull){
   const p=isFull?r.payload:r
   const revision=String(p.revision),checked=isFull?p.last_checked_at:p.checked,
         valid=isFull?p.validUntil:p.valid
   ensure(/^MG-SYNC-[a-f0-9]{32}$/.test(p.id)&&/^[1-9]\d*$/.test(revision))
   ensure(typeof checked==='string'&&typeof valid==='string')
   return [p.id,revision,checked,valid,JSON.stringify(r.catalog28??null)]
 }
 if(prefix43){
  // A single, fresh page only. It never advances the current catalogue version.
  const part=await page(full,0,128)
  let previous=''
  for(const row of part){
   const tuple=signature(row,true)
   ensure(tuple[0]>previous)
   previous=tuple[0]
  }
  return part
 }
 // Read every full page, then read the compact view of the whole list again and
 // compare. The second read starts only after the last full page has arrived, so
 // a match confirms the ID, revision and dates of every row at that later moment.
 // An earlier compact read would add a round trip without confirming anything more.
 async function pages(fields,size,known=[]){
   const starts=[],parts=[...known]
   // An empty catalogue is confirmed too.
   for(let i=known.length*size;i===0||i<count;i+=size)starts.push(i)
   // The Worker may hold six connections. Leave room for the primary catalogue.
   const lane=async()=>{
    while(starts.length){
     const start=starts.shift()
     parts[start/size]=await page(fields,start,size)
    }
   }
   await Promise.all([lane(),lane(),lane(),lane()])
   const rows=(await Promise.all(parts)).flat()
   ensure(rows.length===count)
   return rows
 }
 // The one-row read returns the exact count early, so the other pages need not
 // wait for the first large one.
 const opening=page(full,0,500)
 opening.catch(()=>{})
 await page(brief,0,1)
 const result=await pages(full,500,[opening])
 const seen=result.map(r=>signature(r,true))
 ensure(seen.every((tuple,i)=>!i||tuple[0]>seen[i-1][0]))
 const confirm=await pages(brief,1000)
 ensure(confirm.every((r,i)=>signature(r,false).every((v,k)=>v===seen[i][k])))
 ensure(Date.now()-started<=budget)
 return result
}
function partial34(baseline){
 const h=new Headers(baseline.headers)
 h.delete('x-mg-catalog-sync')
 h.delete('x-mg-catalog-source-count')
 h.set('cache-control','no-store')
 return new Response(baseline.body,{status:baseline.status,headers:h})
}

const metadata39={"ka":{"fund":["მკურნალობის დაფინანსება","მოძებნეთ მკურნალობისა და რეაბილიტაციის დაფინანსება. შეადარეთ, ვის ეხმარებიან ფონდები, რა ხარჯებს ფარავენ და როგორ დაუკავშირდეთ მათ."],"trial":["კლინიკური კვლევები","მოძებნეთ კლინიკური კვლევები. გაეცანით მონაწილეობის პირობებს და გადაამოწმეთ, იღებს თუ არა შერჩეული ცენტრი ახალ მონაწილეებს."]},"en":{"fund":["Funding for treatment and rehabilitation","Find funding for treatment and rehabilitation. Compare who qualifies, which costs each organisation covers and how to get in touch."],"trial":["Clinical trials","Find clinical trials, review eligibility criteria and check with each study centre whether it is accepting new participants."]}}

function catalogueHTML39(body,params){
 const language=params.get('lang')==='en'?'en':'ka'
 const section=params.get('kind')==='trial'?'trial':'fund'
 if(!params.has('kind')&&!params.has('id')){
  // The front page. The class and title match what catalog.js sets after loading.
  body=body.replace('<body class="a b">','<body class="a b home">')
    .replace('<title>მკურნალობის დაფინანსება · MedGzuri</title>',language==='en'?'<title>MedGzuri · Funding for treatment and clinical trials</title>':'<title>მედგზური · მკურნალობის დაფინანსება და კლინიკური კვლევები</title>')
 }
 if(language==='ka'&&section==='fund')return body
 const [title,summary]=metadata39[language][section]
 return body.replace('<html lang="ka">','<html lang="'+language+'">')
   .replace("<title>მკურნალობის დაფინანსება · MedGzuri</title>",()=>'<title>'+title+' · MedGzuri</title>')
   .replace("<meta name=\"description\" content=\"მოძებნეთ მკურნალობისა და რეაბილიტაციის დაფინანსება. შეადარეთ, ვის ეხმარებიან ფონდები, რა ხარჯებს ფარავენ და როგორ დაუკავშირდეთ მათ.\">",()=>'<meta name="description" content="'+summary+'">')
}
// Only called on public records that have passed route38 and supplemental38.
// Keep the full payload for cards whose editorial checks pin its exact digest.
const pinned43=new Set([
 'MG-SYNC-f7ef814ccbf81bf200269de5bd3c6bd4','MG-SYNC-089b5682edbce285fc6df2822122c36c',
 'MG-SYNC-afbeff829c6332bdddfb57ce3a141926','MG-SYNC-dd2312fde26ce2033ff7a85b808f8f4b',
 'MG-SYNC-fad47dacd6ad7e14ffd4c079bf91ba42'
])
const detailFields43=['documents','step','outOfPocket','insuranceTerms','citizenship']
function project43(r){
 if(r?.schemaVersion!==3||r.kind!=='fund'||!/^MG-SYNC-[a-f0-9]{32}$/.test(r.id)||pinned43.has(r.id))return r
 const original={...r.original},sources={...r.sources}
 const preview={...r,original,sources,preview43:true}
 for(const key of detailFields43){
  delete original[key]
  delete sources['original.'+key]
 }
 // index33 tests membership of words, never their order. Keep the vocabulary
 // for both languages, without sending the instructions as displayable prose.
 for(const locale of ['ka','en']){
  const fields={...r[locale]},text=[]
  for(const key of detailFields43){
   if(fields[key]!=null)text.push(fields[key])
   delete fields[key]
  }
  if(text.length){
   const words=text.join(' ').normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)
   if(words)fields.words43=[...new Set(words)].sort().join(' ')
  }
  preview[locale]=fields
 }
 // References replace only strings that are actually present and equal.
 // supplemental38 never emits an array in these two maps.
 for(const key in original)if(typeof original[key]==='string'&&original[key]===r.en[key])original[key]=[]
 for(const key in sources){
  if(sources[key]===r.original_url)sources[key]=[0]
  else if(sources[key]===r.contact.source)sources[key]=[1]
 }
 return preview
}


// Public v043 catalogue, independent of dashboard and auth requests.
// The in-process slot holds plain public data only. Never share an I/O promise.
const age43=50000, pageSize43=40
let recent43
const hot43=h=>h&&h.at<=Date.now()&&Date.now()-h.at<age43
const storage43=(env,url)=>({
 cache:globalThis.caches?.default,
 key:k=>new Request(new URL('/__internal_mg43c/'+k,url.origin))
})
async function read43(store,name){
 try{
  const hit=await store.cache?.match(store.key(name))
  if(hit?.ok)return await hit.json()
 }catch{}
 return null
}
async function remember43(store,head,serialized){
 if(!store.cache)return
 const save=(name,body,seconds)=>store.cache.put(store.key(name),new Response(body,{headers:{
  'Content-Type':'application/json','Cache-Control':'public, max-age='+seconds}}))
 // Commit the pointer only after the backing public snapshot. A failure is a cache miss.
 try{
  await save(head.version,serialized,300)
  if(hot43(head))await save('head',JSON.stringify(head),Math.max(1,Math.floor((age43+head.at-Date.now())/1000)))
 }catch{}
}
// Public copy of the primary funding cards, from saved-funds.json. The primary database
// drops a card after its deadline or 72 hours without a check. The copy keeps it on the
// site. A live card always wins. To take a card down for good, delete it from the file too.
const savedFunds=[]
// Three NORD cards carry an assumed end date that the official page does not state.
const assumedEnd={'MG-NR-131':1,'MG-NR-132':1,'MG-NR-193':1}
function withSaved(primary){
 const live=new Set(primary.map(r=>r?.id))
 return primary.map(r=>assumedEnd[r?.id]&&Date.parse(r.expires_at)===Date.UTC(2027,0,1)?{...r,expires_at:null}:r)
  .concat(savedFunds.filter(r=>!live.has(r.id)))
}
function primary43(url,env){
 return env.CATALOG.fetch(new Request(new URL('/api/catalog',url.origin),{redirect:'manual'})).then(async response=>{
   if(!response.ok)throw Error('Missing primary')
   const a=await response.json()
   if(!Array.isArray(a))throw Error('Missing primary records')
   return withSaved(a)
  })
}
async function prefixKey43(first){
 const sum=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('prefix43:'+JSON.stringify(first)))
 return Array.from(new Uint8Array(sum),n=>n.toString(16).padStart(2,'0')).join('')
}
async function assemble43(url,env,store,ctx){
 // Same public upstream, pagination and admission rules as the verified-v1 route.
 const [base,pages]=await Promise.all([
  primary43(url,env),read34()
 ])
 const extras=combine29(base,pages)
 const records=[...extras.filter(x=>x.schemaVersion===3),...base,...extras.filter(x=>x.schemaVersion!==3)]
 const ids=new Set(records.map(x=>x.id))
 if(records.some(x=>typeof x.id!=='string'||!x.id)||ids.size!==records.length||
    records.filter(x=>/^MG-SYNC-/.test(x.id)).length!==extras.length)throw Error('Ambiguous catalogue')
 const serialized=JSON.stringify(records)
 const sum=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized))
 const version=Array.from(new Uint8Array(sum),n=>n.toString(16).padStart(2,'0')).join('')
 const first=records.length>pageSize43&&records.slice(0,pageSize43).every(x=>x.schemaVersion===3&&/^MG-SYNC-/.test(x.id))?
   records.slice(0,pageSize43).map(project43):null
 const head={at:Date.now(),version,total:records.length,added:extras.length,sourceCount:pages.length,first}
 recent43={origin:url.origin,head,records}
 const save=remember43(store,head,serialized)
 if(ctx?.waitUntil)ctx.waitUntil(save)
 else await save
 return recent43
}
async function snapshot43(url,env,store,ctx,light){
 if(recent43?.origin===url.origin&&hot43(recent43.head))return recent43
 const head=await read43(store,'head')
 if(hot43(head)){
  if(light(head))return {head}
  const records=await read43(store,head.version)
  if(Array.isArray(records)&&records.length===head.total){
   recent43={origin:url.origin,head,records}
   return recent43
  }
 }
 return await assemble43(url,env,store,ctx)
}
async function public43(request,env,ctx){
 const url=new URL(request.url),path=url.pathname
 if(request.method!=='GET'||request.headers.has('authorization'))return gone()
 const item=/^\/catalog-item-v43\/(MG-SYNC-[a-f0-9]{32})\.json$/.exec(path)
 const prior=/^\/catalog-(index|rest)-v43\/([a-f0-9]{64})\.json$/.exec(path)
 const quick=path==='/catalog-quick-v43.json'
 const start=quick||path==='/catalog-index-v43.json'
 // Requested together with the quick page, so it cannot depend on that answer.
 const whole=path==='/catalog-full-v43.json'
 if(!item&&!start&&!whole&&!prior)return gone()
 const store=storage43(env,url)
 if(quick){
  const fresh=recent43?.origin===url.origin&&hot43(recent43.head)?recent43.head:await read43(store,'head')
  if(!hot43(fresh)){
   // The first page always comes from a current primary and a current public
   // page. This response has no catalogue count or authoritative version.
   const [base,part]=await Promise.all([primary43(url,env),read34(true)])
   if(new Set(base.map(r=>r.id)).size!==base.length||base.some(r=>!r.id||/^MG-SYNC-/.test(r.id)))throw Error('Ambiguous primary')
   const first=combine29(base,part).filter(r=>r.schemaVersion===3).slice(0,pageSize43).map(project43)
   if(first.length===pageSize43)return Response.json({format:'mg-v43',mode:'front',prefix:await prefixKey43(first),records:first})
  }
 }
 const {head,records}=await snapshot43(url,env,store,ctx,h=>start&&h.first||prior?.[1]==='index'&&h.version===prior[2])
 const {version,total,added,sourceCount}=head
 const send=(mode,data)=>Response.json({format:'mg-v43',version,total,added,sourceCount,mode,...data})
 if(item){
  const row=records.find(r=>r.id===item[1])
  if(!row||!verifiedCard(row))return gone()
  return send('item',{row})
 }
 if(start&&head.first)return send('first',{records:head.first})
 if(prior?.[1]==='rest'&&head.first&&version===prior[2])
  return send('rest',{records:records.slice(pageSize43).map(project43)})
 if(prior?.[1]==='rest'&&head.first&&await prefixKey43(head.first)===prior[2])
  return send('tail',{prefix:prior[2],records:records.slice(pageSize43).map(project43)})
 if(prior?.[1]==='index'){
  const base=prior[2]
  if(version===base)return send('same',{base})
  // Old snapshots are comparison inputs only. Never serve an old detail.
  const before=await read43(store,base)
  if(Array.isArray(before)){
   const byId=new Map(before.map(r=>[r.id,r])),live=new Set(records.map(r=>r.id))
   const removed=before.filter(r=>!live.has(r.id)).map(r=>r.id)
   const changed=records.filter(r=>JSON.stringify(r)!==JSON.stringify(byId.get(r.id)))
   const implicit=before.filter(r=>live.has(r.id)).concat(changed.filter(r=>!byId.has(r.id)))
   const order=implicit.length===records.length&&records.every((r,i)=>r.id===implicit[i].id)?null:records.map(r=>r.id)
   return send('delta',{base,records:changed.map(project43),removed,order})
  }
 }
 return send('full',{records:records.map(project43)})
}

async function route38(request,env,ctx){
 const url=new URL(request.url)
 if(/^\/catalog-(?:quick|full|index|rest|item)-v43[./]/.test(url.pathname))return public43(request,env,ctx)
 const verifiedFeed42=url.pathname==='/verified-funds-v3.json'
 if(verifiedFeed42&&(request.method!=='GET'||request.headers.has('authorization')))return gone()
 const path=verifiedFeed42?'/mg-api/catalog':url.pathname
 if(path==='/mg-api/auth'||path==='/mg-api/catalog'){
    if(request.method!=='GET'&&request.method!=='POST')return gone()
    const envelope42=verifiedFeed42||path==='/mg-api/catalog'&&request.method==='GET'&&url.searchParams.get('format')==='verified-v1'
    url.pathname=path==='/mg-api/auth'?'/api/auth':'/api/catalog'
    url.search=''
    const headers=new Headers()
    for(const name of ['origin','content-type','authorization','content-length']){
        const value=request.headers.get(name)
        if(value)headers.set(name,value)
    }
    try {
      const baseline=await env.CATALOG.fetch(new Request(url,{method:request.method,headers,body:request.body,duplex:'half',redirect:'manual'}));
      if(path!=='/mg-api/catalog'||request.method!=='GET'||headers.has('authorization')||!baseline.ok)return baseline;
      try {
        const live=await baseline.clone().json();
        if(!Array.isArray(live))return partial34(baseline);
        const original=withSaved(live)
        const pages=await read34()
        const added=combine29(original,pages);
        if(envelope42){
          const h=new Headers(baseline.headers)
          for(const k of ['content-length','content-encoding','etag'])h.delete(k)
          h.set('x-mg-catalog-source-count',String(pages.length))
          h.set('x-mg-catalog-sync','ok; count='+added.length)
          return Response.json({format:'verified-v1',added:added.length,sourceCount:pages.length,
            total:original.length+added.length,records:[...original,...added]},{status:baseline.status,headers:h})
        }
        const records=[...original,...added]
        const h=new Headers(baseline.headers)
        for(const k of ['content-length','content-encoding','etag'])h.delete(k)
        h.set('x-mg-catalog-source-count',String(pages.length))
        h.set('x-mg-catalog-sync','ok; count='+added.length)
        if(records.length)records[0]={...records[0],catalogueManifest42:{
          format:'verified-v1',added:added.length,sourceCount:pages.length,total:records.length}}
        return Response.json(records,{status:baseline.status,headers:h})
      }catch{return partial34(baseline);}
    }
    catch{return Response.json({error:'დროებით მიუწვდომელია'},{status:503,headers:{'cache-control':'no-store'}})}
 }
 if(!['GET','HEAD'].includes(request.method))return gone()
 if(['/dashboard/','/dashboard.html'].includes(path))return Response.redirect('https://medgzuri.com/dashboard',302)
 if(['/index.html','/grantkit','/grantkit/grants','/login','/crm','/product','/admin','/qa','/intake'].includes(path))return Response.redirect('https://medgzuri.com/',302)
 if(!files.has(path))return gone()
 const params39=path==='/'?url.searchParams:null
 url.pathname=files.get(path)
 const [mime,template39]=bundled[url.pathname]
 const body=params39?catalogueHTML39(template39,params39):template39
 url.search=''
 const asset=new Response(request.method==='HEAD'?null:body,{headers:{'content-type':mime}})
 asset.headers.set('X-MedGzuri-Site','v043')
 return asset
}
// Apply the same delivery policy to HTML, assets, redirects, failures and the gateway.
function protectedResponse(request,response){
 const url=new URL(request.url),h=new Headers(response.headers);
 h.set('x-content-type-options','nosniff');
 h.set('cache-control',url.pathname.startsWith('/mg-api/')?'private, no-store':'no-store');
 if(url.pathname==='/catalog-v043b.js'&&response.status===200)h.set('cache-control','public, max-age=300');
 if(/^\/(?:logo[\w-]*|icon)\.svg$/.test(url.pathname)&&response.status===200)h.set('cache-control','public, max-age=86400');
 h.set('referrer-policy','no-referrer');
 h.set('content-security-policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
 h.set('x-frame-options','DENY');
 h.set('permissions-policy','camera=(), microphone=(), geolocation=(), payment=(), usb=()');
 h.set('cross-origin-opener-policy','same-origin');
 h.set('cross-origin-resource-policy','same-origin');
 if(url.protocol==='https:')h.set('strict-transport-security','max-age=31536000');
 if(url.pathname.startsWith('/mg-api/')||url.pathname==='/verified-funds-v3.json'){
   h.set('cache-control','private, no-store')
   for(const name of ['set-cookie','access-control-allow-origin','access-control-allow-credentials','server-timing'])h.delete(name);
 }
 return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers:h});
}
export default {async fetch(request,env,ctx){
 let response;
 try {
   if(request.method==='POST' && request.headers.get('origin')!==new URL(request.url).origin)
      response=Response.json({error:'წვდომა აკრძალულია'},{status:403});
   else response=await route38(request,env,ctx);
 }catch{response=Response.json({error:'დროებით მიუწვდომელია'},{status:503})}
 return protectedResponse(request,response);
}}
