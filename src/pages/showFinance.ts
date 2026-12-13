import { html } from '../ui/html.ts';
import { card, kpi } from '../ui/components.ts';
import { addDays, sum } from '../core/util.ts';
import { canRead, retainer, balance, invoicePdf, receiptPdf, settleBill, minor, money } from '../core/showFinance.ts';
import type { Bill,Credit } from '../core/showFinance.ts';
export { financeAnswer } from '../core/showFinance.ts';

function button(b:Bill,verb:string,label:string,c?:Credit){
  return html`<button class="btn btn-sm" type="button" data-e="${verb}" data-bill="${b.id}" data-ref="${c?.ref}">${label}</button>`;
}
function details(s:any,b:Bill) {
  const open=balance(b);
  const credit=b.credits.find(c=>!c.submitted);
  const state=b.issued?!open.outstanding?'Reconciled':b.due!<s.today?'Overdue':'Outstanding':
    b.draft?'Eligible draft':b.dependency&&!b.gate?'Blocked':'Scheduled';
  return html`<tr><td><strong>${b.number||b.phase}</strong><span class="block muted">${b.cycle.slice(0,7)} · ${b.phase}</span>
    ${b.dependency?html`<p>${b.dependency} · ${b.gate||'Pending'}</p>`:''}</td>
    <td>${state}<span class="block muted">Bill ${b.billOn}</span>${b.due?html`Due ${b.due}`:''}</td>
    <td>${money(b.base)}<span class="block muted">GST ${b.gstBps/100}% · ${money(b.gst)}</span>
    Gross ${money(b.gross)}</td><td>${money(b.net)}<span class="block muted">TDS ${b.tdsBps/100}% · ${money(b.tds)}</span></td>
    <td>${b.issued?html`<strong>${money(open.outstanding)}</strong>
    <span class="block muted">Cash ${money(open.cash)} · TDS ${money(open.withheld)}</span>`:'Unbilled'}</td>
    <td>${b.number?button(b,'pdf','Invoice PDF'):s.role==='Finance'&&b.draft?button(b,'approve','Approve demo invoice'):
      b.dependency&&!b.gate&&s.role==='Owner'?button(b,'release','Confirm billing gate'):''}</td></tr>
    ${b.issued?html`<tr><td colspan="6">
    ${b.credits.filter(c=>c.submitted).map(c=>html`<p>${c.ref} · ${c.date} · Cash ${money(c.cash)} · TDS ${money(c.tds)}
      · ${c.verified?'Matched '+c.verified:'Awaiting independent Finance check'}
      ${!c.verified&&s.role==='Finance'?html`${button(b,'sample','Review receipt',c)} ${button(b,'verify','Match simulated bank credit',c)}`:''}</p>`)}
    ${s.role==='Client'&&credit?html`<details><summary>Submit payment evidence · ${money(credit.cash)} cash</summary>
      <form><p>Only the generated synthetic receipt is accepted. No money moves.</p>
      ${button(b,'sample','Download sample receipt',credit)}
      <div class="form-grid">
      <label>UTR<input name="utr" value="${credit.ref}"></label><label>Date<input type="date" name="date" value="${credit.date}"></label>
      <label>Cash (INR)<input name="cash" value="${(credit.cash/100).toFixed(2)}"></label>
      <label>TDS (INR)<input name="tds" value="${(credit.tds/100).toFixed(2)}"></label>
      <label>Upload synthetic receipt<input name="receipt" type="file" accept="application/pdf"></label></div>
      ${button(b,'submit','Submit payment evidence',credit)}</form></details>`:''}
    </td></tr>`:''}`;
}
export function finance(s:any,p:any){
  if(!canRead(s,p))return html``;
  const client=s.role==='Client';
  const rows:Bill[]=(p.bills||[]).filter((b:Bill)=>client?b.issued||b.dependency&&!b.gate:
    (!s.from||s.from<=b.billOn)&&(!s.to||b.billOn<=s.to)).sort((a:Bill,b:Bill)=>b.billOn.localeCompare(a.billOn));
  const total=(f:(b:Bill)=>number)=>money(sum(rows,f));
  return card(client?'Client invoices':'Finance · '+p.name,html`
    <p>Simulated ledger · ${client?'Published statements and open billing dependencies':'Billing dates '+(s.from||'start')+' to '+(s.to||'latest')+' · balances as of '+s.today}. External notifications disabled.</p>
    <div class="kpi-grid kpi-4">
      ${client?'':html`${kpi('Monthly retainer now',money(retainer(p,s.today)),{sub:p.end<s.today?'Expired':p.end<=addDays(s.today,30)?'Renewal due '+p.end:'Term ends '+p.end})}
      ${kpi('Expected taxable',total(b=>b.base))}
      ${kpi('Eligible unbilled',total(b=>b.draft&&!b.issued?b.base:0))}
      ${kpi('Blocked taxable',total(b=>b.dependency&&!b.gate?b.base:0))}`}
      ${kpi('Published gross',total(b=>b.issued?b.gross:0))}
      ${kpi('Collected',total(b=>balance(b).cash),{sub:'Verified TDS '+total(b=>balance(b).withheld)})}
      ${kpi('Outstanding',total(b=>balance(b).outstanding))}
      ${kpi('Overdue',total(b=>b.due&&b.due<s.today?balance(b).outstanding:0))}
    </div>
    ${rows.length?html`<div class="table-wrap"><table class="data-table"><thead><tr>
    <th>Cycle</th><th>Status</th><th>Taxable</th><th>Net payable</th><th>Outstanding</th><th>Action</th>
    </tr></thead><tbody>${rows.map(b=>details(s,b))}</tbody></table></div>`:'No statements in this period.'}
    ${client?'':html`<details><summary>Ledger history and notification queue</summary>${(p.events||[]).map((e:string)=>html`<p>${e}</p>`)}</details>`}`);
}

export async function settle(s:any,p:any,btn:HTMLButtonElement){
  if(!canRead(s,p))throw Error('Access denied.');
  const b:Bill=p.bills.find((x:Bill)=>x.id===btn.dataset.bill);
  if(!b)throw Error('Statement unavailable.');
  const action=btn.dataset.e!, c=b.credits.find(v=>v.ref===btn.dataset.ref);
  if(action==='pdf'||action==='sample'){
    if(action==='sample'&&(!c||(s.role!=='Client'&&!c.submitted)))throw Error('Receipt unavailable.');
    const source=action==='pdf'?invoicePdf(p,b):receiptPdf(c!);
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([source],{type:'application/pdf'}));
    link.download=(action==='pdf'?b.number:c!.ref)+'.pdf';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
    return;
  }
  if(action==='submit'){
    const v=new FormData(btn.closest('form')!);
    const receipt=v.get('receipt');
    if(!(receipt instanceof File)||!receipt.size||receipt.size>8192)throw Error('Upload the sample receipt for this payment.');
    return settleBill(s,p,b,action,c,{ref:String(v.get('utr')),cash:minor(String(v.get('cash'))),tds:minor(String(v.get('tds'))),
      date:String(v.get('date')),file:await receipt.text()});
  }
  return settleBill(s,p,b,action,c);
}
