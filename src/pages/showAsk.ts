import {comparisons,performance} from '../core/presentation.ts';
import {bandwidth,waiting,manages} from '../core/showExecution.ts';
import {growthAnswer} from '../core/showGrowth.ts';
import {financeAnswer,retainer,money} from '../core/showFinance.ts';
import {addDays} from '../core/util.ts';

export function ask(s:any,q:string){
  const allowed=s.projects.filter(p=>s.role!=='Client'||s.clientId===p.id);
  if(!allowed.length)return 'No active projects.';
  if(/invoice|outstanding|retainer|payment|bill/i.test(q))return (['Owner','Finance'].includes(s.role)&&/retainer/i.test(q)?
    'Confirmed monthly total '+money(allowed.reduce((n,p)=>n+retainer(p,s.today),0))+'\n':'')+allowed.map(p=>financeAnswer(s,p)).join('\n');
  if(/growth|upsell|expansion/i.test(q))return ['Owner','Manager'].includes(s.role)?allowed.map(p=>growthAnswer(s,p)).join('\n'):'Account management access required.';
  if(!manages(s.role))return 'Management access required.';
  if(/capacity|bandwidth|employee/i.test(q))return bandwidth(s);
  if(/approval|pending/i.test(q))return allowed.map(p=>p.name+' · '+(p.tasks.filter(t=>['client','qc'].includes(t.state)).map(t=>t.title+' ('+t.state+')').join(', ')||'No pending approvals')).join('\n');
  if(!/track|late|delay|health|project/i.test(q))return 'Ask about delivery, approvals, bandwidth, invoices, retainer or upsell.';
  return allowed.map(p=>{
    const r=performance(p,/week/i.test(q)?addDays(s.to,-6):s.from,s.to);
    return p.name+' · '+r.health+' · '+r.late.length+' overdue. '+r.late.slice(0,3).map(t=>t.title+' ('+(t.assignee||'unassigned')+')').join(', ');
  }).join('\n');
}
