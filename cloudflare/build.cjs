const fs=require('node:fs')
const path=require('node:path')
const dir=path.join(__dirname,'site')
fs.mkdirSync(dir,{recursive:true})
const files=['index.html','icon.svg','catalog.js','catalog.css','dashboard.html','dashboard.js','auth-guard.js','login.html','med.css']
for(const name of fs.readdirSync(dir))if(!files.includes(name))throw Error('Unexpected public asset: '+name)
for(const name of files){
    const src=name==='login.html'?__dirname:['icon.svg','auth-guard.js'].includes(name)?path.dirname(__dirname):path.join(__dirname,'ui')
    let content=fs.readFileSync(path.join(src,name),'utf8')
    if(name==='index.html')content=content.replace('href="/product"','href="/dashboard"').replace('ჩემი ანგარიში','ჩემი პანელი')
    fs.writeFileSync(path.join(dir,name),content)
}
