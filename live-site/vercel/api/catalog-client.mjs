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
    .replace("function verifiedCard(r,", `function sourceOnly(r){
  return r.schemaVersion===3 && r.kind==='fund' && r.cardType==='program' &&
    r.source_status==='CONTACT' && r.contactUnavailable===true && r.contact==null &&
    safeSource(r.original_url) && r.sources?.['original.contact']==null &&
    [r.original,r.ka,r.en].every(x=>x && x.contact==null)
}
function verifiedCard(r,`)
    .replace("contact42(r)&&src['original.contact']===r.contact.source&&", "(sourceOnly(r)||(contact42(r)&&src['original.contact']===r.contact.source))&&")
    .replace("validContact(r.contact)&&src['original.contact']===r.contact.source&&", "(sourceOnly(r)||(validContact(r.contact)&&src['original.contact']===r.contact.source))&&")
    .replace("['form','page'].includes(r.contact.kind)", "['form','page'].includes(r.contact?.kind)")
    .replace("function channel(root,r){", `function channel(root,r){
 if(sourceOnly(r)){
   const wrap=add(root,'div','',{className:'contact24'})
   if(r.machineTranslated && document.documentElement.lang==='en') add(wrap,'small','Automatic translation from Georgian. Check the source for exact terms.')
   add(wrap,'p',t('საკონტაქტო ინფორმაცია ორგანიზაციასთან დასაზუსტებელია.','Contact details need to be confirmed with the organisation.'))
   add(wrap,'a',t('პროგრამის წყარო ↗','Programme source ↗'),{href:r.original_url,rel:'noreferrer noopener',className:'proof24'})
   return
 }`)
  res.setHeader('Content-Type','application/javascript; charset=utf-8')
  res.setHeader('Cache-Control','public, max-age=60, s-maxage=120')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.status(200).end(req.method==='HEAD'?undefined:client)
}
