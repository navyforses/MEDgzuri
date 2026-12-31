// Offline only. Provide the path to site.mjs and its synthetic fixture.json.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {runInNewContext} from 'node:vm'
const cwd=dirname(fileURLToPath(import.meta.url))
const read=path=>readFileSync(path,'utf8')
const server=read(resolve(process.argv[2]||cwd+'/site.mjs'))
const fixture=JSON.parse(read(resolve(process.argv[3]||cwd+'/fixture.json')))[0]
const project=read(cwd+'/project.js'),unpack=read(cwd+'/unpack.js')
const js=JSON.parse(server.split('"/catalog.js": [')[1].split('\n')[2])
if(process.argv[4]!=='--base'){
 assert(server.includes(project.trim()),'Worker projection source mismatch')
 assert(js.includes(unpack.trim()),'Client unpacker source mismatch')
}
const slice=(from,to)=>{
 const start=js.indexOf(from),end=js.indexOf(to,start+1)
 assert(start>=0&&end>start,'Missing code boundary '+from)
 return js.slice(start,end)
}
const fakeNow=Date.parse('2026-12-31T12:00:00Z')
const api=runInNewContext([
 project,unpack,
 "const t=(ka,en)=>ka",
 slice('const countries = {','function channel('),
 slice('function closed42(','function expense29('),
 slice('const legacy=new WeakSet()','function context27('),
 slice('const edits36=','const canon36='),
 ';({project43,unpack43,pinned43,edits36,verifiedCard,adapt,visibleNow,index33,closed42,cardRules,identity,accepting,classify27,request27,outside30,register33})'
].join('\n'),{URL,Date:class extends Date{static now(){return fakeNow}}})
assert.deepEqual([...api.pinned43].sort(),Object.keys(api.edits36).filter(x=>x.startsWith('MG-SYNC-')).sort())
const pack=raw=>api.unpack43(JSON.parse(JSON.stringify(api.project43(raw))))
const raw=structuredClone(fixture)
raw.original.country='US'
raw.sources['original.country']=raw.original_url
raw.contact.source='https://support.example/contact-info'
raw.sources['original.contact']=raw.contact.source
const extras={
 documents:['Required receipts and referral letter for referral.','საჭიროა ცნობა და ქვითრები.'],
 citizenship:['Nationality does not matter.','მოქალაქეობას მნიშვნელობა არ აქვს.'],
 outOfPocket:['A deductible applies.','საჭიროა თანაგადახდა.'],
 insuranceTerms:['Residents with insurance.','დაზღვეული მაცხოვრებლები.'],
 residence:['Applicants residing in Georgia.','საქართველოში მცხოვრები პირები.'],
 disease:['Pediatric illness.','ბავშვთა დაავადება.'],
 internationalTerms:['Applicants abroad.','საერთაშორისო მსურველები.'],
 amount:['USD 5,000','5 000 აშშ დოლარი'],
 type:['Medical travel','მგზავრობა']
}
for(const [key,[en,ka]] of Object.entries(extras)){
 raw.original[key]=raw.en[key]=en
 raw.ka[key]=ka
 raw.sources['original.'+key]=raw.original_url
}
raw.original.title='Titre original'
raw.sources['original.title']='https://support.example/fr/programme'
raw.access='international'
raw.sources.access=raw.original_url
raw.residents=['GE']
raw.sources.residents=raw.original_url
raw.validUntil='2027-01-15T00:00:00.000Z'
raw.search28={id:raw.id,revision:raw.revision,validUntil:raw.validUntil,treatment:['FR'],covered:['travel'],excluded:['lodging']}
const opened=structuredClone(raw)
opened.source_status='OPEN'
opened.original.apply='https://support.example/application'
opened.sources['original.apply']=opened.original_url
opened.rolling=false
opened.expires_at='2027-01-01T12:00:00.000Z'
opened.timezone='Europe/Paris'
opened.sources.timezone=opened.sources.expires_at=opened.original_url
const ended={...opened,expires_at:'2026-12-30T12:00:00.000Z'}
// A primary funding card stays after its deadline. A trial does not.
const nord=(over={})=>({id:'MG-NR-1',revision:1,source_id:'dir-qa',source_status:'OPEN',original_url:'https://support.example/list',
 published_at:'2026-12-29T09:00:00Z',last_checked_at:'2026-12-31T10:00:00Z',expires_at:null,
 original:{title:'Example — Copay',type:'Copay',criteria:'Check availability.',organization:'NORD · RareCare',country:'United States',apply:'https://support.example/form'},
 ka:{title:'საცდელი — თანაგადახდა',type:'თანაგადახდა',criteria:'გადაამოწმეთ პირობები.'},...over})
