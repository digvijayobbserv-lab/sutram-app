import {html} from '../ui/html.ts';
import {card,empty,alertBox,field,select} from '../ui/components.ts';
import {actions,viewState,rerender} from '../app/core.ts';
import {accountApi} from '../data/authClient.ts';
import {operationalRepository} from '../data/operations.ts';
import {businessSummary} from '../ui/research.ts';
import {deliveryPulse,pulseCsv} from '../core/pulse.ts';
import {summarize} from '../core/portfolioMetrics.ts';

type Row=Record<string,any>;
const root=(a:string)=>'agency:'+a+':operations:portfolio';
const filters=(a:string)=>viewState(root(a)+':filter',{period:'current',from:'',to:'',search:'',status:'',client:'',employee:'',department:''});
actions({
 'portfolio.export':el=>{
   const rows=Array.from(el.closest('[data-pulse]')!.querySelectorAll('tr'),tr=>Array.from(tr.cells,c=>c.textContent));
   const url=URL.createObjectURL(new Blob([pulseCsv(rows)],{type:'text/csv;charset=utf-8'}));
   const link=document.createElement('a');link.href=url;link.download='sutram-pulse.csv';link.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
 },
 'portfolio.leave':async el=>{
   const form=el as HTMLFormElement,a=el.dataset.agency!;
   const output=form.querySelector('output')!;
   output.textContent='Saving leave...';
   try{
    const {result}=await accountApi<any>('/team-leave',{method:'POST',body:{a,...Object.fromEntries(new FormData(form))}});
    output.textContent='Recorded '+result.days+' scheduled days. '+(result.conflicts.length?'Reassign or reschedule work on '+result.conflicts.join(', '):'No capacity conflicts.')+' Refresh for updated availability.';
   }catch(e){output.textContent=e instanceof Error?e.message:'Could not confirm leave. Refresh before retrying.'}
 },
 'portfolio.filter':el=>{
 const f=filters(el.dataset.agency!);
 Object.assign(f,Object.fromEntries(new FormData(el as HTMLFormElement)));rerender();
}});

