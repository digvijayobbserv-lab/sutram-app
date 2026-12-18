import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { badge, card, empty, kpi } from '../ui/components.ts';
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
  const sym=currency==='INR'?'₹':currency+' ';
  const frac=v%100n;
  return (value<0n?'-':'')+sym+(v/100n).toLocaleString('en-IN')+(frac?'.'+String(frac).padStart(2,'0'):'');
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
  const blockedIds=new Set(invoices.filter(i=>['draft','cancelled','void'].includes(String(i.state||'').toLowerCase())).map(i=>i.id));
  const publishedBalances=balances.filter(b=>!blockedIds.has(b.id));
  const receipts=new Map(publishedBalances.map(b=>[b.id,b]));
  const milestones=new Map(dependencies.map(d=>[d.id,d]));
  const currencies=[...new Set(publishedBalances.map(b=>b.currency))];
  return html`${card('Finance',html`
    <p class="muted small" style="margin-bottom:12px">Read-only · Issued and historical invoices with verified payments only in totals. Drafts and schedules carry no receivable.</p>
    ${currencies.length?currencies.map(currency=>{
      const group=publishedBalances.filter(b=>b.currency===currency);
      const out=total(group,'outstanding_minor');
      return html`<div class="kpi-strip">
        <div class="kpi-strip-item"><small>Total Invoiced</small><strong>${money(currency,total(group,'gross_minor'))}</strong><span>Issued &amp; historical</span></div>
        <div class="kpi-strip-item"><small>Verified Collections</small><strong style="color:var(--green)">${money(currency,total(group,'received_minor'))}</strong><span>Reconciled receipts</span></div>
        <div class="kpi-strip-item"><small>Verified TDS</small><strong>${money(currency,total(group,'withheld_minor'))}</strong><span>Withholding credits</span></div>
        <div class="kpi-strip-item"><small>Outstanding Receivables</small><strong style="color:${out&&out>0n?'var(--red)':'var(--green)'}">${money(currency,out)}</strong><span>Balance due</span></div>
      </div>`;
    }):empty('No visible published balances','Approved invoices and verified payments will appear here.')}`,{actions:refresh})}
    ${card('Billing schedules',schedules.length?html`<div class="table-wrap"><table class="data-table">
      <thead><tr><th>Project</th><th>Service date</th><th>Bill date</th><th>Phase</th><th style="text-align:right">Taxable</th><th>GST / TDS</th><th>Ledger status</th></tr></thead>
      <tbody>${schedules.map(row=>{
        const invoice=billed.get(row.id);
        const pending=gates.filter(g=>g.schedule_id===row.id&&g.project_id===row.project_id)
          .map(g=>milestones.get(String(g.dependency_id))).filter(d=>d?.state!=='complete');
        const status=invoice?.state||(pending.length?'Blocked · '+pending.map(d=>d?.title||'Check dependency').join(', '):'Scheduled');
        const tone=invoice?.state==='historical'||invoice?.state==='issued'?'green':pending.length?'red':invoice?.state==='draft'?'amber':'blue';
        return html`<tr><td class="strong">${names.get(row.project_id!)||'Unavailable'}</td><td>${row.service_on}</td><td>${row.bill_on}</td>
          <td>${row.phase}</td><td style="text-align:right">${money(row.currency,row.base_minor)}</td><td>${rate(row.gst_bps)} / ${rate(row.tds_bps)}</td><td>${badge(status,tone)}</td></tr>`;
      })}</tbody></table></div>`:empty('No visible schedules','Approve a client contract schedule to generate billing milestones.'))}
    ${card('Invoices',invoices.length?html`<div class="table-wrap"><table class="data-table">
      <thead><tr><th>Project</th><th>Invoice</th><th>State</th><th>Due</th><th style="text-align:right">Gross</th><th style="text-align:right">Expected TDS</th><th style="text-align:right">Cash / TDS verified</th><th style="text-align:right">Outstanding</th></tr></thead>
      <tbody>${invoices.map(row=>{
        const b=receipts.get(row.id);
        const settled=row.state==='historical'&&b&&b.currency===row.currency&&b.project_id===row.project_id;
        const stateLabel=row.state==='historical'?'Issued / historical':row.state;
        const tone=row.state==='historical'||row.state==='issued'?'green':row.state==='draft'?'amber':'gray';
        return html`<tr><td class="strong">${names.get(row.project_id!)||'Unavailable'}</td><td>${row.external_no||row.phase} · ${row.invoice_on}</td>
          <td>${badge(stateLabel,tone)}</td><td>${row.due_on}</td><td style="text-align:right">${money(row.currency,row.gross_minor)}</td><td style="text-align:right">${money(row.currency,row.expected_tds_minor)}</td>
          <td style="text-align:right">${settled?money(row.currency,b.received_minor)+' / '+money(row.currency,b.withheld_minor):'—'}</td>
          <td class="strong" style="text-align:right">${settled?money(row.currency,b.outstanding_minor):'—'}</td></tr>`;
      })}</tbody></table></div>`:empty('No visible invoices','Eligible drafts and issued invoices will appear here.'))}`;
}
