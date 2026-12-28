// One-shot CLI. Supply only the worker database login in the timer environment.
const {Client}=require('pg')
const {job}=require('./catalog')
async function run(env=process.env){
    if(env.MG_PROCESS_ENABLED!=='true'||env.MG_SCHEDULER!=='host')return 'disabled'
    if(!env.MG_WORKER_DB_URL||env.MG_PRIVATE_DB_URL||env.SUPABASE_SERVICE_KEY||env.MG_READER_DB_URL)
        throw Error('worker requires a separate environment')
    const db=new Client({connectionString:env.MG_WORKER_DB_URL,ssl:{rejectUnauthorized:true},
        connectionTimeoutMillis:5000,statement_timeout:8000})
    try{
        await db.connect()
        await db.query('set role mg_worker')
        return await job(db)
    }finally{await db.end()}
}
if(require.main===module)run().then(console.log).catch(()=>{console.error('catalog job failed');process.exitCode=1})
module.exports={run}
