import {html} from '../ui/html.ts';
import {badge, card, empty, kpi} from '../ui/components.ts';
import {operationalRepository} from '../data/operations.ts';
import type {Collection,OperationRow} from '../core/operations.ts';

export async function insights(a:string,client?:string,repo=operationalRepository(a)){
  async function rows(table:Collection,kind?:string){
    const result:OperationRow[]=[];
    for(let offset=0;;offset+=100){
      const part=await repo.list(table,{offset,kind});
      if(part.some(x=>x.agency_id!==a))throw Error('Wrong tenant');
      result.push(...part);
      if(part.length<100)return result;
    }
  }
  const projects=(await rows('projects')).filter(x=>!client||x.client_id===client);
  const [work,balances,invoices]=await Promise.all([rows('work',client?'report':'task'),rows('balances'),rows('invoices')]);
  return projects.map(p=>{
    const project=(r:OperationRow)=>r.project_id===p.id;
    const published=invoices.filter(i=>project(i)&&i.state==='historical');
    return {name:p.name,work:work.filter(r=>project(r)&&(client?r.kind==='report'&&r.state==='published':r.kind==='task')),
      invoices:client?published:invoices.filter(project),
      balances:balances.filter(r=>project(r)&&published.some(i=>i.id===r.id))};
  });
}
function outstanding(row:OperationRow){
  const amount=Number(row.outstanding_minor);
  return row.outstanding_minor!=null&&Number.isSafeInteger(amount)?String(row.currency)+' '+(amount/100).toFixed(2):'Unavailable';
}
export function liveReport(a:string,resource:any,client?:string){
  const key='agency:'+a+':operations:insights:'+(client||'owner');
  const res=resource(key,()=>insights(a,client));
  if(!res.data)return html`<p>${res.error?'Operational records unavailable.':'Loading authorized data...'}</p>`;
  const projects=res.data as Awaited<ReturnType<typeof insights>>;
  const today=new Date().toISOString().slice(0,10);
  return card(client?'Published client records':'Ask Sutram · Conversational Agency Intelligence',html`
    ${!client?html`<div style="margin-bottom:16px">
      <h3 style="margin:0 0 4px">What would you like to know about your agency?</h3>
      <p class="muted small">Ask about clients, delivery, people, finance, meetings or growth — and get answers from your authorized workspace data.</p>
      <div class="page-actions" style="margin-top:10px">
        <span class="badge badge-gray">How many brands are currently onboarded?</span>
        <span class="badge badge-gray">Which tasks are overdue?</span>
        <span class="badge badge-gray">What is awaiting quality approval?</span>
        <span class="badge badge-gray">What is outstanding?</span>
      </div>
    </div>`:''}
    <div class="page-actions" style="margin-bottom:12px"><button class="btn" data-act="acct.refresh" data-prefix="${key}">Refresh records</button></div>
    ${projects.length?'':empty('No visible projects','Active projects and published records will appear here.')}
    ${projects.map(p=>{
      const overdue=p.work.filter(w=>w.due_on&&String(w.due_on)<today&&w.state!=='approved');
      const qc=p.work.filter(w=>w.state==='complete');
      const unassigned=p.work.filter(w=>!w.assignee&&w.state!=='approved');
      const drafts=p.invoices.filter(i=>i.state==='draft');
      return html`<div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border,#e5e7eb)">
      <h3 style="margin:0 0 10px">${p.name}</h3>
      ${client?html`
        ${p.work.length?html`<div class="table-wrap" style="margin-bottom:12px"><table class="data-table"><thead><tr><th>Period</th><th>Report</th><th>Deliverables</th></tr></thead><tbody>
        ${p.work.map(w=>html`<tr><td>${w.period_start}</td><td class="strong">${w.title}</td><td class="small">${Array.isArray((w.details as any)?.delivery)?(w.details as any).delivery.map((item:any)=>`${item.title} / ${item.quantity} verified on ${item.verified}`).join(' · '):'—'}</td></tr>`)}
        </tbody></table></div>`:''}
        ${p.invoices.length?html`<div class="table-wrap" style="margin-bottom:12px"><table class="data-table"><thead><tr><th>Invoice</th><th>Due Date</th><th>Gross</th></tr></thead><tbody>
        ${p.invoices.map(i=>html`<tr><td class="strong">${i.external_no}</td><td>${i.due_on}</td><td>${i.currency} ${(Number(i.gross_minor)/100).toFixed(2)} gross</td></tr>`)}
        </tbody></table></div>`:''}`:
      html`<div class="kpi-grid" style="margin-bottom:12px">
        ${kpi('Overdue Tasks',overdue.length,{tone:overdue.length?'red':'green'})}
        ${kpi('Awaiting QC',qc.length,{tone:qc.length?'amber':'green'})}
        ${kpi('Unassigned',unassigned.length,{tone:unassigned.length?'amber':'navy'})}
        ${kpi('Billing Drafts',drafts.length,{tone:drafts.length?'blue':'gray'})}
      </div>
      <details open style="margin-bottom:8px"><summary>Which tasks are late or waiting on QC?</summary>
        <div class="table-wrap" style="margin-top:8px"><table class="data-table"><tbody>
          <tr><th scope="row">Overdue as of ${today} UTC</th><td>${overdue.map(w=>w.title).join(', ')||'None recorded'}</td></tr>
          <tr><th scope="row">Awaiting QC</th><td>${qc.map(w=>w.title).join(', ')||'None recorded'}</td></tr>
          <tr><th scope="row">Unassigned</th><td>${unassigned.length}</td></tr>
        </tbody></table></div>
      </details><details style="margin-bottom:8px"><summary>Which billing drafts are ready?</summary>
        ${drafts.length?html`<div class="table-wrap" style="margin-top:8px"><table class="data-table"><thead><tr><th>Phase</th><th>Service Date</th><th>Status</th></tr></thead><tbody>${drafts.map(i=>html`<tr><td class="strong">${i.phase}</td><td>${i.service_on}</td><td>${badge('Draft ready','amber')}</td></tr>`)}</tbody></table></div>`:'<p class="muted small">No recorded drafts.</p>'}</details>`}
      <details><summary>What is outstanding?</summary>
        ${p.balances.length?html`<div class="table-wrap" style="margin-top:8px"><table class="data-table"><thead><tr><th>Invoice</th><th>Outstanding</th><th>Due Date</th></tr></thead><tbody>${p.balances.map(b=>html`<tr><td class="strong">${b.external_no}</td><td>${badge(outstanding(b),'amber')}</td><td>${b.due_on}</td></tr>`)}</tbody></table></div>`:'<p class="muted small">No published balances.</p>'}
      </details></div>`;
    })}`);
}
