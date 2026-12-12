// Explicit private local rehearsal import. No production authorization or real activity.
import type { DB, User, Project, TeamKey, RoleKey, SowDeliverable, ID } from '../core/types.ts';
import { transact, AppError, nextCode } from './store.ts';
import { uid, today, currentMonth, addDays, monthEnd } from '../core/util.ts';
const allowedTeams = ['SEO','Content','Technical','Outreach'] as const;
type PilotTeam = typeof allowedTeams[number];
export type PilotClient = {name:string; brand:string; service:string; tasks:{name:string;team:PilotTeam;quantity:number}[]};
export function parsePilot(value:unknown, expectedCount = 5): PilotClient[] {
  if (!Array.isArray(value) || value.length !== expectedCount) throw new AppError(`Select a pilot JSON containing exactly ${expectedCount} client record${expectedCount === 1 ? '' : 's'}.`);
  const seen=new Set<string>();
  return value.map(c=>{
    const valid=(x:unknown)=>typeof x==='string' && x.trim().length>0 && x.length<=250;
    if (!c || !valid(c.name)||!valid(c.brand)||!valid(c.service)||!Array.isArray(c.tasks)||!c.tasks.length||c.tasks.length>20) throw new AppError('Invalid pilot client.');
    if(seen.has(c.name.toLowerCase())) throw new AppError('Duplicate pilot client.'); seen.add(c.name.toLowerCase());
    const tasks=c.tasks.map((t:any)=>{if(!t||!valid(t.name)||!allowedTeams.includes(t.team)||!Number.isInteger(t.quantity)||t.quantity<1||t.quantity>100) throw new AppError('Invalid rehearsal task.');return {name:t.name,team:t.team,quantity:t.quantity};});
    return {name:c.name,brand:c.brand,service:c.service,tasks};
  });
}
import { projectLimit } from '../core/trial.ts';

