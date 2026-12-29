const assert=require('node:assert/strict')
const fs=require('node:fs')
const files=['index.html','dashboard.html','catalog.js','dashboard.js','catalog.css','med.css','icon.svg']
assert.deepEqual(fs.readdirSync('public-site').sort(),files.sort())
for(const name of files){
 const text=fs.readFileSync('public-site/'+name,'utf8')
 assert.doesNotMatch(text,/\/(?:crm|product|login|grantkit|admin|intake|api)\b/i)
 assert.doesNotMatch(text,/sb_secret_|sb_publishable_|SUPABASE_SERVICE_KEY/)
}
assert.equal(require('../vercel.json').outputDirectory,'gateway')
assert.ok(fs.readFileSync('.vercelignore','utf8').includes('api/'))
assert.equal(JSON.parse(fs.readFileSync('wrangler.jsonc')).assets.directory,'public-site')
console.log('Catalog-only release verified')
