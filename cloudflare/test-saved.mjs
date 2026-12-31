// The saved funding cards fill in for cards that the primary database drops. Offline.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
execFileSync(process.execPath,[new URL('build.mjs',import.meta.url).pathname,'--saved'])
const saved=JSON.parse(readFileSync(new URL('saved-funds.json',import.meta.url),'utf8'))
assert.equal(new Set(saved.map(r=>r.id)).size,saved.length)
const fields=['id','source_id','source_status','source_updated_at','original_url','published_at','revision','expires_at','last_checked_at','original','ka']
for(const r of saved){
 assert(!/^MG-SYNC-/.test(r.id)&&r.source_id!=='ctg'&&r.original.type!=='INTERVENTIONAL'&&r.source_status==='OPEN')
 assert(Object.keys(r).every(k=>fields.includes(k)),r.id)
}
const {default:site}=await import('./dist/saved.mjs')
const origin='https://medgzuri.com'
let primary
globalThis.fetch=async()=>Response.json([],{headers:{'content-range':'*/0'}})
const env={CATALOG:{fetch:async()=>primary===null?new Response('',{status:503}):Response.json(primary)}}
const get=async path=>{
 const r=await site.fetch(new Request(origin+path),env,{})
 return [r.status,r.ok?await r.json():null]
}
const list=async()=>(await get('/mg-api/catalog'))[1]
const trial={id:'NCT00000001',source_id:'ctg'}
const nord={...saved.find(r=>r.id==='MG-NR-131'),expires_at:'2027-01-01T00:00:00+00:00'}
const other={...saved.find(r=>r.id==='MG-FUND-29'),revision:99}

// Every card is missing: all saved cards return, and the trial is untouched.
primary=[trial]
let rows=await list()
assert.equal(rows.length,saved.length+1)
assert.deepEqual(rows.find(r=>r.id===trial.id).source_id,'ctg')
assert.equal(rows.find(r=>r.id==='MG-NR-131').expires_at,null)
// A live card wins, appears once, and only the assumed NORD date is cleared.
primary=[trial,nord,other]
rows=await list()
assert.equal(rows.length,saved.length+1)
assert.equal(new Set(rows.map(r=>r.id)).size,rows.length)
assert.equal(rows.find(r=>r.id==='MG-FUND-29').revision,99)
assert.equal(rows.find(r=>r.id==='MG-FUND-29').expires_at,other.expires_at)
assert.equal(rows.find(r=>r.id==='MG-NR-131').expires_at,null)
primary=[{...nord,expires_at:'2027-03-01T00:00:00Z'}]
assert.equal((await list()).find(r=>r.id==='MG-NR-131').expires_at,'2027-03-01T00:00:00Z')
// An outage stays an outage. It is not hidden behind the copy.
primary=null
assert.equal((await get('/mg-api/catalog'))[0],503)
assert.equal((await get('/catalog-full-v43.json'))[0],503)
// The routes that the page uses.
primary=[trial]
const [,full]=await get('/catalog-full-v43.json')
assert.equal(full.total,saved.length+1)
console.log('Saved funding cards: '+saved.length+' kept')
