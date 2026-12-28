import pg from 'pg'
import catalog from '../lib/catalog-manage.js'

const json=(data,status=200)=>Response.json(data,{status,headers:{
    'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'
}})
const unavailable=()=>json({error:'სერვისი მიუწვდომელია'},503)
const denied=()=>json({error:'წვდომა აკრძალულია'},403)
async function upstream(env,path,body,token){
    const headers={apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'}
    if(token)headers.Authorization='Bearer '+token
    const response=await fetch(env.SUPABASE_URL+path,{method:body?'POST':'GET',headers,
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(7000),redirect:'manual'})
    if(!response.ok)return null
    return response.json()
}
async function staff(env,token){
    if(!token || token.length>8192)return null
    const rows=await upstream(env,'/rest/v1/profiles?select=id,role&limit=1',null,token)
    const role=rows?.[0]?.role
    return ['admin','operator'].includes(role)?role:null
}
async function handle(request,env){
    const url=new URL(request.url)
    const path=url.pathname
    if(/^\/grantkit(\/|$)/.test(path))return Response.redirect(url.origin+'/?kind=fund',302)
    if(!path.startsWith('/api/'))return env.ASSETS.fetch(request)
    if(!['/api/auth','/api/catalog'].includes(path))return json({},404)
    if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL)||!env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_'))return unavailable()
    if(request.method==='GET'&&path==='/api/catalog'){
        const rows=await upstream(env,'/rest/v1/rpc/medgzuri_catalog',{})
        return Array.isArray(rows)?json(rows):unavailable()
    }
    if(request.method!=='POST')return json({},405)
    if(request.headers.get('Origin')!==url.origin)return denied()
    if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({},415)
    const length=Number(request.headers.get('content-length'))
    if(!length||length>65536)return json({},413)
    const b=await request.json().catch(()=>null)
    if(!b||typeof b!=='object'||Array.isArray(b))return json({},400)
    if(path==='/api/auth'){
        if(typeof b.email!=='string'||typeof b.password!=='string')return denied()
        const session=await upstream(env,'/auth/v1/token?grant_type=password',{email:b.email,password:b.password})
        const role=await staff(env,session?.access_token)
        if(!role)return denied()
        return json({access_token:session.access_token,expires_at:session.expires_at,user:{role}})
    }
    if(b.action==='support'){
        if(env.MG_SUPPORT_ENABLED!=='true')return unavailable()
        if(b.consent!==true||typeof b.id!=='string'||typeof b.email!=='string'||b.email.length>254||
            Object.keys(b).some(key=>!['action','id','email','consent'].includes(key)))return json({},400)
        const ok=await upstream(env,'/rest/v1/rpc/medgzuri_support',{record_code:b.id,contact_email:b.email,consent:true})
        return ok===true?json({ok:true}):json({},422)
    }
    const token=request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
    const role=await staff(env,token)
    if(!role)return denied()
    if(!env.MG_PRIVATE_DB_URL)return unavailable()
    if(b.action==='settings'&&b.facebook)return denied()
    const db=new pg.Client({connectionString:env.MG_PRIVATE_DB_URL,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:5000,statement_timeout:8000})
    try{
        await db.connect()
        await db.query('set role mg_staff')
        const result=await catalog.manage(db,b,role)
        return json(b.action==='list'?result:{ok:true})
    }finally{await db.end()}
}
export default {async fetch(request,env){
    try{return await handle(request,env)}
    catch{return unavailable()}
}}
