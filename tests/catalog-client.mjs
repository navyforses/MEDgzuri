// The gateway patches the live client by text replacement, and a missed match is silent.
// Run it on the client in this repository and check that the visible parts are there.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import handler from '../api/catalog-client.mjs'
const source=readFileSync(new URL('../cloudflare/assets/catalog.js',import.meta.url),'utf8')
globalThis.fetch=async()=>new Response(source,{headers:{'content-type':'text/javascript'}})
let status,client
await handler({method:'GET'},{setHeader(){},status(n){status=n;return this},end(body){client=body}})
assert.equal(status,200)
for(const part of ['async function socialView(){',"function display(){\n socialAbort?.abort()","if(p.get('kind')==='social')",
  "if(kind==='social'){edited38=null","function syncView30(){if(kind==='social')return;","get('kind')==='social')display()",'function sourceOnly(r){'])
  assert.equal(client.split(part).length,2,part)
assert.match(client,/\.soc57\{display:block;/,'Every section is a flex row by default')
assert.doesNotMatch(client,/['"]style['"],`/,'Inline style elements are blocked by the page policy')
const dir=mkdtempSync(join(tmpdir(),'mg-client-'))
try{
  writeFileSync(join(dir,'client.mjs'),client)
  execFileSync(process.execPath,['--check',join(dir,'client.mjs')])
}finally{rmSync(dir,{recursive:true})}
console.log('Gateway client patches apply')
