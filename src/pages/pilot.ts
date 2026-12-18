import {proposeTeam} from '../core/clientReview.ts';
import {businessSummary} from '../ui/research.ts';
import {approvedScope} from './approvedScope.ts';
import {AppError} from '../data/store.ts';
import {html} from '../ui/html.ts';
import {card,field,select,formError} from '../ui/components.ts';
import {actions,rerender,toast,navigate} from '../app/core.ts';
import {accountApi} from '../data/authClient.ts';
import {operationalRepository} from '../data/operations.ts';
import {generate,services,template} from '../core/pilot.ts';
import { getPlanClientLimit } from '../core/pricingPlans.ts';

async function call(a:string,cmd:string,d:any={},p:string|null=null) {
  return (await accountApi<{result:any}>('/pilot',{method:'POST',body:{a,p,cmd,d}})).result;
}
const modules=['projects','catalogue','research','finance','reports'];
const check=(name:string,label:string,on=false)=>html`<label><input type="checkbox" name="${name}" ${on?'checked':''}> ${label}</label>`;
const input=(name:string,label:string,value:any='',type='text')=>field({name,label,value:String(value??''),type} as any);
const menu=(name:string,label:string,values:string[],value:string)=>select({name,label,options:values.map(v=>[v,v]),value});
const area=(name:string,label:string,value:string,rows=3)=>html`<label class="field">${label}<textarea rows="${rows}" name="${name}" style="width:100%">${value}</textarea></label>`;
const button=(key:string,label:string)=>html`<button class="btn" type="button" data-act="pilot.run" data-key="${key}">${label}</button>`;
const json=(obj:any)=>JSON.stringify(obj,null,2);
const display=(obj:any)=>html`<pre style="white-space:pre-wrap;overflow-wrap:anywhere">${json(obj)}</pre>`;

export function reviewing(a:string){return selected.startsWith(a+'/');}
let selected='';
let refresh:(key:string)=>void;
const state=new Map<string,any>();
export function clearPilot(){selected='';state.clear();}
export function panel(a:string,tab:string,resource:any,invalidate:any,subscriptions=false) {
  refresh=invalidate;
  const owner=tab==='owner';
  const key='agency:'+a+':pilot:'+tab;
  const result=resource(key,()=>call(a,owner?'settings':'snapshot'));
  if(result.error) return html`<p>Access unavailable. Check enrolment and trial expiry.</p>`;
  if(!result.data) return html`<p>Loading access...</p>`;
  const s=result.data;
  state.set(key,s);
  if(owner) return html`<details><summary>Manage access</summary>
    <form data-submit="pilot.settings" data-agency="${a}">
    ${subscriptions?menu('plan','Subscription plan',['Trial','Starter','Growth','Scale','Enterprise'],s.plan):''}
    ${menu('status','Agency',['Active','Suspended'],s.status)}
    ${check('enabled','Enable staging',s.enabled)} ${check('pilot','Authorize three active clients',s.pilot)}
    ${input('projects','Project cap (blank uses plan)',s.projects,'number')}
    ${input('paid','Paid client cap',s.paid,'number')}
    ${input('until','Trial end date (timed trials keep the expiry time)',s.until,'date')}
    ${modules.map(m=>check('module_'+m,m,s.modules?.includes(m)??true))}
    ${formError()}<button class="btn">Save access</button></form></details>`;
  const usage=html`<p>${s.used} / ${s.clients??'unlimited'} active clients
    ${s.clients!=null&&s.used>=s.clients?' · Upgrade or request additional capacity to add another client.':''}
    ${s.until?' · Trial end date '+s.until:''}</p>`;
  if(tab!=='projects') return usage;
  if(selected.startsWith(a+'/')){
    const p=selected.split('/')[1];
    const res=resource(key+p,()=>call(a,'load',{},p));
    if(!res.data) return html`<p>${res.error||'Loading review...'}</p>`;
    state.set(key+p,res.data);
    return wizard(a,p,s,res.data,resource);
  }
  return html`${usage}${s.modules.includes('catalogue')?card('Service catalogue',html`
    <p>Publish a version to offer a package. Editing a version leaves signed scope unchanged.</p>
    ${services.map(name=>{
      const v=s.catalogue.find((x:any)=>x.service===name)||template(name);
      return html`<details><summary>${name} · ${v.version?'v'+v.version:'starter'}</summary>
        <form data-submit="pilot.publish" data-agency="${a}" data-name="${name}" data-version="${v.version}">
        ${packagesForm(v.packages)}
        ${input('extra','Optional new package name (copy first package)')}
        <details><summary>Advanced workflow template</summary>${area('stages','Ordered stages and dependencies (JSON)',json(v.stages),10)}</details>
        ${formError()}<button class="btn">Publish ${name}</button></form></details>`;
    })}`):''}`;
}

