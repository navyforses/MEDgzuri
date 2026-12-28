const {Miniflare,convertV4MiniflareOptions}=require('miniflare')
const assert=require('node:assert/strict')
const test=require('node:test')
test('workerd bundle, isolated services, no outbound network',async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({cf:false,workers:[{name:'site',
   compatibilityDate:'2026-01-15',compatibilityFlags:['nodejs_compat'],
   modules:true,scriptPath:'.wrangler/check/edge.js',
   outboundService:()=>new Response('blocked',{status:503}),
   serviceBindings:{
    CATALOG:async req=>Response.json([new URL(req.url).pathname,req.method,await req.text()]),
    ASSETS:()=>new Response('asset')
   }
 }]}))
 try{
   const get=(path,body,type='application/json')=>mf.dispatchFetch('https://medgzuri.com'+path,{redirect:'manual',...body?{method:'POST',headers:{'content-type':type},body}:{}})
   assert.deepEqual(await (await get('/mg-api/catalog')).json(),['/api/catalog','GET',''])
   assert.deepEqual(await (await get('/mg-api/auth','{}')).json(),['/api/auth','POST','{}'])
   assert.equal((await get('/mg-api/unknown')).status,404)
   assert.equal((await get('/grantkit/grants')).status,302)
   assert.equal((await get('/intake')).status,302)
   assert.match((await get('/dashboard')).headers.get('content-security-policy'),/frame-ancestors 'none'/)
   assert.equal((await get('/api/leads','test','multipart/form-data')).status,403)
   assert.equal((await get('/api/leads','{')).status,400)
   assert.equal((await get('/api/leads','{"action":"create"}')).status,403)
   assert.equal((await get('/api/unknown')).status,404)
   assert.equal((await get('/api/qa','{"action":"teams"}')).status,200)
   assert.equal((await get('/api/auth','{"action":"config"}')).status,200)
 }finally{await mf.dispose()}
})
