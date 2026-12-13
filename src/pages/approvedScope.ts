import {html} from '../ui/html.ts';
import {operationalRepository} from '../data/operations.ts';
import type {OperationRow} from '../core/operations.ts';

export function evidenceForExpansion(d:any,rows:OperationRow[],today:string){
  if(!d.verified||!d.finding?.trim()||!/^https:\/\/[^\s]+$/.test(d.source)||!d.observed||
    !d.terms?.validityConfirmed||d.terms.start>today||d.terms.end<today)return [];
  const approved=new Set(rows.filter(r=>r.kind==='qa'&&r.state==='approved').map(r=>r.parent_id));
  const reviewed=new Set(rows.filter(r=>r.kind==='evidence'&&r.file_id&&approved.has(r.id)).map(r=>r.parent_id));
  return d.services.flatMap((v:any)=>v.items.filter((i:any)=>rows.some(r=>{
    const detail=r.details as any;
    return r.kind==='task'&&r.state==='approved'&&reviewed.has(r.id)&&detail?.service===v.service&&
      detail.deliverable===i.name&&detail.qty===i.qty&&String(r.due_on)>=d.terms.start&&String(r.due_on)<=d.terms.end;
  })).map((i:any)=>({service:v.service,item:i.name,qty:i.qty})));
}
export function approvedScope(a:string,p:string,r:any,resource:any){
  const d=r.draft,t=d.terms;
  const result=resource('agency:'+a+':operations:review:'+p+':'+r.revision,async()=>{
    const repo=operationalRepository(a);
    const rows:OperationRow[]=[];
    for(let offset=0;;offset+=100){
      const page=await repo.list('work',{project:p,offset});
      rows.push(...page.filter(x=>x.project_id===p&&x.agency_id===a&&(x.kind!=='task'||Date.parse(String(x.created_at))===Date.parse(r.approved_at))));
      if(page.length<100)return rows;
    }
  });
  const candidates=result.data?evidenceForExpansion(d,result.data,new Date().toISOString().slice(0,10)):[];
  return html`<h3>${t.legal}</h3><p>${t.start} to ${t.end} · Approved ${r.approved_at.slice(0,10)}</p>
    ${d.services.map(v=>html`<h4>${v.service} · ${v.package}</h4>
      <p>${v.items.map(i=>i.qty+' '+i.name).join(', ')} per month</p><p>KPI · ${v.kpi}</p>`)}
    <h4>Billing</h4><p>${t.model==='defer'?'Deferred':t.model+' · GST '+Number(t.gst)/100+'% · TDS '+Number(t.tds)/100+'%'}</p>
    <h4>Growth review</h4>
    ${result.error?'Delivery evidence unavailable.':!result.data?'Checking reviewed evidence...':!candidates.length?
      'No supported scope review yet. Confirm current terms, dated research and QA evidence.':
      html`<p>${d.finding} · ${d.source} · ${d.observed}</p>
      ${candidates.map(c=>html`<p>Review whether to expand ${c.service} beyond ${c.qty} ${c.item}. Verify performance, demand and team capacity before quoting.</p>`)}`}
    <details><summary>Approved workflow · ${d.tasks.length} tasks</summary>
      ${d.tasks.map(job=>html`<p>${job.due} · ${job.title} · ${job.role}</p>`)}</details>
    <button class="btn" data-act="pilot.contract" data-agency="${a}" data-project="${p}" data-file="${d.file}">Download signed agreement</button>`;
}
