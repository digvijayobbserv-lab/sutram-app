import {html} from '../ui/html.ts';
import {card,badge,field,select} from '../ui/components.ts';
import {free} from '../core/showExecution.ts';
import {growthTypes,growthStages,growthAccess,formatScope,suggest,extraMinutes,economics,recordGrowth,confirmGrowth} from '../core/showGrowth.ts';
import type {GrowthType} from '../core/showGrowth.ts';

const inr=(n:number)=>'₹'+(n/100).toLocaleString('en-IN',{maximumFractionDigits:2});
const money=(value:string)=>{
  if(!/^\d+(\.\d{1,2})?$/.test(value))throw Error('Enter rupees with up to two decimal places.');
  const [whole,part='']=value.split('.');
  return Number(whole)*100+Number(part.padEnd(2,'0'));
};

export function growth(s:any,p:any){
  if(!growthAccess(s,p))return html``;
  const a=p.amendment;
  if(a)return card('Growth · signed amendment',html`
    <p>${a.document} · Acceptance ${a.acceptance} · Effective ${a.effective}</p>
    <p>${inr(a.priorFee)} → ${inr(a.fee)} monthly · ${a.applied?'Applied':'Scheduled'} · ${a.extra.length} additional work items</p>`);
  const g=p.growth||suggest(s,p);
  if(!g||!suggest(s,p,g.type))return card('Growth opportunities',html`<p>Requires an active agreement, reviewed research and measured performance.</p>`);
  const m=economics(g.monthly,g.cost);
  const mins=extraMinutes(s,p,g);
  const hours=(s.staff||[]).filter((u:any)=>p.team?.includes(u.name)&&u.skills.includes(g.service)&&u.available)
    .reduce((n:number,u:any)=>n+Math.max(0,free(s,u)),0);
  const {research,rows}=g.basis;
  const last=rows.slice().sort((x:any,y:any)=>y.date.localeCompare(x.date))[0];
  const rationale=g.type==='cross'?'Test whether a related channel can address the reviewed gap.':
    g.type==='renewal'?'Review the broader package against client needs before the agreement ends on '+p.end+'.':
    'Test more coverage within the purchased service. The proposed volume is an estimate for review.';
  const pitch=g.intro||'Could we test wider coverage of the topics your audience needs and review the results together?';
  return card('Growth opportunities',html`<form>
    <p>Current monthly retainer ${inr(p.fee)} · ${p.services.map((v:any)=>v.service+' — '+formatScope(v.items)).join(' · ')}</p>
    <h4>${growthTypes[g.type as GrowthType]} · ${g.service} · ${formatScope(g.items)} monthly</h4>
    <p>${research.finding} · ${research.url} · ${research.date}</p>
    <p>${last.metric} · ${last.value} on ${last.date} for ${last.item}. ${rationale}</p>
    <details><summary>Verified synthetic evidence</summary>${rows.map((r:any)=>html`<p>${r.date} · ${r.item} × ${r.qty} · ${r.metric} ${r.value} · ${r.url}</p>`)}</details>
    <p>${mins} additional minutes per cycle · ${hours.toFixed(1)} skilled team hours free this week.
    ${mins>hours*60?'Check capacity or extend the team before committing.':'Confirm availability by deadline.'}</p>
    <div class="form-grid">
      ${select({label:'Opportunity',name:'growthType',value:g.type,options:Object.entries(growthTypes) as [string,string][]})}
      ${select({label:'Stage',name:'growthStage',value:g.stage,options:growthStages})}
      ${field({label:'Estimated additional INR/month',name:'growthMonthly',value:String(m.monthly/100)})}
      ${field({label:'Estimated execution cost INR/month',name:'growthCost',value:String(m.cost/100)})}
    </div>
    <button type="button" class="btn" data-f="saveGrowth">Update estimate and stage</button>
    <p>Potential ${inr(m.monthly)}/month · ${inr(m.annual)}/year · Contribution ${inr(m.contribution)}/month (${m.margin})</p>
    <p>Proposal only. Even a win requires a signed amendment to change revenue.</p>
    <h4>Private pitch draft · ${g.intro?'Live Gemini introduction':'Template fallback'}</h4>
    <blockquote>${pitch} ${research.finding} We propose ${formatScope(g.items)} per month for ${g.service}, adding ${inr(m.monthly)} per month. ${g.objective} Results are uncertain. We will review progress before further expansion.</blockquote>
    <button type="button" class="btn" data-f="pitch">Draft with Gemini</button>
    ${s.role==='Owner'&&g.stage==='Won'?html`<div class="form-grid">
      ${field({name:'acceptance',label:'Synthetic client acceptance reference'})}
      ${field({name:'amendmentRef',label:'Signed amendment reference'})}
      ${field({name:'effective',label:'Effective day',type:'date',min:s.today,max:p.end,value:s.today})}
    </div><button type="button" class="btn" data-f="confirmGrowth">Confirm synthetic amendment</button>`:''}
    </form>`,{actions:badge(g.stage)});
}

export async function grow(s:any,p:any,btn:HTMLButtonElement){
  if(!growthAccess(s,p)||!btn.form)throw Error('Access denied.');
  const data=new FormData(btn.form);
  const value=(k:string)=>String(data.get(k)||'').trim();
  const type=value('growthType') as GrowthType;
  const stage=value('growthStage'),monthly=money(value('growthMonthly')),cost=money(value('growthCost'));
  if(btn.dataset.f==='confirmGrowth'){
    if(type!==p.growth?.type||stage!==p.growth.stage||monthly!==p.growth.monthly||cost!==p.growth.cost)
      throw Error('Save the revised estimate before confirming.');
    confirmGrowth(s,p,value('acceptance'),value('amendmentRef'),value('effective'));
    return;
  }
  if(!['pitch','saveGrowth'].includes(btn.dataset.f||''))throw Error('Unknown action.');
  recordGrowth(s,p,type,stage,monthly,cost);
  if(btn.dataset.f==='pitch'){
    const g=p.growth;
    delete g.intro;
    try{
      const response=await fetch('/api/show-pitch',{method:'POST',headers:{'Content-Type':'application/json','X-Sutram-Agency':'show-'+s.scenario,'X-Sutram-Role':s.role==='Owner'?'super_admin':s.role==='Manager'?'account_manager':'project_manager'},
        body:JSON.stringify({service:g.service,type}),signal:AbortSignal.timeout(20000)});
      if(!response.ok)return;
      const {pitch}=await response.json();
      if(typeof pitch==='string'&&pitch.trim()&&pitch.length<=800&&!/\d|guarantee|promise|https?:/i.test(pitch))g.intro=pitch.trim();
    }catch{ /* The labeled local draft remains available. */ }
  }
}
