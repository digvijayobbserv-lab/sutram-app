import {generate,services,template} from './pilot.ts';

export const growthTypes={upsell:'Upsell',cross:'Cross-sell',renewal:'Renewal and expansion'};
export type GrowthType=keyof typeof growthTypes;
export const growthStages=['Identified','Under Review','Pitch Ready','Pitched','Negotiation','Won','Lost','On Hold'];

export function economics(monthly:number,cost:number) {
  if(!Number.isSafeInteger(monthly)||monthly<=0||!Number.isSafeInteger(monthly*12)||
      !Number.isSafeInteger(cost)||cost<0) throw Error('Enter a positive monthly estimate and a nonnegative cost.');
  const contribution=monthly-cost;
  return {monthly,cost,annual:monthly*12,contribution,margin:(100*contribution/monthly).toFixed(1)+'%'};
}

export function growthAccess(s:any,p:any) {
  return !!p && ['Owner','Manager'].includes(s.role) && s.projects.includes(p);
}
function evidence(s:any,p:any){
  const valid=(r:any)=>r?.verified===true && /^https:\/\/[^\s]+$/.test(r.url) && r.date<=s.today;
  if(!valid(p.research)||!p.research.finding?.trim()) return null;
  const rows=(p.history||[]).filter((h:any)=>valid(h)&&h.metric&&Number.isFinite(h.value)&&h.qty>0);
  if(!rows.length) return null;
  return {research:p.research,rows};
}
export function suggest(s:any,p:any,type:GrowthType='upsell'){
  if(!growthAccess(s,p)||!Object.hasOwn(growthTypes,type)||p.amendment) return null;
  const basis=evidence(s,p);
  const base=p.services?.[0];
  if(!base || !basis || p.start>s.today || p.end<s.today || !Number.isSafeInteger(p.fee)) return null;
  const related=template(base.service).packages[0].related;
  const service=type==='cross'?related.find(name=>!p.services.some((v:any)=>v.service===name)):base.service;
  if(!service || !services.includes(service)) return null;
  const catalogue=template(service);
  const pack=catalogue.packages[0];
  const items=(type==='cross'?pack:base).items.map((i:any)=>({
    name:i.name,qty:type==='cross'?i.qty:Math.ceil(i.qty*(type==='renewal'?1.25:2.5))
  }));
  const objective=service===services[0]?'Track useful responses and topic coverage through disclosed, moderator-compliant participation.':
    'Measure qualified visits, SERP appearances and AI Overview visibility against a baseline.';
  return {type,service,items,objective,basis,stage:'Identified',monthly:2000000,cost:900000};
}

export function growthAnswer(s:any,p:any){
  if(!growthAccess(s,p)) return '';
  if(p.amendment) return p.name+' · Signed expansion effective '+p.amendment.effective;
  const g=p.growth||suggest(s,p);
  if(!g||!suggest(s,p,g.type)||['Lost','On Hold'].includes(g.stage))return p.name+' · No supported active proposal.';
  return p.name+' · '+growthTypes[g.type as GrowthType]+' · '+g.service+' · '+formatScope(g.items)+
    ' · '+g.stage+' · Estimate only. '+g.basis.research.finding;
}

function expansion(s:any,p:any,g:any){
  const base=p.services.find((v:any)=>v.service===g.service);
  const catalogue=template(g.service);
  const pack=catalogue.packages[0];
  const service=base||{...pack,service:g.service,version:catalogue.version,package:pack.name,stages:catalogue.stages};
  const items=g.items.map((i:any)=>({name:i.name,qty:i.qty-(base?.items.find((old:any)=>old.name===i.name)?.qty||0)}));
  if(items.some((i:any)=>!Number.isSafeInteger(i.qty)||i.qty<=0)) throw Error('Recheck scope against the latest contract.');
  const work=generate({terms:{start:s.today,end:p.end},services:[{...service,items}],strategy:g.objective,
    finding:g.basis.research.finding,verified:true});
  return {service,tasks:work.filter((t:any)=>!base||t.deliverable)};
}
export function extraMinutes(s:any,p:any,g:any){
  return expansion(s,p,g).tasks.reduce((sum:number,t:any)=>sum+t.minutes,0);
}
export function recordGrowth(s:any,p:any,type:GrowthType,stage:string,monthly:number,cost:number){
  const proposal=suggest(s,p,type);
  if(!proposal||!growthStages.includes(stage)) throw Error('This opportunity is unavailable.');
  economics(monthly,cost);
  const previous=p.growth;
  if(previous&&previous.type!==type) (p.growthArchive??=[]).push(previous);
  p.growth={...proposal,stage,monthly,cost,
    intro:previous?.type===type?previous.intro:undefined,
    history:[...(previous?.type===type?previous.history:[]),{date:s.today,role:s.role,stage,monthly,cost}]};
}
export function confirmGrowth(s:any,p:any,acceptance:string,document:string,effective:string){
  const g=p?.growth;
  if(!growthAccess(s,p)||s.role!=='Owner'||g?.stage!=='Won'||p.amendment||!evidence(s,p)) throw Error('A won opportunity and owner approval are required.');
  if(!acceptance.trim()||!document.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(effective)||
    !Number.isFinite(Date.parse(effective))||new Date(effective).toISOString().slice(0,10)!==effective||
    effective<s.today||effective>p.end) throw Error('Record acceptance, signed terms and a valid effective date.');
  economics(g.monthly,g.cost);
  const fee=p.fee+g.monthly;
  if(!Number.isSafeInteger(fee))throw Error('Check fee.');
  const {tasks,service}=expansion({...s,today:effective},p,g);
  const updated=p.services.filter((v:any)=>v.service!==g.service);
  updated.push({...service,items:structuredClone(g.items)});
  const keys=new Set(tasks.map((t:any)=>t.key));
  const extra=tasks.map((t:any)=>({...t,key:'amend_'+t.key,after:t.after.filter((k:string)=>keys.has(k)).map((k:string)=>'amend_'+k)}));
  p.amendment={effective,fee,acceptance,document,confirmed:s.today,priorFee:p.fee,priorScope:structuredClone(p.services),updated,extra};
  applyGrowth(s,p);
}
export function applyGrowth(s:any,p:any){
  const a=p.amendment;
  if(!a||a.applied||a.effective>s.today)return;
  p.services=structuredClone(a.updated);
  p.tasks.push(...structuredClone(a.extra));
  p.fee=a.fee;
  a.applied=true;
}

export function formatScope(items:{name:string,qty:number}[]){
  return items.map(i=>i.qty+' '+i.name).join(', ');
}
