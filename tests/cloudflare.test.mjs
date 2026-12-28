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

test('only the private source worker has one daily timer',async()=>{
    for(const file of ['wrangler.jsonc','cloudflare/daily.jsonc']){
        const config=JSON.parse(readFileSync(file,'utf8'))
        assert.equal(config.workers_dev,false)
        assert.equal(config.preview_urls,false)
        assert.equal(config.route,undefined)
        assert.deepEqual(config.routes??[],[])
        assert.deepEqual(config.triggers?.crons??[],file==='wrangler.jsonc'?[]:['0 5 * * *'])
    }
    await daily.scheduled({},env)
    await assert.rejects(daily.scheduled({},{MG_SCHEDULER:'cloudflare',MG_PROCESS_ENABLED:'true',MG_PRIVATE_DB_URL:'blocked'}))
})
test('sign-in accepts only the configured mailbox and a verified staff profile',async t=>{
    const email='admin@example.test'
    const login=data=>web.fetch(new Request(origin+'/api/auth',{method:'POST',
        headers:{origin,'content-type':'application/json','content-length':String(JSON.stringify(data).length)},
        body:JSON.stringify(data)}),{...env,MG_ADMIN_EMAIL:email})
    let role='user'
    const mock=t.mock.method(globalThis,'fetch',async url=>{
        if(url.includes('/otp'))return Response.json({})
        if(url.includes('/verify'))return Response.json({user:{email,email_confirmed_at:'confirmed'},access_token:'test',refresh_token:'private'})
        return Response.json([{role}])
    })
    assert.equal((await login({action:'send',email:'other@example.test'})).status,403)
    assert.equal((await login({action:'verify',email,code:'https://other.test/'})).status,403)
    assert.equal(mock.mock.calls.length,0)
    assert.equal((await login({action:'send',email})).status,200)
    const code=env.SUPABASE_URL+'/auth/v1/verify?token=abcdefghijklmnopqrstuv&type=signup'
    assert.equal((await login({action:'verify',email,code})).status,403)
    role='admin'
    const response=await login({action:'verify',email,code})
    assert.deepEqual(await response.json(),{access_token:'test',user:{role:'admin'}})
})
test('callback validates a confirmed mailbox and a staff role without echoing tokens',async t=>{
    const email='admin@example.test'
    let profile={email,email_confirmed_at:null},role='admin'
    const mock=t.mock.method(globalThis,'fetch',async url=>{
        if(url.includes('/otp?'))return Response.json({})
        return Response.json(url.endsWith('/user')?profile:[{role}])
    })
    const submit=data=>web.fetch(new Request(origin+'/api/auth',{method:'POST',
        headers:{origin,authorization:'Bearer test-token','content-type':'application/json','content-length':String(JSON.stringify(data).length)},
        body:JSON.stringify(data)}),{...env,MG_ADMIN_EMAIL:email})
    await submit({action:'send',email})
    assert.equal(new URL(mock.mock.calls[0].arguments[0]).searchParams.get('redirect_to'),'http://127.0.0.1:39150/login')
    const complete=()=>submit({action:'session'})
    assert.equal((await complete()).status,403)
    profile={email:'other@example.test',email_confirmed_at:'confirmed'}
    assert.equal((await complete()).status,403)
    profile.email=email
    role='user'
    assert.equal((await complete()).status,403)
    role='admin'
    assert.deepEqual(await (await complete()).json(),{user:{role:'admin'}})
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
        for(const file of ['cloudflare-base','opportunities','cloudflare-api','cloudflare-api','staging'])
            await db.exec(readFileSync('db/'+file+'.sql','utf8'))
        const {rows}=await db.query(`select (select count(*)::int from pg_tables where schemaname='mg' and rowsecurity) as secured,
            (select count(*)::int from mg.sources) as sources,
            has_table_privilege('mg_worker','mg.requests','select') as worker,
            has_table_privilege('anon','mg.requests','select') as anonymous,
            has_table_privilege('authenticated','mg.requests','select') as member,
            enabled or facebook or support_enabled as live from mg.settings`)
        assert.deepEqual(rows,[{secured:6,sources:6,worker:false,anonymous:false,member:false,live:false}])
        await db.exec(`insert into mg.check_auth(fingerprint) values(encode(sha256(convert_to('test','UTF8')),'hex'));
          update mg.settings set enabled=true;
          insert into auth.users values ('11111111-1111-1111-1111-111111111111');
          insert into public.profiles(id,role) select id,'admin' from auth.users;
          create or replace function auth.uid() returns uuid language sql as $$select '11111111-1111-1111-1111-111111111111'::uuid$$;
          set role anon`)
        await assert.rejects(db.query("select public.mg_panel('{\"action\":\"list\"}')"))
        await assert.rejects(db.query("select public.mg_check('wrong')"))
        await db.query("select public.mg_check('test',$1)",[JSON.stringify({source:'ctg',ok:true,items:[{id:'NCT12345678',hash:'test',status:'RECRUITING',original:{title:'A 12'}}]})])
        assert.deepEqual((await db.query('select * from public.medgzuri_catalog()')).rows,[])
        await db.exec('reset role; set role authenticated')
        const panel=async cmd=>(await db.query('select public.mg_panel($1) as view',[JSON.stringify(cmd)])).rows[0].view
        assert.equal((await panel({action:'list'})).records.length,1)
        const cmd={action:'verify',id:'NCT12345678',revision:1,ka:{title:'ტესტი 13',disease:'ა',criteria:'ბ',type:'გ'}}
        await assert.rejects(panel(cmd))
        cmd.ka.title='ტესტი 12'
        await panel(cmd)
        await assert.rejects(panel({...cmd,action:'publish'}))
        await panel({action:'toggle',id:'ctg',enabled:false})
        await panel({action:'settings',enabled:false})
        assert.equal((await panel({action:'list'})).settings[0].enabled,false)
    }finally{await db.close()}
})
