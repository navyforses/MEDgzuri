// Serve the current production client, retaining upstream UI changes.
export default async function catalogClient(req, res) {
  const upstream = await fetch('https://medgzuri-site.jincharadzeshako.workers.dev/catalog.js?v=27', {redirect:'error'})
  if (!upstream.ok || !/javascript/.test(upstream.headers.get('content-type')||'')) {
    return res.status(502).end()
  }
  const client = (await upstream.text())
    .replace('until-check<=27*3600000','until-check<=720*3600000')
    .replace("c.kind==='form' && safeSource(c.value)", "(c.kind==='form'||(c.kind==='page'&&c.source===c.value)) && safeSource(c.value)")
    .replace("r.contact.kind==='form'&&r.contact.value===o.apply", "['form','page'].includes(r.contact.kind)&&r.contact.value===o.apply")
    .replace("c.kind==='form'?t('საკონტაქტო ფორმა'", "c.kind==='page'?t('საკონტაქტო გვერდი','Contact page'):c.kind==='form'?t('საკონტაქტო ფორმა'")
  res.setHeader('Content-Type','application/javascript; charset=utf-8')
  res.setHeader('Cache-Control','public, max-age=60, s-maxage=120')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.status(200).end(req.method==='HEAD'?undefined:client)
}
