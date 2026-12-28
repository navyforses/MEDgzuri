const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {PGlite}=require('@electric-sql/pglite')
const {job,ingest,social,transaction,publish}=require('../lib/catalog')
const {support,staff,manage}=require('../lib/catalog-api')
const {fund,trial,valid}=require('../lib/sources')
const draft={id:'TEST',url:'https://example.org/study',source:'ctg',status:'RECRUITING',
    original:{title:'Study',criteria:'18 years',disease:'Example',type:'Study',country:'US'}}
const ka={title:'ტესტი',criteria:'18 წელი',disease:'მაგალითი',type:'კვლევა'}
test('reject uncertain aid, altered numerals, missing or fake session',async()=>{
    assert.throws(()=>fund('Open'))
    assert.equal(fund('Chronic Lymphocytic Leukemia Print Status Open Assistance Type').status,'UNKNOWN')
    assert(!valid(draft.original,{...ka,criteria:'19 წელი'}))
    assert.equal(await staff({headers:{}},{}),null)
    assert.equal(await staff({headers:{authorization:'Bearer fake'}},{auth:{getUser:async()=>({data:{user:null},error:true})}}),null)
    await assert.rejects(manage(null,{action:'list'},'user'))
})
test('migration, lifecycle, role isolation and transactional outbox',async t=>{
    const db=new PGlite()
    t.after(()=>db.close())
    await db.exec('create role anon; create role authenticated; create table public.profiles(role text,subscription_tier text,subscription_expires timestamptz)')
    const migration=fs.readFileSync('db/opportunities.sql','utf8')
    await db.exec(migration)
    await db.exec(migration)
    const rows=async table=>(await db.query('select * from mg.'+table)).rows
    await ingest(db,draft,true)
    assert.equal((await rows('records'))[0].verification_status,'Needs recheck')
    await manage(db,{id:'TEST',revision:1,action:'verify',ka},'admin')
    await transaction(db,()=>publish(db,'TEST'))
    await ingest(db,draft,true)
    assert.equal((await rows('published')).length,1)
    await db.exec('set role mg_staff')
    await support(db,{email:'demo@example.org',id:'TEST',consent:true})
    await assert.rejects(support(db,{email:'demo@example.org',id:'TEST',consent:true,file:'test'}))
    assert.equal((await rows('requests')).length,1)
    await manage(db,{action:'stage',id:1,stage:3},'operator')
    assert.equal((await rows('requests'))[0].stage,3)
    await db.exec('reset role')
    for(const role of ['mg_reader','mg_worker']){
        await db.exec('set role '+role)
        await assert.rejects(rows('requests'),/permission denied/)
        assert(!JSON.stringify(await rows('published')).includes('demo@'))
        await db.exec('reset role')
    }
    const config={daily_max:1,facebook:false}
    await social(db,config)
    await social(db,config)
    assert.deepEqual((await rows('queue')).map(q=>q.result),['dry-run'])
    const mock={MG_FB_LIVE:'true',MG_PAGE_ID:'123',MG_CONFIRMED_PAGE_ID:'123',MG_PAGE_TOKEN:'fake',MG_GRAPH_VERSION:'v1.0',VERCEL_ENV:'production'}
    let posts=0
    const request=async(url,opts)=>({ok:true,json:async()=>opts.method==='POST'?{id:String(++posts)}:{id:'123',name:'MedGzuri'}})
    await db.exec('update mg.settings set enabled=true,facebook=true')
    config.facebook=true
    await social(db,config,mock,request)
    await social(db,config,mock,request)
    assert.equal(posts,1)
    await ingest(db,{...draft,original:{...draft.original,title:'Changed'}},true)
    assert.equal((await rows('records'))[0].revision,2)
    assert.equal((await rows('published')).length,0)
    await ingest(db,{id:'TEST',status:'COMPLETED',closed:true})
    assert.equal((await rows('records'))[0].verification_status,'Closed/Archived')
    if(process.env.MG_FIXTURES){
        const path=process.env.MG_FIXTURES
        const ct=trial(JSON.parse(fs.readFileSync(path+'/tracked.json')).studies[0])
        const hw=fund(fs.readFileSync(path+'/hw.html','utf8'))
        await db.exec("update mg.settings set facebook=false,auto_sources=array['ctg','hw-cll']; set role mg_worker")
        const originalFetch=global.fetch
        t.after(()=>{global.fetch=originalFetch})
        global.fetch=async url=>new Response(fs.readFileSync(path+(url.includes('healthwell')?'/hw.html':url.includes('filter.ids')?'/tracked.json':'/found.json')))
        await job(db)
        assert.equal((await rows('published')).length,2)
        global.fetch=async()=>new Response('outage',{status:403})
        await job(db)
        assert.equal((await rows('published')).length,2)
        assert.equal((await rows('sources')).find(s=>s.source_id==='ctg').health,'Needs recheck')
        for(const x of [ct,hw,ct,hw])await ingest(db,x,true)
        const records=await rows('published')
        assert.equal(records.length,2)
        fs.writeFileSync(path+'/public.json',JSON.stringify(records))
        await social(db,{daily_max:2,facebook:false})
        assert.equal((await rows('queue')).filter(q=>q.result==='dry-run').length,2)
    }
})
