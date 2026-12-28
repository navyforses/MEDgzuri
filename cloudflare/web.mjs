import {splitText} from './translate.mjs'
const stages=['ახალი მოთხოვნა','დოკუმენტები მოსამზადებელია','მომხმარებლის დასადასტურებელი','გაგზავნილი','დამატებითი ინფორმაცია მოთხოვნილია','გადაწყვეტილება მიღებულია']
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
    if(!path.startsWith('/api/'))return env.ASSETS?env.ASSETS.fetch(request):json({},404)
    if(!['/api/auth','/api/catalog'].includes(path))return json({},404)
    if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL)||!env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_'))return unavailable()
    if(request.method==='GET'&&path==='/api/catalog'){
        const rows=await upstream(env,'/rest/v1/rpc/medgzuri_catalog',{})
        return Array.isArray(rows)?json(rows):unavailable()
    }
    if(request.method!=='POST')return json({},405)
    const origin=request.headers.get('Origin')
    if(env.MG_SITE?!['https://medgzuri.com','https://www.medgzuri.com'].includes(origin):origin!==url.origin)return denied()
    if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({},415)
    const length=Number(request.headers.get('content-length'))
    if(!length||length>65536)return json({},413)
    const b=await request.json().catch(()=>null)
    if(!b||typeof b!=='object'||Array.isArray(b))return json({},400)
    if(path==='/api/auth'){
        const email=env.MG_ADMIN_EMAIL
        if(b.action==='session'){
            const access_token=request.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1]
            if(!email||!access_token||access_token.length>8192)return denied()
            const user=await upstream(env,'/auth/v1/user',null,access_token)
            if(!user?.email_confirmed_at||user.email!==email)return denied()
            const role=await staff(env,access_token)
            if(!role)return denied()
            return json({user:{role}})
        }
        if(!email||typeof b.email!=='string'||b.email.trim().toLowerCase()!==email)return denied()
        if(b.action==='send'){
            const callback=env.MG_SITE?'https://medgzuri.com/dashboard':'http://127.0.0.1:39150/login'
            const sent=await upstream(env,'/auth/v1/otp?redirect_to='+encodeURIComponent(callback),{email,create_user:false})
            return sent?json({sent:true}):unavailable()
        }
        if(env.MG_SITE||b.action!=='verify'||typeof b.code!=='string'||b.code.length>4096)return denied()
        let payload
        if(/^\d{6,10}$/.test(b.code))payload={email,token:b.code,type:'email'}
        else{
            let link
            try{link=new URL(b.code)}catch{return denied()}
            const hash=link.searchParams.get('token')
            if(link.origin!==env.SUPABASE_URL||link.pathname!=='/auth/v1/verify'||
                !['signup','magiclink','email'].includes(link.searchParams.get('type'))||
                !hash||!/^[a-zA-Z0-9_-]{20,256}$/.test(hash))return denied()
            payload={token_hash:hash,type:'email'}
        }
        const session=await upstream(env,'/auth/v1/verify',payload)
        if(session?.user?.email!==email||!session?.user?.email_confirmed_at)return denied()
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
    if(b.action==='publish'){
        if(role!=='admin'||typeof b.id!=='string'||!Number.isInteger(b.revision))return denied()
        const result=await upstream(env,'/rest/v1/rpc/mg_publish',{record_code:b.id,expected_revision:b.revision},token)
        return result?.ok?json(result):json({},422)
    }
    if(b.action==='translate'){
        if(role!=='admin'||!env.KA||!['title','type','criteria','disease'].includes(b.field))return denied()
        const data=await upstream(env,'/rest/v1/rpc/mg_panel',{cmd:{action:'list'}},token)
        const record=data?.records?.find(x=>x.id===b.id&&x.revision===b.revision)
        if(!record||!['ctg','hw-cll'].includes(record.source_id)||!['Needs recheck','Pending review'].includes(record.verification_status))return denied()
        const source=record.original[b.field]
        if(typeof source!=='string'||source.length>20000)return json({},422)
        const chunks=splitText(source)
        if(!Number.isInteger(b.part)||!chunks[b.part])return json({},422)
        const draft=await env.KA.draft(chunks[b.part])
        return draft?json({draft,parts:chunks.length}):json({},422)
    }
    if(b.action==='settings'&&(b.facebook||b.auto?.length))return denied()
    if(!['list','add','fund','archive','verify','toggle','stage','settings'].includes(b.action))return denied()
    const result=await upstream(env,'/rest/v1/rpc/mg_panel',{cmd:b},token)
    if(!result)return json({},422)
    return json(b.action==='list'?{...result,stages}:result)
}
export default {async fetch(request,env){
    try{return await handle(request,env)}
    catch{return unavailable()}
}}
