const {createHash}=require('node:crypto')
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const countries=new Set(('United States|United Kingdom|Austria|Belgium|Bulgaria|Croatia|Cyprus|Czechia|Czech Republic|Denmark|Estonia|Finland|France|Germany|Greece|Hungary|Ireland|Italy|Latvia|Lithuania|Luxembourg|Malta|Netherlands|Poland|Portugal|Romania|Slovakia|Slovenia|Spain|Sweden|Norway|Iceland|Switzerland|Liechtenstein|Ukraine|Serbia|Georgia').split('|'))
const CT='https://clinicaltrials.gov/api/v2/studies'
const HW='https://www.healthwellfoundation.org/fund/chronic-lymphocytic-leukemia/'
function trial({protocolSection:p}){
    const {nctId:id,briefTitle:title}=p.identificationModule
    if(!/^NCT\d{8}$/.test(id)) throw Error('identity')
    const status=p.statusModule.overallStatus
    const base={id,source:'ctg',url:'https://clinicaltrials.gov/study/'+id,updated:p.statusModule.lastUpdatePostDateStruct?.date}
    if(['COMPLETED','TERMINATED','WITHDRAWN'].includes(status))
        return {...base,status,closed:true}
    const end=p.statusModule.completionDateStruct?.date
    const today=new Date().toISOString().slice(0,10)
    if(p.designModule?.studyType!=='INTERVENTIONAL'||!['RECRUITING','NOT_YET_RECRUITING','ACTIVE_NOT_RECRUITING','ENROLLING_BY_INVITATION'].includes(status)||
        (end&&end<today.slice(0,end.length)))return {...base,status:'UNKNOWN'}
    const sites=p.contactsLocationsModule?.locations?.filter(l=>countries.has(l.country)&&l.status===status&&l.facility)
    const e=p.eligibilityModule
    if(!sites?.length||!e?.eligibilityCriteria||!title||!p.conditionsModule?.conditions?.length||!p.sponsorCollaboratorsModule?.leadSponsor?.name)
        return {...base,status:'UNKNOWN'}
    return {...base,status,original:{title,disease:p.conditionsModule.conditions.join(', '),
        organization:p.sponsorCollaboratorsModule.leadSponsor.name,
        country:[...new Set(sites.map(l=>l.country))].join(', '),
        centers:sites.map(l=>[l.facility,l.city,l.country].join(', ')).join('\n'),
        age:[e.minimumAge||'',e.maximumAge||''].join(' – '),sex:e.sex,
        type:p.designModule.studyType,phase:p.designModule.phases?.join(', ')||'',
        criteria:e.eligibilityCriteria}}
}
function fund(html){
    const base={id:'HW-CLL',source:'hw-cll',url:HW}
    const text=html.replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ')
    const status=text.match(/Chronic Lymphocytic Leukemia Print Status (\w+) Assistance Type/)?.[1]
    if(!text.includes('Chronic Lymphocytic Leukemia Print Status')) throw Error('unrecognized source')
    if(status==='Closed') return {...base,status:'CLOSED',closed:true}
    const apply=html.match(/href="(https:\/\/healthwellfoundation\.my\.salesforce-sites\.com\/onlineapplication\?fund=[a-zA-Z0-9]+)"[^>]*>Apply</)?.[1]
    const evidence=['Prescription Drug Copay or Insurance premium (Medicare Part B & D only)',
      '500% of the Federal Poverty Level (adjusted for household size and high cost of living areas)',
      'The patient must receive treatment in the United States.', 'You have insurance and it covers your medication.',
      'verified by a physician, nurse practitioner, or physician assistant’s signature']
    const scope=text.match(/Chronic Lymphocytic Leukemia Print Status .*?you are ready to/i)?.[0]
    if(status!=='Open'||!apply||!scope||!evidence.every(s=>scope.includes(s))) return {...base,status:'UNKNOWN'}
    return {...base,status:'OPEN',original:{title:'Chronic Lymphocytic Leukemia',organization:'HealthWell Foundation',
        disease:'Chronic Lymphocytic Leukemia',country:'United States',type:evidence[0],criteria:evidence.slice(1).join('\n'),apply,
        evidenceHash:digest(scope)}}
}
const numbers=s=>String(s).match(/\d+(?:[.,]\d+)?/g)?.join('|')||''
function valid(o,k){
    return ['title','disease','type','criteria'].every(f=>typeof k?.[f]==='string'&&/[ა-ჰ]/.test(k[f])&&numbers(k[f])===numbers(o[f])) &&
        (!o.apply||['residence','documents'].every(f=>/[ა-ჰ]/.test(k[f])&&!numbers(k[f])))
}
async function load(url){
    for(let i=0;i<3;i++){
        try {
            const r=await fetch(url,{signal:AbortSignal.timeout(6000),redirect:'error'})
            if(r.ok) return await r.text()
            if(r.status<500&&r.status!==429) break
        } catch {}
        await new Promise(done=>setTimeout(done,500*(2**i)))
    }
    throw Error('source unavailable')
}
module.exports={trial,fund,valid,digest,load,CT,HW}