export function openScope(a:string,p:string){
 selected=a+'/'+p;navigate('#/agency/'+a+'/projects');
}
export function reviewButton(a:string,id:string){
  return html`<button class="btn" data-act="pilot.open" data-id="${a}/${id}">Review scope</button>`;
}

function packagesForm(packs:any[]){
  return packs.map((pack,i)=>html`<fieldset>
    <legend>Package ${i+1}</legend>
    <div class="form-grid">
      ${input('pack'+i,'Package name',pack.name)}
      ${input('price'+i,'Indicative price',pack.price)}
      ${input('minutes'+i,'Effort per unit in minutes',pack.minutes,'number')}
      ${input('skills'+i,'Required skills',pack.skills)}
      ${input('related'+i,'Related services',pack.related?.join(', '))}
      ${input('kpi'+i,'KPI',pack.kpi)}
      ${input('approvals'+i,'Required approvals',pack.approvals)}
    </div>
    ${area('items'+i,'Deliverables, one per line (name = quantity)',pack.items.map((x:any)=>x.name+' = '+x.qty).join('\n'))}
    </fieldset>`);
}

function parsePackages(form:HTMLFormElement,values:Record<string,any>){
  const result=Array.from(form.querySelectorAll('fieldset'),(_,i)=>{
    const items=values['items'+i].trim().split(/\r?\n/).map((line:string)=>{
      const match=line.match(/^(.+?)\s*=\s*([1-9]\d{0,4})\s*$/);
      if(!match) throw new AppError('Enter each deliverable as name = quantity.');
      return {name:match[1].trim(),qty:Number(match[2])};
    });
    return {name:values['pack'+i].trim(),price:values['price'+i],minutes:Number(values['minutes'+i]),
      skills:values['skills'+i],kpi:values['kpi'+i],approvals:values['approvals'+i],
      related:values['related'+i].split(',').map((s:string)=>s.trim()).filter(Boolean),items};
  });
  if(values.extra) result.push({...result[0],name:values.extra.trim()});
  if(new Set(result.map(x=>x.name)).size!==result.length) throw new AppError('Use distinct package names.');
  return result;
}

function taskEditor(tasks:any[]){
  return html`<p>${tasks.length} proposed tasks. Change purchased quantities above and regenerate before approval.</p>
    ${tasks.map((job,i)=>html`<details>
      <summary>${job.due} ? ${job.title} ${job.deliverable?' ? '+job.qty:''} ? ${job.role}</summary>
      <p>${job.service} ? ${job.key} ? ${job.deliverable?'Contractual delivery':'Internal work'}</p>
      <div class="form-grid">
        ${input('title'+i,'Task',job.title)}
        ${input('due'+i,'Deadline',job.due,'date')}
        ${input('role'+i,'Role',job.role)}
        ${input('skills'+i,'Skills',job.skills)}
        ${input('minutes'+i,'Minutes',job.minutes,'number')}
        ${input('reviewer'+i,'Reviewer',job.reviewer)}
        ${input('approval'+i,'Approval gate',job.approval)}
        ${input('evidence'+i,'Evidence',job.evidence)}
        ${menu('frequency'+i,'Repeat',['once','daily','weekly','monthly','quarterly','event','adhoc'],job.frequency)}
        ${input('after'+i,'Earlier task keys, comma separated',job.after.join(', '))}
      </div>
      ${area('subtasks'+i,'Subtasks',job.subtasks?.join('\n'))}
      ${job.deliverable?'':button('remove'+i,'Remove task')}
    </details>`)}
    ${button('new','Add internal task')}`;
}

