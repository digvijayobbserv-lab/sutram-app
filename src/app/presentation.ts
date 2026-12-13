// Standalone localhost entry. No Auth client, database credentials or real user sessions.
import {html} from '../ui/html.ts';
import {logoMark} from '../ui/icons.ts';
import {card} from '../ui/components.ts';
import {activate,fresh,project,scenarios,performance,sample} from '../core/presentation.ts';
import {execution,execute} from '../pages/showExecution.ts';
import {finance,settle} from '../pages/showFinance.ts';
import {growth,grow} from '../pages/showGrowth.ts';
import {initExecution,free,choices} from '../core/showExecution.ts';
import {initFinance} from '../core/showFinance.ts';
import {applyGrowth} from '../core/showGrowth.ts';
import {addDays} from '../core/util.ts';
import {report} from '../pages/showDelivery.ts';
import {ask} from '../pages/showAsk.ts';

if(location.hostname!=='127.0.0.1'||location.pathname!=='/show')throw Error('Local rehearsal only');
const mode=location.search==='?trial'?'trial':'pilot';
const key='sutram.synthetic.v5.'+mode;
const root=document.getElementById('app')!;
let s=JSON.parse(sessionStorage.getItem(key)||'null')||fresh(mode);
let answer='',feedback='',busy=false;
const roles={Owner:'Agency Super Admin',Product:'Product Owner',COD:'COD',Manager:'Account Manager',Employee:'Employee',Finance:'Finance',Client:'Client'};
const tabs:any={Owner:['Delivery','Onboard','Execution','Finance','Growth','Ask Sutram'],Product:['Entitlement'],COD:['Delivery','Execution','Ask Sutram'],
 Manager:['Delivery','Execution','Growth','Ask Sutram'],Employee:['Execution'],Finance:['Finance','Ask Sutram'],Client:['Report','Execution','Finance','Ask Sutram']};
