'use strict'
const $=s=>document.querySelector(s), root=$('#body'), dialog=$('#modal'), box=$('#content')
const key='mgPanelV1'
const api='/mg-api/'
const words={'Pending review':'შესამოწმებელი','Needs recheck':'ხელახლა შესამოწმებელი',Verified:'გადამოწმებული',Published:'გამოქვეყნებული','Closed/Archived':'არქივი'}
const tones=['blue','amber','teal','teal','gray'],colors=['#4278dc','#f3ad45','#0d9886','#14575c','#b9c9d5']
const paths={home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',records:'M4 3h16v18H4z M8 8h8 M8 12h8 M8 16h5',sources:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M2 12h20 M12 2q-9 10 0 20q9-10 0-20',requests:'M3 4h18v14H9l-6 4z M7 9h10 M7 13h6',settings:'M3 6h7m4 0h7M3 18h3m4 0h11M12 4v4M8 16v4M3 12h12m4 0h2M17 10v4',check:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M8 12l3 3 6-7',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 6v6l4 2',trial:'M9 3h6M10 3v7L4 20h16l-6-10V3 M8 14h8',fund:'M3 6h18v14H3z M3 6l13-4v4 M21 11h-7v5h7'}
const pages={home:'მიმოხილვა',records:'ჩანაწერები',sources:'წყაროები',requests:'მოთხოვნები',settings:'პარამეტრები'}
let session,data,current='home',state='',search='',source='',busy=false,dirty=false
function el(parent,tag,text='',cls='',attrs={}){
    const node=Object.assign(document.createElement(tag),{textContent:text,className:cls,...attrs})
    parent.append(node);return node
}
const div=(p,c='')=>el(p,'div','',c)
const button=(p,t,fn,c='')=>el(p,'button',t,c,{type:'button',onclick:fn})
const pill=(p,t,c)=>el(p,'span',t,'pill '+c)
function icon(p,name){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path')
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true')
    for(const [k,v] of Object.entries({d:paths[name],fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linejoin':'round','stroke-linecap':'round'}))path.setAttribute(k,v)
    svg.append(path);p.prepend(svg)
}
function link(p,t,url){
    try{if(new URL(url).protocol==='https:')return el(p,'a',t,'',{href:url,target:'_blank',rel:'noopener noreferrer'})}catch{}
}
const time=s=>s?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tbilisi',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(s)):'ჯერ არ შემოწმებულა'
function select(p,list,v,fn,label){
    const s=el(p,'select');s.setAttribute('aria-label',label)
    for(const [k,t] of list)el(s,'option',t,'',{value:k})
    s.value=v;s.onchange=()=>fn(s.value);return s
}
// The server validates every action. These client checks bound the time a tab can display data.
let generation=0, deadline=0, localLimit=0, timer=null, pending=null
const channels=(()=>{try{return new BroadcastChannel('medgzuri-dashboard-session')}catch{return null}})()
function clearPanel(redirect=true){
    ++generation
    deadline=0;localLimit=0
    clearTimeout(timer);timer=null
    if(pending)pending.abort()
    pending=null
    $('.shell').hidden=true
    dialog.hidden=true
    if(dialog.open)dialog.close()
    box.replaceChildren()
    root.replaceChildren()
    $('#nav').replaceChildren()
    for(const name of ['#sub','#notice','#meta','#page'])$(name).textContent=''
    $('#add').hidden=true
    session=null;data=null;dirty=false;busy=false
    current='home';state='';source='';search=''
    try{sessionStorage.removeItem(key)}catch{}
    if(redirect)location.replace('/dashboard')
}
function alive(){
    if(!session)return false
    if(Date.now()>=deadline||performance.now()>=localLimit){
        clearPanel()
        return false
    }
    return true
}
function scheduleExpiry(own){
    if(own!==generation||!alive())return
    clearTimeout(timer)
    const delay=Math.min(deadline-Date.now(),localLimit-performance.now(),2147483647)
    timer=setTimeout(()=>scheduleExpiry(own),Math.max(1,Math.ceil(delay)))
}
for(const name of ['focus','pageshow'])window.addEventListener(name,()=>alive())
document.addEventListener('visibilitychange',()=>alive())
// Avoid bringing a previous admin screen back from the browser's page cache.
window.addEventListener('pagehide',event=>{
    if(event.persisted&&(session||pending))clearPanel(false)
})
window.addEventListener('pageshow',event=>{if(event.persisted&&!session)location.replace('/dashboard')})
if(channels)channels.onmessage=event=>{
    if(event.data==='logout'&&(session||pending))clearPanel()
}
function numericDeadline(value){
    const sec=typeof value==='string'&&/^[1-9][0-9]*$/.test(value)?Number(value):value
    return Number.isSafeInteger(sec)&&sec>0&&Number.isSafeInteger(sec*1000)?sec:0
}
function fragmentDeadline(params,started){
    if(['access_token','expires_at','expires_in'].some(k=>params.getAll(k).length>1))return 0
    const limits=[]
    if(params.has('expires_at'))limits.push(numericDeadline(params.get('expires_at')))
    if(params.has('expires_in')){
        const dt=numericDeadline(params.get('expires_in'))
        limits.push(dt?numericDeadline(Math.floor(started/1000)+dt):0)
    }
    return limits.length?Math.min(...limits):0
}
async function request(action,params={},auth=false,token=session?.access_token){
    const mine=generation
    function verify(){
        if(mine!==generation||(!auth&&!alive()))throw Error('სესია დასრულდა.')
    }
    verify()
    const headers={'Content-Type':'application/json'}
    if(token)headers.Authorization='Bearer '+token
    const r=await fetch(api+(auth?'auth':'catalog'),{method:'POST',headers,body:JSON.stringify({...params,action}),
        mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:pending?.signal})
    verify()
    if(!r.ok){
        if(!auth&&(r.status===401||(r.status===403&&action==='list')))clearPanel()
        throw Error(r.status===422?'მონაცემები ვერ გადამოწმდა. შეამოწმეთ რიცხვები და ჩანაწერის ვერსია.':'მოთხოვნა ვერ შესრულდა. შეამოწმეთ კავშირი ან სცადეთ მოგვიანებით.')
    }
    const answer=await r.json()
    verify()
    return answer
}
function logout(){
    if(!alive())return
    try{
        // Only the user's explicit logout reaches this endpoint, never a timer or another tab.
        void fetch(api+'auth',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
            body:JSON.stringify({action:'logout'}),mode:'same-origin',credentials:'omit',keepalive:true,
            redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'}).catch(()=>{})
    }catch{}
    try{channels?.postMessage('logout')}catch{}
    clearPanel()
}
async function init(){
    const started=Date.now(),tick=performance.now(),mine=++generation
    const params=new URLSearchParams(location.hash.slice(1))
    if(location.hash||location.search)history.replaceState(null,'','/dashboard')
    const status=$('#sign [role=status]'),form=$('#sign form')
    let token,expiresAt
    if(params.has('access_token')){
        token=params.get('access_token')
        expiresAt=fragmentDeadline(params,started)
    }else if(!params.has('error')){
        try{
            const saved=JSON.parse(sessionStorage.getItem(key))
            token=saved?.access_token
            expiresAt=numericDeadline(saved?.expires_at)
        }catch{}
    }
    if(typeof token==='string'&&token.trim()&&!/\s/.test(token)){
        pending=new AbortController()
        const startup=setTimeout(()=>{if(mine===generation&&!session)pending?.abort()},15000)
        try{
            const answer=await request('session',{},true,token)
            if(mine!==generation)return
            if(!answer?.user||!expiresAt||pending.signal.aborted)throw Error()
            if(Object.hasOwn(answer,'expires_at'))expiresAt=Math.min(expiresAt,numericDeadline(answer.expires_at))
            deadline=expiresAt*1000
            localLimit=tick+deadline-started
            if(deadline<=Date.now()||localLimit<=performance.now())throw Error()
            const checked={access_token:token,expires_at:expiresAt}
            sessionStorage.setItem(key,JSON.stringify(checked))
            session=checked
            scheduleExpiry(mine)
        }catch{
            if(mine!==generation)return
            status.textContent='შესვლა ვერ დადასტურდა. მოითხოვეთ ახალი ბმული.'
        }finally{clearTimeout(startup)}
    }
    if(mine!==generation)return
    if(!alive()){
        clearPanel(false)
        if(location.hostname.endsWith('.workers.dev')){location.replace('https://medgzuri.com/dashboard');return}
        $('#sign').hidden=false
        if(params.has('error'))status.textContent='ბმულს ვადა გაუვიდა. მოითხოვეთ ახალი წერილი.'
        form.onsubmit=async e=>{
            e.preventDefault();form.querySelector('button').disabled=true
            try{await request('send',{email:form.elements.email.value},true,null);form.hidden=true;status.textContent='გახსენით ბოლო წერილი და დააჭირეთ „Log In“.'}
            catch{status.textContent='შეამოწმეთ მისამართი ან სცადეთ მოგვიანებით.';form.querySelector('button').disabled=false}
        };return
    }
    dialog.hidden=false
    $('.shell').hidden=false
    await refresh()
}
async function refresh(){
    if(busy||!alive())return
    $('#notice').textContent='';$('#refresh').disabled=true;busy=true
    try{
        const incoming=await request('list')
        if(!alive())return
        data=incoming
        if(!data.settings)current='requests'
        $('#meta').textContent='განახლდა '+time(Date.now())+' · თბილისი'
        $('#add').hidden=!data.settings
        render()
    }catch(e){if(alive())$('#notice').textContent=e.message}
    finally{if(alive()){busy=false;$('#refresh').disabled=false}}
}
function move(name,filter=''){
    current=name;state=filter;source='';search='';render();window.scrollTo(0,0)
}
function render(){
    root.replaceChildren();root.className='grid';$('#nav').replaceChildren();$('#page').textContent=pages[current]
    for(const [k,t] of Object.entries(pages)){
        if(!data.settings&&k!=='requests')continue
        const b=button($('#nav'),t,()=>move(k),k===current?'active':'');icon(b,k)
        if(k===current)b.setAttribute('aria-current','page')
    }
    if(current==='home')overview()
    if(['home','records'].includes(current))records()
    if(current==='sources')sources()
    if(current==='settings')settings()
    if(current==='requests')requests()
}
const count=k=>data.records.filter(r=>r.verification_status===k).length
const byId=id=>data.sources.find(s=>s.source_id===id)
const srcName=s=>s.source_id==='ctg'?'ClinicalTrials.gov':s.owner_name
const monitored=s=>s.rules?.directory==='medical-support'&&Number.isInteger(s.rules.slot)&&s.cadence==='daily'
const schedule='კვლევები და HealthWell · 09:00. ფონდები · ყოველ 20 წუთში ერთი წყარო, თითოეული დღეში ერთხელ. თბილისის დრო.'
const watchLabels={review:'გვერდი შეიცვალა',first:'საჭიროა პირველი შეფასება',unavailable:'ვერ წაიკითხა',unchanged:'უცვლელია',waiting:'პირველი გაშვების მოლოდინში',late:'შემოწმება დაგვიანდა',off:'გამორთული'}
function watchState(s){
    if(!s.enabled)return 'off'
    if(Date.now()-Date.parse(s.last_attempt)>26*3600000)return 'late'
    if(!s.rules.cron_at)return s.health==='OK'?'waiting':'unavailable'
    return s.rules.result==='review'&&!s.rules.baseline?'first':s.rules.result
}
function slotTime(slot){
    const minutes=(slot*20+243)%1440
    return [Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':')
}
function overview(){
    const stats=div(root,'stats'),n=data.records.length,active=data.sources.filter(s=>s.enabled)
    for(const [label,value,ico,tone,tab,filter] of [
        ['ჩანაწერები',n,'records','blue','records'],['შესამოწმებელი',count('Pending review'),'clock','amber','records','Pending review'],
        ['გადამოწმებული',count('Verified'),'check','teal','records','Verified'],['მოთხოვნები',data.requests.length,'requests','gray','requests']]){
        const b=button(stats,label,()=>move(tab,filter),'card stat '+tone);el(b,'strong',String(value));icon(b,ico)
    }
    const split=div(root,'split'),chart=div(split,'card')
    el(chart,'h2','ჩანაწერების სტატუსი')
    const legend=div(chart,'legend'),ring=div(legend,'donut'),keys=div(legend,'keys')
    let cursor=0,stops=[]
    Object.entries(words).forEach(([k,t],i)=>{
        const num=count(k),end=cursor+(n?num/n*100:0)
        if(num)stops.push(colors[i]+' '+cursor+'% '+end+'%')
        cursor=end
        const row=div(keys,'key');div(row,'dot').style.background=colors[i];row.append(t);el(row,'b',String(num))
    })
    ring.style.background=n?'conic-gradient('+stops.join(',')+')':'#eaf0f3'
    el(el(ring,'strong',String(n)),'small','სულ')
    const health=div(split,'card'),bar=div(health,'bar')
    el(bar,'h2','წყაროების შემოწმება');button(bar,'ყველა წყარო →',()=>move('sources'),'link')
    el(health,'small',data.settings[0].enabled?schedule:'შემოწმება შეჩერებულია')
    for(const s of active.filter(s=>!monitored(s)))sourceRow(health,s,false)
    const group=active.filter(monitored)
    if(group.length){
        el(health,'h3','ფონდების მონიტორინგი · '+group.length)
        const totals=Object.entries(watchLabels).map(([k,label])=>[label,group.filter(s=>watchState(s)===k).length])
        for(const [label,num] of totals)if(num){const row=div(health,'line');el(row,'span',label);el(row,'b',String(num))}
    }
    if(!active.length)el(health,'p','აქტიური წყარო არ არის','quiet')
}
function records(){
    const card=div(root,'card'),bar=div(card,'bar')
    el(bar,'h2',current==='home'?'ბოლო ჩანაწერები':'ყველა ჩანაწერი')
    if(current==='home')button(bar,'ყველას ნახვა →',()=>move('records'),'link')
    const tools=div(card,'tools'),list=div(card)
    const input=el(tools,'input','','',{type:'search',placeholder:'ძებნა სათაურით, დაავადებით ან კოდით',value:search})
    input.setAttribute('aria-label','ჩანაწერების ძებნა')
    input.oninput=()=>{search=input.value;show()}
    select(tools,[['','ყველა სტატუსი'],...Object.entries(words)],state,v=>{state=v;show()},'სტატუსი')
    select(tools,[['','ყველა წყარო'],...data.sources.map(s=>[s.source_id,srcName(s)])],source,v=>{source=v;show()},'წყარო')
    function show(){
        list.replaceChildren()
        const rows=data.records.filter(r=>(!state||state===r.verification_status)&&(!source||source===r.source_id)&&
            [r.id,r.original.title,r.original.disease,r.ka?.title,r.ka?.disease,srcName(byId(r.source_id))].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
        for(const r of rows.slice(0,current==='home'?5:rows.length)){
            const s=byId(r.source_id),k=r.verification_status
            const row=button(list,'',()=>review(r),'record '+(s.kind==='trial'?'blue':'teal'));icon(row,s.kind==='trial'?'trial':'fund')
            const cell=div(row);el(cell,'span',r.ka?.title||r.original.title||r.id,'title')
            el(cell,'small',[r.id,srcName(s),r.issue==='translation'?'საჭიროა თარგმანი':'',r.revision>1?'ვერსია '+r.revision:''].filter(Boolean).join(' · '))
            pill(row,words[k],tones[Object.keys(words).indexOf(k)]);el(row,'span','›')
        }
        if(!rows.length)el(list,'p','ამ ფილტრით ჩანაწერი არ მოიძებნა.','quiet')
        if(data.records.length===120)el(list,'small','ჩატვირთულია ბოლო 120 ჩანაწერი. სტატისტიკა ამ შერჩევას ეხება.')
    }
    show()
}
function sourceRow(parent,s,edit){
    const row=div(parent,'line'),left=div(row)
    link(left,srcName(s)+' ↗',monitored(s)?s.rules.watch:s.url)
    if(monitored(s)){
        const state=watchState(s)
        el(left,'small','ყოველდღე '+slotTime(s.rules.slot)+' · თბილისი')
        el(left,'small',(s.rules.cron_at?'ბოლო ავტომატური შემოწმება':'საწყისი შემოწმება')+' · '+time(s.last_attempt))
        if(state==='unavailable')el(left,'small',Number(s.rules.last_code)?'HTTP '+s.rules.last_code+' · შიგთავსი ვერ შემოწმდა':'კავშირი ვერ დამყარდა')
        if(state==='review')el(left,'small','საჭიროა პირობების ხელახლა გადამოწმება')
        pill(div(row,'actions'),watchLabels[state]||'შესამოწმებელი',state==='unchanged'?'teal':state==='waiting'?'blue':state==='off'?'gray':'amber')
        return
    }
    const auto=['ctg','hw-cll'].includes(s.source_id)
    el(left,'small',auto?'ბოლო წარმატება · '+time(s.last_success):'ხელით შემოწმება · '+s.country)
    const right=div(row,'actions')
    if(auto){
        pill(right,!s.enabled?'გამორთული':s.health==='OK'?'✓ მუშაობს':'შესამოწმებელი',!s.enabled?'gray':s.health==='OK'?'teal':'amber')
        if(edit)button(right,s.enabled?'გამორთვა':'ჩართვა',()=>save('toggle',{id:s.source_id,enabled:!s.enabled}))
    }
}
function sources(){
    const card=div(root,'card')
    el(card,'h2','წყაროების რეესტრი')
    el(card,'p',data.settings[0].enabled?schedule:'შემოწმება შეჩერებულია','muted')
    const tools=div(card,'tools'),list=div(card)
    const input=el(tools,'input','','',{type:'search',placeholder:'ორგანიზაციის ძებნა'})
    input.setAttribute('aria-label','ორგანიზაციის ძებნა')
    const filter=select(tools,[['','ყველა წყარო'],['watch','ფონდების მონიტორინგი'],...Object.entries(watchLabels)],'',renderSources,'შემოწმების სტატუსი')
    function renderSources(){
        list.replaceChildren()
        const rows=data.sources.filter(s=>srcName(s).toLowerCase().includes(input.value.trim().toLowerCase())&&
            (!filter.value||monitored(s)&&(filter.value==='watch'||watchState(s)===filter.value)))
        el(list,'small','ნაპოვნია · '+rows.length)
        for(const s of rows)sourceRow(list,s,true)
    }
    input.oninput=renderSources
    renderSources()
}
function settings(){
    const c=data.settings[0],card=div(root,'card grid')
    el(card,'h2','ყოველდღიური შემოწმება')
    const row=div(card,'bar')
    el(row,'p',schedule)
    button(row,c.enabled?'შემოწმების შეჩერება':'შემოწმების ჩართვა',()=>save('settings',{enabled:!c.enabled}),'primary')
    for(const [label,value] of [['ქართული თარგმანი','მხოლოდ მოთხოვნით'],['ავტომატური გამოქვეყნება','გამორთულია'],['Facebook · რიგში '+data.queue.length,'გამორთულია']]){
        const r=div(card,'line');el(r,'span',label);pill(r,value,'gray')
    }
}
function requests(){
    const card=div(root,'card');el(card,'h2','მხარდაჭერის მოთხოვნები · '+data.requests.length)
    if(!data.requests.length)el(card,'p','ახალი მოთხოვნა არ არის.','quiet')
    for(const r of data.requests){
        const row=div(card,'line');el(row,'span',r.record_id+' · '+r.email)
        const stage=select(row,data.stages.map((s,i)=>[i,s]),r.stage,()=>{},'ეტაპი')
        button(row,'შენახვა',()=>save('stage',{id:r.id,stage:+stage.value}))
    }
}
function openBox(title){
    dirty=false;box.replaceChildren();$('#sub').textContent=title
    dialog.showModal();dialog.scrollTop=0
}
function closeBox(){if(!dirty||confirm('შეუნახავი ცვლილებები დაიკარგება. დავხურო?'))dialog.close()}
box.oninput=()=>{dirty=true}
dialog.oncancel=e=>{e.preventDefault();closeBox()}
$('#close').onclick=closeBox
async function save(action,params){
    if(busy||!alive())return
    busy=true
    const note=dialog.open?box.querySelector('.msg'):$('#notice')
    note.textContent='ინახება…'
    try{
        await request(action,params)
        if(!alive())return
        if(dialog.open)dialog.close()
        dirty=false;busy=false;await refresh()
        if(alive()&&!$('#notice').textContent)$('#notice').textContent='ცვლილება შენახულია.'
    }catch(e){if(alive())note.textContent=e.message}
    finally{busy=false}
}
function review(r){
    openBox(r.id+' · '+words[r.verification_status])
    const bar=div(box,'bar')
    link(bar,srcName(byId(r.source_id))+' · წყარო ↗',r.original_url)
    el(bar,'small','შემოწმდა '+time(r.last_checked_at)+' · ვერსია '+r.revision)
    const admission=new Map([['RECRUITING','მიღება ღიაა'],['NOT_YET_RECRUITING','დაგეგმილია · მიღება ჯერ არ დაწყებულა'],['ACTIVE_NOT_RECRUITING','მიმდინარეობს · მიღება დახურულია'],['ENROLLING_BY_INVITATION','მხოლოდ მოწვევით']])
    const trial=r.source_id==='ctg'
    const allowed=trial?r.original?.type==='INTERVENTIONAL'&&admission.has(r.source_status):r.source_status==='OPEN'&&!/^NCT/i.test(r.id)&&!!r.original?.apply
    if(trial)el(box,'p',allowed?'ინტერვენციული კვლევა · '+admission.get(r.source_status):'გამოქვეყნება შეზღუდულია. გადაამოწმეთ კვლევის ტიპი და მიღების სტატუსი.')
    const can=allowed&&!['Closed/Archived','Published'].includes(r.verification_status)
    const args={id:r.id,revision:r.revision},fields={},canTranslate=['ctg','hw-cll'].includes(r.source_id)&&['Pending review','Needs recheck'].includes(r.verification_status)
    const detail=el(box,'details');el(detail,'summary','ორგანიზაცია, ქვეყანა და დამატებითი ინფორმაცია')
    el(detail,'div',[r.original.organization,r.original.country,r.original.phase,r.original.age,r.original.sex,r.original.centers].filter(Boolean).join('\n'),'original')
    if(r.original.apply)link(detail,'ოფიციალური განაცხადი ↗',r.original.apply)
    const actions=div(box,'bar'),progress=el(box,'div','','msg',{role:'status'})
    el(actions,'b','ორიგინალი და ქართული ტექსტი')
    const names={title:'სათაური',disease:'დაავადება',type:'ტიპი',criteria:'კრიტერიუმები',...(r.original.apply?{residence:'რეზიდენტობა',documents:'დოკუმენტები'}:{})}
    for(const [key,title] of Object.entries(names)){
        const pair=div(box,'fields'),left=div(pair)
        el(left,'small',title+' · ორიგინალი');el(left,'div',r.original[key]||'იხილეთ წყაროს კრიტერიუმები','original')
        const label=el(pair,'label',title+' · ქართული')
        fields[key]=el(label,'textarea','','',{rows:key==='criteria'?9:3,value:r.ka?.[key]||'',readOnly:!can})
    }
    const foot=div(box,'actions'),note=el(box,'div','','msg',{role:'status'})
    if(canTranslate&&can&&Object.keys(names).some(k=>!fields[k].value&&r.original[k])){
        const translate=button(actions,'ცარიელი ველების თარგმნა',async()=>{
            if(busy)return
            busy=true;translate.disabled=true
            const failed=[]
            let made=0
            for(const [field,input] of Object.entries(fields)){
                if(!dialog.open||!input.isConnected)break
                if(input.value.trim()||!r.original[field])continue
                try{
                    const draft=[]
                    let parts=1
                    for(let part=0;part<parts;part++){
                        if(!dialog.open||!input.isConnected)throw Error()
                        progress.textContent='ითარგმნება · '+names[field]+' · '+(part+1)+' / '+parts
                        const result=await request('translate',{...args,field,part})
                        if(!alive()||!input.isConnected||!dialog.open)throw Error()
                        parts=result.parts;draft.push(result.draft)
                    }
                    if(!input.value.trim()&&input.isConnected){
                        input.value=draft.join('\n');dirty=true;made++
                    }
                }catch{failed.push(names[field])}
            }
            progress.textContent='AI მონახაზი · '+made+' ველი. შეადარეთ ორიგინალს. ტექსტი ჯერ არ შენახულა.'+(failed.length?' ავტომატურად ვერ გადამოწმდა ან ლიმიტი ამოიწურა — '+failed.join(', '):'')
            translate.disabled=false;busy=false
        },'primary')
    }
    if(can)button(foot,'წყაროსა და თარგმანის დადასტურება',()=>{
        if(busy)return
        const ka=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value.trim()]))
        if(Object.values(ka).some(v=>!/[ა-ჰ]/.test(v))){note.textContent='შეავსეთ ყველა ქართული ველი.';return}
        if(confirm('შევინახო გადამოწმებულად? ჩანაწერი საჯაროდ არ გამოჩნდება.'))save('verify',{...args,ka})
    },'primary')
    if(r.verification_status!=='Closed/Archived')button(foot,'არქივში გადატანა',()=>{if(confirm('გადავიტანო ჩანაწერი არქივში?'))save('archive',args)})
    if(can&&r.verification_status==='Verified')button(foot,'საიტზე გამოქვეყნება',()=>{
        if(dirty){note.textContent='ჯერ შეინახეთ ცვლილებები და ხელახლა გახსენით ჩანაწერი.';return}
        if(confirm(r.id+' · გადავამოწმე წყარო და ქართული ტექსტი. გამოვაქვეყნო საჯაროდ?'))save('publish',args)
    },'primary')
    el(box,'small','გადამოწმებული ჩანაწერი საიტზე მხოლოდ ცალკე დადასტურებით გამოჩნდება.')
}
function addRecord(){
    openBox('ჩანაწერის დამატება')
    const f=el(box,'form','','grid')
    const id=el(el(f,'label','ClinicalTrials.gov-ის კოდი'),'input','','',{required:true,placeholder:'NCT00000000',pattern:'NCT[0-9]{8}'})
    el(f,'button','კვლევის რიგში დამატება','primary')
    f.onsubmit=e=>{e.preventDefault();save('add',{id:id.value.trim()})}
    const d=el(box,'details');el(d,'summary','დაფინანსების პროგრამის დამატება')
    const form=el(d,'form','','grid')
    const source=select(form,data.sources.filter(s=>s.kind!=='trial'&&s.source_id!=='hw-cll').map(s=>[s.source_id,s.owner_name]),'',()=>{},'ორგანიზაცია')
    source.required=true
    const values={}
    for(const [k,t] of Object.entries({id:'კოდი F-…',url:'წყაროს გვერდი',apply:'განაცხადის ბმული იმავე დომენზე',title:'სათაური',type:'დაფინანსების ტიპი',criteria:'კრიტერიუმები',disease:'დაავადება',expires:'ბოლო ვადა (ISO, დროის სარტყლით)'})){
        values[k]=el(el(form,'label',t),'textarea','','',{rows:k==='criteria'?5:1,required:k!=='expires'})
    }
    const check=el(el(form,'label','ღია სტატუსი გადავამოწმე წყაროსთან','inline'),'input','','',{type:'checkbox',required:true})
    el(form,'button','პროგრამის რიგში დამატება','primary')
    form.onsubmit=e=>{e.preventDefault();save('fund',{source:source.value,checked:check.checked,...Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.value.trim()]))})}
    el(box,'p','','msg',{role:'status'})
}
$('#refresh').onclick=refresh
$('#leave').onclick=logout
$('#add').onclick=addRecord
init()