function wizard(a:string,p:string,s:any,r:any,resource:any){
  const d=r.draft||{services:[],tasks:[],terms:{}}, t=d.terms;
  const list=d.services||[];
  const day=d.tasks?.map((j:any)=>j.due).sort()[0];
  const team=day&&d.client?resource('agency:'+a+':suggest:'+p+':'+day,async()=>
    (await accountApi<any>('/workspace',{method:'POST',body:{a,p,cmd:'view',d:{day}}})).result.staff):null;
  const due=day?d.tasks.filter((j:any)=>j.due===day):[];
  const suggestions=team?.data?proposeTeam(due,team.data):[];
  const research=s.modules.includes('research');
  const availableCatalogue=services.map(svc=>s.catalogue.find((x:any)=>x.service===svc)||template(svc));
  const choices=availableCatalogue.flatMap((v:any)=>v.packages.map((pack:any)=>v.service+' / '+pack.name));
  return card(r.approved_at?'Approved scope':'Client onboarding · revision '+(r.revision||0),html`
    <button class="btn" data-act="pilot.close">Back to projects</button>
    ${r.approved_at?html`<button class="btn" data-act="pilot.amend" data-agency="${a}" data-project="${p}" data-revision="${r.revision}">Start signed amendment</button>${approvedScope(a,p,r,resource)}`:html`<form data-agency="${a}" data-project="${p}" data-submit="pilot.save">
      ${d.review&&!d.supersedes?html`<details><summary>Reviewed business and contractual information</summary>
      ${Object.entries(d.review).map(([key,value])=>html`<p><strong>${key}</strong> · ${value||'Not supplied'}</p>`)}
      </details>`:''}
      <h3>1 · Website and signed contract</h3>
      ${d.review&&!d.supersedes?html`<p>${d.url} · Private PDF · ${d.analysis?.pages} pages</p>`:html`
      ${input('url','Public HTTPS website',d.url,'url')}
      <input name="pdf" type="file" accept="application/pdf,image/png,image/jpeg">
      ${button('upload',d.file?'Replace signed file':'Upload privately')}
      ${d.file?button('extract','Read contract locally'):''}`}
      ${d.analysis&&d.profile?.companyName?.value&&d.analysis.facts?.clientName?.value&&d.profile.companyName.value.toLowerCase()!==d.analysis.facts.clientName.value.toLowerCase()?html`<p class="bi-note">Website and signed client names differ. Verify legal identity before approval.</p>`:''}
      ${d.analysis?html`<details><summary>Source pages and missing clauses</summary>
        ${d.analysis.conflict?'Conflicting dates. Reconcile before approval.':''}${display(d.analysis)}</details>`:''}
      <h3>2 · Purchased services</h3><p>Confirm the signed scope here. Website offerings describe the client’s business only.</p>
      ${choices.length?html`${menu('choice','Published package',choices,choices[0])}${!d.supersedes&&d.reviewedItems?.length?html`<fieldset><legend>Choose reviewed deliverables for this package</legend>
      ${d.reviewedItems.map((item:any,i:number)=>check('use'+i,item.name+' × '+item.qty+' · '+item.frequency))}</fieldset>`:''}
      ${button('add','Add package')}`:'Publish a package in Projects first.'}
      ${list.map((v:any,i:number)=>html`<h4>${v.service} · ${v.package} v${v.version}</h4>
        ${v.items.map((item:any,j:number)=>html`<div class="form-grid">${input('item'+i+'_'+j,'Deliverable',item.name)}
          ${input('qty'+i+'_'+j,'Quantity',item.qty,'number')}
          ${menu('period'+i+'_'+j,'Frequency',['once','daily','weekly','monthly','quarterly','event'],item.frequency||'monthly')}</div>`)}
        ${input('kpi'+i,'KPI (separate from delivery)',v.kpi)}
        ${button('drop'+i,'Remove service')}`)}
      <h3>3 · Contract and first billing cycle</h3>
      <div class="form-grid">${input('legal','Legal entity',t.legal)}
      ${input('start','Commencement',t.start,'date')}${input('end','Valid until',t.end,'date')}
      ${s.modules.includes('finance')?html`${menu('model','Billing',['defer','pre','post','split','setup','combined','milestone'],t.model||'defer')}
      ${input('fee','Cycle fee (minor units)',t.fee,'number')}${input('setup','Setup (minor units)',t.setup,'number')}
      ${input('advance','Advance date',t.advance,'date')}${input('post','Post or milestone date',t.post,'date')}
      ${input('split','Advance share (basis points)',t.split,'number')}
      ${input('credit','Credit days',t.credit,'number')}${input('gst','GST (basis points)',t.gst,'number')}
      ${input('tds','TDS (basis points)',t.tds,'number')}${input('dependency','Billing approval dependency',t.dependency)}`:''}</div>
      ${area('requirements','Responsibilities, contacts, date resolutions and SOPs',d.requirements)}
      <h3>4 · Research and strategy</h3>
      ${research?html`${button('research','Fetch authorized public website')}${button('recommend','Recommend research priorities')}
      <details><summary>Sources</summary>${d.profile?.business?businessSummary(d.profile.business):d.profile?display(d.profile):'No website evidence available.'}</details>
      ${input('source','Evidence URL',d.source)}${area('finding','Reviewed finding',d.finding)}
      ${check('verified','I verified this finding against the source',d.verified)}`:''}
      ${area('strategy',(d.method||'Manual')+' · Suggestions require review',d.strategy)}
      <h3>5 · Workflow and approval</h3>
      ${d.client?check('scopeChecked','I checked purchased services and quantities against the contract'):''}
      ${button('generate','Generate or replace workflow')}
      ${team?html`<details><summary>Proposed team</summary><p>Suggestions are based on project membership, skills and available minutes. No assignments made.</p>
      ${select({name:'proposalDay',label:'Check another scheduled day',value:day,options:Array.from(new Set<string>(d.tasks.map((j:any)=>j.due))).sort(),change:'pilot.teamDay'})}
      <div data-team-result>${team.error?'Team availability could not be verified.':due.map((j:any,i:number)=>html`<p>${j.title} · ${j.role} · ${suggestions[i]||'Checking availability…'}</p>`)}</div></details>`:''}
      ${d.tasks?.length?taskEditor(d.tasks):''}
      <div class="form-grid">${check('validityConfirmed','I reviewed validity and resolved conflicts')}
      ${check('financeConfirmed','Finance confirmed these contract-specific rates and dates')}
      ${check('confirmed','I approve this scope, workflow, roles and evidence requirements')}</div>
      ${formError()}<div class="page-actions"><button class="btn">Save progress</button>
      ${d.tasks?.length?button('approve','Approve and activate'):''}</div></form>`}`);
}