const button=(k:string,label:string,active=false)=>html`<button type="button" data-show="${k}" class="btn ${active?'btn-primary':''}">${label}</button>`;
const current=()=>s.projects.find(p=>p.id===s.selected);
const limit=()=>mode==='pilot'?3:1;
function onboard(){
  const available=Object.keys(scenarios).filter(id=>!s.projects.some(p=>p.id===id));
  return card('New client',html`
    <p>Choose a synthetic agreement. Private files and contact details are excluded from this rehearsal.</p>
    <label>Contract <select id="sample">${available.map(id=>html`<option value="${id}">${scenarios[id].name}</option>`)}</select></label>
    <label>Optional authorized public site <input id="site" type="url" placeholder="https://example.org/"></label>
    ${button('analyze','Review sample contract')}
    ${s.preview?html`<h3>Contract review</h3><pre style="white-space:pre-wrap">${s.preview.text}</pre>
      <p>Local extraction · ${s.preview.pages} page · Missing sections · ${s.preview.missing.join(', ')||'none'}</p>
      ${button('download','Download sample')}
      <p>${s.preview.website}</p><p>Competitor and sentiment findings unavailable.</p>
      <p>${s.preview.strategy.method} · ${s.preview.strategy.strategy}</p>
      <details><summary>${s.preview.p.tasks.length} proposed tasks</summary>${s.preview.p.tasks.map(t=>html`<p>${t.due} · ${t.title} · ${t.role} · ${t.minutes} min</p>`)}</details>
      <label><input id="confirm" type="checkbox"> I confirm the synthetic terms, scope and workflow</label>
      ${button('activate','Activate project')}`:''}`);
}
function view(p:any){
  if(s.tab==='Entitlement')return card('Subscription controls',html`<p>${mode==='pilot'?'Authorized pilot':'Commercial free trial'} · ${s.projects.length} / ${limit()} clients. Use Agency Master in authenticated staging to change access.</p>`);
  if(s.tab==='Onboard')return onboard();
  if(!p)return card('Empty workspace',html`<p>No projects. Start with a synthetic client agreement.</p>${s.role==='Owner'?button('tab:Onboard','Add client'):''}`);
  switch(s.tab){
    case 'Delivery':return html`${card('Agency delivery',html`${s.projects.map(v=>html`<p>${v.name} · ${performance(v,s.from,s.to).health}</p>`)}`)}${report(s,p)}`;
    case 'Report':return report(s,p);
    case 'Execution':return execution(s,p);
    case 'Growth':return growth(s,p);
    case 'Finance':return finance(s,p);
    case 'Ask Sutram':return card('Ask Sutram',html`<p>Read-only answers from synthetic records. Estimates stay separate.</p>
      <input id="question" style="width:85%" placeholder="Which projects are off track this week?">${button('ask','Ask')}
      <p style="white-space:pre-wrap">${answer}</p>`);
  }
}
function render(){
  for(const p of s.projects){applyGrowth(s,p);initExecution(s,p);initFinance(s,p);}
  if(!tabs[s.role].includes(s.tab))s.tab=tabs[s.role][0];
  if(!current()&&s.projects.length)s.selected=s.projects[0].id;
  s.clientId=s.selected;
  const p=current();
  const body=view(p);
  root.innerHTML=html`<main class="page" id="content" style="max-width:1150px;margin:auto;padding:24px">
    <div class="page-actions">${logoMark(38)} <strong>Sutram · ${mode==='pilot'?'Authorized pilot':'Commercial trial'}</strong>
    <span class="badge">Synthetic only · ${s.today}</span> ${s.role==='Owner'?button('advance','Advance one week'):''} ${button('reset','Reset scenario')}</div>
    <div style="display:flex;flex-wrap:wrap;gap:12px;margin:18px 0">
      <label>Presentation identity <select id="role">${Object.entries(roles).map(([k,label])=>html`<option value="${k}" ${s.role===k?'selected':''}>${label}</option>`)}</select></label>
      ${s.projects.length&&s.role!=='Product'?html`<label>${s.role==='Client'?'Synthetic client identity':'Project'} <select id="project">${s.projects.map(x=>html`<option value="${x.id}" ${p===x?'selected':''}>${x.name}</option>`)}</select></label>`:''}
      <span>${s.projects.length} / ${limit()} active clients</span>
    </div>
    <nav class="page-actions">${tabs[s.role].map(k=>button('tab:'+k,k,s.tab===k))}</nav>
    ${['Delivery','Finance','Report'].includes(s.tab)&&s.role!=='Client'?html`<div class="page-actions" style="margin-top:16px">
      <input type="date" id="from" value="${s.from}"><input type="date" id="to" value="${s.to}">${button('dates','Apply dates')}</div>`:''}
    <p role="status">${feedback}</p>${body}
    ${s.role==='Owner'&&p?html`<details><summary>Original synthetic contract</summary>
      <pre style="white-space:pre-wrap">${sample(p.id)}</pre>${button('original','Download original sample')}</details>`:''}</main>`.s;
  sessionStorage.setItem(key,JSON.stringify(s));
}
const field=(id:string)=>document.getElementById(id) as HTMLInputElement;
async function post(path:string,body:any){
  const r=await fetch('/api/show-'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Sutram-Agency':'show-'+s.scenario,'X-Sutram-Role':s.role==='Owner'?'super_admin':s.role==='Manager'?'account_manager':'project_manager'},body:JSON.stringify(body)});
  if(!r.ok)throw Error('Analysis unavailable. Check the public URL or retry later.');
  return r.json();
}
async function action(b:HTMLButtonElement){
  const p=current(),k=b.dataset.show||'';
  feedback='';
  if(b.dataset.d&&s.tab==='Execution')return execute(s,p,b);
  if(b.dataset.e&&s.tab==='Finance')return settle(s,p,b);
  if(b.dataset.f&&s.tab==='Growth')return grow(s,p,b);
  if(k==='advance'&&s.role==='Owner'){
    if(s.today>='2027-02-01')throw Error('Reset to replay the prepared quarter.');
    s.today=addDays(s.today,7);s.to=s.today;
  }
  if(k==='reset'){s=fresh(mode);answer='';}
  if(k.startsWith('tab:'))s.tab=k.slice(4);
  if(k==='ask')answer=ask(s,field('question').value);
  if(k==='dates'){
    const a=field('from').value,z=field('to').value;
    if(!a||!z||a>z||z>s.today||a<'2020-01-01')throw Error('Select a valid historical range through '+s.today);
    s.from=a;s.to=z;
  }
  if(k==='advice'){
    const r=performance(p,s.from,s.to);
    const task=p.tasks.find(t=>!t.assignee&&t.state==='open');
    const options=task?choices(s,p,task):[];
    const data=await post('advice',{late:r.late.length,missing:r.rows.filter(x=>x.actual===null).length,
      freeHours:options.map(o=>free(s,s.staff.find(u=>u.name===o.userId)))});
    const name=options[data.staffIndex]?.userId;
    p.advice={...data,person:name?'Review '+name+' for '+task.title:'No staff recommendation.'};
  }
  if(k==='analyze'){
    if(s.projects.length>=limit())throw Error('Client limit reached. Request an upgrade.');
    const id=field('sample').value;
    const result=await post('contract',{id,url:field('site').value}).catch(()=>({
      text:sample(id),pages:1,missing:['Automatic extraction unavailable. Review all terms manually.'],
      website:'Public research unavailable',strategy:{method:'Offline template fallback',strategy:'Review audience questions and check approved evidence.'}
    }));
    const candidate=project(id,'2026-12-13');
    if(s.today>candidate.end)throw Error('This sample has expired. Reset the rehearsal to review it.');
    for(const job of candidate.tasks)if(/strategy/i.test(job.title))job.subtasks.push(result.strategy.strategy);
    s.preview={...result,p:candidate};
  }
  if(k==='download'||k==='original'){
    const id=k==='original'?p.id:s.preview.p.id;
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([sample(id)],{type:'text/plain'}));
    a.download='synthetic-'+id+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  }
  if(k==='activate'){
    if(!field('confirm').checked)throw Error('Confirm the synthetic agreement first.');
    activate(s,s.preview.p);s.selected=s.preview.p.id;s.tab='Execution';delete s.preview;
  }
}
root.addEventListener('submit',ev=>ev.preventDefault());
root.addEventListener('change',ev=>{
  const target=ev.target as HTMLSelectElement;
  if(!['role','project'].includes(target.id))return;
  if(busy){target.value=target.id==='role'?s.role:s.selected;return;}
  if(target.id==='role')s.role=target.value;else s.selected=target.value;
  answer='';feedback='';render();
});
root.addEventListener('click',async ev=>{
  const b=(ev.target as HTMLElement).closest('button') as HTMLButtonElement;
  if(!b||busy)return;
  ev.preventDefault();busy=true;b.disabled=true;
  const before=structuredClone(s);
  try{
    if(['analyze','advice'].includes(b.dataset.show||'')||b.dataset.f==='pitch')
      root.querySelector('[role=status]')!.textContent='Preparing recommendations...';
    await action(b);
    if(['sample','pdf'].includes(b.dataset.e||''))return;
    render();
  }catch(e){s=before;root.querySelector('[role=status]')!.textContent=e instanceof Error?e.message:'Unable to complete action';}
  finally{busy=false;b.disabled=false;}
});
render();
