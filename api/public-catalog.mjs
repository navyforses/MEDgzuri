// Public, read-only catalog. Keep trials and older records from the site upstream.
const programs = 'https://cuqzwtzeenynqpitknzz.supabase.co/rest/v1/rpc/medgzuri_published_programs_v3'
const publishableKey = 'sb_publishable_vefqX4xHI0TQirb8WObpfQ_Hnmv-ef8'
async function readPrograms() {
  const result = []
  for (let offset=0; ; ) {
    const response = await fetch(programs+'?limit=500&offset='+offset, {
      headers:{apikey:publishableKey},redirect:'error',signal:AbortSignal.timeout(12000)
    })
    if (!response.ok) throw Error('Catalog unavailable')
    const rows = await response.json()
    if (!Array.isArray(rows)) throw Error('Invalid public catalog')
    result.push(...rows)
    if (rows.length<500) return result
    offset += rows.length
  }
}
export default async function catalog(req,res) {
  if (new URL(req.url,'https://medgzuri.com').searchParams.get('kind')==='social') {
    try {
      const result = await fetch(new URL('medgzuri_social_programs',programs), {
        headers:{apikey:publishableKey},redirect:'error',signal:AbortSignal.timeout(12000)
      })
      if(!result.ok) throw Error()
      const entries=await result.json()
      if(!Array.isArray(entries)||entries.some(e=>!/^MG-SOC-[a-f0-9]{32}$/.test(e.id))) throw Error()
      res.setHeader('Cache-Control','public, max-age=0, s-maxage=30')
      res.setHeader('X-Content-Type-Options','nosniff')
      return res.status(200).json(entries)
    } catch { return res.status(503).json({error:'Social programmes temporarily unavailable'}) }
  }
  const [base, current] = await Promise.all([
    fetch('https://medgzuri-site.jincharadzeshako.workers.dev/mg-api/catalog',{redirect:'error'}).then(r=>r.ok?r.json():null).catch(()=>null),
    readPrograms().catch(()=>null)
  ])
  if (!Array.isArray(base)||!current) return res.status(503).json({error:'Catalog temporarily unavailable'})
  const rows = base.filter(r=>!(r.schemaVersion===3 && r.kind==='fund' && r.id.startsWith('MG-SYNC-')))
  const ids = new Set(rows.map(r=>r.id))
  for (const r of current) {
    if (r.schemaVersion!==3 || r.kind!=='fund' || r.verification_status!=='Published' ||
      !/^MG-SYNC-[a-f0-9]{32}$/.test(r.id) || ids.has(r.id) || !(Date.parse(r.validUntil)>Date.now())) continue
    ids.add(r.id)
    rows.push(r)
  }
  res.setHeader('Cache-Control','public, max-age=0, s-maxage=30, stale-while-revalidate=30')
  res.setHeader('Content-Type','application/json; charset=utf-8')
  res.setHeader('X-Content-Type-Options','nosniff')
  if(req.method==='HEAD') return res.end()
  res.write('[')
  for(let i=0;i<rows.length;i+=100) res.write((i?',':'')+JSON.stringify(rows.slice(i,i+100)).slice(1,-1))
  res.end(']')
}
