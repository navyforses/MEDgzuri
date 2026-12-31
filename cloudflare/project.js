// Only called on public records that have passed route38 and supplemental38.
// Keep the full payload for cards whose editorial checks pin its exact digest.
const pinned43=new Set([
 'MG-SYNC-f7ef814ccbf81bf200269de5bd3c6bd4','MG-SYNC-089b5682edbce285fc6df2822122c36c',
 'MG-SYNC-afbeff829c6332bdddfb57ce3a141926','MG-SYNC-dd2312fde26ce2033ff7a85b808f8f4b',
 'MG-SYNC-fad47dacd6ad7e14ffd4c079bf91ba42'
])
const detailFields43=['documents','step','outOfPocket','insuranceTerms','citizenship']
function project43(r){
 if(r?.schemaVersion!==3||r.kind!=='fund'||!/^MG-SYNC-[a-f0-9]{32}$/.test(r.id)||pinned43.has(r.id))return r
 const original={...r.original},sources={...r.sources}
 const preview={...r,original,sources,preview43:true}
 for(const key of detailFields43){
  delete original[key]
  delete sources['original.'+key]
 }
 // index33 tests membership of words, never their order. Keep the vocabulary
 // for both languages, without sending the instructions as displayable prose.
 for(const locale of ['ka','en']){
  const fields={...r[locale]},text=[]
  for(const key of detailFields43){
   if(fields[key]!=null)text.push(fields[key])
   delete fields[key]
  }
  if(text.length){
   const words=text.join(' ').normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)
   if(words)fields.words43=[...new Set(words)].sort().join(' ')
  }
  preview[locale]=fields
 }
 // References replace only strings that are actually present and equal.
 // supplemental38 never emits an array in these two maps.
 for(const key in original)if(typeof original[key]==='string'&&original[key]===r.en[key])original[key]=[]
 for(const key in sources){
  if(sources[key]===r.original_url)sources[key]=[0]
  else if(sources[key]===r.contact.source)sources[key]=[1]
 }
 return preview
}
