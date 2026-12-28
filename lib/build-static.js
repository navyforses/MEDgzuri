// Explicit allowlist keeps legacy builds, migrations and server code off the public origin.
const fs = require('node:fs');
fs.mkdirSync('public-site',{recursive:true});
for (const name of fs.readdirSync('.')) {
    if (/\.(html|svg)$/.test(name) || ['manifest.json','auth-guard.js','brand-config.js','chatbot.js','intake.js','catalog.js','catalog.css','dashboard.js'].includes(name))
        fs.copyFileSync(name,'public-site/'+name);
}
