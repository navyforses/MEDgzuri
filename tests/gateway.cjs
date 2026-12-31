// The Vercel gateway must publish only the reviewed files.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {execFileSync}=require('node:child_process')
const git=(...args)=>execFileSync('git',['ls-files','-co',...args],{encoding:'utf8'}).trim().split('\n').filter(Boolean)
const ignored=new Set(git('-i','--exclude-from=.vercelignore'))
const uploaded=git('--exclude-standard').filter(f=>fs.existsSync(f)&&!ignored.has(f)).sort()
assert.deepEqual(uploaded,['.gitignore','.vercelignore','api/catalog-client.mjs','api/public-catalog.mjs',
  'gateway/saint-alphonsus-contact.html','gateway/status.txt','vercel.json'])
// A merge of handoff/live-site once replaced the public key with its marker and broke the catalog.
assert.match(fs.readFileSync('api/public-catalog.mjs','utf8'),/const publishableKey = 'sb_publishable_[\w-]+'/)
const config=JSON.parse(fs.readFileSync('vercel.json','utf8'))
assert.equal(config.outputDirectory,'gateway')
for(const route of config.routes){
  const api=/^\/api\/(.+)$/.exec(route.dest)
  if(api)assert.ok(uploaded.includes('api/'+api[1]+'.mjs'),route.dest)
}
assert.doesNotMatch(git('--exclude-standard').filter(f=>fs.existsSync(f)&&/\.(m?js|cjs|jsonc?|html)$/.test(f))
  .map(f=>fs.readFileSync(f,'utf8')).join('\n'),/sb_secret_[A-Za-z0-9_-]{8}/)
console.log('Gateway publishes 7 reviewed files')
