const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const code=fs.readFileSync('public-site/catalog.js','utf8')
const ctx={URLSearchParams,location:{search:''},document:{getElementById:()=>({classList:{add(){}}}),querySelector:()=>({})}}
vm.runInNewContext(code.slice(0,code.indexOf('function directory(')),ctx)
const record={original:{country:'United States, France, Germany, Georgia',age:'6 Months – 12 Years',disease:'test'},ka:{disease:'ტესტი'}}
for(const country of ['აშშ','საფრანგეთი','გერმანია','საქართველო','France','FR','US'])assert.ok(ctx.matches(record,{country}),country)
assert.ok(!ctx.matches(record,{country:'იტალია'}))
assert.ok(ctx.matches(record,{disease:'ტესტი',age:'12',country:'გერმანია'}))
for(const age of ['0','13','-2','bad'])assert.ok(!ctx.matches(record,{age}))
record.original.age='18 Years – '
assert.ok(ctx.matches(record,{age:'70'}))
assert.ok(!ctx.matches(record,{age:'17'}))
record.original.age=' – 11 Years'
assert.ok(ctx.matches(record,{age:'0'}))
record.original.age=' – '
assert.ok(!ctx.matches(record,{age:'10'}))
record.original.country='US'
assert.ok(ctx.matches(record,{country:'აშშ'}))
const active=['RECRUITING','ACTIVE_NOT_RECRUITING','ENROLLING_BY_INVITATION','NOT_YET_RECRUITING']
for(const source_status of [...active,'COMPLETED','UNKNOWN','SUSPENDED','TERMINATED','WITHDRAWN','OPEN']){
    for(const type of ['INTERVENTIONAL','OBSERVATIONAL','EXPANDED_ACCESS',undefined]){
        assert.equal(ctx.eligible({id:'NCT00000001',source_id:'ctg',original:{type},source_status}),active.includes(source_status)&&type==='INTERVENTIONAL')
    }
}
assert.ok(ctx.eligible({id:'IE-CHILD',source_id:'ie-child',source_status:'OPEN',original:{apply:'https://www.cancer.ie/'}}))
assert.equal(vm.runInNewContext('new Set(statuses.values()).size',ctx),4)
console.log('Catalog filter scenarios passed')
