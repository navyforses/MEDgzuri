const {transaction,publish}=require('./catalog')
const {valid}=require('./sources')
const stages=['ახალი მოთხოვნა','დოკუმენტები მოსამზადებელია','მომხმარებლის დასადასტურებელი','გაგზავნილი','დამატებითი ინფორმაცია მოთხოვნილია','გადაწყვეტილება მიღებულია']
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
module.exports={manage}
