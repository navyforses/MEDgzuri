import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {translate} from '../cloudflare/translate.mjs'
test('manual draft preserves trial ID, signs and numbers and excludes email',async()=>{
 const run=value=>translate({run:async()=>({choices:[{finish_reason:'stop',message:{content:value}}]})},'NCT12345678 age ≥12')
 for(const v of ['ასაკი 12345678 ≥12','NCT12345678 ასაკი ≤12','NCT12345678 ასაკი ≥13'])assert.equal(await run(v),null)
 assert.ok(await run('NCT12345678 ასაკი ≥12'))
 assert.equal(await translate({},'a@example.org'),null)
})
test('synthetic publication, isolation, consent, expiry and purge',async()=>{
 const db=new PGlite()
 try{
 await db.exec(`create schema auth;create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$; create role anon;create role authenticated;`)
 for(const file of ['cloudflare-base','opportunities','cloudflare-api','staging','manual-publication'])await db.exec(readFileSync('db/'+file+'.sql','utf8'))
 const admin='11111111-1111-1111-1111-111111111111',operator='22222222-2222-2222-2222-222222222222'
 await db.exec(`insert into auth.users values ('${admin}'),('${operator}');insert into public.profiles(id,role) values ('${admin}','admin'),('${operator}','operator');
 insert into mg.records(id,source_id,original_url,original,source_status,verification_status,content_hash)
 values ('NCT12345678','ctg','https://clinicaltrials.gov/study/NCT12345678','{"title":"Test ≥12"}','RECRUITING','Pending review','fake');
 set test.uid='${admin}';set role authenticated`)
 const query=async(q,params=[])=>(await db.query(q,params)).rows
 const panel=async cmd=>(await query('select public.mg_panel($1) as v',[JSON.stringify(cmd)]))[0].v
 const publish=revision=>query("select public.mg_publish('NCT12345678',$1)",[revision])
 await assert.rejects(publish(1))
 await panel({action:'verify',id:'NCT12345678',revision:1,ka:{title:'ტესტი ≥12',disease:'ა',criteria:'ბ',type:'გ'}})
 await assert.rejects(publish(1))
 await db.exec(`set test.uid='${operator}'`)
 await assert.rejects(publish(2))
 await assert.rejects(panel({action:'settings',enabled:true}))
 assert.equal((await panel({action:'list'})).records,undefined)
 await db.exec(`reset role;update mg.records set last_checked_at=now()-interval '73 hours'; set test.uid='${admin}';set role authenticated`)
 await assert.rejects(publish(2))
 await db.exec('reset role;update mg.records set last_checked_at=now();set role authenticated')
 await publish(2)
 await assert.rejects(publish(2))
 await db.exec('reset role;set role anon')
 await assert.rejects(query('select * from mg.requests'))
 await assert.rejects(publish(3))
 assert.equal((await query('select * from public.medgzuri_catalog()')).length,1)
 const support=async consent=>(await query("select public.medgzuri_support('NCT12345678','test@example.org',$1) as ok",[consent]))[0].ok
 assert.equal(await support(true),false)
 await db.exec('reset role;update mg.settings set support_enabled=true;set role anon')
 assert.equal(await support(false),false)
 assert.ok(await support(true));assert.ok(await support(true))
 await db.exec('reset role;set role authenticated')
 const rows=(await panel({action:'list'})).requests
 assert.equal(rows.length,1)
 assert.equal(Date.parse(rows[0].erase_after)-Date.parse(rows[0].consent_at),30*86400000)
 await db.exec("reset role;update mg.requests set erase_after=now()-interval '1 minute';set role authenticated")
 assert.deepEqual((await panel({action:'list'})).requests,[])
 await db.exec('reset role;delete from mg.requests where erase_after<=now()')
 assert.deepEqual(await query('select * from mg.requests'),[])
 }finally{await db.close()}
})
