import {html} from '../ui/html.ts';
import {card} from '../ui/components.ts';
import {comparisons,performance} from '../core/presentation.ts';
import {bandwidth,waiting,manages} from '../core/showExecution.ts';

export function report(s:any,p:any){
  const stats=comparisons(s,p);
  const client=s.role==='Client';
  const blocked=p.tasks.filter((t:any)=>t.state!=='approved'&&waiting(p,t).length);
  return card(p.name+' · '+(client?'Published report':stats[0].health),html`
    <p>Targets accrue by calendar day. Only reviewed quantities count toward delivery. A dash means no measurement.</p>
    <div class="table-wrap"><table class="data-table"><thead><tr><th>Period</th><th>Verified / target</th><th>Measured KPI</th></tr></thead>
    <tbody>${stats.map(r=>html`<tr><td>${r.label}<small class="block">${r.start} – ${r.end}</small></td>
      <td>${r.rows.map((v:any)=>html`<div>${v.item} · ${v.actual??'—'} / ${v.expected}</div>`)}</td>
      <td>${r.entries.some(e=>e.metric)?r.entries.filter(e=>e.metric).map(e=>html`<div>${e.metric} · ${e.value} (${e.item})</div>`):'—'}</td></tr>`)}</tbody></table></div>
    <details><summary>Published evidence</summary>${stats[0].entries.map(e=>html`<p>${e.date} · ${e.item} × ${e.qty} · ${e.url||'Approved submission in execution log'}</p>`)}</details>
    ${client?'':html`<p>${stats[0].late.length} overdue in period · ${blocked.length} waiting on agency tasks · ${p.tasks.filter(t=>t.state==='client').length} awaiting client · ${p.tasks.filter(t=>t.state==='rework').length} rework</p>
      <details><summary>Backlog and blockers</summary>${stats[0].late.map(t=>html`<p>${t.title} · ${t.due} · ${t.assignee||'Unassigned'} · ${t.state} ${waiting(p,t).join(', ')}</p>`)}</details>
      <p>Available across projects · ${bandwidth(s)}</p>
      <button class="btn" data-show="advice">Suggest recovery</button>
      ${p.advice?html`<p>${p.advice.method} · ${p.advice.tip} ${p.advice.person||''}</p>`:''}`}`);
}
