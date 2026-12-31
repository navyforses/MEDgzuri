import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
let n=0
globalThis.fetch=async()=>{n++;throw Error('Network disabled')}
const {default:worker}=await import(pathToFileURL(process.argv[2]).href)
const out={}
for(const path of ['/','/?lang=en','/?kind=trial&lang=en','/?kind=trial&lang=ka','/?kind=fund&lang=en','/catalog.js','/catalog-v043.js','/catalog-v043b.js','/catalog.css','/icon.svg','/logo.svg','/logo-small.svg','/logo-light.svg','/dashboard','/med.css','/privacy','/privacy-en','/privacy.css']){
 const r=await worker.fetch(new Request('https://qa.test'+path),{})
 assert.equal(r.status,200)
 out[path]={headers:Object.fromEntries(r.headers),body:await r.text()}
}
assert.equal(n,0)
process.stdout.write(JSON.stringify(out))
