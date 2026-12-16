import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
const badge=(label:string,tone='gray')=>html`<span class="badge badge-${tone}">${label}</span>`;
const kpi=(label:string,value:string|number,tone='navy')=>html`<div class="kpi kpi-${tone}"><div class="kpi-label">${label}</div><div class="kpi-value">${value}</div></div>`;
const card=(title:string,body:Raw|string)=>html`<section class="card"><div class="card-head"><h3>${title}</h3></div><div class="card-body">${body}</div></section>`;
const empty=(title:string,sub='')=>html`<div class="empty"><strong>${title}</strong>${sub?html`<p class="muted small">${sub}</p>`:''}</div>`;
import { AppError } from '../data/store.ts';
import { operationalRepository } from '../data/operations.ts';
import { accountApi } from '../data/authClient.ts';
import type { OperationRow } from '../core/operations.ts';
import type { AccountMe } from './account.ts';

type Repo=ReturnType<typeof operationalRepository>;
type Staff={name:string;user_id:string|null;designation:string};
export function taskAccess(me:AccountMe,a:string){
  return me.pilot&&(!me.rights||me.rights[a]?.modules.includes('projects'))&&me.profile?.active?me.agencies.find(x=>x.agencyId===a&&x.status==='active'&&x.agencyStatus==='Active'):undefined;
}

export async function taskRows(me:AccountMe,a:string,employees:()=>Promise<Staff[]>,repo:Repo=operationalRepository(a)){
  const agency=taskAccess(me,a);
  if(!agency)throw new AppError('Staging membership required.');
  const admin=agency.role==='super_admin';
  const review=admin||agency.role==='qa_exec'||agency.role==='cod';
  async function rows(collection:'projects'|'work'|'team',kind?:string){
    const all:OperationRow[]=[];
    for(let offset=0;;offset+=100){
      const page=await repo.list(collection,{offset,kind,mine:collection==='work'&&!review});
      all.push(...page.filter(row=>row.agency_id===a&&(!kind||row.kind===kind)));
      if(page.length<100)return all;
    }
  }
  const [projects,tasks,evidence,decisions,team,staff]=await Promise.all([
    rows('projects'),rows('work','task'),rows('work','evidence'),rows('work','qa'),
    admin?rows('team'):[],admin?employees():[]
  ]);
  const mine=tasks.filter(t=>t.assignee===me.user.id);
  const pending=review?evidence.filter(e=>e.created_by!==me.user.id&&e.file_id&&
    !decisions.some(d=>d.parent_id===e.id)&&tasks.some(t=>t.id===e.parent_id&&t.project_id===e.project_id&&t.state==='complete')):[];
  const assignable=admin&&me.taskAssignment===true?tasks.filter(t=>['open','rework'].includes(t.state||'')&&
    projects.some(p=>p.id===t.project_id&&p.status==='active')):[];
  return {a,admin,review,projects,mine,pending,evidence,decisions,team,assignable,staff:staff.filter(u=>u.user_id)};
}
type Rows=Awaited<ReturnType<typeof taskRows>>;

