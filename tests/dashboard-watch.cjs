const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const ctx={document:{querySelector:()=>({}),addEventListener(){}},window:{addEventListener(){}},performance}
const code=fs.readFileSync('cloudflare/assets/dashboard.js','utf8')
vm.runInNewContext(code.slice(0,code.indexOf("$('#refresh').onclick")),ctx)
const slots=Array.from({length:72},(_,i)=>ctx.slotTime(i))
assert.equal(new Set(slots).size,72)
assert.equal(slots[0],'04:03')
assert.equal(slots[27],'13:03')
assert.equal(slots[60],'00:03')
assert.equal(slots[71],'03:43')
const s={enabled:true,health:'OK',last_attempt:new Date().toISOString(),rules:{}}
assert.equal(ctx.watchState(s),'waiting')
s.health='Needs recheck'
assert.equal(ctx.watchState(s),'unavailable')
Object.assign(s.rules,{cron_at:s.last_attempt,result:'review'})
assert.equal(ctx.watchState(s),'first')
s.rules.baseline='abc'
assert.equal(ctx.watchState(s),'review')
s.rules.result='unchanged'
assert.equal(ctx.watchState(s),'unchanged')
s.last_attempt='2001-01-01'
assert.equal(ctx.watchState(s),'late')
s.enabled=false
assert.equal(ctx.watchState(s),'off')
console.log('72 slots and 7 monitoring states OK')
