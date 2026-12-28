const {Client}=require('pg')
const {authenticateUser}=require('./auth')
const {getServiceClient}=require('./supabase')
const {leadsRateLimiter,getClientIp,isValidEmail}=require('./security')
const {job}=require('./catalog')
const {manage}=require('./catalog-manage')
async function staff(req,client){
    if(!client)return null
    const {user}=await authenticateUser(req,client)
    if(!user)return null
    const {data}=await client.from('profiles').select('role').eq('id',user.id).single()
    return ['admin','operator'].includes(data?.role)?data.role:null
}
async function support(db,b){
    if(b.consent!==true||!isValidEmail(b.email)||b.email.length>254||typeof b.id!=='string'||
        Object.keys(b).some(k=>!['action','id','email','consent'].includes(k)))throw Error('invalid')
    await db.query(`insert into mg.requests(record_id,email) select id,$2 from mg.published
      where id=$1 on conflict do nothing`,[b.id,b.email.trim().toLowerCase()])
}
async function handler(req,res){
    res.setHeader('Cache-Control','private, no-store')
    const b=req.body||{}, env=process.env
    const cron=req.method==='GET'&&env.CRON_SECRET&&req.headers.authorization==='Bearer '+env.CRON_SECRET
    const read=req.method==='GET'&&!cron
    if(!read&&!cron&&(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json')))return res.status(405).end()
    if(cron&&(env.MG_PROCESS_ENABLED!=='true'||env.MG_SCHEDULER!=='vercel'))return res.json({state:'disabled'})
    if(!cron&&!read&&leadsRateLimiter(getClientIp(req)))return res.status(429).end()
    const url=cron?env.MG_WORKER_DB_URL:read?env.MG_READER_DB_URL:env.MG_PRIVATE_DB_URL
    if(!url)return res.status(503).json({error:'unavailable'})
    let db
    try{
        const role=read||cron||b.action==='support'?null:await staff(req,getServiceClient())
        if(!read&&!cron&&b.action!=='support'&&!role)return res.status(403).end()
        db=new Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:8000,ssl:{rejectUnauthorized:true}})
        await db.connect()
        if(read){
            await db.query('set role mg_reader')
            return res.json((await db.query('select * from mg.published order by published_at desc')).rows)
        }
        if(cron){
            await db.query('set role mg_worker')
            return res.json({state:await job(db)})
        }
        await db.query('set role mg_staff')
        if(b.action==='support')await support(db,b)
        else {
            const result=await manage(db,b,role)
            if(b.action==='list')return res.json(result)
        }
        return res.json({ok:true})
    }catch(err){
        console.error('catalog request failed',err.code||'validation')
        return res.status(422).json({error:'ვერ შესრულდა'})
    }finally{if(db)await db.end()}
}
module.exports=Object.assign(handler,{staff,manage,support})
