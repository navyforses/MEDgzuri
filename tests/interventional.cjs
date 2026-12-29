const assert=require('node:assert/strict')
const {trial}=require('../lib/sources.js')
const {PGlite}=require('@electric-sql/pglite')
const fs=require('node:fs')
const allowed=['RECRUITING','NOT_YET_RECRUITING','ACTIVE_NOT_RECRUITING','ENROLLING_BY_INVITATION']
const cases=[...allowed,'COMPLETED','WITHDRAWN','TERMINATED','SUSPENDED','UNKNOWN','OPEN']
function study(status,type,end='2099-12'){
 return {protocolSection:{identificationModule:{nctId:'NCT12345678',briefTitle:'Test'},designModule:{studyType:type},statusModule:{overallStatus:status,completionDateStruct:{date:end}},conditionsModule:{conditions:['test']},eligibilityModule:{eligibilityCriteria:'criteria'},sponsorCollaboratorsModule:{leadSponsor:{name:'example'}},contactsLocationsModule:{locations:[{country:'France',facility:'example',status}]}}}
}
async function check(){
 const db=new PGlite()
 try{
 await db.exec("create schema auth;create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select '11111111-1111-1111-1111-111111111111'::uuid$$; create role anon;create role authenticated;")
 for(const name of ['cloudflare-base','opportunities','cloudflare-api','staging','manual-publication','interventional','interventional'])await db.exec(fs.readFileSync('db/'+name+'.sql','utf8'))
 await db.exec("insert into auth.users values(auth.uid());insert into public.profiles(id,role) values(auth.uid(),'admin');")
 let i=10000000
 for(const status of cases)for(const type of ['INTERVENTIONAL','OBSERVATIONAL','EXPANDED_ACCESS',null]){
  const ok=type==='INTERVENTIONAL'&&allowed.includes(status)
  assert.equal(!!trial(study(status,type)).original,ok)
  const id='NCT'+(++i)
  await db.query("insert into mg.records(id,source_id,original_url,original,source_status,verification_status,content_hash) values ($1,'ctg','https://clinicaltrials.gov/study/'||$1,$2,$3,'Pending review','test')",[id,JSON.stringify({type}),status])
  const verify=()=>db.query("select public.mg_panel($1)",[JSON.stringify({action:'verify',id,revision:1,ka:{title:'ა',criteria:'ბ',type:'გ',disease:'დ'}})])
  const publish=()=>db.query('select public.mg_publish($1,2)',[id])
  if(ok){await verify();await publish()}else{
   await assert.rejects(verify(),/stale/)
   await db.query("update mg.records set revision=2,ka='{}',verification_status='Verified' where id=$1",[id])
   await assert.rejects(publish(),/stale/)
   await db.query("update mg.records set verification_status='Published' where id=$1",[id])
  }
 }
 assert.equal((await db.query('select * from public.medgzuri_catalog()')).rows.length,4)
 assert.ok(!trial(study('RECRUITING','INTERVENTIONAL','2020-12')).original)
 console.log('44 type/status cases, expired trial, review, publication, view and migration OK')
 }finally{await db.close()}
}
check().catch(e=>{console.error(e.message);process.exitCode=1})

