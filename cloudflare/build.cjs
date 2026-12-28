const fs=require('node:fs')
const path=require('node:path')
const dir=path.join(__dirname,'site')
fs.mkdirSync(dir,{recursive:true})
const files=['index.html','icon.svg','catalog.js','catalog.css','dashboard.html','dashboard.js','auth-guard.js','login.html']
for (const name of fs.readdirSync(dir)) if (!files.includes(name)) throw Error('Unexpected public asset: '+name)
for (const name of files){
    const src=name==='login.html'?__dirname:path.dirname(__dirname)
    let content=fs.readFileSync(path.join(src,name),'utf8')
    if(name==='index.html')content=content.replace('<a href="/classic">სხვა სერვისები</a> · <a href="/product">ჩემი პანელი</a>','<a href="/dashboard">მართვა</a>')
    if(name==='dashboard.html')content=content.replace(/<a href="\/admin">.*?<\/nav>/,'</nav>')
    fs.writeFileSync(path.join(dir,name),content)
}
