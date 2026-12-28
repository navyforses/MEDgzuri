const panel=document.querySelector('#panel'),notice=document.querySelector('[role=status]')
const words={'Pending review':'შესამოწმებელი',Verified:'გადამოწმებული',Published:'გამოქვეყნებული','Needs recheck':'ხელახლა შესამოწმებელი','Closed/Archived':'არქივი'}
function el(parent,tag,text,options={}){
    const node=Object.assign(document.createElement(tag),{textContent:text},options)
    parent.append(node)
    return node
}
function button(parent,text,onclick){return el(parent,'button',text,{onclick})}
function check(parent,title,checked){
    const label=el(parent,'label','')
    const input=el(label,'input','',{type:'checkbox',checked})
    label.append(' '+title)
    return input
}
async function call(action,params={}){
    try{
        const res=await fetch('/api/catalog',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+window.__medSession.access_token},body:JSON.stringify({action,...params})})
        if(!res.ok)throw Error()
        if(action!=='list')return call('list')
        render(await res.json())
        notice.textContent='განახლებულია'
    }catch{notice.textContent='ვერ შესრულდა. გადაამოწმეთ უფლებები, მონაცემები და კავშირი.'}
}
function render(data){
    panel.replaceChildren()
    const {requests,stages,settings,records,sources,queue}=data
    el(panel,'h2','მხარდაჭერის მოთხოვნები · '+requests.length)
    for(const r of requests){
        const row=el(panel,'article',r.record_id+' · '+r.email)
        const select=el(row,'select','')
        stages.forEach((s,i)=>el(select,'option',s,{value:i,selected:r.stage===i}))
        button(row,'შენახვა',()=>call('stage',{id:r.id,stage:+select.value}))
    }
    if(!settings)return
    const c=settings[0],controls=el(panel,'article','')
    el(controls,'h2','ავტომატიზაცია')
    const enabled=check(controls,'ყოველდღიური შემოწმება',c.enabled)
    const fb=check(controls,'Facebook-ის ავტომატური გაგზავნა (საჭიროა სერვერის ნებართვაც)',c.facebook)
    const max=el(el(controls,'label','პოსტების ზღვარი 24 საათში'),'input','',{type:'number',min:0,max:10,value:c.daily_max})
    const auto=['ctg','hw-cll'].map(id=>[id,check(controls,id+' · ავტომატურად გამოქვეყნდეს მხოლოდ წინასწარ ნათარგმნი ზუსტი ვერსია',c.auto_sources.includes(id))])
    button(controls,'შენახვა',()=>call('settings',{enabled:enabled.checked,facebook:fb.checked,max:+max.value,auto:auto.filter(pair=>pair[1].checked).map(pair=>pair[0])}))
    el(panel,'h2','წყაროები')
    for(const s of sources){
        const box=el(panel,'article','')
        el(box,'a',s.owner_name,{href:s.url,target:'_blank',rel:'noopener noreferrer'})
        el(box,'p',[s.country,s.kind,s.cadence,words[s.health]||s.health,s.last_success||'ჯერ არ შემოწმებულა'].join(' · '))
        if(['ctg','hw-cll'].includes(s.source_id))button(box,s.enabled?'გამორთვა':'ჩართვა',()=>call('toggle',{id:s.source_id,enabled:!s.enabled}))
    }
    const manual=el(panel,'details','')
    el(manual,'summary','პროგრამის ხელით დამატება ან გადამოწმება')
    const source=el(manual,'select','')
    for(const s of sources.filter(s=>s.kind!=='trial'&&s.source_id!=='hw-cll'))el(source,'option',s.owner_name,{value:s.source_id})
    const fund={}
    for(const [key,title] of Object.entries({id:'კოდი F-…',url:'კონკრეტული პროგრამის გვერდი',apply:'განაცხადი იმავე ოფიციალურ დომენზე',title:'ორიგინალი სათაური',disease:'დაავადება',type:'რას ფარავს',criteria:'კრიტერიუმები და დოკუმენტები',expires:'ვადა (ISO, დროის სარტყლით), თუ ცნობილია'}))
        fund[key]=el(el(manual,'label',title),'textarea','')
    const checked=check(manual,'გადავამოწმე ღია სტატუსი უშუალოდ პროგრამის გვერდზე',false)
    button(manual,'შემოწმების რიგში დამატება',()=>call('fund',{source:source.value,checked:checked.checked,...Object.fromEntries(Object.entries(fund).map(([k,v])=>[k,v.value]))}))
    const input=el(panel,'input','',{placeholder:'ClinicalTrials.gov ID'})
    button(panel,'კვლევის დამატება შესამოწმებლად',()=>call('add',{id:input.value.trim()}))
    const select=el(panel,'select','')
    el(select,'option','ყველა ჩანაწერი',{value:''})
    for(const [key,text] of Object.entries(words))el(select,'option',text+' · '+records.filter(r=>r.verification_status===key).length,{value:key})
    const list=el(panel,'div','')
    select.onchange=()=>{
        list.replaceChildren()
        for(const r of records.filter(r=>!select.value||r.verification_status===select.value)){
            const box=el(list,'details',''),args={id:r.id,revision:r.revision}
            el(box,'summary',[r.id,r.revision>1?'შეცვლილი · '+r.revision:'ახალი',words[r.verification_status],r.issue?'საჭიროა თარგმანი':'',r.original.title].join(' '))
            el(box,'a','წყარო ↗',{href:r.original_url,target:'_blank',rel:'noopener noreferrer'})
            el(box,'p',Object.values(r.original).join('\n'))
            if(['RECRUITING','OPEN'].includes(r.source_status)&&!['Closed/Archived','Published'].includes(r.verification_status)){
                const fields={}
                for(const [name,title] of Object.entries({title:'სათაური',disease:'დაავადება',type:'ტიპი',criteria:'კრიტერიუმები',...(r.original.apply?{residence:'რეზიდენტობა',documents:'დოკუმენტები'}:{})}))
                    fields[name]=el(el(box,'label',title),'textarea','',{value:r.ka?.[name]||'',rows:name==='criteria'?6:2})
                button(box,'დავადასტურე წყარო და თარგმანი',()=>call('verify',{...args,ka:Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]))}))
                if(r.verification_status==='Verified')button(box,'შენახული ვერსიის გამოქვეყნება',()=>call('publish',args))
            }
            if(r.verification_status==='Published')button(box,'გამოქვეყნების შეჩერება და შესწორება',()=>call('edit',args))
            if(r.verification_status!=='Closed/Archived')button(box,'არქივში გადატანა',()=>call('archive',args))
        }
    }
    select.onchange()
    el(panel,'h2','Facebook · '+queue.length)
    for(const q of queue)el(panel,'article','').append(el(document.createDocumentFragment(),'p',[q.record_id,q.revision,q.result,q.post_id,q.posted_at,q.error,q.message].filter(Boolean).join('\n')))
}
call('list')
