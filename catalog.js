const $=s=>document.querySelector(s)
const params=new URLSearchParams(location.search), id=params.get('id'), trial=params.get('kind')==='trial'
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
        add(results,'p',list.length?'ნაპოვნია '+list.length:'ამ პირობებით გადამოწმებული ჩანაწერი ვერ მოიძებნა.')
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
    const form=add(results,'form','',{hidden:true})
    add(box,'button','დამეხმარეთ განაცხადის მომზადებაში',{onclick:()=>{form.hidden=false;form.scrollIntoView()}})
    const email=add(add(form,'label','ელფოსტა'),'input','',{type:'email',required:true,maxLength:254})
    const consent=add(form,'label','')
    add(consent,'input','',{type:'checkbox',required:true})
    consent.append(' ვეთანხმები, რომ MedGzuri-მ ფასიანი ადმინისტრაციული დახმარების შესახებ დასაკავშირებლად 30 დღით შეინახოს ჩემი ელფოსტა და ჩანაწერის კოდი '+r.id+'. კოდმა შესაძლოა ჯანმრთელობის შესახებ ინფორმაცია გაამჟღავნოს. ეს არ არის განაცხადის გაგზავნა.')
    const btn=add(form,'button','მოითხოვეთ დაკავშირება')
    const status=add(form,'p','',{role:'status'})
    form.onsubmit=async e=>{
        e.preventDefault();btn.disabled=true
        try{
            const res=await fetch('/api/catalog',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'support',id,email:email.value,consent:true})})
            if(!res.ok)throw Error()
            form.textContent='დაკავშირების მოთხოვნა მიღებულია.'
        }catch{status.textContent='მოთხოვნა ვერ გაიგზავნა. სცადეთ მოგვიანებით.';btn.disabled=false}
    }
}
fetch('/api/catalog').then(r=>{if(!r.ok)throw Error();return r.json()})
.then(rows=>id?detail(rows.find(r=>r.id===id)):showList(rows))
.catch(()=>{filters.remove();$('#layout').style.display='block';results.textContent='კატალოგი დროებით მიუწვდომელია. სცადეთ მოგვიანებით.'})
