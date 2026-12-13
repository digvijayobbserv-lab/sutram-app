import { recommendAssignees } from './allocation.ts';
import { EXEC_ROLE_FOR_TEAM } from './permissions.ts';
import { addDays, addMonths, monthDay } from './util.ts';

export type Member = {
  name:string; department:string; designation:string; skills:string[];
  hours:number; days:number; available:boolean;
};

function staff():Member[] {
  return ['Reddit','SEO'].flatMap((department,i)=>['Strategist','Editor','QA','Delivery lead'].map((designation,j)=>({
    name:['Rae','Kai','Uma','Sam','Eli','Dev','Lee','Jia'][4*i+j],department,designation,
    skills:department==='SEO'?['SEO','GEO','AEO']:['Reddit Marketing'],hours:8,days:5,available:true
  })));
}

export const manages=(role:string)=>['Owner','COD','Manager'].includes(role);
export function initExecution(s:any,p:any){
  s.staff??=staff();
  p.team??=s.staff.filter((u:Member)=>p.services.some((v:any)=>u.skills.includes(v.service))).map((u:Member)=>u.name);
  p.reviewer??='COD';
  for(const job of p.tasks){
    job.state??='open';
    job.after??=[];
    job.log??=[];
  }
}

export function waiting(p:any,t:any){
  return t.after.filter((key:string)=>!p.tasks.some((prior:any)=>prior.key===key&&prior.state==='approved'));
}

function assignments(s:any,name:string,ignore?:any){
  return s.projects.flatMap((p:any)=>p.tasks.filter((t:any)=>t!==ignore&&t.assignee===name&&t.state!=='approved'));
}

function capacity(u:Member,start:string,end:string){
  if(!u.available||start>end)return 0;
  const n=1+Math.floor((Date.parse(end)-Date.parse(start))/86400000);
  return (Math.floor(n/7)*u.days+Math.min(n%7,u.days))*60*u.hours;
}

export function free(s:any,u:Member){
  const end=addDays(s.today,6);
  const reserved=assignments(s,u.name).filter((t:any)=>t.due<=end).reduce((sum:number,t:any)=>sum+t.minutes,0);
  return (capacity(u,s.today,end)-reserved)/60;
}

export function bandwidth(s:any){
  return (s.staff||[]).map((u:Member)=>u.name+' '+free(s,u).toFixed(1)+'h').join(', ')||'No team yet';
}

// Ensure each cumulative deadline can still be met when a proposal joins the queue.
// Past deadlines roll forward to today for recovery planning and remain overdue.
function fits(s:any,u:Member,job:any){
  const work=[...assignments(s,u.name,job),job].sort((a,b)=>a.due.localeCompare(b.due));
  let minutes=0;
  for(const t of work){
    minutes+=t.minutes;
    if(minutes>capacity(u,s.today,t.due<s.today?s.today:t.due))return false;
  }
  return true;
}

export function choices(s:any,p:any,t:any){
  const department=t.service==='Reddit Marketing'?'Reddit':'SEO';
  const requirements=String(t.skills||t.service).split(',').map(v=>v.trim().toLowerCase()).filter(Boolean);
  const staff=s.staff.filter((u:Member)=>p.team.includes(u.name)&&u.available&&u.department===department&&
    requirements.every(k=>u.skills.some(v=>v.toLowerCase()===k))&&fits(s,u,t));
  const db={
    projects:[{id:p.id,agencyId:'show',industry:'',services:p.services.map((v:any)=>v.service),team:{memberIds:p.team},demo:true}],
    users:staff.map((u:Member)=>({...u,id:u.name,agencyId:'show',active:true,role:EXEC_ROLE_FOR_TEAM[department],
      weeklyCapacityHours:u.hours*u.days})),
    tasks:s.projects.flatMap((v:any)=>v.tasks.filter((job:any)=>job!==t&&job.assignee).map((job:any)=>({
      projectId:v.id,assigneeId:job.assignee,status:job.state==='approved'?'QA Approved':'Assigned',quantity:job.qty||1,
      dueDate:job.due,estimatedHours:job.minutes/60,approvedAt:job.verifiedOn,reworkCount:job.reworks
    })))
  };
  return recommendAssignees(db as any,department,p.id,t.due,t.title,staff.length).map(r=>{
    const match=staff.find((u:Member)=>u.name===r.userId).designation===t.role;
    return {...r,score:r.score+(match?35:0),match};
  }).sort((x,y)=>y.score-x.score);
}

