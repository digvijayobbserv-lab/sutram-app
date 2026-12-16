export const services = ['Reddit Marketing','SEO','GEO','AEO'];
const research = ['Competitor research','Content gap analysis','Keyword mapping and intent','Content strategy'];
const production = ['Content creation','Content QC','Client approval'];
const monitoring = ['Evidence verification','Weekly performance review','Monthly delivery and KPI report'];
export function template(service       ) {
  const reddit=service===services[0];
  const titles=reddit ? ['Sentiment analysis','Community rules and audience research',...research,'Content planning',...production,
    'Posting alignment','Approved publishing','Authentic community participation',...monitoring] :
    ['Website baseline','Technical audit',...research,...(service==='SEO'?['Technical optimization','Internal linking','Backlink research and verification']:[service+' strategy']),
      'Schema recommendations','Content briefs',...production,'Approved publishing','Indexing verification',
      ...(service==='SEO'?[]:['AI search visibility measurement']),...monitoring];
  const items=(reddit?['Threads','Comments']:[service==='SEO'?'Articles':service+' briefs']).map(name=>({name,qty:1}));
  return {service,version:0,packages:[{name:'Standard',items,price:'',skills:service,minutes:60,
    related:services.filter(s=>s!==service),kpi:reddit?'Verified community responses':'Qualified organic visits',
    approvals:'Independent QC and client approval'}],
    stages:titles.map((title,i)=>({key:'s'+i,title,after:i?['s'+(i-1)]:[],
      frequency:title.startsWith('Weekly')?'weekly':/baseline|audit/.test(title)?'once':'monthly',
      role:/QC|verification/.test(title)?'QA':/creation|briefs/.test(title)?'Editor':'Strategist',
      evidence:/publishing|participation/.test(title)?'Approved URL and moderation check':'Reviewed work link',
      subtasks:reddit?['Check community rules and disclosure','Record source and approval']:['Check baseline','Document changes']}))};
}

export function generate(d    ) {
  const tasks      =[], shared=new Map            ();
  const start=Date.parse(d.terms.start), end=Date.parse(d.terms.end);
  if(!(end>=start)) throw Error('Check the contract dates.');
  for(const [i,s] of d.services.entries()) {
    const keys=new Map();
    for(const stage of s.stages) {
      const fingerprint=(s.service===services[0]?'community':'search')+stage.title;
      let task=shared.get(fingerprint);
      if(!task) {
        task={...stage,key:'t'+tasks.length,service:s.service,applies:[s.service],after:(stage.after||[]).map((k       )=>keys.get(k)),
          minutes:s.minutes,skills:s.skills,reviewer:'Project lead',approval:s.approvals,
          subtasks:[...(stage.subtasks||[]),...(/strategy/i.test(stage.title)?d.priorities||[]:[])],
          brief:d.strategy,context:d.verified?d.finding:'Unverified',requirements:d.requirements,
          due:new Date(Math.min(end,start+86400000*Math.min(27,tasks.length))).toISOString().slice(0,10)};
        tasks.push(task);
        shared.set(fingerprint,task);
      } else {
        if(!task.applies.includes(s.service)) task.applies.push(s.service);
        task.after=[...new Set([...task.after,...(stage.after||[]).map((k       )=>keys.get(k))])];
      }
      keys.set(stage.key,task.key);
    }
    for(const [j,item] of s.items.entries()) tasks.push({key:'delivery_'+i+'_'+j,title:item.name,service:s.service,
      deliverable:item.name,qty:item.qty,role:'Delivery lead',skills:s.skills,minutes:s.minutes*item.qty,
      frequency:item.frequency||'monthly',due:new Date(Math.min(end,start+29*86400000)).toISOString().slice(0,10),
      reviewer:'QA',approval:s.approvals,after:[keys.get(s.stages.at(-1).key)],evidence:'Approved delivery register',subtasks:['Reconcile quantities']});
  }
  // Combined templates can introduce a prerequisite after an already shared stage.
  const ordered      =[], done=new Set();
  while(ordered.length<tasks.length) {
    const task=tasks.find(t=>!done.has(t.key)&&t.after.every((k       )=>done.has(k)));
    if(!task) throw Error('Conflicting template dependencies.');
    const due=Math.max(Date.parse(task.due),...ordered.filter(t=>task.after.includes(t.key)).map(t=>Date.parse(t.due)));
    task.due=new Date(due).toISOString().slice(0,10);
    done.add(task.key);
    ordered.push(task);
  }
  return ordered;
}


//# sourceURL=src\core\pilot.ts