async function load(a:string){
 const repo=operationalRepository(a);
 const [clients,team]=await Promise.all([accountApi<any>('/clients?agencyId='+a),accountApi<any>('/employees?agencyId='+a)]);
 const projects:Row[]=[];
 for(let offset=0;;offset+=100){
   const batch=await repo.list('projects',{offset});
   if(batch.some(p=>p.agency_id!==a))throw Error('Agency mismatch');
   projects.push(...batch);
   if(batch.length<100)break;
 }
 for(let n=0;n<projects.length;n+=4)await Promise.all(projects.slice(n,n+4).map(async p=>{
   if(p.status!=='active')return;
   p.view=(await accountApi<any>('/workspace',{method:'POST',body:{a,p:p.id,cmd:'view',d:{}}})).result;
   if(p.view?.role!=='super_admin')throw Error('Administrator view unavailable');
 }));
 return {clients:clients.clients,projects,team:team.employees};
}
const metrics=(rows:any[][])=>html`<div class="cx-metrics">${rows.map(([label,value])=>html`<div><small>${label}</small><strong>${value}</strong></div>`)}</div>`;
export function portfolio(a:string,resource:any,tab:string,clientId='',part='Overview'){
 const res=resource(root(a),()=>load(a));
 if(!res.data)return res.error?alertBox('error','The authorized portfolio could not be loaded.'):html`<p role="status">Loading portfolio…</p>`;
 const {clients,projects,team}=res.data as {clients:Row[];projects:Row[];team:Row[]};
 const today=projects.find(p=>p.view)?.view.today||new Date().toISOString().slice(0,10);
 const f=filters(a),month=today.slice(0,8)+'01';
 const from=f.period==='custom'?f.from:f.period==='week'?new Date(Date.parse(today)-6*86400000).toISOString().slice(0,10):month;
 const to=f.period==='custom'?f.to:f.period==='month'?new Date(Date.UTC(+today.slice(0,4),+today.slice(5,7),0)).toISOString().slice(0,10):today;
 const base='#/agency/'+a+'/clients';
 const filter=html`<form class="cx-filter" data-agency="${a}" data-submit="portfolio.filter">
 ${select({name:'period',label:'Period',value:f.period,options:[['current','Month to date'],['week','Last 7 days'],['month','Calendar month'],['custom','Custom dates']]})}
 ${field({name:'from',label:'Custom start',type:'date',value:f.from})}${field({name:'to',label:'Custom end',type:'date',value:f.to})}
 ${tab==='clients'&&!clientId?html`${field({name:'search',label:'Search clients',value:f.search})}${select({name:'status',label:'Status',value:f.status,options:[['','All'],['Active','Active'],['Inactive','Inactive']]})}`:''}
 ${tab==='reports'?html`${select({name:'client',label:'Client',value:f.client,options:[['','All clients'],...clients.map(c=>[c.id,c.name])]})}
 ${select({name:'department',label:'Delivery department',value:f.department,options:[['','All departments'],...Array.from(new Set(team.map(t=>t.department).filter(Boolean)),d=>[d,d])]})}
 ${select({name:'employee',label:'Delivery employee',value:f.employee,options:[['','All employees'],...team.filter(t=>t.user_id).map(t=>[t.user_id,t.name])]})}`:''}
 <button class="btn">Apply</button><button type="button" class="btn" data-act="acct.refresh" data-prefix="agency:${a}:">Refresh</button></form>`;
 if(!from||!to||from>to)return html`${filter}${alertBox('error','Choose a valid start and end date.')}`;
 const active=projects.filter(p=>p.view);
 const staff=Array.from(new Map(active.flatMap(p=>p.view.staff||[]).map(s=>[s.id,s] as const)).values());
 if(tab==='calendar'){
   const scheduled=staff.filter(s=>s.minutes!=null);
   return html`${card('Team Calendar',html`${scheduled.length?html`<form data-submit="portfolio.leave" data-agency="${a}" class="cx-filter">
   ${select({name:'employee',label:'Employee',options:scheduled.map(s=>[s.id,s.name])})}
   ${field({name:'first_day',label:'From',type:'date',required:true,value:today})}
   ${field({name:'last_day',label:'Through',type:'date',required:true,value:today})}
   ${select({name:'fraction',label:'Leave',options:[['full','Full day'],['half','Half day']]})}
   <button class="btn btn-primary">Record leave</button><output role="status"></output></form>`:empty('No scheduled staff','Assign staff and configure their working hours first.')}
   <button class="btn" data-act="acct.refresh" data-prefix="agency:${a}:">Refresh</button>
   ${staff.map(s=>html`<p>${s.name} · ${s.free==null?'Schedule unavailable':s.free+' minutes free today across all projects'}</p>`)}`)}`;
 }
 if(tab==='workflows'||tab==='qa-centre'){
   const queue=active.flatMap(p=>(p.view.work||[]).filter(t=>tab==='workflows'||t.kind==='task'&&['complete','rework'].includes(t.state)).map(t=>({...t,project:p.name})));
   return card(tab==='workflows'?'Project workflow':'Evidence review and rework',html`${queue.length?queue.map(t=>html`<p>${t.project} · ${t.title} · ${t.due||'No deadline'} · ${t.state==='complete'?'Awaiting QA':t.state} ${t.frequency||''} ${t.ready===false&&t.state==='open'?'Blocked':''}</p>`):'No matching work.'}`);
 }
 if(tab==='reports'){
   const list=active.filter(p=>!f.client||p.client_id===f.client);
   const match=(t:Row)=>(!f.employee||t.owner===f.employee)&&(!f.department||team.some(s=>s.user_id===t.owner&&s.department===f.department));
   const work=list.flatMap(p=>p.view.work||[]).filter(match);
   const delivery=list.flatMap(p=>p.view.delivery||[]).filter(d=>!(f.department||f.employee)||work.some(t=>t.id===d.task));
   const report=(title:string,rows:any[][])=>card(title,html`<div data-pulse><button class="btn" data-act="portfolio.export">Export CSV</button>
    <table><tbody><tr><th>${title}</th><td>${from} through ${to}</td></tr>${rows.map(([k,v])=>html`<tr><th scope="row">${k}</th><td>${v}</td></tr>`)}</tbody></table></div>`);
   const agency=clients.filter(c=>!f.client||c.id===f.client).flatMap(c=>{
     const x=summarize(list.filter(p=>p.client_id===c.id),from,to,today);
     return [[c.name,!x.active.length?'No active project':x.late.length?'At Risk':x.approvals.length?'Needs Attention':'On Track'],
     [c.name+' · Verified / due',x.period.verified+' / '+x.period.contracted],...x.totals.map(([k,v])=>[c.name+' · '+k,v]),
     [c.name+' · Next review',x.late.length?'Review overdue tasks':x.approvals.length?'Follow up on approvals':'No overdue tasks or pending approvals in scope']];
   });
   return html`${filter}<p>Active projects · Delivery by due date and current QA status. Employee and department filters apply to Delivery Pulse only.</p>
   ${report('Agency Pulse',agency.length?agency:[['Clients',0]])}
   ${report('Delivery Pulse',[...deliveryPulse(work,delivery,from,to),...staff.filter(s=>match({owner:s.user})&&list.some(p=>p.view.staff?.some(t=>t.id===s.id))).map(s=>[s.name+' · '+s.department+' · free today across projects',s.free==null?'Unavailable':s.free+' min'])])}`;
 }
 const client=clients.find(c=>c.id===clientId);
 if(clientId&&!client)return alertBox('error','Client unavailable.');
 const scoped=client?projects.filter(p=>p.client_id===client.id):projects;
 const m=summarize(scoped,from,to,today);
 const overview=html`${metrics([...(client?[]:[['Active clients',clients.filter(c=>c.status==='Active').length],['Team members',team.length]]),
 ['Active projects',m.active.length],['Pending tasks',m.tasks.length],['Overdue',m.late.length],['Planned effort',m.tasks.some(t=>t.effort==null)?'Unavailable':m.tasks.reduce((n,t)=>n+t.effort,0)+' min'],
 ['Verified / due',m.period.verified+' / '+m.period.contracted],['Awaiting acceptance',m.approvals.length],['Open opportunities',m.pipeline.length],...m.totals])}
 <p class="small muted">Tasks and delivery by due date · Invoices by issue date · Other totals reflect current records.</p>`;
 const projectList=html`${scoped.length?scoped.map(p=>html`<div class="cx-line"><strong>${p.name}</strong><span>${p.status} ${p.view?.work?.some(t=>t.kind==='task'&&t.due&&t.due<today&&!['approved','cancelled'].includes(t.state))?'· At risk':''}</span>
 <a href="#/agency/${a}/projects" class="link" data-act="portfolio.scope" data-id="${a}/${p.id}">Review scope</a></div>`):empty('No projects yet','Start with a client and save a project draft.') }`;
 const growth=()=>m.pipeline.length?m.pipeline.map(g=>html`<p>${g.target_service} · ${g.state}</p><details><summary>Evidence</summary>${g.finding} · ${g.source}</details>`):empty('No documented opportunities');
 if(tab==='growth')return card('Growth opportunities',html`${growth()}`);
 if(tab==='overview')return html`${filter}${overview}${card('Project health',projectList)}`;
 if(client){
   const labels=['Overview','Business Intelligence','Contract and Scope','Projects','Tasks','Delivery','Reports','Finance','Growth','Client Users'];
   const tabs=labels.map(x=>html`<a class="btn ${part===x?'btn-primary':''}" href="${base}/${client.id}/${x.replaceAll(' ','-')}">${x}</a>`);
   const report=part==='Reports'?resource(root(a)+':reports',()=>operationalRepository(a).list('work',{kind:'report'})):null;
   return html`<a href="${base}" class="link">← All clients</a><h2>${client.name}</h2><p>${client.website} · ${client.industry}</p><nav class="page-actions">${tabs}</nav>
   ${filter}${card(part,html`${part==='Overview'?html`${overview}<p>Purchased services · ${m.services.join(', ')||'No current scope'}</p>${projectList}`:
     part==='Finance'?m.totals.length?metrics(m.totals):'No authorized financial data':
     part==='Growth'?growth():part==='Client Users'?invite(a,client):
     part==='Tasks'?m.tasks.length?m.tasks.map(t=>html`<p>${t.title} · ${t.due} · ${t.state}</p>`):'No tasks in this period':
     part==='Delivery'?html`<p>${m.period.verified} of ${m.period.contracted} due units verified</p>${m.approvals.map(d=>html`<p>${d.title} · Awaiting approval</p>`)}`:
     part==='Reports'?report.data?.filter(r=>scoped.some(p=>p.id===r.project_id)&&r.state==='published').map(r=>html`<p>${r.title} · ${r.period_start}</p>`).reduce((a,b)=>html`${a}${b}`,null)||'No published reports available':
     part==='Business Intelligence'||part==='Contract and Scope'?html`${projectList}${scoped.map(p=>{
       const review=resource(root(a)+':review:'+p.id,async()=>(await accountApi<any>('/pilot',{method:'POST',body:{a,p:p.id,cmd:'load',d:{}}})).result);
       const d=review.data?.draft;
       return d?html`<h3>${p.name} · ${review.data.approved_at?'Approved':'Draft'}</h3>
        ${part==='Business Intelligence'?d.profile?.business?businessSummary(d.profile.business):'No reviewed research':
         html`<p>${d.services.map(x=>x.service).join(', ')||'No purchased scope'} · ${d.terms.start} – ${d.terms.end}</p>
          <details><summary>Contract sources</summary><pre class="cx-source">${JSON.stringify(d.analysis?.evidence||{},null,2)}</pre></details>`}`:'';
     })}`:projectList}`)}`;
 }
 const visible=clients.filter(c=>(!f.status||c.status===f.status)&&(c.name+' '+c.website).toLowerCase().includes(f.search.toLowerCase()));
 return html`${filter}<div class="cx-portfolio">${visible.length?visible.map(c=>{
   const x=summarize(projects.filter(p=>p.client_id===c.id),from,to,today);
   return card(c.name,html`<p>${c.website||c.industry} · ${c.status}</p><p>${x.services.join(' · ')||'No purchased services yet'}</p>
   <p>${x.active.length} active projects · ${x.period.verified}/${x.period.contracted} verified · ${x.late.length} overdue</p>
   <p>${x.approvals.length} approvals · ${x.pipeline.length} opportunities</p>
   ${x.tasks.filter(t=>t.due>=today).sort((a,b)=>a.due.localeCompare(b.due)).slice(0,2).map(t=>html`<p>${t.due} · ${t.title}</p>`)}
   ${x.totals.filter(([k])=>/fee|Outstanding/.test(k)).map(([k,v])=>html`<p>${k} · ${v}</p>`)}
   <a class="btn btn-primary" href="${base}/${c.id}">Open workspace</a> ${invite(a,c)}`);
 }):empty('No matching clients','Add a client or adjust the filters.')}</div>`;
}
function invite(a:string,c:Row){return html`<button class="btn" data-act="acct.inviteClient" data-agency="${a}" data-id="${c.id}" data-name="${c.name}">Invite client user</button>`;}
