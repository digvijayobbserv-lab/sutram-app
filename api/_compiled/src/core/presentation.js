import {generate,template} from './pilot.js';
import {addDays,daysBetween,monthOf,monthEnd,addMonths} from './util.js';

export const scenarios={
  academy:{name:'Academy · synthetic',services:['Reddit Marketing'],qty:[2,10],model:'split',fee:6000000,setup:0},
  books:{name:'Bookshop · synthetic',services:['Reddit Marketing'],qty:[5,25],model:'combined',fee:8000000,setup:1000000},
  search:{name:'Navigator · synthetic',services:['SEO','GEO'],qty:[3,2],model:'post',fee:9000000,setup:0}
};
export function project(id                       ,today       ){
  const c=scenarios[id],start=id==='search'?today:monthOf(today)+'-01';
  const services=c.services.map((name,i)=>{
    const v=template(name),pack=v.packages[0];
    pack.items.forEach((x,j)=>x.qty=c.qty[i+j]);
    return {...pack,service:name,package:pack.name,version:1,stages:v.stages};
  });
  const end=id==='books'?'2026-12-31':'2027-12-31';
  const strategy=id==='academy'?'Map learner questions against community rules':id==='books'?'Review reader interests and disclosure requirements':'Map technical gaps and citation coverage';
  const tasks=generate({services,terms:{start,end},strategy});
  const history      =[];
  if(id!=='search') for(const [month,day] of [['2026-10','25'],['2026-11','26'],['2026-12','09']]){
    services[0].items.forEach((item,j)=>{
      const qty=month==='2026-12'?(id==='academy'?j:Math.ceil(item.qty/2)):item.qty;
      if(qty) history.push({date:month+'-'+day,verified:true,qty,item:item.name,url:'https://example.invalid/'+id+'/'+month+'/'+j,metric:'Reviewed responses',value:qty+1});
    });
  }
  return {...c,id,services,tasks,start:id==='search'?today:'2026-10-01',end,history,strategy,gst:1800,tds:500,
    research:id==='academy'?{verified:true,date:'2026-12-08',url:'https://example.invalid/academy/review',
      finding:'Reviewed learner questions reveal uncovered topics about eligibility and course schedules.'}:null};
}
export function fresh(scenario       ){
  const today='2026-12-13';
  return {scenario,today,role:'Owner',from:'2026-12-01',to:today,clientId:'academy',selected:'academy',tab:'Delivery',
    projects:scenario==='pilot'?[project('academy',today),project('books',today)]:[]};
}
export function activate(s    ,p    ){
  if(s.role!=='Owner'||!p||s.projects.some((x    )=>x.id===p.id))throw Error('Owner review and a distinct project are required.');
  if(s.projects.length>=(s.scenario==='pilot'?3:1))throw Error('Active client limit reached. Request an upgrade.');
  s.projects.push(p);
}
export function performance(p    ,from       ,to       ){
  const entries=[...p.history,...p.tasks.filter((t    )=>t.deliverable&&t.state==='approved'&&t.verifiedOn)
    .map((t    )=>({date:t.verifiedOn,item:t.deliverable,qty:t.qty,verified:true}))].filter(r=>r.verified&&r.date>=from&&r.date<=to);
  const scopes=p.amendment?.priorScope?[...p.amendment.priorScope,...p.services]:p.services;
  const sources=new Map            ();
  for(const service of scopes)for(const item of service.items)sources.set(service.service+'/'+item.name,{service,item});
  const rows=[...sources.values()].map(({service,item})=>{
    let expected=0;
    for(let m=monthOf(from);m<=monthOf(to);m=addMonths(m,1)){
      const start=[from,p.start,m+'-01'].sort().at(-1) ,end=[to,p.end,monthEnd(m)].sort()[0];
      const quantity=(list      )=>list.find(v=>v.service===service.service)?.items.find(x=>x.name===item.name)?.qty||0;
      if(start<=end){
        const days=1+daysBetween(start,end);
        const old=p.amendment?.priorScope?Math.min(days,Math.max(0,daysBetween(start,p.amendment.effective))):0;
        expected+=((old?quantity(p.amendment.priorScope)*old:0)+quantity(p.services)*(days-old))/(1+daysBetween(m+'-01',monthEnd(m)));
      }
    }
    const matching=entries.filter(e=>e.item===item.name);
    return {item:item.name,expected:Math.floor(expected+1e-8),actual:matching.length?matching.reduce((n,r)=>n+r.qty,0):null};
  });
  const late=p.tasks.filter((t    )=>t.due<to&&t.due>=from&&(!t.verifiedOn||t.verifiedOn>to));
  const behind=rows.some((r    )=>r.actual!==null&&r.actual<r.expected);
  const missing=rows.some((r    )=>r.expected>0&&r.actual===null);
  const health=behind?'Off Track':late.length||missing?'At Risk':!entries.length?'No measurements':'On Track';
  return {entries,rows,late,health};
}
export function comparisons(s    ,p    ){
  const week=addDays(s.to,-6),month=monthOf(s.to),prev=addMonths(month,-1);
  return [['Selected',s.from,s.to],['Last 7 days',week,s.to],['Prior 7 days',addDays(week,-7),addDays(week,-1)],
    ['Month to date',month+'-01',s.to],['Previous month',prev+'-01',monthEnd(prev)]]
    .map(([label,start,end])=>({label,start,end,...performance(p,start,end)}));
}

export function sample(id       ){
  if(!Object.hasOwn(scenarios,id)) throw Error('Unknown fixture');
  const c=scenarios[id                          ];
  return ['SYNTHETIC CONTRACT FOR REHEARSAL ONLY', 'Client '+c.name,
    'Effective '+(id==='search'?'2026-12-13':'2026-10-01')+'. Ends '+(id==='books'?'2026-12-31':'2027-12-31')+'.',
    'Services '+c.services.join(', '),
    'Monthly commitments '+c.qty[0]+' '+(id==='search'?'articles':'threads')+' and '+c.qty[1]+' '+(id==='search'?'GEO briefs':'comments')+'.',
    'Monthly retainer INR '+c.fee/100+'. Setup INR '+c.setup/100+'. GST 18%. TDS 5%.',
    'Billing '+c.model+(c.model==='split'?' 50% advance and 50% after report acceptance':'')+'. Payment within 7 days.',
    'Agency supplies work and evidence. Client approval required before release.',
    'Synthetic signature for training only.'].join('\n');
}


//# sourceURL=src\core\presentation.ts