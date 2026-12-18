import {html} from '../ui/html.ts';
import {card,empty,alertBox,field,select,badge,kpi,progress} from '../ui/components.ts';
import {donut,hbars,barChart,C} from '../ui/charts.ts';
import {icon} from '../ui/icons.ts';
import {actions,viewState,rerender} from '../app/core.ts';
import {accountApi} from '../data/authClient.ts';
import {operationalRepository} from '../data/operations.ts';
import {fetchWorkspaceBundle, type WorkspaceBundle} from '../data/workspaceBundle.ts';
import {businessSummary} from '../ui/research.ts';
import {deliveryPulse,pulseCsv} from '../core/pulse.ts';
import {summarize} from '../core/portfolioMetrics.ts';
import {
  classifyCanonicalDeliveryHealth,
  computeCanonicalDelivery,
  computeCanonicalFinance,
  isTaskAwaitingClientApproval,
  isTaskVerified,
  resolvePurchasedServices,
} from '../core/canonicalMetrics.ts';
import {
  DashboardHeader,
  dashboardSkeleton,
  formatStandardDate,
  formatStandardInr,
  getResolvedWorkspaceRange,
} from '../components/DashboardHeader.ts';
import {
  ClientOverviewDirectory,
  type ClientOverviewCardData,
} from '../components/ClientOverviewCards.ts';
import { renderGrowthIntelligencePage } from '../components/GrowthIntelligenceView.ts';
import { computePeriodDelta } from '../core/dateRange.ts';

type Row=Record<string,any>;
const root=(a:string)=>'agency:'+a+':operations:portfolio';
const filters=(a:string)=>viewState(root(a)+':filter',{period:'this_month',from:'',to:'',search:'',status:'',client:'',employee:'',department:'',wfView:'board'});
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
},
 'portfolio.select':el=>{
 const form=el.closest('form') as HTMLFormElement;
 const f=filters(form.dataset.agency!);
 Object.assign(f,Object.fromEntries(new FormData(form)));rerender();
},
 'portfolio.pickClient':el=>{
 filters(el.dataset.agency!).client=el.dataset.client||'';rerender();
},
 'portfolio.wfView':el=>{
 filters(el.dataset.agency!).wfView=el.dataset.view||'board';rerender();
}});

async function load(a:string){
 try{
   const bundle=await fetchWorkspaceBundle(a,{role:'agency_admin'});
   const viewMap=new Map(bundle.views.map(x=>[x.project.id,x.view]));
   const projects=bundle.projects.map(p=>({...p,view:viewMap.get(p.id)}));
   const team=(bundle.employees||[]).map((e:Row)=>({...e,name:e.full_name||e.name}));
   return {clients:bundle.clients,projects,team,bundle};
 }catch{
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
   return {clients:clients.clients,projects,team:team.employees,bundle:null as WorkspaceBundle|null};
 }
}
const metrics=(rows:any[][])=>html`<div class="cx-metrics">${rows.map(([label,value])=>html`<div><small>${label}</small><strong>${value}</strong></div>`)}</div>`;
const ownerLabel=(t:Row,staff:Row[],team:Row[])=>{
 const hit=staff.find(s=>s.user===t.owner)||team.find(s=>s.user_id===t.owner);
 return hit?`${hit.name}${hit.department?` · ${hit.department}`:''}`:'Unassigned';
};
const fmtDate=(d?:string)=>{
 if(!d||!/^\d{4}-\d{2}-\d{2}/.test(d))return d||'—';
 const dt=new Date(d.slice(0,10)+'T00:00:00Z');
 return Number.isNaN(dt.getTime())?d:dt.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});
};
const taskBadge=(t:Row,today:string)=>{
 if(t.state==='approved')return badge('Approved','green');
 if(t.state==='complete')return badge('Awaiting Quality Review','sky');
 if(t.state==='rework')return badge('Revision Required','red');
 if(t.due&&t.due<today)return badge('Overdue','red');
 if(t.ready===false)return badge('Blocked by Dependency','amber');
 return badge('In Progress','gray');
};
const taskDep=(t:Row,delivery:Row[])=>{
 if(t.kind==='dependency')return badge('Client / External','amber');
 if(t.state==='complete')return badge('Quality Review','sky');
 if(t.state==='rework')return badge('Revision Required','red');
 if(t.ready===false)return badge('Prerequisite','amber');
 if(delivery.some(d=>d.task===t.id&&d.verified&&!d.accepted))return badge('Client Approval','amber');
 return '—';
};
const taskTable=(rows:Row[],staff:Row[],team:Row[],delivery:Row[],today:string,withProject=false)=>rows.length
 ?html`<div class="table-wrap"><table class="data-table"><thead><tr>${withProject?html`<th>Project</th>`:''}<th>Task / Deliverable</th><th>Owner (Aligned)</th><th>QA / Stage</th><th>Due Date</th><th>Status</th><th>Dependency / Evidence</th></tr></thead><tbody>
 ${rows.map(t=>{
   const del=delivery.find(d=>d.task===t.id);
   const qaStage=t.state==='approved'?'AI + Human QA Approved':t.state==='complete'?'Awaiting Quality Review':t.state==='rework'?'Revision Required':'Execution / Prep';
   const ev=del?.proof||del?.candidate?badge('Evidence Linked','green'):del?.verified?badge('Verified '+fmtDate(del.verified),'green'):taskDep(t,delivery);
   return html`<tr>${withProject?html`<td>${t.project||'—'}</td>`:''}<td class="strong">${t.title}${t.frequency?html`<span class="muted small block">${t.frequency}${t.effort?` · ${t.effort} min`:''}</span>`:''}</td><td>${ownerLabel(t,staff,team)}</td><td class="small">${qaStage}</td><td style="white-space:nowrap">${fmtDate(t.due)}</td><td>${taskBadge(t,today)}</td><td>${ev}</td></tr>`;
 })}
 </tbody></table></div>`:empty('No tasks in this view','Tasks appear here once a project scope is approved and scheduled.');
