// Build the medgzuri-site Worker from worker.mjs and assets/. Nothing is deployed.
//   node cloudflare/build.mjs            cloudflare/site.mjs, for tests, without the key
//   node cloudflare/build.mjs --saved    cloudflare/dist/saved.mjs, for tests, with the saved cards
//   node cloudflare/build.mjs --release  cloudflare/dist/site.mjs, with SUPABASE_PUBLISHABLE_KEY
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
const marker='__HANDOFF_SUPABASE_PUBLISHABLE_KEY__'
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
// The order is part of the output, which is kept identical to the published v043 module.
const assets=[
  ["/catalog.css","text/css; charset=utf-8"],
  ["/dashboard.html","text/html; charset=utf-8"],
  ["/med.css","text/css; charset=utf-8"],
  ["/dashboard.js","text/javascript; charset=utf-8"],
  ["/catalog.js","text/javascript; charset=utf-8"],
  ["/index.html","text/html; charset=utf-8"],
  ["/icon.svg","image/svg+xml; charset=utf-8"],
  ["/logo.svg","image/svg+xml; charset=utf-8"],
  ["/logo-light.svg","image/svg+xml; charset=utf-8"],
  ["/privacy.html","text/html; charset=utf-8"],
  ["/privacy-en.html","text/html; charset=utf-8"],
  ["/privacy.css","text/css; charset=utf-8"],
]
const bundled=Object.fromEntries(assets.map(([path,mime])=>[path,[mime,read('assets'+path)]]))
let source='const bundled = '+JSON.stringify(bundled,null,2)+';\n'+read('worker.mjs')
if(source.split(marker).length!==2)throw Error('Expected the key marker exactly once')
let target='site.mjs'
if(process.argv.includes('--release')||process.argv.includes('--saved')){
  const slot='const savedFunds=[]\n'
  if(source.split(slot).length!==2)throw Error('Expected the saved cards slot exactly once')
  source=source.replace(slot,()=>'const savedFunds='+JSON.stringify(JSON.parse(read('saved-funds.json')))+'\n')
  mkdirSync(new URL('dist/',import.meta.url),{recursive:true})
  target='dist/saved.mjs'
}
if(process.argv.includes('--release')){
  if(source.includes('__PAGE__'))throw Error('Set the Facebook page in place of __PAGE__ in assets/ and gateway/')
  const key=process.env.SUPABASE_PUBLISHABLE_KEY||''
  if(!/^sb_publishable_[\w-]+$/.test(key))throw Error('Set SUPABASE_PUBLISHABLE_KEY to the publishable key, never a secret key')
  source=source.replace(marker,()=>key)
  target='dist/site.mjs'
}
writeFileSync(new URL(target,import.meta.url),source)
console.log('Built cloudflare/'+target)
