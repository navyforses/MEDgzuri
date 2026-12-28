const {Client}=require('pg')
const {authenticateUser}=require('./auth')
const {getServiceClient}=require('./supabase')
const {leadsRateLimiter,getClientIp,isValidEmail}=require('./security')
const {transaction,job,publish}=require('./catalog')
const {valid}=require('./sources')
const stages=['ახალი მოთხოვნა','დოკუმენტები მოსამზადებელია','მომხმარებლის დასადასტურებელი','გაგზავნილი','დამატებითი ინფორმაცია მოთხოვნილია','გადაწყვეტილება მიღებულია']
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
async function manage(db,b,role){
    if(!['admin','operator'].includes(role))throw Error('forbidden')
    if(b.action==='list'){
        const requests=(await db.query('select * from mg.requests where erase_after>now() order by consent_at desc')).rows
        if(role==='operator')return {requests,stages}
        const result={requests,stages}
        for(const table of ['sources','records','settings','queue'])
            result[table]=(await db.query('select * from mg.'+table)).rows
        return result
    }
    if(b.action==='stage'&&Number.isInteger(b.stage)&&stages[b.stage])
        return db.query('update mg.requests set stage=$1 where id=$2 and erase_after>now()',[b.stage,b.id])
    if(role!=='admin')throw Error('forbidden')
    if(b.action==='settings'){
        if(!Array.isArray(b.auto)||b.auto.some(x=>!['ctg','hw-cll'].includes(x)))throw Error()
        return db.query('update mg.settings set enabled=$1,facebook=$2,daily_max=$3,auto_sources=$4',
            [b.enabled===true,b.facebook===true,b.max,b.auto])
    }
    if(b.action==='toggle')return db.query("update mg.sources set enabled=$1 where source_id=$2 and source_id in ('ctg','hw-cll')",[b.enabled===true,b.id])
    if(b.action==='fund'){
        const source=(await db.query("select * from mg.sources where source_id=$1 and kind<>'trial' and enabled=false",[b.source])).rows[0]
        if(!source||b.source==='hw-cll'||!/^F-[A-Z0-9-]{2,45}$/.test(b.id)||b.checked!==true)throw Error()
        const url=new URL(b.url),apply=new URL(b.apply)
        for(const target of [url,apply]){
            if(target.protocol!=='https:'||target.hostname!==new URL(source.url).hostname||target.pathname==='/'||target.username||target.password)throw Error()
        }
        const original={organization:source.owner_name,country:source.country,apply:apply.href}
        for(const key of ['title','type','criteria','disease']){
            if(typeof b[key]!=='string'||!b[key].trim())throw Error()
            original[key]=b[key].trim()
        }
        await require('./catalog').ingest(db,{id:b.id,source:b.source,status:'OPEN',original,url:url.href,expires:b.expires||null})
        return
    }
    if(b.action==='add'&&/^NCT[0-9]{8}$/.test(b.id))
        return db.query(`insert into mg.records(id,source_id,original_url,source_status,verification_status,original,content_hash,last_checked_at)
          values($1,'ctg',$2,'UNKNOWN','Pending review','{}','pending',null) on conflict do nothing`,[b.id,'https://clinicaltrials.gov/study/'+b.id])
    await transaction(db,async()=>{
        const r=(await db.query('select * from mg.records where id=$1 and revision=$2 for update',[b.id,b.revision])).rows[0]
        if(!r)throw Error()
        if(b.action==='edit'&&r.verification_status==='Published')
            await db.query("update mg.records set verification_status='Pending review',revision=revision+1 where id=$1",[b.id])
        else if(b.action==='archive')await db.query("update mg.records set verification_status='Closed/Archived' where id=$1",[b.id])
        else if(b.action==='verify'&&['Pending review','Needs recheck','Verified'].includes(r.verification_status)&&
            ['RECRUITING','OPEN'].includes(r.source_status)&&valid(r.original,b.ka)){
            const k=Object.fromEntries(['title','type','criteria','disease','residence','documents'].filter(f=>typeof b.ka[f]==='string').map(f=>[f,b.ka[f]]))
            await db.query("update mg.records set ka=$1,issue=null,verification_status='Verified' where id=$2",[k,b.id])
        }else if(b.action==='publish')await publish(db,b.id)
        else throw Error()
    })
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
