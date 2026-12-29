import sources from '../lib/sources.js'
import dictionary from '../lib/translations.js'
const {CT,HW,trial,fund,valid,digest,load}=sources
function prepare(item){
    if(item.original){
        item.hash=digest(item.original)
        if(valid(item.original,dictionary[item.hash]))item.ka=dictionary[item.hash]
    }
    return item
}
async function rpc(env,report=null){
    const res=await fetch(env.SUPABASE_URL+'/rest/v1/rpc/mg_check',{
        method:'POST',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'content-type':'application/json'},
        body:JSON.stringify({secret:env.MG_CHECK_TOKEN,report}),redirect:'manual',signal:AbortSignal.timeout(10000)
    })
    if(!res.ok)throw Error('Check RPC status '+res.status)
    return res.json()
}
export default {async scheduled(event,env){
    if(env.MG_SCHEDULER!=='cloudflare'||env.MG_PROCESS_ENABLED!=='true')return
    if(!env.MG_CHECK_TOKEN||!env.SUPABASE_PUBLISHABLE_KEY||!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL)
        ||env.MG_PRIVATE_DB_URL||env.SUPABASE_SERVICE_KEY||env.MG_PAGE_TOKEN)throw Error('Invalid worker bindings')
    const config=await rpc(env)
    const result=[]
    for(const source of config.sources??[]){
        const items=[]
        let ok=false
        try{
            if(source==='ctg'){
                const ids=[...new Set([...config.ids,'NCT07455396'])]
                const data=JSON.parse(await load(CT+'?filter.ids='+ids.join(',')+'&pageSize=10'))
                for(const study of data.studies){
                    const item=trial(study)
                    if(ids.includes(item.id))items.push(prepare(item))
                }
                const found=JSON.parse(await load(CT+'?filter.advanced=AREA%5BStudyType%5DINTERVENTIONAL&filter.overallStatus=RECRUITING,NOT_YET_RECRUITING,ACTIVE_NOT_RECRUITING,ENROLLING_BY_INVITATION&sort=LastUpdatePostDate:desc&pageSize=3'))
                for(const study of found.studies){
                    const item=trial(study)
                    if(items.length<10&&item.original&&!ids.includes(item.id))items.push(prepare(item))
                }
                ok=ids.every(id=>items.some(item=>item.id===id))
            }else if(source==='hw-cll'){
                const page=await fetch(HW,{redirect:'manual',signal:AbortSignal.timeout(8000),
                    headers:{'User-Agent':'MedGzuri/1.0 (+https://medgzuri.com/)','Accept':'text/html'}})
                if(!page.ok)throw Error('HealthWell unavailable')
                const item=fund(await page.text())
                items.push(prepare(item))
                ok=item.status!=='UNKNOWN'
            }
        }catch{ok=false}
        result.push(await rpc(env,{source,items,ok}))
    }
    return result
}}