export function importPilot(actorId:ID,value:unknown,password:string,options: { allowAppend?: boolean } = {}): {clients:number;tasks:number} {
  const allowAppend = options.allowAppend === true;
  const clients=parsePilot(value, allowAppend ? 1 : 5);
  if(typeof password!=='string'||password.length<8) throw new AppError('Use a unique local rehearsal password of at least 8 characters.');
  return transact(db=>{
    const actor=db.users.find(u=>u.id===actorId&&u.active&&u.role==='super_admin'&&u.agencyId);
    if(!actor || db.agencies.find(a=>a.id===actor.agencyId)?.name !== 'Opositive') throw new AppError('The private Opositive pilot import is available only after selecting the registered Opositive agency workspace.','forbidden');
    const agency = db.agencies.find((a) => a.id === actor.agencyId)!;
    const used = db.projects.filter((p) => p.agencyId === agency.id && p.status === 'Active').length;
    if (used + clients.length > projectLimit(agency.plan)) throw new AppError('Import exceeds the active project limit.');
    const hasAgencyData=(rows:{agencyId?:ID|null}[])=>rows.some(row=>row.agencyId===actor.agencyId);
    if (!allowAppend && (hasAgencyData(db.companies)||hasAgencyData(db.projects)||hasAgencyData(db.tasks)||hasAgencyData(db.invoices)||db.users.some(u=>u.agencyId===actor.agencyId&&u.id!==actor.id))) throw new AppError('Pilot import requires an empty Opositive workspace with only its agency administrator. It never overwrites records.');
    if (allowAppend && (!db.projects.some((project) => project.agencyId === actor.agencyId && project.demo) || clients.some((client) => db.companies.some((company) => company.agencyId === actor.agencyId && company.name.toLowerCase() === client.brand.toLowerCase())))) {
      throw new AppError('Optional demo import requires an initialized workspace and a client name that is not already present.');
    }
    const at=new Date().toISOString(), date=today(), month=currentMonth();
    const base=(prefix:string)=>({id:uid(prefix),createdAt:at,updatedAt:at,createdBy:actorId,updatedBy:actorId,agencyId:actor.agencyId});
    const addUser=(name:string,email:string,role:RoleKey,department:User['department'],companyId:ID|null=null)=>{
      const existing=db.users.find((user) => user.email.toLowerCase() === email.toLowerCase());
      if (existing) return existing;
      const u:User={...base('usr'),name,email,role,department,agencyId:actor.agencyId,companyId,clientId:companyId,designation:'SIMULATION ONLY',demoPassword:password,employeeCode:null,teamId:null,managerId:null,phone:'',active:true,color:'#c81020'}; db.users.push(u);return u;
    };
    const execs:Record<string,User[]>={};
    const roles:Record<PilotTeam,RoleKey>={SEO:'seo_exec',Content:'content_exec',Technical:'tech_exec',Outreach:'outreach_exec'};
    for(const team of allowedTeams) execs[team]=[1,2].map(i=>addUser(`Pilot ${team} ${i}`,`${team.toLowerCase()}${i}@pilot.example`,roles[team],team));
    let count=0;
    clients.forEach((c,i)=>{
      const co={...base('co'),name:c.name+' [REHEARSAL]',industry:'',city:'',state:'',country:'',gstin:'',status:'Active' as const};db.companies.push(co);
      addUser(`Pilot Client ${i+1}`,`client${i+1}@pilot.example`,'client_admin','Client',co.id);
      const p:Project={...base('prj'),agencyId:actor.agencyId,companyId:co.id,clientId:co.id,productName:c.brand+' [REHEARSAL]',founderName:'',website:'https://example.invalid',industry:'',businessModel:'',startDate:date,city:'',state:'',country:'',description:'SIMULATION ONLY — historical contract is not a current commitment; all quantities and tasks are rehearsal examples.',targetAudience:'',targetLocation:'',objectives:'Practice delivery workflow',status:'Active',contacts:[],team:{accountManagerId:actorId,projectManagerId:null,seoTlId:null,contentTlId:null,techTlId:null,outreachTlId:null,memberIds:Object.values(execs).flat().map(u=>u.id)},services:[c.service],competitors:[],commercial:{retainer:0,billingFrequency:'Monthly',billingModel:'Prepaid',agreementStart:'',agreementEnd:'',additionalBudget:0,taxRate:0,notes:'REHEARSAL — billing disabled; no actual contract activated.'},onboardingStep:9,submittedBy:actorId,approvedBy:actorId,approvedAt:at,color:'#c81020',demo:true,pilotRehearsal:true};db.projects.push(p);
      const ds:SowDeliverable[]=c.tasks.map(t=>({id:uid('sd'),name:'[SIM] '+t.name,monthlyQty:t.quantity,team:t.team,ownership:'Shared',completionCriteria:'Rehearsal only: submit genuine test evidence; no client performance claims.',frequency:'Monthly',evidence:'Any'}));
      const sow={...base('sow'),projectId:p.id,version:1,status:'Approved' as const,effectiveFrom:month,changeNote:'Synthetic planning scope, not signed terms',approvedBy:actorId,approvedAt:at,deliverables:ds};db.sowVersions.push(sow);
      const dep={...base('dep'),projectId:p.id,month,sowVersionId:sow.id,status:'Deployed' as const,deployedBy:actorId,deployedAt:at,notes:'Simulation only'};db.deployments.push(dep);
      const dependency={...base('dpy'),code:nextCode(db,'dependency','SIM-D-'),projectId:p.id,taskIds:[] as ID[],type:'Access' as const,description:'[SIM] Awaiting test asset/access confirmation',responsibleParty:'Client' as const,assigneeId:null,assigneeName:'Pilot client',raisedAt:date,expectedDate:addDays(date,2),resolvedAt:null,impact:'Medium' as const,priority:'Medium' as const,status:'Open' as const,clientVisible:true,comments:[],documents:[]};db.dependencies.push(dependency);
      ds.forEach((d,j)=>{
        const md={...base('md'),deploymentId:dep.id,projectId:p.id,month,kind:'SOW' as const,sowDeliverableId:d.id,name:d.name,team:d.team,ownership:d.ownership,evidence:d.evidence,completionCriteria:d.completionCriteria,contractedQty:d.monthlyQty,plannedQty:d.monthlyQty,varianceReason:'',varianceApprovedBy:null,dueDate:monthEnd(month),teamLeadId:null};db.deliverables.push(md);
        const person=execs[d.team][(i+j)%2], blocked=j===0;
        const task={...base('tsk'),code:nextCode(db,'task','SIM-T-'),projectId:p.id,month,source:{kind:'deliverable' as const,id:md.id},deliverableType:d.name,title:d.name,description:'Synthetic assignment; not evidence of employee performance.',team:d.team,assigneeId:person.id,assignedById:actorId,startDate:date,dueDate:monthEnd(month),priority:'Medium' as const,status:blocked?'Blocked' as const:'Assigned' as const,quantity:d.monthlyQty,evidenceRequirement:'Any' as const,dependencyNA:!blocked,dependencyIds:blocked?[dependency.id]:[],evidence:[],comments:[],history:[{at,userId:actorId,text:'Created as simulated work'}],submittedAt:null,approvedAt:null,approvedById:null,reworkCount:0};db.tasks.push(task);if(blocked)dependency.taskIds.push(task.id);count++;
      });
    });
    db.activity.push({id:uid('log'),at,userId:actorId,action:'Imported private pilot rehearsal',entity:'system',entityId:null,projectId:null,details:'Five synthetic operational projects; no billing or employee performance data'});
    return {clients:clients.length,tasks:count};
  });
}
