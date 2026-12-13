import {html} from '../ui/html.ts';
import {card} from '../ui/components.ts';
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
  return card(client?'Published client records':'Ask Sutram · authorized records',html`
    <button class="btn" data-act="acct.refresh" data-prefix="${key}">Refresh records</button>
    ${projects.length?'':'No visible projects.'}
    ${projects.map(p=>html`<h3>${p.name}</h3>
    ${client?html`${p.work.map(w=>html`<p>${w.period_start} · ${w.title}</p>${Array.isArray((w.details as any)?.delivery)?(w.details as any).delivery.map((item:any)=>html`<p>${item.title} / ${item.quantity} verified on ${item.verified}</p>`):''}`)}
    ${p.invoices.map(i=>html`<p>${i.external_no} · due ${i.due_on} · ${i.currency} ${(Number(i.gross_minor)/100).toFixed(2)} gross</p>`)}`:
    html`<details><summary>Which tasks are late or waiting on QC?</summary>
      <p>Overdue as of ${today} UTC · ${p.work.filter(w=>w.due_on&&String(w.due_on)<today&&w.state!=='approved').map(w=>w.title).join(', ')||'None recorded'}</p>
      <p>Awaiting QC · ${p.work.filter(w=>w.state==='complete').map(w=>w.title).join(', ')||'None recorded'}</p>
      <p>Unassigned · ${p.work.filter(w=>!w.assignee&&w.state!=='approved').length}</p>
    </details><details><summary>Which billing drafts are ready?</summary>
      ${p.invoices.filter(i=>i.state==='draft').map(i=>html`<p>${i.phase} · ${i.service_on}</p>`)}
      ${p.invoices.some(i=>i.state==='draft')?'':'No recorded drafts.'}</details>`}
    <details><summary>What is outstanding?</summary>
      ${p.balances.length?p.balances.map(b=>html`<p>${b.external_no} · ${outstanding(b)} · due ${b.due_on}</p>`):'No published balances.'}
    </details>`)}`);
}