function reload(a:string){
  refresh('agency:'+a+':');
  rerender();
}

async function run(el:HTMLElement){
  const f=el.closest('form')!, a=f.dataset.agency!, p=f.dataset.project!, action=el.dataset.key;
  const v=Object.fromEntries(new FormData(f)) as any;
  const key='agency:'+a+':pilot:projects';
  const s=state.get(key), r=state.get(key+p);
  const d=structuredClone(r.draft||{services:[],tasks:[],terms:{}});
  if(d.review&&!d.supersedes)v.url=d.url;
  if(d.url!==(v.url||'')){
    for(const k of ['profile','category','observed','finding','source','verified'])delete d[k];
    v.verified='';v.finding='';v.source='';
  }
  for(const k of ['url','requirements','strategy','finding','source']) d[k]=v[k]||'';
  d.verified=!!v.verified;
  d.confirmed=!!v.confirmed;
  d.terms={currency:d.terms.currency,billing:d.terms.billing,validityConfirmed:!!v.validityConfirmed,financeConfirmed:!!v.financeConfirmed,model:v.model||'defer'};
  for(const k of ['legal','start','end','advance','post','dependency','fee','setup','credit','gst','tds','split'])
    d.terms[k]=v[k]||null;
  d.tasks.forEach((job:any,i:number)=>{
    for(const key of ['title','due','role','skills','reviewer','approval','evidence','frequency']) job[key]=v[key+i];
    job.minutes=Number(v['minutes'+i]);
    job.after=v['after'+i].split(',').map((x:string)=>x.trim()).filter(Boolean);
    job.subtasks=v['subtasks'+i].split('\n').filter(Boolean);
  });
  if(action==='new'){
    const {service,role,skills,reviewer,due,evidence,approval}=d.tasks[0];
    d.tasks.push({key:'custom_'+crypto.randomUUID().replaceAll('-',''),title:'New internal task',service,role,skills,reviewer,due,
      evidence,approval,minutes:30,after:[],subtasks:[],frequency:'once'});
  } else if(action?.startsWith('remove')){
    const [removed]=d.tasks.splice(Number(action.slice(6)),1);
    for(const job of d.tasks) job.after=job.after.filter((k:string)=>k!==removed.key);
  }
  d.services.forEach((service:any,i:number)=>{
    service.kpi=v['kpi'+i];
    service.items.forEach((item:any,j:number)=>{
      item.name=v['item'+i+'_'+j];
      item.qty=Number(v['qty'+i+'_'+j]);
      item.frequency=v['period'+i+'_'+j];
    });
  });
  if(action==='add'){
    const availableCatalogue=services.map(svc=>s.catalogue.find((x:any)=>x.service===svc)||template(svc));
    for(const cat of availableCatalogue) for(const pack of cat.packages) if(v.choice===cat.service+' / '+pack.name){
      if(d.services.some((x:any)=>x.service===cat.service)) throw new AppError('Remove this service first.');
      const chosen=d.supersedes?[]:d.reviewedItems?.filter((_:any,i:number)=>v['use'+i]);
      if(!d.supersedes&&d.reviewedItems?.length&&!chosen.length)throw new AppError('Select the contracted deliverables for this package.');
      d.services.push({...structuredClone(pack),...(chosen?.length?{items:structuredClone(chosen)}:{}),service:cat.service,version:cat.version,stages:cat.stages,package:pack.name});
    }
    d.tasks=[];
  } else if(action?.startsWith('drop')){
    d.services.splice(Number(action.slice(4)),1);
    d.tasks=[];
  } else if(action==='upload'){
    d.file=await operationalRepository(a).upload(p,'contract',v.pdf);
    delete d.analysis;
  } else if(action==='extract'){
    d.analysis=await call(a,'extract',{file:d.file},p);
    if(!d.analysis.conflict) d.terms.start ||= d.analysis.facts.startDate?.value;
    d.terms.end ||= d.analysis.facts.endDate?.value;
  } else if(action==='research'){
    Object.assign(d,await call(a,'research',{url:d.url},p),{verified:false});
    d.finding=d.profile.overview?.value||'';
  } else if(action==='recommend'){
    delete d.priorities;
    Object.assign(d,await call(a,'recommend',{category:d.verified?d.category:undefined,services:d.services.map((v:any)=>v.service)},p));
  } else if(action==='generate'){
    if(!d.services.length||!d.strategy.trim()) throw new AppError('Select services and enter a strategy.');
    if(d.client&&!v.scopeChecked)throw new AppError('Confirm the purchased scope before generating tasks.');
    d.tasks=generate(d);
  }
  if(action==='approve'&&(!d.confirmed||!d.terms.validityConfirmed||!d.file||
    ((d.client||d.terms.model!=='defer')&&!d.terms.financeConfirmed))) throw new AppError('Review the signed file and confirmations.');
  const saved=await call(a,'save',{revision:r.revision||0,draft:d},p);
  state.set(key+p,saved);
  if(action==='approve'){
    await call(a,'approve',{revision:saved.revision},p);
    try{
      const day=d.terms?.start||new Date().toISOString().slice(0,10);
      await accountApi('/workspace',{method:'POST',body:{a,p,cmd:'repeat',d:{day}}});
      await accountApi('/workspace',{method:'POST',body:{a,p,cmd:'allocate',d:{}}});
    }catch{}
    selected='';
  }
  if(action==='approve'){
    reload(a);
    if(d.client&&/^[a-f0-9-]{36}$/i.test(d.client))navigate('#/agency/'+a+'/clients/'+d.client);
  }
  else { refresh(key+p); rerender(); }
}

