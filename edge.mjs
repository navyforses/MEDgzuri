import auth from './api/auth'
import search from './api/search'
import profile from './api/profile'
import leads from './api/leads'
import bookmarks from './api/bookmarks'
import alerts from './api/alerts'
import analytics from './api/analytics'
import subscription from './api/subscription'
import webhook from './api/gumroad-webhook'
import widget from './api/widget'
import qa from './api/qa'
import chat from './api/chat'
const routes=new Map(Object.entries({auth,search,profile,leads,bookmarks,alerts,analytics,subscription,'gumroad-webhook':webhook,widget,qa,chat}))
const failure=status=>Response.json({error:'Request unavailable'},{status,headers:{'cache-control':'no-store'}})
async function legacy(request,url){
 const action=url.pathname.slice(5).replace(/\.js$/,'')
 const handler=routes.get(action)
 if(!handler)return failure(404)
 const headers=Object.fromEntries(request.headers)
 headers['x-forwarded-for']=headers['cf-connecting-ip']||'unknown'
 const req={method:request.method,headers,query:Object.fromEntries(url.searchParams),body:{}}
 if(request.body){
    const type=headers['content-type']?.split(';')[0].trim().toLowerCase()
    if(type==='multipart/form-data')return failure(403)
    if(type!=='application/json'&&!(type==='application/x-www-form-urlencoded'&&action==='gumroad-webhook'))return failure(415)
    const limit=1024*1024
    if(+headers['content-length']>limit)return failure(413)
    let size=0
    const body=new Response(request.body.pipeThrough(new TransformStream({transform(chunk,c){
        size+=chunk.length
        if(size>limit)throw Error('limit')
        c.enqueue(chunk)
    }})))
    try{
       req.body=type==='application/json'?await body.json():Object.fromEntries(new URLSearchParams(await body.text()))
    }catch{return failure(size>limit?413:400)}
    if(!req.body||typeof req.body!=='object'||Array.isArray(req.body))return failure(400)
 }
 if(action==='leads'&&req.body.action==='create')return failure(403)
 let response,status=200
 const out=new Headers({'cache-control':'no-store'})
 const res={setHeader(k,v){out.set(k,v)},status(n){status=n;return this},end(v){response=new Response(v,{status,headers:out})},send(v){this.end(v)},json(v){out.set('content-type','application/json');this.end(JSON.stringify(v))}}
 await handler(req,res)
 return response||failure(503)
}
export default {async fetch(request,env){
 try{
 const url=new URL(request.url),path=url.pathname
 if(path.startsWith('/mg-api/')){
    if(!['/mg-api/auth','/mg-api/catalog'].includes(path))return failure(404)
    url.pathname='/api/'+path.slice(8)
    return await env.CATALOG.fetch(new Request(url,request))
 }
 if(path.startsWith('/api/'))return await legacy(request,url)
 if(/^\/grantkit(\/|$)/.test(path))return Response.redirect(url.origin+'/?kind=fund',302)
 if(['/intake','/intake.html'].includes(path))return Response.redirect(url.origin+'/#help',302)
 const page=await env.ASSETS.fetch(request)
 if(!['/dashboard','/dashboard.html'].includes(path))return page
 const result=new Response(page.body,page)
 result.headers.set('cache-control','private, no-store')
 result.headers.set('referrer-policy','no-referrer')
 result.headers.set('content-security-policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
 return result
 }catch{return failure(503)}
}}
