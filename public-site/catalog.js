const $=s=>document.querySelector(s)
const params=new URLSearchParams(location.search), id=params.get('id'), trial=params.get('kind')==='trial'
document.getElementById(trial?'trial':'fund').classList.add('active')
const results=$('#results'),filters=$('#filters')
function add(root,tag,text,props={}){
    const el=Object.assign(document.createElement(tag),{textContent:text},props)
    root.append(el)
    return el
}
const date=v=>v?new Date(v).toLocaleDateString('ka-GE'):'დასაზუსტებელია'
const cost='მკურნალობის ხარჯები, მგზავრობა, საცხოვრებელი და კომპენსაცია კვლევის გუნდთან დასაზუსტებელია.'
const regions='US GB AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE NO IS CH LI UA RS GE'.split(' ')
const names=new Map([['Czech Republic','ჩეხეთი'],['United States','აშშ'],['United Kingdom','დიდი ბრიტანეთი'],['US','აშშ'],['UK','დიდი ბრიტანეთი']])
if(typeof Intl.DisplayNames==='function'){
    const en=new Intl.DisplayNames(['en'],{type:'region'}),ka=new Intl.DisplayNames(['ka'],{type:'region'})
    for(const code of regions){
        const label=names.get(en.of(code))||ka.of(code)
        names.set(code,label)
        names.set(en.of(code),label)
    }
}
const country=s=>(s||'').split(',').map(v=>names.get(v.trim())||v.trim()).join(', ')
function matches(r,f){
    const o=r.original
    return Object.entries(f).every(([key,v])=>{
        if(!v)return true
        if(key==='expires')return r.expires_at&&r.expires_at.slice(0,10)>=v
        if(key==='age'){
            if(!o.age||!o.age.trim().replace('–','').trim())return false
            const [min,max]=o.age.split(' – ')
            const years=x=>parseFloat(x)/(/Month/i.test(x)?12:/Week/i.test(x)?52:/Day/i.test(x)?365:/Hour/i.test(x)?8760:/Minute/i.test(x)?525600:1)
            return Number.isFinite(+v)&&+v>=0&&(!min||+v>=years(min))&&(!max||+v<=years(max))
        }
        if(key==='country'){
            const query=v.trim()
            const label=names.get(query.toUpperCase())||query
            return [o.country,country(o.country)].join(' ').toLowerCase().includes(label.toLowerCase())
        }
        const value=[o[key],r.ka[key]].filter(Boolean).join(' ')
        return value.toLowerCase().includes(v.trim().toLowerCase())
    })
}
const statuses=new Map([
    ['RECRUITING','მონაწილეთა მიღება მიმდინარეობს'],
    ['NOT_YET_RECRUITING','დაგეგმილია · მიღება ჯერ არ დაწყებულა'],
    ['ENROLLING_BY_INVITATION','მონაწილეობა მხოლოდ მოწვევით'],
    ['ACTIVE_NOT_RECRUITING','კვლევა მიმდინარეობს · ახალი მონაწილეების მიღება დახურულია']
])
function eligible(r){
    if(r.source_id==='ctg')return r.original?.type==='INTERVENTIONAL'&&statuses.has(r.source_status)
    return r.source_status==='OPEN'&&!/^NCT/i.test(r.id)&&!!r.original?.apply
}
function directory(filtered,offline=false){
    const empty=add(results,'div','',{className:'empty'})
    add(empty,'small','ოფიციალური წყაროები')
    add(empty,'h2',offline?'კატალოგთან კავშირი ვერ დამყარდა':filtered?'ამ პირობებით ჩანაწერი ვერ მოიძებნა':'ჩანაწერები გადამოწმების პროცესშია')
    add(empty,'p',trial?'კვლევის მოძიება შეგიძლიათ პირდაპირ ოფიციალურ რეესტრებში.':'პროგრამების პირობები და განაცხადების მიღების სტატუსი გადაამოწმეთ უშუალოდ ორგანიზაციებთან.')
    const list=add(results,'div','',{className:'directory'})
    for(const [name,desc,href] of (trial?[
      ['ClinicalTrials.gov','საერთაშორისო კვლევების რეესტრი','https://clinicaltrials.gov/search'],
      ['EMA · Trial Map','ევროპის კლინიკური კვლევების რუკა','https://trialmap.ema.europa.eu/']
    ]:[
      ['HealthWell Foundation','დაფინანსების პროგრამები დაავადების მიხედვით','https://www.healthwellfoundation.org/disease-funds/'],
      ['Patient Advocate Foundation','ფინანსური დახმარების ფონდები აშშ-ში','https://www.patientadvocate.org/connect-with-services/financial-aid-funds/'],
      ['Mayo Clinic','ფინანსური დახმარების განაცხადი','https://www.mayoclinic.org/forms/financial-assistance-application'],
      ['Medicaid · CMS','მონაწილეობის პირობები აშშ-ში','https://www.medicaid.gov/medicaid/eligibility-policy']
    ])){
        const link=add(list,'a',name+' ↗',{href,target:'_blank',rel:'noopener noreferrer'})
        add(link,'small',desc)
    }
}
function showList(rows){
    if(trial){
        $('h1').textContent='კლინიკური კვლევები'
        $('#subtitle').textContent='მიმდინარე და დაგეგმილი ინტერვენციული კვლევები. თითოეულ ბარათზე მითითებულია მონაწილეთა მიღების სტატუსი. '+cost
    }
    add(filters,'h2','ფილტრები')
    const fields={disease:'დაავადება',age:'ასაკი (წლები)',country:'ქვეყანა',type:trial?'კვლევის ტიპი':'დაფინანსების ტიპი',
        ...(trial?{phase:'ფაზა'}:{residence:'რეზიდენტობა / მოქალაქეობა',expires:'ვადა ამ თარიღიდან'})}
    for(const [name,title] of Object.entries(fields))
        add(add(filters,'label',title),'input','',{name,type:name==='age'?'number':name==='expires'?'date':'text',min:'0'})
    if(trial){
        const select=add(add(filters,'label','მონაწილეთა მიღება'),'select','',{name:'recruitment'})
        add(select,'option','ყველა სტატუსი',{value:''})
        for(const [value,label] of statuses)add(select,'option',label,{value})
    }
    add(filters,'button','გასუფთავება',{type:'reset'})
    function render(){
        const data=Object.fromEntries(new FormData(filters))
        const section=rows.filter(r=>(r.source_id==='ctg')===trial)
        const {recruitment,...criteria}=data
        const list=section.filter(r=>(!recruitment||r.source_status===recruitment)&&matches(r,criteria))
        results.replaceChildren()
        if(data.age&&section.some(r=>!r.original.age?.replace('–','').trim()))
            add(results,'p','ასაკის ფილტრი გამოტოვებს ჩანაწერებს, რომელთა ასაკობრივი პირობები უცნობია.')
        if(list.length)add(results,'p','ნაპოვნია '+list.length)
        else directory(section.length>0)
        for(const r of list){
            const item=add(results,'article','')
            add(item,'b',trial?statuses.get(r.source_status):'განაცხადების მიღება ღიაა')
            add(item,'h2',r.ka.title)
            add(item,'p',r.original.organization+' · '+country(r.original.country))
            add(item,'p',r.ka.type)
            add(item,'a',trial?'კვლევის პირობები →':'პირობები და განაცხადი →',{href:'/?kind='+(trial?'trial':'fund')+'&id='+encodeURIComponent(r.id),className:'button'})
        }
    }
    filters.oninput=render
    filters.onreset=()=>setTimeout(render)
    filters.onsubmit=e=>e.preventDefault()
    render()
}
function detail(r){
    filters.remove()
    $('#layout').style.display='block'
    results.replaceChildren()
    if(!r){$('h1').textContent='ჩანაწერი მიუწვდომელია';$('#subtitle').textContent='შესაძლოა მიღება დასრულდა ან ინფორმაცია გადამოწმებას საჭიროებს.';return}
    const o=r.original,k=r.ka,isTrial=r.source_id==='ctg'
    $('#trial').classList.toggle('active',isTrial)
    $('#fund').classList.toggle('active',!isTrial)
    $('h1').textContent=k.title
    $('#subtitle').textContent=r.id+' · '+o.organization+' · '+country(o.country)
    const box=add(results,'article','')
    add(box,'b',(isTrial?statuses.get(r.source_status):'განაცხადების მიღება ღიაა')+' · გადამოწმდა '+date(r.last_checked_at))
    add(box,'h2',k.type)
    if(r.source_updated_at)add(box,'p','წყაროს განახლება · '+date(r.source_updated_at))
    if(isTrial){
        add(box,'p',[o.phase,o.age?.replaceAll('Years','წელი'),o.centers].filter(Boolean).join(' · '))
        add(box,'p',cost)
    }else{
        add(box,'p',k.residence)
        add(box,'p','ვადა — '+date(r.expires_at))
        add(box,'p','დოკუმენტები — '+k.documents)
    }
    add(box,'h3',isTrial?'ჩართვისა და გამორიცხვის კრიტერიუმები':'ვის ეხება')
    add(box,'p',k.criteria)
    const orig=add(box,'details','')
    add(orig,'summary','ოფიციალური ორიგინალი')
    add(orig,'p',[o.title,o.disease,o.type,o.criteria].join('\n'))
    add(box,'a',isTrial?'ClinicalTrials.gov · კვლევის ოფიციალური გვერდი ↗':'ოფიციალური პირობები ↗',{href:r.original_url})
    if(o.apply)add(box,'a','ოფიციალური განაცხადი ↗',{href:o.apply})
    add(box,'p','ბმულზე გადასვლა უფასოა. საბოლოო პირობები გადაამოწმეთ წყაროსთან.')
    if(!isTrial||r.source_status==='RECRUITING')add(box,'a','როგორ მოვამზადო განაცხადი ↓',{href:'#help'})
}
const path='/mg-api/catalog'
fetch(path,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()})
.then(rows=>rows.filter(eligible))
.then(rows=>id?detail(rows.find(r=>r.id===id)):showList(rows))
.catch(()=>{filters.remove();$('#layout').style.display='block';results.replaceChildren();directory(false,true)})
