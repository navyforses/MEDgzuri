// Restore equal strings before running the unmodified client checks.
// Never invent a source for an absent key.
function unpack43(r){
 if(r?.preview43!==true)return r
 if(r.schemaVersion!==3||r.kind!=='fund'||!/^MG-SYNC-[a-f0-9]{32}$/.test(r.id)||!r.original||!r.sources||!r.en||!r.ka||!r.contact)throw Error('Invalid preview')
 const original={...r.original},sources={...r.sources}
 for(const key in original)if(Array.isArray(original[key])){
  if(original[key].length||!Object.hasOwn(r.en,key)||typeof r.en[key]!=='string')throw Error('Invalid text reference')
  original[key]=r.en[key]
 }
 for(const key in sources)if(Array.isArray(sources[key])){
  const ref=sources[key]
  if(ref.length!==1||!(ref[0]===0||ref[0]===1))throw Error('Invalid source reference')
  sources[key]=ref[0]===0?r.original_url:r.contact.source
 }
 return {...r,original,sources}
}