actions({
  'pilot.teamDay':async el=>{
    const f=el.closest('form')!,a=f.dataset.agency!,p=f.dataset.project!,day=(el as HTMLSelectElement).value;
    const output=f.querySelector<HTMLElement>('[data-team-result]')!;
    const draft=state.get('agency:'+a+':pilot:projects'+p)?.draft;
    const jobs=draft.tasks.filter((j:any)=>j.due===day);
    output.textContent='Checking availability…';
    try{
      const {result}=await accountApi<any>('/workspace',{method:'POST',body:{a,p,cmd:'view',d:{day}}});
      if((el as HTMLSelectElement).value!==day)return;
      const names=proposeTeam(jobs,result.staff||[]);
      output.replaceChildren(...jobs.map((j:any,i:number)=>{
        const line=document.createElement('p');line.textContent=j.title+' · '+j.role+' · '+names[i];return line;
      }));
    }catch{output.textContent='Unable to check availability.'}
  },
  'pilot.contract':async el=>{
    const {agency,project,file}=el.dataset;
    const blob=await operationalRepository(agency!).download(project!,'contract',file!);
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download='Agreement.'+(blob.type==='image/jpeg'?'jpg':blob.type==='image/png'?'png':'pdf');
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  },
  'pilot.amend':async el=>{
    const {agency,project,revision}=el.dataset;
    await call(agency!,'amend',{revision},project);
    reload(agency!);
  },
  'portfolio.scope':el=>{const [a,p]=el.dataset.id!.split('/');openScope(a,p);},
  'pilot.open':el=>{selected=el.dataset.id!;rerender();},
  'pilot.close':()=>{selected='';rerender();},
  'pilot.run':run,'pilot.save':run,
  'pilot.settings':async el=>{
    const a=el.dataset.agency!,v=Object.fromEntries(new FormData(el as HTMLFormElement));
    const defaultCap=v.paid?Number(v.paid):getPlanClientLimit(String(v.plan||'Trial'));
    await call(a,'configure',{plan:v.plan,enabled:!!v.enabled,pilot:!!v.pilot,status:v.status,projects:v.projects||null,
      paid:defaultCap!=null?String(defaultCap):null,until:v.until||null,modules:modules.filter(m=>v['module_'+m])});
    toast('Access saved.','success');
    reload(a);
  },
  'pilot.publish':async el=>{
    const a=el.dataset.agency!,v=Object.fromEntries(new FormData(el as HTMLFormElement));
    await call(a,'catalogue',{service:el.dataset.name,version:Number(el.dataset.version),
      packages:parsePackages(el as HTMLFormElement,v),stages:JSON.parse(String(v.stages))});
    reload(a);
  }
});
