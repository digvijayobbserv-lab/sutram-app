import { html } from '../ui/html.ts';
import { allocate, choices, decide, distribute, free, initExecution, manages, nextCycle, waiting } from '../core/showExecution.ts';
import type { Member } from '../core/showExecution.ts';

const button=(verb:string,label:string,key='')=>html`<button class="btn btn-sm" type="button" data-d="${verb}" data-key="${key}">${label}</button>`;
function people(s:any,p:any){
  return html`<details><summary>Employee Master · ${p.team.length} project members</summary>
    <p>One capacity pool across all clients. Hours remaining cover work due in the next seven days, including backlog.</p>
    ${s.staff.map((u:Member)=>html`<details><summary>${u.name} · ${u.department} · ${u.designation} · ${free(s,u).toFixed(1)}h free ${p.team.includes(u.name)?' · on team':''}</summary>
      <form class="form-grid">
        <label>Skills<input name="skills" value="${u.skills.join(', ')}"></label>
        <label>Hours per day<input type="number" min="1" max="12" name="hours" value="${u.hours}"></label>
        <label>Days per week<input type="number" min="1" max="7" name="days" value="${u.days}"></label>
        <label><input type="checkbox" name="available" ${u.available?'checked':''}> Available</label>
        <label><input type="checkbox" name="team" ${p.team.includes(u.name)?'checked':''}> Project team</label>
        ${button('staff','Save member',u.name)}
      </form></details>`)}
    <form><label>Independent QC authority <select name="authority">${['COD','Manager'].map(r=>html`<option ${r===p.reviewer?'selected':''}>${r}</option>`)}</select></label>
      ${button('authority','Save authority')}</form>
  </details>`;
}

function item(s:any,p:any,t:any){
  const blocked=waiting(p,t);
  const work=['open','backlog','rework'].includes(t.state);
  const manager=manages(s.role);
  const client=s.role==='Client';
  const review=(s.role===p.reviewer&&t.state==='qc')||(client&&t.state==='client');
  return html`<div class="list-row"><div class="list-main">
    <strong>${t.title} ${t.qty?'× '+t.qty:''}</strong> · ${t.state} · ${t.due}
    ${!client?html`<p class="muted small">${t.role} · ${t.assignee||'Unassigned'} · ${t.minutes} min · ${t.frequency} · QC by ${p.reviewer}</p>
      ${blocked.length?html`<p>Waiting for ${blocked.map((k:string)=>p.tasks.find((x:any)=>x.key===k)?.title||k).join(', ')}</p>`:''}
      ${t.shortage?html`<strong>Insufficient capacity or skills</strong>`:''}
      ${t.feedback?html`<p>Rework · ${t.feedback}</p>`:''}`:''}
    ${t.proof?html`<p>Evidence · ${t.proof}</p>`:''}
    ${manager&&work?html`<details><summary>Assignment · ${t.reason||'Review options'}</summary>
      <form><select name="person">${choices(s,p,t).map(r=>html`<option value="${r.userId}">${r.userId} · ${r.match?'Role match':'Alternate'} · ${r.activeTasks} open</option>`)}</select>
        ${button('assign','Assign',t.key)}</form></details>`:''}
    ${s.role==='Employee'&&work&&!blocked.length?html`<form><p>${t.subtasks?.join(' · ')}</p>
      <label>${t.evidence}<input name="note" value="Synthetic work sample for ${t.title}" maxlength="600"></label>
      ${button('submit','Submit evidence',t.key)}</form>`:''}
    ${review?html`<form><label>Review note<input name="note" placeholder="Reason required for rework"></label>
      ${client?button('accept','Approve delivery',t.key):button('verify','Pass QC',t.key)}
      ${button('reject','Request rework',t.key)}</form>`:''}
    ${manager&&t.log.length?html`<details><summary>History</summary>${t.log.map((v:any)=>html`<p>${v.date} · ${v.by} · ${v.action} ${v.note}</p>`)}</details>`:''}
  </div></div>`;
}

export function execution(s:any,p:any){
  initExecution(s,p);
  const manager=manages(s.role),employee=s.role==='Employee',client=s.role==='Client';
  if(!manager&&!employee&&!client)return html``;
  const roster=p.team.filter((name:string)=>p.tasks.some((t:any)=>t.assignee===name));
  if(employee&&!roster.includes(s.employee))s.employee=roster[0];
  const tasks=p.tasks.filter((t:any)=>manager||(employee&&s.employee&&t.assignee===s.employee)||
    (client&&['client','approved'].includes(t.state)&&t.proof));
  const pending=tasks.filter((t:any)=>t.state!=='approved');
  const completed=tasks.filter((t:any)=>t.state==='approved');
  return html`<section class="card"><div class="card-head"><h3 class="card-title">${manager?'Project team and execution':employee?'My Tasks':'Review requests'}</h3></div><div class="card-body">
    ${manager?html`${people(s,p)}
      <p>Rules-based allocation · ${pending.filter((t:any)=>!t.assignee).length} unassigned</p>
      ${button('allocate','Approve automatic allocation')} ${button('repeat','Schedule elapsed recurrences')}`:''}
    ${employee?html`<p>Presentation employee · ${s.employee||'No assignments yet'}</p>
      ${roster.map((name:string)=>button('worker',name,name))}`:''}
    <div class="list">${pending.length?pending.map((t:any)=>item(s,p,t)):html`<p>No pending work.</p>`}</div>
    ${completed.length?html`<details><summary>Verified work · ${completed.length}</summary>
      ${completed.map((t:any)=>item(s,p,t))}</details>`:''}
  </div></section>`;
}

export async function execute(s:any,p:any,btn:HTMLButtonElement){
  initExecution(s,p);
  const {d,key}=btn.dataset;
  const form=btn.closest('form');
  const data=form?new FormData(form):new FormData();
  const value=(field:string)=>String(data.get(field)||'').trim();
  if(d==='worker'&&s.role==='Employee'&&p.team.includes(key)){s.employee=key;return;}
  if(d==='allocate')return distribute(s,p);
  if(d==='repeat')return nextCycle(s,p);
  if(d==='authority'&&manages(s.role)&&['COD','Manager'].includes(value('authority'))){p.reviewer=value('authority');return;}
  if(d==='staff'&&manages(s.role)){
    const person=s.staff.find((u:Member)=>u.name===key);
    const hours=Number(value('hours')),days=Number(value('days'));
    const skills=value('skills').split(',').map(s=>s.trim()).filter(Boolean);
    if(!person||!skills.length||!Number.isInteger(hours)||hours<1||hours>12||!Number.isInteger(days)||days<1||days>7)
      throw Error('Check skills and working hours.');
    if(!data.has('team')&&p.tasks.some((t:any)=>t.assignee===key&&t.state!=='approved'))throw Error('Reassign active work before removing this member.');
    Object.assign(person,{hours,days,skills,available:data.has('available')});
    p.team=p.team.filter((name:string)=>name!==key);
    if(data.has('team'))p.team.push(key);
    return;
  }
  const job=p.tasks.find((t:any)=>t.key===key);
  if(!job)throw Error('Task unavailable.');
  if(d==='assign')return allocate(s,p,job,value('person'));
  decide(s,p,job,d!,value('note'));
}
