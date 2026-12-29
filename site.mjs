const files=new Map(['/','/dashboard','/catalog.css','/med.css','/catalog.js','/dashboard.js','/icon.svg'].map(path=>[path,path==='/'?'/index.html':path==='/dashboard'?'/dashboard.html':path]))
const gone=()=>new Response('Not found',{status:404,headers:{'cache-control':'no-store'}})
export default {async fetch(request,env){
 const url=new URL(request.url),path=url.pathname
 if(path==='/mg-api/auth'||path==='/mg-api/catalog'){
    if(request.method!=='GET'&&request.method!=='POST')return gone()
    url.pathname=path==='/mg-api/auth'?'/api/auth':'/api/catalog'
    url.search=''
    const headers=new Headers()
    for(const name of ['origin','content-type','authorization','content-length']){
        const value=request.headers.get(name)
        if(value)headers.set(name,value)
    }
    try{return await env.CATALOG.fetch(new Request(url,{method:request.method,headers,body:request.body,redirect:'manual'}))}
    catch{return Response.json({error:'დროებით მიუწვდომელია'},{status:503,headers:{'cache-control':'no-store'}})}
 }
 if(!['GET','HEAD'].includes(request.method))return gone()
 if(['/dashboard/','/dashboard.html'].includes(path))return Response.redirect('https://medgzuri.com/dashboard',302)
 if(['/index.html','/grantkit','/grantkit/grants','/login','/crm','/product','/admin','/qa','/intake'].includes(path))return Response.redirect('https://medgzuri.com/',302)
 if(!files.has(path))return gone()
 url.pathname=files.get(path)
 url.search=''
 const asset=await env.ASSETS.fetch(new Request(url,{method:request.method}))
 const result=new Response(asset.body,asset)
 result.headers.set('X-MedGzuri-Site','catalog-only-v1')
 result.headers.set('x-content-type-options','nosniff')
 result.headers.set('cache-control','no-store')
 result.headers.set('referrer-policy','no-referrer')
 result.headers.set('content-security-policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
 return result
}}
