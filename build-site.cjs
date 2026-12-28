const fs=require('node:fs')
fs.mkdirSync('web-dist',{recursive:true})
const assets='index.html med.css catalog.css catalog.js dashboard.html dashboard.js icon.svg manifest.json admin.html login.html product.html qa.html crm.html auth-guard.js brand-config.js chatbot.js'
for(const file of assets.split(' '))fs.copyFileSync(file,'web-dist/'+file)
