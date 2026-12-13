import { html } from '../ui/html.ts';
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
  return html`
    ${admin?html`<details class="card"><summary class="card-head">Project teams and new assignments</summary>
      <div class="card-body">
      ${!staff.length?'No linked employees in Employee Master.':''}
      ${projects.filter(p=>p.status==='active').map(p=>{
        const members=team.filter(t=>t.project_id===p.id&&t.active);
        const available=data.assignable.filter(t=>t.project_id===p.id);
        return html`<h4>${p.name}</h4>
          ${available.length?html`<details><summary>Assign or reassign existing tasks · ${available.length}</summary>
            ${available.map(t=>html`<form data-submit="acct.live" data-agency="${a}" data-id="${t.id}" data-command="reassign">
              <p>${t.title} · ${t.due_on||'No deadline'} · ${t.assignee?(staff.find(u=>u.user_id===t.assignee)?.name||'Assigned'):'Unassigned'}</p>
              <label>New assignee<select name="member" required><option value="">Choose project member</option>
                ${members.filter(m=>m.user_id!==t.assignee).map(m=>html`<option value="${m.user_id}">${staff.find(u=>u.user_id===m.user_id)?.name||'Assigned user'} · ${m.assignment}</option>`)}
              </select></label>
              <button class="btn" type="submit">Save assignment</button>
            </form>`)}
          </details>`:''}
          ${staff.length?html`<form data-submit="acct.live" data-agency="${a}" data-project="${p.id}" data-command="assign">
            <label>Employee<select name="member" required>${staff.map(u=>html`<option value="${u.user_id}">${u.name} · ${u.designation}</option>`)}</select></label>
            <label>Project duty<input required name="duty" maxlength="100"></label>
            <button type="submit" class="btn">Assign to team</button>
          </form>`:''}
          ${members.length?html`<form data-submit="acct.live" data-agency="${a}" data-project="${p.id}" data-command="task">
            <label>Team member<select name="member">${members.map(t=>html`<option value="${t.user_id}">${staff.find(u=>u.user_id===t.user_id)?.name||'Assigned user'} · ${t.assignment}</option>`)}</select></label>
            <label>New task<input name="title" maxlength="300" required></label>
            <label>Due<input type="date" name="due" required></label>
            <button type="submit" class="btn">Create assigned task</button>
          </form>`:''}`;
      })}</div></details>`:''}
    <section class="card"><div class="card-body">
      ${mine.length?mine.map(t=>{
        const last=evidence.find(e=>e.parent_id===t.id);
        const feedback=last&&decisions.find(d=>d.parent_id===last.id);
        return html`<h4>${t.title} · ${project(t)}</h4>
          <p>${t.due_on||'No deadline'} · ${t.state==='complete'?'Awaiting QC':t.state}</p>
          ${feedback?html`<p>QC · ${feedback.title}</p>`:''}
          ${['open','rework'].includes(t.state||'')?html`<form data-submit="acct.live" data-agency="${a}" data-id="${t.id}" data-command="submit">
            <label>Evidence summary<input name="title" required maxlength="300"></label>
            <label>Private evidence · synthetic only<input type="file" name="file" accept="application/pdf,image/png,image/jpeg" required></label>
            <button class="btn" type="submit">Submit evidence</button></form>`:''}`;
      }):'No tasks assigned to you.'}
    </div></section>
    ${review?html`<section class="card"><div class="card-body"><h3>Independent QC</h3>
      ${pending.length?pending.map(e=>html`<h4>${project(e)} · ${e.title}</h4>
        <form data-submit="acct.live" data-agency="${a}" data-id="${e.id}" data-command="review">
          <button class="btn" type="button" data-act="acct.evidence">Download private evidence</button>
          <label>Decision<select name="decision" required><option value="">Choose</option><option value="approved">Approve</option><option value="rework">Return for rework</option></select></label>
          <label>Review note<input name="title" required maxlength="300"></label>
          <button class="btn" type="submit">Save decision</button>
        </form>`):'No submissions awaiting your decision.'}
    </div></section>`:''}`;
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
