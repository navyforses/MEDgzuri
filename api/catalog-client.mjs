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
    .replace('function display(){',()=>"const socialNav=add($('#trial').parentElement,'a','',{id:'social'})\nconst socialState={q:'',cat:0}\n// The page policy blocks inline style elements, so adopt a constructed sheet.\nconst socialSheet=new CSSStyleSheet()\nsocialSheet.replaceSync(`\nheader:has(#social){height:auto;min-height:74px;flex-wrap:wrap}\nheader nav:has(#social){height:auto;flex-wrap:wrap;gap:6px 20px}\nheader nav:has(#social) a{min-height:46px}\n@media(max-width:1100px){header nav:has(#social){order:3;width:100%;justify-content:space-between;gap:0 6px}header nav:has(#social) a{font-size:clamp(11px,2.4vw,14px);line-height:1.35;max-width:34%;text-align:center;justify-content:center;flex:1}header nav:has(#social) svg{display:none}}\n.soc57{display:block;margin:24px 0;line-height:1.6}\n.soc57 select{font:inherit;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:8px;max-width:100%;padding:10px}\n.soc57 .sg{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(345px,100%),1fr));gap:16px;align-items:start}\n.soc57 article{padding:20px;border:1px solid var(--line);background:var(--panel);border-radius:14px;min-width:0;overflow-wrap:anywhere}\n.soc57 h3{margin:6px 0;font-size:19px;line-height:1.45}\n.soc57 p{margin:10px 0}\n.soc57 small,.soc57 summary,.soc57 a{color:var(--green);font-weight:600;cursor:pointer}\n.soc57 small{cursor:auto}\n.soc57 a{display:inline-block;padding:10px 0;text-decoration:underline}\n.soc57 details{border-top:1px solid var(--line);padding-top:10px}\n`)\ndocument.adoptedStyleSheets=[...document.adoptedStyleSheets,socialSheet]\nasync function socialView(){\n const labels=t(['ყველა მიმართულება','განათლება და პროფესიული მომზადება','სპორტი და დასვენება','საცხოვრებელი, საკვები და ნივთები','ფინანსური და კრიზისული დახმარება'],['All categories','Education and training','Sport and recreation','Housing, food and essentials','Financial and crisis relief'])\n const title=socialNav.textContent\n document.title=title+' · MedGzuri'\n $('h1').textContent=title\n document.querySelector('meta[name=\"description\"]').content=labels.slice(1).join(' · ')\n $('.tools').hidden=$('.line').hidden=$('#layout').hidden=$('#help').hidden=true\n const box=document.createElement('section')\n box.className='soc57'\n main.prepend(box)\n const search=$('.search input')\n search.placeholder=search.title=search.ariaLabel=t('ორგანიზაცია, ადგილი ან დახმარება','Organisation, location or support')\n search.oninput=null;search.value=socialState.q\n const select=add(box,'select','',{ariaLabel:t('მიმართულება','Category')})\n labels.forEach((v,i)=>add(select,'option',v,{value:String(i)}))\n select.value=String(socialState.cat)\n add(box,'p',t('განაცხადების მიღება და საკონტაქტო ინფორმაცია ორგანიზაციასთან გადაამოწმეთ.','Confirm current intake and contact details with the organisation.'))\n const count=add(box,'h2',t('იტვირთება…','Loading…'))\n count.setAttribute('aria-live','polite')\n const grid=add(box,'div','',{className:'sg'})\n let items=[]\n function render(){\n  const q=socialState.q.trim().toLowerCase()\n  grid.replaceChildren()\n  for(const entry of items){\n   const x=entry[lang]\n   if(!x||!safeSource(entry.source)||Date.parse(entry.validUntil)<=Date.now()||socialState.cat&&entry.category!==socialState.cat)continue\n   if(![entry.organization,labels[entry.category],...Object.values(x)].join(' ').toLowerCase().includes(q))continue\n   const card=add(grid,'article')\n   add(card,'small',labels[entry.category])\n   add(card,'h3',x.title)\n   add(card,'strong',entry.organization)\n   add(card,'p',x.criteria)\n   add(card,'p',x.coverage)\n   const extra=[['residence','მდებარეობა'],['amount','ოდენობა'],['exclusions','პირობები და შეზღუდვები'],['documents','საბუთები'],['deadline','ვადა'],['how_to_apply','მიმართვის წესი']].filter(([key])=>x[key])\n   if(extra.length){\n    const d=add(card,'details')\n    add(d,'summary','დამატებითი პირობები')\n    for(const [key,label] of extra){add(d,'strong',label);add(d,'p',x[key])}\n   }\n   add(card,'a',t('პროგრამის წყარო ↗','Programme source ↗'),{href:entry.source,target:'_blank',rel:'noreferrer noopener'})\n  }\n  count.textContent=grid.childElementCount?grid.childElementCount+t(' პროგრამა',' programmes'):t('პროგრამა ვერ მოიძებნა','No matching programmes')\n }\n const update=()=>{socialState.q=search.value;socialState.cat=Number(select.value);render()}\n select.onchange=update\n search.addEventListener('input',update,{signal:socialAbort.signal})\n $('.search').onsubmit=e=>{e.preventDefault();update();count.scrollIntoView()}\n try{\n  const res=await fetch('/mg-api/catalog?kind=social',{cache:'no-store',signal:AbortSignal.timeout(16000)})\n  if(!res.ok)throw Error()\n  const data=await res.json()\n  if(!Array.isArray(data)||data.some(x=>!/^MG-SOC-[a-f0-9]{32}$/.test(x.id)))throw Error()\n  if(!box.isConnected)return\n  items=[...new Map(data.map(x=>[x.id,x])).values()]\n  render()\n }catch{\n  if(!box.isConnected)return\n  count.textContent=t('სია ვერ ჩაიტვირთა','Could not load programmes')\n  button(box,t('ხელახლა ცდა','Retry'),display)\n }\n}\nlet socialAbort\n"+'function display(){\n socialAbort?.abort()')
    .replace("const single=current!==null",`if(p.get('kind')==='social'){kind='social';current=null}
 socialNav.textContent=t('სოციალური დახმარება','Social assistance')
 socialNav.href=link('social')
 socialNav.classList.toggle('active',kind==='social')
 if(kind==='social')socialNav.setAttribute('aria-current','page');else socialNav.removeAttribute('aria-current')
 const single=current!==null`)
    .replace("const visible=rows.filter(r=>visibleNow(r)&&r[lang]&&r.kind===kind)",`if(kind==='social'){edited38=null;socialAbort=new AbortController();socialView();return}
 const visible=rows.filter(r=>visibleNow(r)&&r[lang]&&r.kind===kind)`)
    // Words typed on the front page, in clients that have one.
    .replace("search.oninput=null;search.value=socialState.q","search.oninput=null;if(typeof homeText==='string'){socialState.q=homeText;socialState.cat=0;homeText=null}search.value=socialState.q")
    .replace('function syncView30(){',"function syncView30(){if(kind==='social')return;")
    .replace(/refresh\(true\)\s*$/,"if(new URLSearchParams(location.search).get('kind')==='social')display();\nrefresh(true)\n")
  res.setHeader('Content-Type','application/javascript; charset=utf-8')
  res.setHeader('Cache-Control','public, max-age=60, s-maxage=120')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.status(200).end(req.method==='HEAD'?undefined:client)
}
