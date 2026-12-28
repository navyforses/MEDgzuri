import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import web from '../cloudflare/web.mjs'
import daily from '../cloudflare/daily.mjs'

const origin='https://example.test'
const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fake'}
const request=(body,from=origin)=>new Request(origin+'/api/catalog',body?{
    method:'POST',body:JSON.stringify(body),headers:{origin:from,'content-type':'application/json','content-length':String(JSON.stringify(body).length)}
}:{})

test('staging has no public URLs, routes or timer',async()=>{
    for(const file of ['wrangler.jsonc','cloudflare/daily.jsonc']){
        const config=JSON.parse(readFileSync(file,'utf8'))
        assert.equal(config.workers_dev,false)
        assert.equal(config.preview_urls,false)
        assert.equal(config.route,undefined)
        assert.deepEqual(config.routes??[],[])
        assert.deepEqual(config.triggers?.crons??[],[])
    }
    await daily.scheduled({},env)
    await assert.rejects(daily.scheduled({},{MG_SCHEDULER:'cloudflare',MG_PROCESS_ENABLED:'true',MG_PRIVATE_DB_URL:'blocked'}))
})
test('web refuses unsupported writes and fails closed',async()=>{
    assert.equal((await web.fetch(request(),{})).status,503)
    assert.equal((await web.fetch(request({action:'support'}),env)).status,503)
    assert.equal((await web.fetch(request({action:'list'}),env)).status,403)
    assert.equal((await web.fetch(request({action:'list'},'https://other.test'),env)).status,403)
    assert.equal((await web.fetch(new Request(origin+'/api/unknown'),env)).status,404)
})
test('catalog only forwards the publishable key to the read RPC',async t=>{
    const mock=t.mock.method(globalThis,'fetch',async()=>Response.json([]))
    const result=await web.fetch(request(),env)
    assert.deepEqual(await result.json(),[])
    const [url,options]=mock.mock.calls[0].arguments
    assert.equal(url,env.SUPABASE_URL+'/rest/v1/rpc/medgzuri_catalog')
    assert.equal(options.headers.apikey,env.SUPABASE_PUBLISHABLE_KEY)
    assert.equal(options.headers.Authorization,undefined)
    assert.equal(options.redirect,'manual')
})
test('database restricts contacts and starts disabled',async()=>{
    const db=new PGlite()
    try{
        await db.exec('create schema auth;create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select null::uuid$$; create role anon;create role authenticated;')
        for(const file of ['cloudflare-base','opportunities','cloudflare-api','cloudflare-api'])
            await db.exec(readFileSync('db/'+file+'.sql','utf8'))
        const {rows}=await db.query(`select (select count(*)::int from pg_tables where schemaname='mg' and rowsecurity) as secured,
            (select count(*)::int from mg.sources) as sources,
            has_table_privilege('mg_worker','mg.requests','select') as worker,
            has_table_privilege('anon','mg.requests','select') as anonymous,
            has_table_privilege('authenticated','mg.requests','select') as member,
            enabled or facebook or support_enabled as live from mg.settings`)
        assert.deepEqual(rows,[{secured:5,sources:6,worker:false,anonymous:false,member:false,live:false}])
        await db.exec('set role anon')
        assert.deepEqual((await db.query('select * from public.medgzuri_catalog()')).rows,[])
    }finally{await db.close()}
})
