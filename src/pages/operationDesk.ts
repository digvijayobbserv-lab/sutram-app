import {html} from '../ui/html.ts';
import {badge, card, kpi} from '../ui/components.ts';
import {accountApi} from '../data/authClient.ts';
import {operationalRepository} from '../data/operations.ts';
import {viewState,rerender,toast} from '../app/core.ts';
import {growthStages,economics} from '../core/showGrowth.ts';
import {compareDelivery,money,askWorkspace} from '../core/operationalAnswers.ts';

const stages=['identified','review','ready','pitched','negotiation','won','lost','hold'];
const input=(name:string,label:string,type='text',value:any='')=>html`<label>${label}<input name="${name}" type="${type}" required value="${value}"></label>`;
const option=(id:string,name:string,selected=false)=>html`<option value="${id}" ${selected?'selected':''}>${name}</option>`;
const hidden=(name:string,value:any)=>html`<input type="hidden" name="${name}" value="${value}">`;
const call=async(a:string,p:string,cmd:string,d:any)=>(await accountApi<any>('/workspace',{method:'POST',body:{a,p,cmd,d}})).result;

export function operationDesk(a:string,user:string,resource:any,client=''){
 const key='agency:'+a+':operations:desk:'+user+':'+client;
 const filter=viewState(key,{project:'',question:'',from:'',to:'',period:''});
 const projects=resource(key+':projects',async()=>{
   const all=[];
   for(let offset=0;;offset+=100){
    const page=await operationalRepository(a).list('projects',{offset});
    all.push(...page.filter(x=>x.agency_id===a&&x.status==='active'&&(!client||x.client_id===client)));
    if(page.length<100)return all;
   }
 });
 if(!projects.data?.length)return projects.error?'Project access unavailable.':'';
 const p=projects.data.find(x=>x.id===filter.project)?.id||projects.data[0].id;
 const res=resource(key+':'+p,()=>call(a,p,'view',client?{client}:{}));
 const form=(cmd:string,label:string,content:any='',id='')=>html`<form class="workspace-form" data-submit="acct.desk" data-agency="${a}" data-client="${client}" data-project="${p}" data-command="${cmd}" data-id="${id}">
   ${content}<button class="btn" type="submit">${label}</button></form>`;
 const picker=form('select','Open project',html`<select aria-label="Project" name="project">${projects.data.map(x=>option(x.id,x.name,x.id===p))}</select>`);
 const v=res.data;
 if(!v)return card('Project workspace',html`${picker}${res.error?'Project details unavailable.':'Loading...' }`);
 const staff=v.staff||[],admin=v.role==='super_admin',invoices=v.invoices||[];
 const range=filter.from&&filter.to?[filter.from,filter.to]:[v.today.slice(0,8)+'01',v.today];
 const delivery=v.delivery||[];
 const summary=delivery.length?compareDelivery(delivery,range[0],range[1],filter.period==='month'):[];
 const verified=delivery.filter(t=>t.verified);
 const cash=(n:any)=>money(v.currency,n);
 return card('Project workspace',html`<div class="page-actions" style="margin-bottom:12px;align-items:flex-end">${picker}
  <button type="button" class="btn" data-act="acct.refresh" data-prefix="agency:${a}:operations:">Refresh records</button></div>
  <div style="padding:12px;border:1px solid var(--border,#e5e7eb);border-radius:10px;background:var(--surface-alt,#f9fafb);margin-bottom:14px">
  ${form('ask','Ask Sutram',input('question','Ask about tasks, team capacity, delivery, invoices or growth','text',filter.question))}
  ${filter.question?html`<div style="margin-top:10px;padding:10px 12px;background:#fff;border-left:3px solid var(--accent,#dc2626);border-radius:6px;white-space:pre-line">${askWorkspace(v,filter.question)}</div>`:''}
  </div>
  ${staff.length?html`<details style="margin-bottom:10px"><summary>Team and workload (${staff.length})</summary>
    <div class="table-wrap" style="margin:10px 0"><table class="data-table"><thead><tr><th>Employee</th><th>Department</th><th>Skills</th><th>Free Today</th><th>Reports To</th></tr></thead><tbody>
    ${staff.map(e=>html`<tr><td class="strong">${e.name}</td><td>${e.department}</td><td class="small">${e.skills?.join(', ')||'Skills pending'}</td><td>${e.free==null?badge('Unavailable','gray'):badge(e.free+' min',e.free>0?'green':'amber')}</td><td>${staff.find(x=>x.id===e.manager)?.name||'Unlisted'}</td></tr>`)}
    </tbody></table></div>
    ${admin?staff.map(e=>html`<details style="margin:6px 0"><summary>Configure ${e.name}</summary>
     ${form('plan','Save working hours',html`
       <label>Reports to<select name="manager">${option('','No manager')}${staff.filter(x=>x.id!==e.id).map(x=>option(x.id,x.name,e.manager===x.id))}</select></label>
       ${input('skills','Skills, comma separated','text',e.skills?.join(', '))}
       ${input('minutes','Minutes per day','number',e.minutes??480)}
       ${input('days','Weekdays, Monday = 1','text',e.days?.join(',')||'1,2,3,4,5')}`,e.id)}
       ${form('capacity','Set exception',html`${input('day','Date','date',v.today)}${input('minutes','Available minutes, zero for leave','number',0)}`,e.id)}</details>`):''}
   </details>`:''}
  ${v.work?html`<details style="margin-bottom:10px"><summary>Execution and backlog</summary>
   ${admin?html`<div class="page-actions" style="margin:10px 0">${form('repeat','Schedule approved work',input('day','Through','date',v.today))}
     ${form('allocate','Allocate eligible work')}
     ${form('backlog','Add backlog item',input('title','Internal work'))}</div>`:''}
   ${(()=>{const openWork=v.work.filter(t=>!['approved','complete'].includes(t.state)||t.kind==='task'&&t.state==='complete');
    return openWork.length?html`<div class="table-wrap" style="margin-top:10px"><table class="data-table"><thead><tr><th>Task</th><th>Due / Kind</th><th>Status</th><th>Owner & Effort</th><th>Action</th></tr></thead><tbody>
    ${openWork.map(t=>html`<tr><td class="strong">${t.title}</td><td>${t.due||t.kind} ${t.due&&t.due<v.today?badge('Overdue','red'):''}</td><td>${badge(t.state,t.state==='complete'?'blue':t.state==='rework'?'red':'amber')}</td>
    <td class="small">${t.kind==='task'?(t.owner?staff.find(e=>e.user===t.owner)?.name||'Assigned':t.ready?'Unassigned':'Check scope or prerequisites'):'—'} ${t.effort?`· ${t.effort} min`:''}</td>
    <td>${admin&&t.frequency==='event'?form('repeat','Schedule event',html`${input('day','Due','date')}${input('event','Event reference')}`,t.id):''}${admin&&t.kind!=='task'?form('complete','Mark complete','',t.id):''}</td></tr>`)}
    </tbody></table></div>`:'<p class="muted small">No pending execution items.</p>';})()}
   </details>`:''}
  ${delivery.length?html`<details style="margin-bottom:10px"><summary>Contract delivery and acceptance (${delivery.length})</summary>
    ${!client?html`<div style="margin:10px 0">${form('range','Compare periods',html`
     <select aria-label="Period" name="period">${option('custom','Custom')}${option('week','Last seven days',filter.period==='week')}${option('month','Previous calendar month',filter.period==='month')}</select>
     ${input('from','From','date',range[0])}${input('to','Through','date',range[1])}`)}
    ${summary.map(s=>html`<p class="small muted">${s.from} to ${s.to} / ${s.verified} of ${s.contracted} due units verified by period end / ${s.completed} units verified during period</p>`)}
    ${admin&&v.reports?form('report','Publish client report',html`${hidden('from',range[0])}${hidden('to',range[1])}`):''}</div>`:''}
    <div class="table-wrap" style="margin-top:10px"><table class="data-table"><thead><tr><th>Deliverable</th><th>Qty</th><th>Due</th><th>Status</th><th>Actions</th></tr></thead><tbody>
    ${delivery.map(t=>html`<tr><td class="strong">${t.title}</td><td>${t.quantity}</td><td>${t.due}</td>
    <td>${t.verified?badge('Verified '+t.verified,'green'):t.due<v.today?badge('Overdue','red'):badge('Pending','amber')} ${t.accepted?badge('Accepted','green'):''}</td>
    <td><div class="page-actions">${t.proof||t.candidate?form('evidence','Review proof','',t.proof||t.candidate):''}
    ${admin&&v.reports&&t.candidate&&!t.proof?form('share','Share reviewed proof with this client',hidden('file',t.candidate),t.task):''}
    ${v.clientAdmin&&!t.accepted?form('accept','Accept delivery','',t.task):''}</div></td></tr>`)}
    </tbody></table></div>
  </details>`:''}
  ${v.finance||invoices.length?html`<details style="margin-bottom:10px"><summary>Finance and reconciliation (${invoices.length})</summary>
   ${v.finance?html`<div class="kpi-grid" style="margin:10px 0">${kpi('Confirmed retainer',cash(v.fee==null?null:Number(v.fee)),{tone:'navy'})}${kpi('Scheduled revenue',cash(v.expected),{tone:'blue'})}</div>${form('drafts','Check eligible drafts')}`:''}
   ${invoices.length?html`<div class="table-wrap" style="margin-top:10px"><table class="data-table"><thead><tr><th>Invoice</th><th>Phase</th><th>Due</th><th>Gross</th><th>GST / TDS</th><th>Outstanding</th><th>Actions</th></tr></thead><tbody>
   ${invoices.map(i=>html`<tr><td class="strong">${i.external_no||badge(i.state,i.state==='draft'?'amber':'gray')}</td><td>${i.phase}</td><td>${i.due_on}</td><td>${money(i.currency,i.gross_minor)}</td>
    <td class="small">${money(i.currency,i.gst_minor)} / ${money(i.currency,i.expected_tds_minor)}</td>
    <td>${i.external_no?html`${money(i.currency,i.balance)} ${i.balance>0&&i.due_on<v.today?badge('Overdue','red'):''}`:'—'}</td>
    <td>${i.state==='draft'&&v.role==='finance_lead'?form('issue','Approve private invoice',html`<label>Approved PDF for INV-${i.id.replaceAll('-','').toUpperCase()}<input name="file" type="file" accept="application/pdf" required></label>`,i.id):''}
    ${i.file_id?form('invoice','Download PDF','',i.file_id):''}
    ${i.balance>0&&(v.clientAdmin||v.finance)?form('payment','Submit for verification',html`${input('reference','Payment reference')}${input('paid_on','Paid','date',v.today)}
      ${input('cash_minor','Cash in minor units','number')}${input('tds_minor','TDS in minor units','number',0)}${input('file','Receipt','file')}`,i.id):''}</td></tr>`)}
   </tbody></table></div>`:''}
   ${(v.pending||[]).map(x=>html`<div style="margin-top:8px;padding:8px;border:1px solid var(--border,#e5e7eb);border-radius:8px"><p class="small"><strong>${x.reference}</strong> · ${invoices.find(i=>i.id===x.invoice)?.external_no} · Cash ${cash(x.cash)} · TDS ${cash(x.tds)}</p>
    <div class="page-actions">${form('receipt','Review receipt','',x.file)}${x.canVerify?form('verify','Confirm reconciliation','',x.id):badge('Independent verification required','amber')}</div></div>`)}
  </details>`:''}

  ${v.growth?html`<details style="margin-bottom:10px"><summary>Growth opportunities (${(v.pipeline||[]).length})</summary>
    <p class="small muted" style="margin:8px 0">Purchased services: ${v.purchased?.join(', ')||'No current scope'}</p>
    ${verified.length?form('identify','Record opportunity',html`
     <label>Verified work<select name="id">${verified.map(t=>option(t.task,t.title))}</select></label>
     <label>Service<select name="service">${(v.catalogue||[]).map(s=>option(s,s))}</select></label>
     ${input('finding','Observed result')}${input('source','Evidence URL','url')}${input('day','Observed','date',v.today)}
     ${input('scope','Proposed scope')}${input('minutes','Required minutes today','number')}
     ${input('revenue','Estimated monthly revenue in minor units','number')}${input('cost','Estimated monthly cost in minor units','number')}`):'<p class="muted small">Verify contracted delivery before proposing more work.</p>'}
    ${(v.pipeline||[]).map(g=>html`<div style="margin-top:10px;padding:10px;border:1px solid var(--border,#e5e7eb);border-radius:8px">
     <h4 style="margin:0 0 6px">${v.purchased?.includes(g.target_service)?badge('Upsell','blue'):badge('Cross-sell','violet')} ${g.target_service} ${badge(growthStages[stages.indexOf(g.state)],g.state==='won'?'green':g.state==='lost'?'red':'amber')}</h4>
     <p class="small">Evidence: ${g.finding} (${g.source}, ${g.observed.slice(0,10)})</p>
     <p class="small muted">Scope: ${g.proposed_scope} · ${g.demand_minutes} min · Revenue ${cash(g.monthly_increment_minor)} · Cost ${cash(g.monthly_cost_minor)} · Contribution ${cash(g.contribution_minor)}
       ${g.monthly_increment_minor>0?economics(g.monthly_increment_minor,g.monthly_cost_minor).margin:''}</p>
     ${g.state==='won'?'Scope unchanged. Use Projects to review a signed, effective-dated amendment.':g.state==='lost'?'Closed':
       form('stage','Save opportunity',html`${hidden('previous',g.state)}
       <select name="stage" aria-label="Stage">${stages.map((s,i)=>option(s,growthStages[i],s===g.state))}</select>
       <label>Editable pitch<textarea name="pitch">${g.pitch||'Evidence: '+g.finding+' ('+g.source+'). Proposed scope: '+g.proposed_scope+'. Estimated monthly investment: '+cash(g.monthly_increment_minor)+'. Results are estimates.'}</textarea></label>
       <button class="btn" type="button" data-act="acct.pitch">Suggest AI opening</button><span data-method></span>`,g.id)}</div>`)}
  </details>`:''}`);
}

