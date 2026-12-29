const fs=require('node:fs')
fs.mkdirSync('web-dist',{recursive:true})
const assets='index.html med.css catalog.css catalog.js dashboard.html dashboard.js icon.svg manifest.json admin.html login.html product.html qa.html crm.html auth-guard.js brand-config.js chatbot.js'
for(const file of fs.readdirSync('web-dist',{withFileTypes:true})){
    if(!file.isFile()||!assets.split(' ').includes(file.name))throw Error('Unexpected public asset')
}
for(const file of assets.split(' '))fs.copyFileSync(file,'web-dist/'+file)
// QA reads a fixed snapshot inside the Worker. Never copy server files to web-dist.
const files = {}
for(const name of [...assets.split(' '),'vercel.json','lib/supabase.js','db/schema.sql',...fs.readdirSync('api').filter(x=>x.endsWith('.js')).map(x=>'api/'+x)]){
    files['/'+name]={size:fs.statSync(name).size}
    if(assets.split(' ').includes(name)||['vercel.json','api/search.js'].includes(name))files['/'+name].text=fs.readFileSync(name,'utf8')
}
fs.writeFileSync('edge-files.json',JSON.stringify(files))