export function taskPanel(data:Rows){
  const {a,admin,review,projects,mine,pending,evidence,decisions,team,staff}=data;
  const project=(t:OperationRow)=>projects.find(p=>p.id===t.project_id)?.name||'Assigned project';
  const openCnt=mine.filter(t=>t.state==='open').length;
  const qaCnt=mine.filter(t=>t.state==='complete').length;
  const reworkCnt=mine.filter(t=>t.state==='rework').length;
  const approvedCnt=mine.filter(t=>t.state==='approved').length;
  const statusBadge=(s?:string)=>s==='approved'?badge('Approved','green'):s==='complete'?badge('Awaiting QC','sky'):s==='rework'?badge('Rework','red'):badge(s||'open','amber');
  return html`
    <div class="kpi-grid kpi-5" style="margin-bottom:16px">
      ${kpi('My Tasks',mine.length,'navy')}
      ${kpi('In Progress',openCnt,'blue')}
      ${kpi('Awaiting QC',qaCnt,'sky')}
      ${kpi('Rework Required',reworkCnt,reworkCnt?'red':'green')}
      ${kpi('Approved',approvedCnt,'green')}
    </div>
    ${admin?html`<details class="card" style="margin-bottom:16px"><summary class="card-head">Project teams and new assignments</summary>
      <div class="card-body">
      ${!staff.length?empty('No linked employees','Invite employees in Employee Master so they can be assigned to projects.'):''}
      ${projects.filter(p=>p.status==='active').map(p=>{
        const members=team.filter(t=>t.project_id===p.id&&t.active);
        const available=data.assignable.filter(t=>t.project_id===p.id);
        return html`<div style="margin-bottom:16px;padding-bottom:14px;border-bottom:1px solid var(--border,#e5e7eb)">
          <h4 style="margin:0 0 10px">${p.name} ${badge(`${members.length} assigned`,'blue')}</h4>
          ${available.length?html`<details style="margin-bottom:10px"><summary>Assign or reassign existing tasks · ${available.length}</summary>
            <div style="margin-top:8px">${available.map(t=>html`<form class="workspace-form" data-submit="acct.live" data-agency="${a}" data-id="${t.id}" data-command="reassign" style="margin-bottom:8px;padding:8px;background:#f8fafc;border-radius:8px">
              <span class="strong small">${t.title}</span> <span class="muted small">· ${t.due_on||'No deadline'} · ${t.assignee?(staff.find(u=>u.user_id===t.assignee)?.name||'Assigned'):'Unassigned'}</span>
              <label>New assignee<select name="member" required><option value="">Choose project member</option>
                ${members.filter(m=>m.user_id!==t.assignee).map(m=>html`<option value="${m.user_id}">${staff.find(u=>u.user_id===m.user_id)?.name||'Assigned user'} · ${m.assignment}</option>`)}
              </select></label>
              <button class="btn btn-sm" type="submit">Save assignment</button>
            </form>`)}</div>
          </details>`:''}
          <div class="grid-2">
          ${staff.length?html`<form data-submit="acct.live" data-agency="${a}" data-project="${p.id}" data-command="assign">
            <label>Employee<select name="member" required>${staff.map(u=>html`<option value="${u.user_id}">${u.name} · ${u.designation}</option>`)}</select></label>
            <label>Project duty<input required name="duty" maxlength="100"></label>
            <button type="submit" class="btn btn-sm">Assign to team</button>
          </form>`:''}
          ${members.length?html`<form data-submit="acct.live" data-agency="${a}" data-project="${p.id}" data-command="task">
            <label>Team member<select name="member">${members.map(t=>html`<option value="${t.user_id}">${staff.find(u=>u.user_id===t.user_id)?.name||'Assigned user'} · ${t.assignment}</option>`)}</select></label>
            <label>New task<input name="title" maxlength="300" required></label>
            <label>Due<input type="date" name="due" required></label>
            <button type="submit" class="btn btn-sm btn-primary">Create assigned task</button>
          </form>`:''}
          </div></div>`;
      })}</div></details>`:''}
    ${card('Assigned Tasks',mine.length?html`<div class="table-wrap"><table class="data-table">
      <thead><tr><th>Task</th><th>Project</th><th>Due Date</th><th>Status</th><th>QC Feedback</th><th>Action</th></tr></thead>
      <tbody>${mine.map(t=>{
        const last=evidence.find(e=>e.parent_id===t.id);
        const feedback=last&&decisions.find(d=>d.parent_id===last.id);
        return html`<tr><td class="strong">${t.title}</td><td>${project(t)}</td><td>${t.due_on||'No deadline'}</td>
          <td>${statusBadge(t.state)}</td>
          <td class="small">${feedback?html`QC · ${feedback.title}`:'—'}</td>
          <td>${['open','rework'].includes(t.state||'')?html`<form data-submit="acct.live" data-agency="${a}" data-id="${t.id}" data-command="submit">
            <label>Evidence summary<input name="title" required maxlength="300"></label>
            <label>Private evidence · synthetic only<input type="file" name="file" accept="application/pdf,image/png,image/jpeg" required></label>
            <button class="btn btn-sm btn-primary" type="submit">Submit evidence</button></form>`:'—'}</td></tr>`;
      })}</tbody></table></div>`:empty('No tasks assigned to you','Tasks assigned to your account will appear here.'))}
    ${review?card('Independent QC',pending.length?html`<div class="table-wrap"><table class="data-table">
      <thead><tr><th>Project</th><th>Submission</th><th>Evidence</th><th>Decision</th></tr></thead>
      <tbody>${pending.map(e=>html`<tr><td class="strong">${project(e)}</td><td>${e.title}</td>
        <td><button class="btn btn-sm" type="button" data-act="acct.evidence">Download private evidence</button></td>
        <td><form data-submit="acct.live" data-agency="${a}" data-id="${e.id}" data-command="review" class="page-actions">
          <label>Decision<select name="decision" required><option value="">Choose</option><option value="approved">Approve</option><option value="rework">Return for rework</option></select></label>
          <label>Review note<input name="title" required maxlength="300"></label>
          <button class="btn btn-sm btn-primary" type="submit">Save decision</button>
        </form></td></tr>`)}</tbody></table></div>`:empty('No submissions awaiting your decision','Completed tasks with uploaded evidence will appear here for QA review.')):''}`;
}

export async function taskAction(rows:Rows,action:string,key:string,values:FormData,repo:Repo=operationalRepository(rows.a),send=accountApi){
  const get=(k:string)=>String(values.get(k)||'').trim();
  const member=get('member'),title=get('title');
  if(rows.admin&&action==='reassign'){
    const task=rows.assignable.find(t=>t.id===key);
    if(!task?.project_id||task.assignee===member||
      !rows.team.some(t=>t.project_id===task.project_id&&t.user_id===member&&t.active))
      throw new AppError('Choose another active project member.');
    await send('/task-assignment',{method:'POST',body:{a:rows.a,p:task.project_id,task:key,member,previous:task.assignee??null}});
    return;
  }
  if(rows.admin&&rows.projects.some(p=>p.id===key&&p.status==='active')){
    if(action==='assign'&&get('duty')&&rows.staff.some(u=>u.user_id===member)){
      await repo.write('assign',{user_id:member,assignment:get('duty'),active:true},key);
      return;
    }
    if(action==='task'&&title&&get('due')&&rows.team.some(t=>t.project_id===key&&t.user_id===member&&t.active)){
      await repo.write('work',{kind:'task',title,due_on:get('due'),assignee:member},key);
      return;
    }
  }
  const task=rows.mine.find(t=>t.id===key);
  const file=values.get('file');
  if(action==='submit'&&task?.project_id&&['open','rework'].includes(task.state||'')&&title&&file instanceof Blob){
    const file_id=await repo.upload(task.project_id,'evidence',file);
    await repo.write('work',{kind:'evidence',parent_id:task.id,title,file_id},task.project_id);
    return;
  }
  const pending=rows.pending.find(e=>e.id===key);
  if(rows.review&&pending?.project_id){
    if(action==='download')return repo.download(pending.project_id,'evidence',String(pending.file_id));
    if(action==='review'&&title&&['approved','rework'].includes(get('decision'))){
      await repo.write('work',{kind:'qa',parent_id:pending.id,title,decision:get('decision')},pending.project_id);
      return;
    }
  }
  throw new AppError('Check the required details or refresh the task list.');
}
