const {trial,fund,valid,digest,load,CT,HW}=require('./sources')
const dictionary=require('./translations')
const review='Needs recheck', closed='Closed/Archived'
async function transaction(db,fn){
    await db.query('begin')
    try {const result=await fn(); await db.query('commit'); return result}
    catch(e){await db.query('rollback');throw e}
}
async function ingest(db,x,auto=false){
    return transaction(db,async()=>{
        const old=(await db.query('select * from mg.records where id=$1 for update',[x.id])).rows[0]
        if(old && (old.source_id!==x.source||old.original_url!==x.url) && x.original)throw Error('identity mismatch')
        if(!x.original){
            if(old) await db.query(`update mg.records set verification_status=$2,source_status=$3,
                last_checked_at=now(),source_updated_at=coalesce($4,source_updated_at) where id=$1`,
                [x.id,x.closed?closed:review,x.status,x.updated||null])
            return
        }
        const hash=x.expires?digest([x.original,x.expires]):digest(x.original)
        if(old?.verification_status===closed && old.source_status===x.status)return
        if(old?.content_hash===hash && old.source_status===x.status){
            await db.query('update mg.records set last_checked_at=now(),source_updated_at=$2 where id=$1',[x.id,x.updated||null])
            return
        }
        const ka=dictionary[hash], ok=valid(x.original,ka)
        const state=ok?(auto?'Verified':'Pending review'):review
        await db.query(`insert into mg.records(id,source_id,original_url,source_status,source_updated_at,
            verification_status,original,ka,content_hash,issue,expires_at)
            values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
            on conflict(id) do update set source_status=$4,source_updated_at=$5,verification_status=$6,
            original=$7,ka=$8,content_hash=$9,issue=$10,expires_at=$11,last_checked_at=now(),revision=mg.records.revision+1`,
            [x.id,x.source,x.url,x.status,x.updated||null,state,x.original,ok?ka:null,hash,ok?null:'translation',x.expires||null])
        if(state==='Verified') await publish(db,x.id)
    })
}
function message(r){
    return [r.ka.title,r.ka.disease+' • '+r.original.country,r.ka.type,
        r.source_status==='OPEN'?'განაცხადები მიიღება. პირობები გადაამოწმეთ ორგანიზაციასთან.':
        'მონაწილეთა მიღება მიმდინარეობს. ხარჯების დაფარვა კვლევის გუნდთან დასაზუსტებელია.',
        r.expires_at?'ვადა '+new Date(r.expires_at).toISOString().slice(0,10):'',
        'https://medgzuri.com/?id='+encodeURIComponent(r.id)].filter(Boolean).join('\n')
}
// Caller owns the transaction. Publication and the outbox entry must commit together.
async function publish(db,id){
    const r=(await db.query(`update mg.records set verification_status='Published',published_at=now()
      where id=$1 and verification_status='Verified' and source_status in ('OPEN','RECRUITING')
      and last_checked_at>now()-interval '72 hours' and (expires_at is null or expires_at>now()) returning *`,[id])).rows[0]
    if(!r||!valid(r.original,r.ka)) throw Error('unverified')
    const prior=(await db.query('select message from mg.queue where record_id=$1 and result in (\'sent\',\'sending\',\'failed\') order by revision desc limit 1',[id])).rows[0]
    if(prior?.message!==message(r))
        await db.query('insert into mg.queue(record_id,revision,message) values($1,$2,$3) on conflict do nothing',[id,r.revision,message(r)])
}
async function social(db,c,env=process.env,request=fetch){
    const live=c.facebook && env.MG_FB_LIVE==='true' && env.VERCEL_ENV==='production'
    const {MG_PAGE_ID:id,MG_PAGE_TOKEN:token,MG_GRAPH_VERSION:v}=env
    const base='https://graph.facebook.com/'+v
    const headers={Authorization:'Bearer '+token}
    if(live){
        if(!token||!/^\d+$/.test(id)||!/^v\d+\.\d+$/.test(v)||env.MG_CONFIRMED_PAGE_ID!==id) throw Error('configuration')
        const me=await request(base+'/me?fields=id,name',{headers,signal:AbortSignal.timeout(6000),redirect:'error'})
        const page=await me.json()
        if(!me.ok||page.id!==id||page.name!=='MedGzuri') throw Error('wrong page')
    }
    const rows=(await db.query(`select q.* from mg.queue q join mg.published p on p.id=q.record_id and p.revision=q.revision
      where result in ('queued','dry-run') order by p.published_at limit $1`,[c.daily_max])).rows
    for(const r of rows){
        const args=[r.record_id,r.revision]
        if(!live || r.result==='queued'){
            await db.query("update mg.queue set result='dry-run' where record_id=$1 and revision=$2 and result='queued'",args)
            continue
        }
        const claim=await db.query(`update mg.queue set result='sending',attempted_at=now()
          where record_id=$1 and revision=$2 and result='dry-run'
          and exists(select from mg.published where id=$1 and revision=$2)
          and (select count(*) from mg.queue where attempted_at>now()-interval '24 hours')<$3
          and (select enabled and facebook from mg.settings) returning message`,[...args,c.daily_max])
        if(!claim.rows.length) continue
        // Never retry an uncertain POST. Reconcile with Meta first.
        try{
            const res=await request(base+'/'+id+'/feed',{method:'POST',headers,body:new URLSearchParams({message:r.message}),redirect:'error',signal:AbortSignal.timeout(8000)})
            const post=await res.json()
            if(!res.ok||!post.id) throw Error()
            await db.query("update mg.queue set result='sent',posted_at=now(),post_id=$3 where record_id=$1 and revision=$2",[...args,post.id])
        }catch{
            await db.query("update mg.queue set result='failed',error='check Meta before retry' where record_id=$1 and revision=$2",args)
        }
    }
}
async function job(db){
    if(!(await db.query('select pg_try_advisory_lock(826407) as ok')).rows[0].ok) return 'busy'
    // The dedicated connection is closed by the handler, releasing its session lock.
    const c=(await db.query('select * from mg.settings')).rows[0]
    if(!c.enabled) return 'disabled'
    const start=Date.now()
    const sources=(await db.query("select source_id from mg.sources where enabled and source_id in ('ctg','hw-cll')")).rows
    for(const {source_id:s} of sources){
        try{
            const accept=x=>ingest(db,x,c.auto_sources.includes(s))
            if(s==='hw-cll'){
                const x=fund(await load(HW))
                await accept(x)
                if(x.status==='UNKNOWN') throw Error()
            }else{
                const ids=(await db.query(`select id from mg.records where source_id='ctg' and verification_status<>'Closed/Archived'
                  order by (published_at is null),last_checked_at nulls first limit 40`)).rows.map(r=>r.id)
                if(!ids.includes('NCT07455396')) ids.push('NCT07455396')
                const tracked=JSON.parse(await load(CT+'?filter.ids='+ids.join(',')+'&pageSize=50'))
                for(const row of tracked.studies) await accept(trial(row))
                if(tracked.studies.length!==ids.length) throw Error()
                const found=JSON.parse(await load(CT+'?filter.overallStatus=RECRUITING&sort=LastUpdatePostDate:desc&pageSize=15'))
                for(const row of found.studies){
                    if(Date.now()-start>140000) throw Error()
                    const x=trial(row)
                    if(x.original&&!ids.includes(x.id)) await accept(x)
                }
            }
            await db.query("update mg.sources set last_success=now(),health='OK' where source_id=$1",[s])
        }catch{
            console.error('catalog source check failed',s)
            await db.query("update mg.sources set health='Needs recheck' where source_id=$1",[s])
        }
    }
    await db.query("update mg.records set verification_status='Closed/Archived' where expires_at<=now()")
    await social(db,c)
    return 'checked'
}
module.exports={ingest,transaction,publish,social,job}