export async function suggestOpening(el:HTMLElement){
 const form=el.closest('form')!;
 const {agency,project,id}=form.dataset;
 const reply=await call(agency!,project!,'pitch',{id});
 const field=form.querySelector('textarea')!;
 field.value=reply.line+'\n'+field.value;
 form.querySelector('[data-method]')!.textContent=reply.method;
}
export async function deskAction(form:HTMLFormElement,user:string,invalidate:(key:string)=>void){
 const {agency:a,project:p,command:cmd,id,client}=form.dataset as Record<string,string>;
 const filter=viewState('agency:'+a+':operations:desk:'+user+':'+client,{project:'',question:'',from:'',to:'',period:''});
 const data:any=Object.fromEntries(new FormData(form));
 const repo=operationalRepository(a);
 if(id)data.id=id;
 if(client)data.client=client;
 if(cmd==='select'){filter.project=data.project;filter.question='';}
 else if(cmd==='ask')filter.question=data.question;
 else if(cmd==='range'){
   const today=(await call(a,p,'view',{})).today;
   const stamp=(ms:number)=>new Date(ms).toISOString().slice(0,10);
   if(data.period==='week'){data.to=today;data.from=stamp(Date.parse(today)-6*86400000);}
   if(data.period==='month'){data.to=stamp(Date.parse(today.slice(0,8)+'01')-86400000);data.from=data.to.slice(0,8)+'01';}
   compareDelivery([],data.from,data.to);
   filter.from=data.from;filter.to=data.to;filter.period=data.period;
 }else if(cmd==='invoice'||cmd==='receipt'||cmd==='evidence'){
   const blob=await repo.download(p,cmd,id);
   const link=document.createElement('a');
   link.href=URL.createObjectURL(blob);link.download=cmd+(blob.type==='application/pdf'?'.pdf':blob.type==='image/png'?'.png':'.jpg');
   link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);return;
 }else if(cmd==='payment'){
   const {file,id,...rest}=data;
   const file_id=await repo.upload(p,'receipt',file);
   await repo.write('payment',{...rest,invoice_id:id,file_id},p);
 }else if(cmd==='verify')await repo.write('verify_payment',{id},p);
 else if(cmd==='complete')await repo.write('complete',{id},p);
 else if(cmd==='backlog')await repo.write('work',{kind:'backlog',title:data.title},p);
 else{
   if(cmd==='issue'){
    if(data.file.type!=='application/pdf'||await data.file.slice(0,5).text()!=='%PDF-')throw Error('Choose a PDF.');
    data.file=await repo.upload(p,'invoice',data.file);
   }
   const response=await call(a,p,cmd,data);
   if(['repeat','allocate','drafts'].includes(cmd))toast('Records changed / '+response.count);
 }
 invalidate('agency:'+a+':operations:');rerender();
}
