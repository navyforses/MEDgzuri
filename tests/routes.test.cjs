const {unstable_dev}=require('wrangler')
const assert=require('node:assert/strict')
const test=require('node:test')
const fs=require('node:fs')

test('real local Workers asset routes, no live accounts or DNS',{timeout:75000},async()=>{
 const worker=await unstable_dev('edge.mjs',{
    config:'wrangler.jsonc',local:true,ip:'127.0.0.1',port:0,logLevel:'error',persist:false,
    envFiles:[],experimental:{disableDevRegistry:true,forceLocal:true,disableExperimentalWarning:true}
 })
 try{
   const get=(path,body)=>worker.fetch(path,{redirect:'manual',...body?{method:'POST',body:JSON.stringify(body),headers:{'content-type':'application/json'}}:{}})
   for(const path of ['/','/dashboard','/login','/admin','/qa','/crm','/product','/catalog.css','/med.css','/dashboard.js','/catalog.js']){
      const response=await get(path)
      assert.equal(response.status,200,path)
      const name=path==='/'?'/index.html':path.includes('.')?path:path+'.html'
      const content=await response.text()
      assert.ok(content===fs.readFileSync('web-dist'+name,'utf8'),path+' content differs')
      if(path==='/dashboard')assert.match(response.headers.get('cache-control'),/no-store/)
   }
   for(const path of ['/edge-files.json','/.dev.vars','/db/schema.sql','/vercel.json','/lib/supabase.js','/api/unknown','/mg-api/unknown']){
      assert.equal((await get(path)).status,404,path)
   }
   for(const path of ['/grantkit','/grantkit/grants','/intake','/intake.html']){
      const response=await get(path)
      assert.equal(response.status,302,path)
      assert.ok(response.headers.get('location').endsWith(path.startsWith('/grantkit')?'/?kind=fund':'/#help'))
   }
   const config=await get('/api/auth',{action:'config'})
   assert.equal((await config.json()).configured,false)
   assert.equal((await get('/api/leads',{action:'create'})).status,403)
   assert.equal((await get('/api/leads',{action:'list'})).status,503)
 }finally{await worker.stop()}
})