const late=api.adapt(nord({expires_at:'2026-12-31T11:59:59Z'})),early=api.adapt(nord({expires_at:'2026-12-31T12:00:01Z'})),open=api.adapt(nord())
for(const x of [late,early,open])assert(x&&api.visibleNow(x))
assert(api.closed42(late)&&!api.accepting(late)&&api.cardRules(late,late.ka)==='განაცხადების მიღება დასრულებულია')
assert(!api.closed42(early)&&api.accepting(early)&&!api.closed42(open)&&api.accepting(open))
assert.equal(api.adapt(nord({expires_at:'soon'})),null)
const study={...nord({id:'NCT00000001',source_id:'ctg',source_status:'RECRUITING'}),original:{...nord().original,type:'INTERVENTIONAL'}}
assert(api.visibleNow(api.adapt(study)))
assert.equal(api.adapt({...study,expires_at:'2026-12-31T11:59:59Z'}),null)
const org={...raw,cardType:'organization',program_id:null}
let cases=0
for(const x of [fixture,raw,opened,ended,org]){
 const before=JSON.stringify(x)
 const y=pack(x)
 assert.equal(JSON.stringify(x),before,'must not mutate public source')
 assert(y.preview43)
 assert.equal(api.adapt(y),y)
 assert(api.verifiedCard(x)&&api.visibleNow(y))
 assert.equal(api.identity(x),api.identity(y))
 assert.equal(api.accepting(x),api.accepting(y))
 assert.equal(api.closed42(x),api.closed42(y))
 assert.equal(api.cardRules(x,x.ka),api.cardRules(y,y.ka))
 assert.equal(JSON.stringify(api.unpack43(y)),JSON.stringify(y))
 for(const key of ['original','en','ka']){
  for(const field of ['step','documents','citizenship','outOfPocket','insuranceTerms'])assert(!Object.hasOwn(y[key],field))
  for(const field of ['title','amount','organization','coverage','criteria','residence','type','disease','country','internationalTerms'])assert.equal(x[key][field],y[key][field])
 }
 for(const [key,url] of Object.entries(y.sources))assert.equal(url,x.sources[key])
 const ix=api.index33(x),iy=api.index33(y)
 assert.deepEqual([...new Set(ix.all)].sort(),[...new Set(iy.all)].sort())
 for(const key of ['names','type','disease','child'])assert.deepEqual(ix[key],iy[key])
 api.register33([x])
 for(const query of ['','referral','ცნობა','ქვითრები','Nationality','deductible','დაზღვეული','travel','lodging','Georgia','Banyan Fund','ბავშვთა','მიღება']){
  for(const filters of [{},{age:9},{access:'international'},{residence:'Georgia'},{treatment:'France'},{type:'travel'},{disease:'pediatric'},{expires:'2027-01-02'}]){
   const req=api.request27(filters,query)
   assert.deepEqual(api.classify27(x,req),api.classify27(y,req))
   cases++
  }
 }
 for(const intake of ['open','contact','closed']){
  const model={scope:'all',values:{intake}}
  assert.equal(api.outside30(x,model),api.outside30(y,model))
 }
}
for(const x of [{id:'NCT0000'}, {...raw,schemaVersion:2}, ...[...api.pinned43].map(id=>({...raw,id}))])assert.equal(api.project43(x),x)
for(const field of ['aidScope','original.title','original.contact']){
 const y=api.project43(raw)
 delete y.sources[field]
 assert(!api.visibleNow(api.unpack43(y)))
}
const y=api.project43(raw)
y.sources.aidScope=[2]
assert.throws(()=>api.unpack43(y))
assert.throws(()=>api.unpack43({...api.project43(raw),contact:null}))
const bytes=x=>Buffer.byteLength(JSON.stringify(x))
assert(bytes(api.project43(raw))<bytes(raw))
console.log(JSON.stringify({ok:true,fixtures:5,classificationPairs:cases,syntheticFullBytes:bytes(raw),syntheticWireBytes:bytes(api.project43(raw))}))
