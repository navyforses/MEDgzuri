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
const country=s=>s.replaceAll('United States','აშშ').replaceAll('United Kingdom','დიდი ბრიტანეთი')
function matches(r,f){
    const o=r.original
    return Object.entries(f).every(([key,v])=>{
        if(!v)return true
        if(key==='expires')return r.expires_at&&r.expires_at.slice(0,10)>=v
        if(key==='age'){
            if(!o.age||!o.age.trim().replace('–','').trim())return false
            const [min,max]=o.age.split(' – ')
            const years=x=>parseFloat(x)/(/Month/.test(x)?12:/Week/.test(x)?52:/Day/.test(x)?365:1)
            return (!min||+v>=years(min))&&(!max||+v<=years(max))
        }
        const value=[o[key],r.ka[key],key==='country'?country(o.country):''].filter(Boolean).join(' ')
        return value.toLowerCase().includes(v.trim().toLowerCase())
    })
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
        $('#subtitle').textContent='კვლევები, რომლებიც მონაწილეებს იღებენ. '+cost
    }
    add(filters,'h2','ფილტრები')
    const fields={disease:'დაავადება',age:'ასაკი (წლები)',country:'ქვეყანა',type:trial?'კვლევის ტიპი':'დაფინანსების ტიპი',
        ...(trial?{phase:'ფაზა'}:{residence:'რეზიდენტობა / მოქალაქეობა',expires:'ვადა ამ თარიღიდან'})}
    for(const [name,title] of Object.entries(fields))
        add(add(filters,'label',title),'input','',{name,type:name==='age'?'number':name==='expires'?'date':'text',min:'0'})
    add(filters,'button','გასუფთავება',{type:'reset'})
    function render(){
        const data=new FormData(filters)
        const list=rows.filter(r=>(r.source_status==='RECRUITING')===trial&&matches(r,Object.fromEntries(data)))
        results.replaceChildren()
        if(list.length)add(results,'p','ნაპოვნია '+list.length)
        else directory(rows.length>0)
        for(const r of list){
            const item=add(results,'article','')
            add(item,'b',trial?'მონაწილეთა მიღება მიმდინარეობს':'განაცხადების მიღება ღიაა')
            add(item,'h2',r.ka.title)
            add(item,'p',r.original.organization+' · '+country(r.original.country))
            add(item,'p',r.ka.type)
            add(item,'a','პირობები და განაცხადი →',{href:'/?id='+encodeURIComponent(r.id),className:'button'})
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
    const o=r.original,k=r.ka,isTrial=r.source_status==='RECRUITING'
    $('h1').textContent=k.title
    $('#subtitle').textContent=r.id+' · '+o.organization+' · '+country(o.country)
    const box=add(results,'article','')
    add(box,'b',(isTrial?'მონაწილეთა მიღება მიმდინარეობს':'განაცხადების მიღება ღიაა')+' · გადამოწმდა '+date(r.last_checked_at))
    add(box,'h2',k.type)
    if(r.source_updated_at)add(box,'p','წყაროს განახლება · '+date(r.source_updated_at))
    if(isTrial){
        add(box,'p',[o.phase,o.age.replaceAll('Years','წელი'),o.centers].filter(Boolean).join(' · '))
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
    add(box,'a',isTrial?'ClinicalTrials.gov · ცენტრის კონტაქტი ↗':'ოფიციალური პირობები ↗',{href:r.original_url})
    if(o.apply)add(box,'a','ოფიციალური განაცხადი ↗',{href:o.apply})
    add(box,'p','ბმულზე გადასვლა უფასოა. საბოლოო პირობები გადაამოწმეთ წყაროსთან.')
    add(box,'a','დამეხმარეთ განაცხადის მომზადებაში ↓',{href:'#help'})
}
const path=!['127.0.0.1','localhost'].includes(location.hostname)?'/mg-api/catalog':'/api/catalog'
fetch(path,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()})
.then(rows=>id?detail(rows.find(r=>r.id===id)):showList(rows))
.catch(()=>{filters.remove();$('#layout').style.display='block';results.replaceChildren();directory(false,true)})