function record(s:any,t:any,action:string,note=''){
  t.log.push({date:s.today,by:s.role==='Employee'?s.employee:s.role,action,note});
}

export function allocate(s:any,p:any,t:any,person?:string){
  if(!manages(s.role)||!p.tasks.includes(t)||!['open','backlog','rework'].includes(t.state))throw Error('Assignment unavailable.');
  const options=choices(s,p,t);
  const candidate=person?options.find(r=>r.userId===person):options[0];
  if(!candidate){
    if(person)throw Error('Check team, skills and available hours before reassigning.');
    t.shortage=true;
    return;
  }
  t.shortage=false;
  t.assignee=candidate.userId;
  t.reason=(person?'Manual selection':candidate.match?'Designation match':'Alternate specialist')+' · '+candidate.activeTasks+' other open tasks';
  record(s,t,'Assigned',t.assignee);
}

export function distribute(s:any,p:any){
  if(!manages(s.role))throw Error('Manager required.');
  for(const t of [...p.tasks].sort((a,b)=>a.due.localeCompare(b.due))){
    if(!t.assignee&&['open','backlog','rework'].includes(t.state))allocate(s,p,t);
  }
  s.employee=p.tasks.find((t:any)=>t.assignee&&t.state!=='approved'&&!waiting(p,t).length)?.assignee||s.employee;
}

export function decide(s:any,p:any,t:any,action:string,note:string){
  if(!p.tasks.includes(t)||waiting(p,t).length)throw Error('Resolve prerequisites first.');
  const reviewer=s.role===p.reviewer&&['Manager','COD'].includes(s.role)&&t.state==='qc';
  const client=s.role==='Client'&&t.state==='client';
  if(action==='submit'&&s.role==='Employee'&&s.employee&&t.assignee===s.employee&&p.team.includes(s.employee)
    &&s.staff.some((u:Member)=>u.name===s.employee&&u.available)&&['open','backlog','rework'].includes(t.state)){
    if(!note.trim())throw Error('Evidence is required.');
    t.proof=note.trim();
    t.state='qc';
  }else if(action==='verify'&&reviewer&&t.proof){
    t.state='client';
  }else if(action==='accept'&&client&&t.proof){
    t.state='approved';
    t.verifiedOn=s.today;
  }else if(action==='reject'&&(reviewer||client)){
    if(!note.trim())throw Error('Explain what needs to change.');
    t.state='rework';
    t.feedback=note.trim();
    t.reworks=(t.reworks||0)+1;
  }else throw Error('This decision is unavailable for your role or task status.');
  record(s,t,action,note);
}

const repeat=['daily','weekly','monthly','quarterly'];
export function nextCycle(s:any,p:any){
  if(!manages(s.role))throw Error('Manager required.');
  const roots=p.tasks.filter((t:any)=>!t.origin&&repeat.includes(t.frequency));
  const replacements=new Map<string,string>();
  const created=[];
  for(const root of roots){
    const last=p.tasks.findLast((t:any)=>t.origin===root.key)||root;
    const monthly=['monthly','quarterly'].includes(root.frequency);
    const due=monthly?monthDay(addMonths(last.due.slice(0,7),root.frequency==='monthly'?1:3),Number(root.due.slice(8))):
      addDays(last.due,root.frequency==='weekly'?7:1);
    if(due>p.end||last.due>s.today){replacements.set(root.key,last.key);continue;}
    const key=root.key+'_'+due.replaceAll('-','');
    replacements.set(root.key,key);
    const {service,title,role,frequency,skills,minutes,reviewer,evidence,subtasks,approval,deliverable,qty,after}=root;
    created.push({origin:root.key,key,due,service,title,role,frequency,skills,minutes,reviewer,evidence,subtasks,approval,deliverable,qty,after,
      state:'open',log:[]});
  }
  for(const t of created){
    t.after=t.after.map((k:string)=>replacements.get(k)||k);
    record(s,t,'Scheduled');
    p.tasks.push(t);
  }
  if(!created.length)throw Error('No elapsed recurrence inside this contract.');
}
