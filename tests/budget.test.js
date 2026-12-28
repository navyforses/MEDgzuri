const {test}=require('node:test')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {spawnSync}=require('node:child_process')
delete process.env.MG_RUNTIME
for(const key of ['SUPABASE_URL','SUPABASE_SERVICE_KEY','MG_READER_DB_URL','MG_PRIVATE_DB_URL','MG_WORKER_DB_URL'])
    delete process.env[key]
Object.assign(process.env,{RAILWAY_BACKEND_URL:'https://example.invalid',ANTHROPIC_API_KEY:'fake',
    N8N_WEBHOOK_BASE_URL:'https://example.invalid',CRON_SECRET:'test',MG_PROCESS_ENABLED:'true',MG_SCHEDULER:'host'})
const {createServer}=require('../lib/standalone')
const {run}=require('../lib/daily')

test('budget is fail-closed even with old credentials',async()=>{
    const runtime=require('../lib/runtime')
    assert.equal(runtime.legacy,false)
    for(const key of ['railway','anthropic','workflows'])assert.equal(runtime[key],undefined)
    assert.equal(await require('../lib/railway').tryRailway('/test',{},'list','fake'),null)
    const legacy=spawnSync(process.execPath,['-e',"if(!require('./lib/runtime').railway) process.exit(1)"],
        {env:{...process.env,MG_RUNTIME:'legacy'}})
    assert.equal(legacy.status,0)
})
test('only the selected scheduler can run and the worker refuses staff secrets',async()=>{
    assert.equal(await run({MG_PROCESS_ENABLED:'true',MG_SCHEDULER:'vercel'}),'disabled')
    assert.equal(await run({MG_SCHEDULER:'host'}),'disabled')
    await assert.rejects(run({MG_PROCESS_ENABLED:'true',MG_SCHEDULER:'host',MG_WORKER_DB_URL:'fake',
        MG_PRIVATE_DB_URL:'fake'}),/separate environment/)
    const result=await require('../lib/catalog-api')({headers:{authorization:'Bearer test'},method:'GET'},
        {setHeader(){},json:x=>x})
    assert.equal(result.state,'disabled')
})
test('standalone routes, privacy and disabled paid fallbacks',async t=>{
    const server=createServer().listen(0,'127.0.0.1')
    await once(server,'listening')
    t.after(()=>server.close())
    const base='http://127.0.0.1:'+server.address().port
    const request=global.fetch
    let external=0
    global.fetch=async()=>{external++;throw Error('unexpected network call')}
    t.after(()=>{global.fetch=request})
    const get=path=>request(base+path,{redirect:'manual'})
    const post=(path,data)=>request(base+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})
    for(const path of ['/','/?kind=trial','/login','/admin','/crm','/product','/dashboard','/classic','/intake','/catalog.js','/health'])
        assert.equal((await get(path)).status,200,path)
    for(const path of ['/lib/runtime.js','/db/schema.sql','/.env','/api/unknown','/tests/api.test.js'])
        assert.equal((await get(path)).status,404,path)
    assert.equal((await get('/grantkit/grants')).headers.get('location'),'/?kind=fund')
    assert.equal((await get('/api/catalog')).status,503)
    assert.equal((await post('/api/catalog',{action:'list'})).status,503)
    assert.equal((await post('/api/search',{type:'research',data:{diagnosis:'example'}})).status,503)
    assert.equal((await post('/api/chat',{action:'start'})).status,503)
    assert.equal((await post('/api/auth',{action:'config'})).status,200)
    assert.equal((await post('/api/catalog',{action:'x',field:'x'.repeat(270000)})).status,413)
    assert.equal(external,0)
})
