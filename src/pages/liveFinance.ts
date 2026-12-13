import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { card, kpi } from '../ui/components.ts';
import { operationalRepository } from '../data/operations.ts';
import type { Collection, OperationRow } from '../core/operations.ts';

type Repo = Pick<ReturnType<typeof operationalRepository>, 'list'>;

export async function loadLedger(agencyId:string, repo:Repo) {
  async function read(collection:Collection,kind?:string){
    const rows=new Map<string,OperationRow>();
    for(let offset=0; ; offset+=100){
      const batch=await repo.list(collection,{offset,kind});
      for(const row of batch){
        if(row.agency_id!==agencyId||!row.id||rows.has(row.id)) throw Error('Inconsistent ledger page.');
        rows.set(row.id,row);
      }
      if(batch.length<100)return [...rows.values()];
    }
  }
  const [projects,schedules,invoices,balances,gates,dependencies]=await Promise.all([
    read('projects'),read('schedules'),read('invoices'),read('balances'),read('gates'),read('work','dependency')
  ]);
  return {projects,schedules,invoices,balances,gates,dependencies};
}

function integer(n:unknown) {
  if(typeof n==='number'&&Number.isSafeInteger(n))return BigInt(n);
  if(typeof n==='string'&&/^-?\d+$/.test(n))return BigInt(n);
  return null;
}
function money(currency:string|undefined,n:unknown) {
  const value=typeof n==='bigint'?n:integer(n);
  if(value===null||!currency)return 'Unavailable';
  const v=value<0n?-value:value;
  return currency+' '+(value<0n?'-':'')+(v/100n).toLocaleString('en-IN')+'.'+String(v%100n).padStart(2,'0');
}
function total(rows:OperationRow[],key:string) {
  let amount=0n;
  for(const row of rows){
    const n=integer(row[key]);
    if(n===null)return null;
    amount+=n;
  }
  return amount;
}
function rate(value:unknown) {
  return typeof value==='number'?String(value/100)+'%':'Unavailable';
}

export function liveFinance(agencyId:string,resource:any):Raw {
  const key='agency:'+agencyId+':operations:ledger';
  const response=resource(key,()=>loadLedger(agencyId,operationalRepository(agencyId)));
  const refresh=html`<button class="btn" data-act="acct.refresh" data-prefix="${key}">Refresh ledger</button>`;
  if(response.status==='error')return html`<p role="alert">The ledger is unavailable. Check access and try again.</p>${refresh}`;
  if(!response.data)return html`<p role="status">Loading authorized ledger records…</p>`;
  const {projects,schedules,invoices,balances,gates,dependencies}:Awaited<ReturnType<typeof loadLedger>>=response.data;
  const names=new Map(projects.map(p=>[p.id,p.name]));
  const billed=new Map(invoices.map(i=>[i.schedule_id,i]));
  const receipts=new Map(balances.map(b=>[b.id,b]));
  const milestones=new Map(dependencies.map(d=>[d.id,d]));
  const currencies=[...new Set(balances.map(b=>b.currency))];
  return html`${card('Finance',html`
    <p>Read-only · Issued and historical invoices with verified payments only in totals. Drafts and schedules carry no receivable.</p>
    ${currencies.length?currencies.map(currency=>{
      const group=balances.filter(b=>b.currency===currency);
      return html`<div class="kpi-grid kpi-4">${[['Issued gross','gross_minor'],['Verified cash','received_minor'],
        ['Verified TDS','withheld_minor'],['Outstanding','outstanding_minor']].map(([label,column])=>
        kpi(label,money(currency,total(group,column))))}</div>`;
    }):'No visible published balances.'}`,{actions:refresh})}
    ${card('Billing schedules',schedules.length?html`<div class="table-wrap"><table class="data-table">
      <thead><tr><th>Project</th><th>Service date</th><th>Bill date</th><th>Phase</th><th>Taxable</th><th>GST / TDS</th><th>Ledger status</th></tr></thead>
      <tbody>${schedules.map(row=>{
        const invoice=billed.get(row.id);
        const pending=gates.filter(g=>g.schedule_id===row.id&&g.project_id===row.project_id)
          .map(g=>milestones.get(String(g.dependency_id))).filter(d=>d?.state!=='complete');
        const status=invoice?.state||(pending.length?'Blocked · '+pending.map(d=>d?.title||'Check dependency').join(', '):'Scheduled');
        return html`<tr><td>${names.get(row.project_id!)||'Unavailable'}</td><td>${row.service_on}</td><td>${row.bill_on}</td>
          <td>${row.phase}</td><td>${money(row.currency,row.base_minor)}</td><td>${rate(row.gst_bps)} / ${rate(row.tds_bps)}</td><td>${status}</td></tr>`;
      })}</tbody></table></div>`:'No visible schedules.')}
    ${card('Invoices',invoices.length?html`<div class="table-wrap"><table class="data-table">
      <thead><tr><th>Project</th><th>Invoice</th><th>State</th><th>Due</th><th>Gross</th><th>Expected TDS</th><th>Cash / TDS verified</th><th>Outstanding</th></tr></thead>
      <tbody>${invoices.map(row=>{
        const b=receipts.get(row.id);
        const settled=row.state==='historical'&&b&&b.currency===row.currency&&b.project_id===row.project_id;
        return html`<tr><td>${names.get(row.project_id!)||'Unavailable'}</td><td>${row.external_no||row.phase} · ${row.invoice_on}</td>
          <td>${row.state==='historical'?'Issued / historical':row.state}</td><td>${row.due_on}</td><td>${money(row.currency,row.gross_minor)}</td><td>${money(row.currency,row.expected_tds_minor)}</td>
          <td>${settled?money(row.currency,b.received_minor)+' / '+money(row.currency,b.withheld_minor):'—'}</td>
          <td>${settled?money(row.currency,b.outstanding_minor):'—'}</td></tr>`;
      })}</tbody></table></div>`:'No visible invoices.')}`;
}