export function portfolio(a:string,resource:any,tab:string,clientId='',part='Overview'){
 const res=resource(root(a),()=>load(a));
 if(!res.data)return res.error?alertBox('error','The authorized portfolio could not be loaded.'):dashboardSkeleton('Loading Agency Workspace…');
 const {clients,projects,team,bundle}=res.data as {clients:Row[];projects:Row[];team:Row[];bundle:WorkspaceBundle|null};
 const today=bundle?.today||projects.find(p=>p.view)?.view.today||new Date().toISOString().slice(0,10);
 const tz=bundle?.timeZone||'Asia/Kolkata';
 const wsKey=`admin:${a}`;
 const {state:dState,range,comparisonRange}=getResolvedWorkspaceRange(wsKey,'this_month',tz);
 const f=filters(a);
 const from=range.from;
 const to=range.to;
 const base='#/agency/'+a+'/clients';
 const selectedId=clientId||f.client;
 const selectedClient=clients.find(c=>c.id===selectedId);
 const dashHeader=DashboardHeader({
   workspaceKey:wsKey,
   agencyId:a,
   role:'agency_admin',
   title:tab==='overview'?'Agency Overview & Command Centre':tab==='clients'?'Client Portfolio':tab==='workflows'?'Workflows & Dependencies':tab==='qa-centre'?'Quality Centre':tab==='reports'?'Executive & Delivery Reports':tab==='growth'?'Growth Intelligence':'Agency Workspace',
   subtitle:selectedClient?`Filtered to ${selectedClient.name} · ${range.label} (${formatStandardDate(from)} – ${formatStandardDate(to)})`:`${clients.filter(c=>c.status==='Active').length} active client(s) · Reporting period: ${formatStandardDate(from)} – ${formatStandardDate(to)}`,
   askHref:`#/agency/${a}/ask`,
   bundle,
   defaultPreset:'this_month',
   showDateFilter:!(clientId&&part==='Contract and Scope')&&tab!=='calendar',
   showComparison:tab==='overview'||tab==='reports'||tab==='growth',
   onRefreshTrigger:()=>{res.data=undefined;},
 });
 const filter=html`${dashHeader}<section class="card" style="margin-bottom:16px"><div class="card-body" style="padding:10px 14px">
 <form class="cx-filter" data-agency="${a}" data-submit="portfolio.filter" data-change="portfolio.select" style="margin:0;align-items:flex-end">
 ${!clientId?select({name:'client',label:'Client Scope',value:f.client,options:[['','All clients ('+clients.length+')'],...clients.map(c=>[c.id,c.name])]}):''}
 ${tab==='clients'&&!clientId?html`${field({name:'search',label:'Search clients',value:f.search})}`:''}
 ${tab==='reports'?html`
 ${select({name:'department',label:'Delivery department',value:f.department,options:[['','All departments'],...Array.from(new Set(team.map(t=>t.department).filter(Boolean)),d=>[d,d])]})}
 ${select({name:'employee',label:'Delivery employee',value:f.employee,options:[['','All employees'],...team.filter(t=>t.user_id).map(t=>[t.user_id,t.name])]})}`:''}
 <div class="page-actions" style="margin:0">
   ${!clientId&&selectedClient?html`<a class="btn btn-primary btn-sm" href="${base}/${selectedClient.id}">Open Client 360</a>
   <button type="button" class="btn btn-sm" data-act="portfolio.pickClient" data-agency="${a}" data-client="">All clients</button>`:''}
 </div></form>
 ${!clientId&&selectedClient?html`<div style="margin-top:8px;display:flex;align-items:center;gap:8px"><span class="muted small">Showing data for:</span>${badge(selectedClient.name,'blue')}<span class="muted small">${selectedClient.industry||selectedClient.website||''}</span></div>`:''}
 </div></section>`;
 if(!from||!to||from>to)return html`${filter}${alertBox('error','Choose a valid start and end date.')}`;
 const active=projects.filter(p=>p.view);
 const activeScoped=active.filter(p=>!selectedClient||p.client_id===selectedClient.id);
 const staff=Array.from(new Map(active.flatMap(p=>p.view.staff||[]).map(s=>[s.id,s] as const)).values());
 if(tab==='calendar'){
   const scheduled=staff.filter(s=>s.minutes!=null);
   return html`${card('Team Calendar',html`${scheduled.length?html`<form data-submit="portfolio.leave" data-agency="${a}" class="cx-filter">
   ${select({name:'employee',label:'Employee',options:scheduled.map(s=>[s.id,s.name])})}
   ${field({name:'first_day',label:'From',type:'date',required:true,value:today})}
   ${field({name:'last_day',label:'Through',type:'date',required:true,value:today})}
   ${select({name:'fraction',label:'Leave',options:[['full','Full day'],['half','Half day']]})}
   <button class="btn btn-primary">Record leave</button><output role="status"></output></form>`:empty('Configure team working hours','Configure team working hours to start planning your schedule.')}
   <div style="margin:12px 0"><button class="btn" data-act="acct.refresh" data-prefix="agency:${a}:">Refresh</button></div>
   ${staff.length?html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Employee</th><th>Department</th><th>Free Today</th><th>Status</th></tr></thead><tbody>
   ${staff.map(s=>html`<tr><td class="strong">${s.name}</td><td>${s.department||'—'}</td><td>${s.free==null?'Unavailable':`${s.free} min`}</td><td>${s.free==null?badge('Schedule unavailable','gray'):s.free>0?badge('Available','green'):badge('Full / Leave','amber')}</td></tr>`)}
   </tbody></table></div>`:''}`)}`;
 }
 if(tab==='workflows'||tab==='qa-centre'){
   const queue=activeScoped.flatMap(p=>(p.view.work||[]).filter((t:Row)=>tab==='workflows'||(t.kind==='task'&&['complete','rework'].includes(t.state))).map((t:Row)=>({...t,project:p.name})));
   const allDelivery=activeScoped.flatMap(p=>p.view.delivery||[]);
   if(tab==='qa-centre'){
     const awaiting=queue.filter(t=>t.state==='complete');
     const rev=queue.filter(t=>t.state==='rework');
     return html`${filter}
     <div class="kpi-strip">
       <div class="kpi-strip-item"><small>Awaiting Quality Review</small><strong>${awaiting.length}</strong><span>Pending human gate</span></div>
       <div class="kpi-strip-item"><small>Revision Required</small><strong style="color:var(--red)">${rev.length}</strong><span>Returned to owner</span></div>
       <div class="kpi-strip-item"><small>Awaiting Client Approval</small><strong>${allDelivery.filter(d=>d.verified&&!d.accepted).length}</strong><span>Post-QA sign-off</span></div>
       <div class="kpi-strip-item"><small>Verified Delivered</small><strong>${allDelivery.filter(d=>d.verified).length}</strong><span>Total verified units</span></div>
     </div>
     ${card('Quality Centre · Action Required',queue.length?taskTable(queue,staff,team,allDelivery,today,true):empty('You\'re up to date','New submissions will appear here when they require your review.'))}`;
   }
   const cols=[
     {title:'In Progress',items:queue.filter(t=>t.kind==='task'&&t.state==='open'&&t.ready!==false)},
     {title:'Blocked by Dependency',items:queue.filter(t=>(t.kind==='dependency'&&!isTaskVerified(t))||(t.kind==='task'&&t.state==='open'&&t.ready===false))},
     {title:'Awaiting Quality Review',items:queue.filter(t=>t.kind==='task'&&t.state==='complete')},
     {title:'Revision Required',items:queue.filter(t=>t.kind==='task'&&t.state==='rework')},
     {title:'Approved',items:queue.filter(t=>t.kind==='task'&&t.state==='approved')},
   ];
   const clientApprovals=Math.max(allDelivery.filter(d=>d.verified&&!d.accepted).length,queue.filter(isTaskAwaitingClientApproval).length);
   const stages=[
     ['1. Scope & Setup',activeScoped.length,'navy'],
     ['2. In Execution',cols[0].items.length,'blue'],
     ['3. Blocked / Deps',cols[1].items.length,'amber'],
     ['4. AI & Human QA',cols[2].items.length,'sky'],
     ['5. Rework Loop',cols[3].items.length,'red'],
     ['6. Client Approval',clientApprovals,'amber'],
     ['7. Verified Delivery',cols[4].items.length,'green'],
   ] as const;
   const viewBtn=(id:string,lbl:string)=>html`<button type="button" class="btn btn-sm ${f.wfView===id?'btn-primary':''}" data-act="portfolio.wfView" data-agency="${a}" data-view="${id}">${lbl}</button>`;
   const optimizeCard=card('SutraOptimize AI · Bottleneck & QA Audit',html`<div class="kpi-grid">
     ${kpi('Overdue',queue.filter(t=>t.due&&t.due<today&&t.state!=='approved').length,{tone:'red'})}
     ${kpi('Rework Loop',cols[3].items.length,{tone:cols[3].items.length?'red':'green'})}
     ${kpi('Blocked / Deps',cols[1].items.length,{tone:cols[1].items.length?'amber':'green'})}
     ${kpi('Awaiting Client',clientApprovals,{tone:clientApprovals?'amber':'green'})}
   </div>`,{actions:html`<div class="page-actions">${viewBtn('board','Pipeline & Kanban')}${viewBtn('list','List')}${viewBtn('calendar','Calendar')}${viewBtn('timeline','Timeline')}</div>`});
   const byDate=Array.from(queue.reduce((map,t)=>{const d=t.due||'Unscheduled';if(!map.has(d))map.set(d,[]);map.get(d)!.push(t);return map;},new Map<string,Row[]>())).sort(([x],[y])=>x.localeCompare(y));
   const calView=card('Workflow Calendar',byDate.length?html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Due Date</th><th>Scheduled Tasks</th></tr></thead><tbody>
     ${byDate.map(([d,items])=>html`<tr><td class="strong" style="white-space:nowrap">${d}</td><td>${items.map(t=>html`<div style="margin:4px 0">${taskBadge(t,today)} <strong>${t.title}</strong> <span class="muted small">· ${t.project} · ${ownerLabel(t,staff,team)}</span></div>`)}</td></tr>`)}
   </tbody></table></div>`:empty('No scheduled tasks'));
   const tlView=card('Workflow Timeline',queue.length?html`<div class="list">${queue.slice().sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')).map(t=>html`<div class="list-row"><span class="mono small">${t.due||'—'}</span><span class="list-main"><strong>${t.title}</strong><span class="muted small"> · ${t.project} · ${ownerLabel(t,staff,team)}</span></span>${taskBadge(t,today)}</div>`)}</div>`:empty('No timeline tasks'),{pad:false});
   return html`${filter}${optimizeCard}
   ${f.wfView==='list'?card('All workflow tasks & dependencies',taskTable(queue,staff,team,allDelivery,today,true))
     :f.wfView==='calendar'?calView
     :f.wfView==='timeline'?tlView
     :html`${card('Opositive WorkOS · Client Lifecycle Pipeline',html`<div class="cx-metrics">${stages.map(([lbl,cnt])=>html`<div><small>${lbl}</small><strong>${cnt}</strong></div>`)}</div>`)}
   ${card('Workflow Board (Kanban)',html`<div class="kanban" style="grid-template-columns:repeat(5,minmax(210px,1fr))">${cols.map(col=>html`<div style="background:var(--gray-50,#f8fafc);border:1px solid var(--border,#e5e7eb);border-radius:10px;padding:10px">
     <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong class="small">${col.title}</strong>${badge(String(col.items.length),col.title==='Approved'?'green':col.title==='Rework Required'?'red':col.title==='Awaiting QA'?'sky':'gray')}</div>
     <div class="kb-list" style="padding:0">${col.items.length?col.items.slice(0,12).map(t=>html`<div style="background:var(--surface,#fff);border:1px solid var(--border,#e5e7eb);border-radius:8px;padding:10px">
       <div class="strong small" style="margin-bottom:4px">${t.title}</div>
       <div class="muted small">${t.project}</div>
       <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:4px;flex-wrap:wrap"><span class="small muted">${ownerLabel(t,staff,team)}</span>${t.due?badge(t.due,t.due<today&&t.state!=='approved'?'red':'gray'):''}</div>
     </div>`):html`<p class="muted small">Empty</p>`}</div></div>`)}</div>`,{pad:false})}
   ${card('All workflow tasks & dependencies',taskTable(queue,staff,team,allDelivery,today,true))}`}`;
 }
 if(tab==='reports'){
   const list=active.filter(p=>!f.client||p.client_id===f.client);
   const match=(t:Row)=>(!f.employee||t.owner===f.employee)&&(!f.department||team.some(s=>s.user_id===t.owner&&s.department===f.department));
   const work=list.flatMap(p=>p.view.work||[]).filter(match);
   const delivery=list.flatMap(p=>p.view.delivery||[]).filter(d=>!(f.department||f.employee)||work.some(t=>t.id===d.task));
   const filteredClients=clients.filter(c=>!f.client||c.id===f.client);
   const healthClass=(exp:number,ver:number)=>{
     if(!exp)return {label:'Not Yet Due',tone:'gray',score:null as number|null};
     const s=Math.round((ver/exp)*100);
     if(s>=100)return {label:'Target Achieved',tone:'green',score:s};
     if(s>=80)return {label:'On Track',tone:'green',score:s};
     if(s>=50)return {label:'Needs Attention',tone:'amber',score:s};
     return {label:'Critical Risk',tone:'red',score:s};
   };
   const agencyRows=filteredClients.map(c=>{
     const x=summarize(list.filter(p=>p.client_id===c.id),from,to,today);
     const h=x.active.length?healthClass(x.period.contracted,x.period.verified):{label:'Insufficient Data',tone:'gray',score:null as number|null};
     const pct=h.score??0;
     const fin=x.totals.map(([k,v])=>`${k}: ${v}`).join(' · ')||'—';
     const next=x.late.length?'Review overdue tasks':x.approvals.length?'Follow up on approvals':'On schedule';
     return {c,x,h,pct,fin,next};
   });
   const pulseRows=deliveryPulse(work,delivery,from,to);
   const staffRows=staff.filter(s=>match({owner:s.user})&&list.some(p=>p.view.staff?.some(t=>t.id===s.id)));
   return html`${filter}<p class="muted small" style="margin:8px 0 14px">Reporting period: ${fmtDate(from)} – ${fmtDate(to)}. Delivery Health Score = Actual Verified Delivery to Date ÷ Expected Delivery to Date × 100.</p>
   ${card('Report 01 · Agency Performance & Client Delivery Health',html`<div data-pulse><div class="page-actions" style="margin-bottom:12px"><button class="btn" data-act="portfolio.export">Export CSV</button></div>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Services</th><th>Expected to Date</th><th>Verified to Date</th><th>Delivery Health</th><th>Overdue / Approvals</th><th>Finance Summary</th><th>Next Action</th></tr></thead><tbody>
    ${agencyRows.length?agencyRows.map(({c,x,h,pct,fin,next})=>html`<tr><td class="strong"><a class="link" href="${base}/${c.id}">${c.name}</a></td><td class="small">${x.services.join(', ')||'—'}</td><td style="text-align:right">${x.period.contracted}</td><td style="text-align:right">${x.period.verified}</td><td><div style="min-width:140px">${badge(h.score==null?h.label:`${h.score}% · ${h.label}`,h.tone)}${h.score!=null?progress(Math.min(pct,100),{tone:pct>=80?'green':pct>=50?'amber':'red',size:'sm'}):''}</div></td><td class="small">${x.late.length} overdue · ${x.approvals.length} approvals</td><td class="small">${fin}</td><td class="small">${next}</td></tr>`):html`<tr><td colspan="8">No clients in scope (0)</td></tr>`}
    </tbody></table></div></div>`)}
   ${card('Report 02 · Department & Delivery Performance',html`<div data-pulse><div class="page-actions" style="margin-bottom:12px"><button class="btn" data-act="portfolio.export">Export CSV</button></div>
    <div class="kpi-strip">${pulseRows.map(([k,v])=>html`<div class="kpi-strip-item"><small>${k}</small><strong>${v}</strong></div>`)}</div>
    ${staffRows.length?html`<h4 style="margin:16px 0 8px">Team Capacity Across Selected Projects</h4><div class="table-wrap"><table class="data-table"><thead><tr><th>Employee</th><th>Department</th><th style="text-align:right">Free Today</th><th>Status</th></tr></thead><tbody>
    ${staffRows.map(s=>html`<tr><td class="strong">${s.name}</td><td>${s.department||'—'}</td><td style="text-align:right">${s.free==null?'Unavailable':`${s.free} min`}</td><td>${s.free==null?badge('Unavailable','gray'):s.free>0?badge('Available','green'):badge('Full / Leave','amber')}</td></tr>`)}
    </tbody></table></div>`:''}</div>`)}`;
 }
 const client=clients.find(c=>c.id===clientId);
 if(clientId&&!client)return alertBox('error','Client unavailable.');
 const scoped=selectedClient?projects.filter(p=>p.client_id===selectedClient.id):projects;
 const m=summarize(scoped,from,to,today);
 const delivPct=m.period.contracted?Math.round((m.period.verified/m.period.contracted)*100):null;
 const overview=html`<div class="kpi-strip">
   ${client?'':html`<div class="kpi-strip-item"><small>Active Clients</small><strong>${clients.filter(c=>c.status==='Active').length}</strong><span>${team.length} team members</span></div>`}
   <div class="kpi-strip-item"><small>Active Projects</small><strong>${m.active.length}</strong><span>${scoped.length} total</span></div>
   <div class="kpi-strip-item"><small>Verified Delivery</small><strong>${delivPct==null?'Not Yet Due':`${delivPct}%`}</strong><span>${m.period.verified} / ${m.period.contracted} units</span></div>
   <div class="kpi-strip-item"><small>Overdue Work</small><strong style="color:${m.late.length?'var(--red)':'inherit'}">${m.late.length}</strong><span>${m.tasks.length} open tasks</span></div>
   <div class="kpi-strip-item"><small>Client Approvals</small><strong>${m.pendingApprovalsCount}</strong><span>Awaiting acceptance</span></div>
   <div class="kpi-strip-item"><small>Growth Opportunities</small><strong>${m.pipeline.length}</strong><span>Active pipeline</span></div>
 </div>`;
 const projectList=scoped.length?html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Project</th><th>Status</th><th>Delivery Progress</th><th>Overdue</th><th>Client Approvals</th><th></th></tr></thead><tbody>
 ${scoped.map(p=>{
   const pm=summarize([p],from,to,today);
   const pct=pm.period.contracted?Math.round((pm.period.verified/pm.period.contracted)*100):0;
   return html`<tr><td class="strong">${p.name}</td><td>${badge(p.status,p.status==='active'?'green':'gray')}</td><td><div style="min-width:140px">${progress(pct,{tone:pct>=85?'green':pct>=50?'blue':'amber',size:'sm'})}<span class="muted small">${pm.period.verified} / ${pm.period.contracted} (${pct}%)</span></div></td><td>${pm.late.length?badge(`${pm.late.length} overdue`,'red'):'0'}</td><td>${pm.approvals.length?badge(`${pm.approvals.length} pending`,'amber'):'0'}</td><td><a href="#/agency/${a}/projects" class="btn btn-sm" data-act="portfolio.scope" data-id="${a}/${p.id}">Review scope</a></td></tr>`;
 })}</tbody></table></div>`:empty('No projects yet','Start with a client and save a project draft.');
 const growth=()=>m.pipeline.length?html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Target Service</th><th>Stage</th><th>Evidence & Source</th></tr></thead><tbody>
 ${m.pipeline.map(g=>html`<tr><td class="strong">${g.target_service}</td><td>${badge(g.state,g.state==='won'?'green':g.state==='lost'?'red':'blue')}</td><td class="small">${g.finding} <span class="muted">(${g.source})</span></td></tr>`)}
 </tbody></table></div>`:empty('No documented opportunities');
 if(tab==='growth')return renderGrowthIntelligencePage({agencyId:a,role:'agency_admin',scopedClientId:clientId||''});
 if(tab==='overview'){
   const allWork=scoped.flatMap(p=>(p.view?.work||[]).map((t:Row)=>({...t,_projName:p.name}))).filter((t:Row)=>t.kind==='task');
   const allDeps=scoped.flatMap(p=>p.view?.work||[]).filter((t:Row)=>t.kind==='dependency');
   const approvedCnt=allWork.filter((t:Row)=>t.state==='approved').length;
   const qaCnt=allWork.filter((t:Row)=>t.state==='complete').length;
   const reworkCnt=allWork.filter((t:Row)=>t.state==='rework').length;
   const openCnt=allWork.filter((t:Row)=>t.state==='open').length;
   const normDept=(raw?:string):string=>{
     const s=String(raw||'').trim();
     if(!s)return '';
     if(/account|client\s*serv|client\s*succ/i.test(s))return 'Acct Mgmt';
     if(/content|writer|editor/i.test(s)&&!/reddit/i.test(s))return 'Content';
     if(/reddit/i.test(s))return 'Reddit';
     if(/seo|geo|aeo/i.test(s))return 'SEO & GEO';
     if(/quality|qa/i.test(s))return 'QA';
     if(/operat|ops/i.test(s))return 'Operations';
     if(/execut/i.test(s))return 'Execution';
     return s;
   };
   const deptCounts=new Map<string,{dept:string;open:number;done:number}>();
   const empDeptByUid=new Map(team.filter(e=>e.user_id&&e.department).map(e=>[e.user_id,normDept(e.department)]));
   for(const t of allWork){
     const d=t.details||{};
     const rawCat=normDept(d.next_team)||empDeptByUid.get(t.owner)||normDept(d.department)||normDept(d.service)||normDept(t._projName)||(/reddit/i.test(String(t.title||''))?'Reddit':/seo|geo|visibility/i.test(String(t.title||''))?'SEO & GEO':/content|article|faq/i.test(String(t.title||''))?'Content':'Operations');
     const bucket=rawCat||'Operations';
     const cur=deptCounts.get(bucket)||{dept:bucket,open:0,done:0};
     if(isTaskVerified(t))cur.done++;else cur.open++;
     deptCounts.set(bucket,cur);
   }
   const deptSeries=Array.from(deptCounts.values()).filter(d=>d.open>0||d.done>0).sort((a,b)=>(b.open+b.done)-(a.open+a.done)).slice(0,5);
   const visiblePortfolioClients=selectedClient?[selectedClient]:clients;
   const attentionClients=visiblePortfolioClients.map(c=>{
     const cm=summarize(projects.filter(p=>p.client_id===c.id),from,to,today);
     return {c,cm,health:!cm.active.length?'No active project':cm.late.length?'At Risk':cm.approvals.length?'Needs Attention':'On Track'};
   }).filter(x=>x.health!=='On Track');
   const upcoming=m.tasks.filter(t=>t.due>=today&&t.state!=='approved').sort((a,b)=>a.due.localeCompare(b.due)).slice(0,6);
   const clientGrid=card('Current Clients',clients.length?html`<div class="pdf-client-grid">${clients.map(c=>{
     const cm=summarize(projects.filter(p=>p.client_id===c.id),from,to,today);
     const pct=cm.period.contracted?Math.round((cm.period.verified/cm.period.contracted)*100):0;
     const isSel=f.client===c.id;
     return html`<div style="border:${isSel?'2px solid var(--accent,#dc2626)':'1px solid var(--border,#e5e7eb)'};background:${isSel?'#fff5f5':'#fff'};border-radius:10px;padding:12px 14px;display:flex;flex-direction:column;gap:8px">
       <div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><strong style="font-size:14px">${c.name}</strong>${isSel?badge('Selected','red'):badge(c.status,c.status==='Active'?'green':'gray')}</div>
       <div class="muted small">${c.industry||c.website||'Active client'} · ${cm.period.verified}/${cm.period.contracted} units</div>
       <div>${progress(pct,{tone:pct>=85?'green':pct>=50?'blue':'amber',size:'sm'})}</div>
       <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:2px">
         <button type="button" class="btn btn-sm ${isSel?'btn-primary':''}" data-act="portfolio.pickClient" data-agency="${a}" data-client="${isSel?'':c.id}">${isSel?'Show All':'Filter Dashboard'}</button>
         <a class="link small" href="${base}/${c.id}">Client 360 →</a>
       </div>
     </div>`;
   })}</div>`:empty('No clients yet','Onboard your first client to see live delivery.'),{actions:html`<a class="btn btn-sm btn-primary" href="${base}">All Clients</a>`});
   const charts3=html`<div class="grid-3" style="margin:16px 0">
     ${card('Workflow Status Breakdown',donut({ariaLabel:'Workflow status breakdown',center:String(allWork.length),sub:'Tasks',segments:[
       {label:'Approved',value:approvedCnt,color:C.green},
       {label:'Awaiting QA',value:qaCnt,color:C.sky},
       {label:'Rework',value:reworkCnt,color:C.red},
       {label:'In Progress',value:openCnt,color:C.amber},
     ]}))}
     ${card('Dependencies & Approvals',donut({ariaLabel:'Dependencies and approvals',center:String(allDeps.length+m.approvals.length),sub:'Open',segments:[
       {label:'Client Approvals',value:m.approvals.length,color:C.amber},
       {label:'External / Client Deps',value:allDeps.length,color:C.red},
       {label:'Awaiting QA',value:qaCnt,color:C.blue},
     ]}))}
     ${card('Department Workload',deptSeries.length?barChart({ariaLabel:'Department workload',height:200,labels:deptSeries.map(d=>d.dept),series:[
       {name:'Open tasks',color:C.navy,values:deptSeries.map(d=>d.open)},
       {name:'Approved',color:C.green,values:deptSeries.map(d=>d.done)},
     ]}):empty('No department tasks yet'))}
   </div>`;
   const charts2=html`<div class="grid-2" style="margin:16px 0">
     ${card('Client Delivery Progress (%)',visiblePortfolioClients.length?hbars(visiblePortfolioClients.map(c=>{
       const cm=summarize(projects.filter(p=>p.client_id===c.id),from,to,today);
       const pct=cm.period.contracted?Math.round((cm.period.verified/cm.period.contracted)*100):0;
       return {label:c.name,value:pct,max:100,suffix:'%',color:pct>=85?C.green:pct>=50?C.blue:C.red,sub:`(${cm.period.verified}/${cm.period.contracted})`};
     })):empty('No clients yet','Add a client to track delivery.'))}
     ${card('Attention & Pending Approvals',attentionClients.length||m.approvals.length?html`<div class="list">
       ${attentionClients.map(x=>html`<a class="list-row" href="${base}/${x.c.id}"><span class="list-main"><strong>${x.c.name}</strong><span class="muted small"> · ${x.cm.late.length} overdue · ${x.cm.approvals.length} approvals</span></span>${badge(x.health,x.health==='At Risk'?'red':'amber')}</a>`)}
       ${m.approvals.slice(0,5).map(d=>html`<div class="list-row"><span class="list-main">${d.title}<span class="muted small"> · Due ${d.due}</span></span>${badge('Client Approval','amber')}</div>`)}
     </div>`:empty('All clients on track','No overdue work or pending approvals.'),{pad:false})}
   </div>`;
   const deadlinesCard=card('Upcoming Deadlines',upcoming.length?html`<div class="list">${upcoming.map(t=>html`<div class="list-row"><span class="list-main"><strong>${t.title}</strong><span class="muted small"> · ${ownerLabel(t,staff,team)}</span></span>${badge(t.due,'blue')}</div>`)}</div>`:empty('No upcoming deadlines'),{pad:false});
   const teamTable=team.length?html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Employee</th><th>Department</th><th>Designation</th><th>Service Groups</th><th>Login</th></tr></thead><tbody>
   ${team.map(e=>html`<tr><td class="strong">${e.name}</td><td>${e.department}</td><td>${e.designation}</td><td>${(e.service_groups||[]).join(', ')||'—'}</td><td>${e.user_id?badge('Active','green'):badge('Pending invite','gray')}</td></tr>`)}
   </tbody></table></div>`:empty('No team members yet','Add or import employees in the Team tab.');
   const intelItems:{kind:string;text:string;href:string}[]=[];
   if(m.late.length)intelItems.push({kind:'Rule-Based Alert',text:`${m.late.length} overdue deliverable/task(s) need immediate attention or reassignment.`,href:`#/agency/${a}/workflows`});
   if(m.approvals.length)intelItems.push({kind:'Rule-Based Alert',text:`${m.approvals.length} verified deliverable(s) are waiting for client approval to unlock next steps.`,href:`#/agency/${a}/qa-centre`});
   if(reworkCnt)intelItems.push({kind:'AI Insight',text:`${reworkCnt} submission(s) returned from Quality Review require revision.`,href:`#/agency/${a}/qa-centre`});
   if(m.pipeline.length)intelItems.push({kind:'AI Insight',text:`${m.pipeline.length} growth opportunity(ies) identified in Growth Intelligence.`,href:`#/agency/${a}/growth`});
   if(!intelItems.length&&m.active.length)intelItems.push({kind:'AI Insight',text:'All active projects are on track with no overdue deliverables or quality bottlenecks.',href:`#/agency/${a}/reports`});
   const intelPanel=html`<section class="card" style="background:#101010;color:#fff;border-color:#262626;margin-bottom:16px">
     <div class="card-head" style="border-bottom-color:#262626"><div><h3 style="color:#fff">Sutram Intelligence</h3><span class="small" style="color:#a3a3a3">Understand what matters. Know what needs attention. Decide what happens next.</span></div><span class="badge badge-red">Live Workspace</span></div>
     <div class="card-body"><div class="list">${intelItems.map(item=>html`<a class="list-row" style="border-color:#262626;color:#f5f5f5" href="${item.href}"><span class="badge ${item.kind==='Rule-Based Alert'?'badge-amber':'badge-red'}">${item.kind}</span><span class="list-main">${item.text}</span><span class="small" style="color:#a3a3a3">Open →</span></a>`)}</div></div>
   </section>`;
   const portfolioTable=card('Client Portfolio',visiblePortfolioClients.length?html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Service</th><th style="text-align:right">Expected</th><th style="text-align:right">Verified</th><th>Client Health</th><th style="text-align:right">Pending Approvals</th><th>Action</th></tr></thead><tbody>
   ${visiblePortfolioClients.map(c=>{
     const cm=summarize(projects.filter(p=>p.client_id===c.id),from,to,today);
     const dh=cm.active.length?classifyCanonicalDeliveryHealth(cm.period.verified,cm.period.contracted):{label:'Insufficient Data',tone:'gray',pct:null};
     const pct=dh.pct??0;
     const health=!cm.active.length?'Insufficient Data':cm.late.length?'At Risk':dh.label==='At Risk'?'At Risk':dh.label==='Needs Attention'?'Needs Attention':cm.pendingApprovalsCount?'Needs Attention':'On Track';
     const tone=health==='On Track'?'green':health==='Needs Attention'?'amber':health==='At Risk'?'red':'gray';
     return html`<tr><td class="strong">${c.name}</td><td class="small">${cm.services.join(', ')||'—'}</td><td style="text-align:right">${cm.period.contracted}</td><td style="text-align:right">${cm.period.verified}${dh.pct==null?'':' ('+pct+'%)'}</td><td>${badge(health,tone)}</td><td style="text-align:right">${cm.pendingApprovalsCount}</td><td><a class="btn btn-sm" href="${base}/${c.id}">Client 360 →</a></td></tr>`;
   })}</tbody></table></div>`:empty('No clients yet','Onboard your first client to track delivery.'),{actions:html`<a class="btn btn-sm btn-primary" href="${base}">All Clients</a>`});
   const scopedProjIds=new Set(scoped.map(p=>p.id));
   const canonFin=bundle?computeCanonicalFinance({
     contracts:(bundle.contracts||[]).filter(c=>scopedProjIds.has(c.project_id)),
     schedules:(bundle.schedules||[]).filter(s=>scopedProjIds.has(s.project_id)),
     invoices:(bundle.invoices||[]).filter(i=>scopedProjIds.has(i.project_id)),
     payments:(bundle.payments||[]).filter(pay=>scopedProjIds.has(pay.project_id)),
     balances:bundle.balances||[],
     periodFrom:from,
     periodTo:to,
     today,
   }):null;
   const periodInvMinor=canonFin?.invoicedBaseMinor||0;
   const periodColMinor=canonFin?.collectedBaseMinor||0;
   let compNote='';
   if(comparisonRange&&bundle){
     const prevFin=computeCanonicalFinance({
       contracts:(bundle.contracts||[]).filter(c=>scopedProjIds.has(c.project_id)),
       schedules:(bundle.schedules||[]).filter(s=>scopedProjIds.has(s.project_id)),
       invoices:(bundle.invoices||[]).filter(i=>scopedProjIds.has(i.project_id)),
       payments:(bundle.payments||[]).filter(pay=>scopedProjIds.has(pay.project_id)),
       balances:bundle.balances||[],
       periodFrom:comparisonRange.from,
       periodTo:comparisonRange.to,
       today,
     });
     const prevDelivs=allWork.filter(t=>t.due&&t.due>=comparisonRange.from&&t.due<=comparisonRange.to);
     const hasHist=prevFin.invoicedBaseMinor>0||prevDelivs.length>0;
     const delta=computePeriodDelta(periodInvMinor,hasHist&&prevFin.invoicedBaseMinor?prevFin.invoicedBaseMinor:null,hasHist&&prevFin.invoicedBaseMinor>0,comparisonRange.label);
     compNote=delta.label;
   }
   const finCard=canonFin?card('Financial Overview (Before Tax · Reconciled Source of Truth)',html`<div class="kpi-strip">
     <div class="kpi-strip-item"><small>Monthly Retainer</small><strong>${canonFin.mrrMinor>0?formatStandardInr(canonFin.mrrMinor):'Unavailable'}</strong><span>Point-in-time active</span></div>
     <div class="kpi-strip-item"><small>Invoice Raised (${range.label})</small><strong>${formatStandardInr(periodInvMinor)}</strong><span>${compNote||'Based on invoice issue date'}</span></div>
     <div class="kpi-strip-item"><small>Amount Collected (${range.label})</small><strong>${formatStandardInr(periodColMinor)}</strong><span>Net before tax · Cash+TDS ${formatStandardInr(canonFin.collectedTotalMinor)}</span></div>
     <div class="kpi-strip-item"><small>Outstanding (All Open)</small><strong>${formatStandardInr(canonFin.outstandingBaseMinor)}</strong><span>Point-in-time net balance</span></div>
     <div class="kpi-strip-item"><small>Overdue Exposure</small><strong style="color:${canonFin.overdueBaseMinor>0?'var(--red)':'inherit'}">${formatStandardInr(canonFin.overdueBaseMinor)}</strong><span>Past contractual due date</span></div>
     <div class="kpi-strip-item"><small>Unbilled Retainer</small><strong>${formatStandardInr(canonFin.unbilledMinor)}</strong><span>Yet to be invoiced</span></div>
   </div>`):(m.totals.length?card('Financial Overview',html`<div class="kpi-strip">${m.totals.map(([k,v])=>html`<div class="kpi-strip-item"><small>${k}</small><strong>${v}</strong></div>`)}</div>`):'');
   return html`${filter}${overview}${intelPanel}${finCard}${portfolioTable}${charts3}${charts2}
   <div class="grid-2" style="margin-bottom:16px">${card('Project health & delivery',projectList)}${deadlinesCard}</div>
   ${card('Team & Bandwidth',teamTable)}`;
 }
 if(client){
   const labels=['Overview','Business Intelligence','Contract and Scope','Projects','Tasks','Delivery','Reports','Finance','Growth','Client Users'];
   const tabs=labels.map(x=>html`<a class="btn ${part===x?'btn-primary':''}" href="${base}/${client.id}/${x.replaceAll(' ','-')}">${x}</a>`);
   const report=part==='Reports'?resource(root(a)+':reports',()=>operationalRepository(a).list('work',{kind:'report'})):null;
   const allDelivery=scoped.flatMap(p=>p.view?.delivery||[]);
   const publishedReports=report?.data?.filter(r=>scoped.some(p=>p.id===r.project_id)&&r.state==='published')||[];
   return html`<a href="${base}" class="link">← All clients</a><div class="page-head" style="margin:8px 0 12px"><div><h2 style="margin:0">${client.name} ${badge(client.status,client.status==='Active'?'green':'gray')}</h2><p class="muted small" style="margin:4px 0 0">${client.website||'No website'} · ${client.industry||'Industry pending'}</p></div></div><nav class="page-actions" style="margin-bottom:14px">${tabs}</nav>
   ${filter}${card(part,html`${part==='Overview'?html`${overview}<p style="margin:14px 0 8px"><strong>Purchased services:</strong> ${m.services.length?m.services.map(s=>badge(s,'blue')).reduce((x,y)=>html`${x} ${y}`):badge('No current scope','gray')}</p>${projectList}`:
     part==='Finance'?m.totals.length?html`<div class="kpi-grid">${m.totals.map(([k,v])=>kpi(String(k),String(v),{tone:/Outstanding|overdue/i.test(String(k))?'amber':'navy'}))}</div>`:empty('No authorized financial data'):
     part==='Growth'?growth():part==='Client Users'?invite(a,client):
     part==='Tasks'?taskTable(m.tasks,staff,team,allDelivery,today):
     part==='Delivery'?html`<div style="margin-bottom:14px">${progress(delivPct,{tone:delivPct>=85?'green':delivPct>=50?'blue':'amber'})}<p class="muted small" style="margin-top:6px">${m.period.verified} of ${m.period.contracted} due units verified (${delivPct}%)</p></div>${allDelivery.length?html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Deliverable</th><th>Qty</th><th>Due</th><th>Status</th><th>Client Acceptance</th></tr></thead><tbody>${allDelivery.map(d=>html`<tr><td class="strong">${d.title}</td><td>${d.quantity}</td><td>${d.due}</td><td>${d.verified?badge('Verified '+d.verified,'green'):d.due<today?badge('Overdue','red'):badge('Pending','amber')}</td><td>${d.accepted?badge('Accepted','green'):d.verified?badge('Awaiting Client','amber'):'—'}</td></tr>`)}</tbody></table></div>`:empty('No deliverables recorded')}`:
     part==='Reports'?publishedReports.length?html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Report Title</th><th>Period Start</th><th>Status</th></tr></thead><tbody>${publishedReports.map(r=>html`<tr><td class="strong">${r.title}</td><td>${r.period_start}</td><td>${badge('Published','green')}</td></tr>`)}</tbody></table></div>`:empty('No published reports available'):
     part==='Business Intelligence'||part==='Contract and Scope'?html`${projectList}${scoped.map(p=>{
       const review=resource(root(a)+':review:'+p.id,async()=>(await accountApi<any>('/pilot',{method:'POST',body:{a,p:p.id,cmd:'load',d:{}}})).result);
       const d=review.data?.draft;
       return d?html`<div style="margin-top:16px"><h3>${p.name} ${badge(review.data.approved_at?'Approved':'Draft',review.data.approved_at?'green':'amber')}</h3>
        ${part==='Business Intelligence'?d.profile?.business?businessSummary(d.profile.business):empty('No reviewed research'):
         html`<div class="kpi-grid" style="margin:10px 0">${kpi('Purchased Services',d.services.map(x=>x.service).join(', ')||'None',{tone:'blue'})}${kpi('Contract Period',`${d.terms.start||'—'} – ${d.terms.end||'—'}`,{tone:'navy'})}</div>
          <details><summary>Contract sources</summary><pre class="cx-source">${JSON.stringify(d.analysis?.evidence||{},null,2)}</pre></details>`}</div>`:'';
     })}`:projectList}`)}`;
 }
 const visible=clients.filter(c=>(!f.status||c.status===f.status)&&(c.name+' '+(c.website||'')).toLowerCase().includes(f.search.toLowerCase()));
 const defaultAm=team.find(e=>/account/i.test(String(e.designation||e.role||'')))?.name||'Account Manager';
 const cardItems:ClientOverviewCardData[]=visible.map(c=>{
   const cProjs=projects.filter(p=>p.client_id===c.id);
   const cProjIds=new Set(cProjs.map(p=>p.id));
   const cWork=(bundle?.tasks||cProjs.flatMap(p=>p.view?.work||[])).filter((t:Row)=>cProjIds.has(t.project_id));
   const cd=computeCanonicalDelivery(cWork,[],today);
   const cf=bundle?computeCanonicalFinance({
     contracts:(bundle.contracts||[]).filter(x=>cProjIds.has(x.project_id)),
     schedules:(bundle.schedules||[]).filter(x=>cProjIds.has(x.project_id)),
     invoices:(bundle.invoices||[]).filter(x=>cProjIds.has(x.project_id)),
     payments:(bundle.payments||[]).filter(x=>cProjIds.has(x.project_id)),
     balances:bundle.balances||[],
     today,
   }):null;
   const svcs=resolvePurchasedServices(cProjs,(bundle?.contracts||[]).filter(x=>cProjIds.has(x.project_id)));
   const hasScope=cProjs.some(p=>p.status==='active')&&(cd.expectedToDate>0||cd.committed>0);
   const dh=hasScope?classifyCanonicalDeliveryHealth(cd.verifiedToDate,cd.expectedToDate):{label:'Insufficient Data' as const,tone:'gray' as const,pct:null};
   const hLabel=!hasScope?'Insufficient Data':cd.overdue>0&&dh.label==='At Risk'?'At Risk':cd.overdue>0||dh.label==='Needs Attention'||cd.clientApprovals>0?'Needs Attention':dh.label==='On Schedule'?'On Track':dh.label;
   const hTone=hLabel==='On Track'?'green':hLabel==='Needs Attention'?'amber':hLabel==='At Risk'?'red':'gray';
   const urgent=cWork.filter((t:Row)=>t.kind==='task'&&!isTaskVerified(t)).sort((x:Row,y:Row)=>(x.due_on||x.due||'9999').localeCompare(y.due_on||y.due||'9999'))[0];
   return {
     id:c.id,
     name:c.name,
     website:c.website,
     industry:c.industry,
     engagementStatus:c.status||'Active',
     accountManager:urgent?.details?.assigned_owner_name||defaultAm,
     services:svcs,
     healthLabel:hLabel as ClientOverviewCardData['healthLabel'],
     healthTone:hTone,
     verifiedUnits:cd.verified,
     expectedUnits:cd.committed||cd.expectedToDate,
     achievementPct:cd.committed?Math.round((cd.verified/cd.committed)*100):dh.pct,
     activeProjectsCount:cProjs.filter(p=>p.status==='active').length,
     overdueCount:cd.overdue,
     pendingApprovalsCount:cd.clientApprovals,
     blockedCount:cd.blocked+cd.openDependencies,
     monthlyRetainerMinor:cf&&cf.mrrMinor>0?cf.mrrMinor:null,
     outstandingMinor:cf?cf.outstandingBaseMinor:null,
     overdueMinor:cf?cf.overdueBaseMinor:null,
     priorityAction:urgent?{title:urgent.title,owner:urgent.details?.assigned_owner_name||defaultAm,dueOn:urgent.due_on||urgent.due}:null,
     viewClientHref:`${base}/${c.id}`,
     manageAccessHref:`${base}/${c.id}/Client-Users`,
     scopeHref:`${base}/${c.id}/Contract-and-Scope`,
     billingHref:`${base}/${c.id}/Finance`,
   };
 });
 return html`${filter}${ClientOverviewDirectory({workspaceKey:wsKey,agencyId:a,clients:cardItems,canViewFinance:true})}`;
}
function invite(a:string,c:Row){return html`<button class="btn" data-act="acct.inviteClient" data-agency="${a}" data-id="${c.id}" data-name="${c.name}">Invite client user</button>`;}
