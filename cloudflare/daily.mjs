import pg from 'pg'
import catalog from '../lib/catalog.js'

// No fetch handler and no credentials for users, staff, storage or Meta.
export default {async scheduled(event,env){
    if(env.MG_SCHEDULER!=='cloudflare'||env.MG_PROCESS_ENABLED!=='true')return
    if(!env.MG_WORKER_DB_URL||env.MG_PRIVATE_DB_URL||env.SUPABASE_SERVICE_KEY||env.MG_PAGE_TOKEN)
        throw Error('Invalid worker bindings')
    const db=new pg.Client({connectionString:env.MG_WORKER_DB_URL,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:5000,statement_timeout:8000})
    try{
        await db.connect()
        await db.query('set role mg_worker')
        await catalog.job(db)
    }finally{await db.end()}
}}
