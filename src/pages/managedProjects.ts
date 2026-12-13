import {html} from '../ui/html.ts';
import {card} from '../ui/components.ts';
import {operationalRepository} from '../data/operations.ts';

export function managedProjects(id:string,label:string,resource:any){
  const prefix='agency:'+id+':operations:assigned';
  const repo=operationalRepository(id);
  const res=resource(prefix,async()=>{
    const [projects,tasks]=await Promise.all([repo.list('projects'),repo.list('work',{kind:'task'})]);
    return projects.filter(x=>x.agency_id===id).map(p=>({
      ...p,tasks:tasks.filter(t=>t.agency_id===id&&t.project_id===p.id)
    }));
  });
  if(!res.data)return html`<p>${res.error||'Loading assigned projects...'}</p>`;
  return card(label,html`
    <p>Showing up to 100 recently created projects and tasks visible to your membership.</p>
    <button class="btn" data-act="acct.refresh" data-prefix="${prefix}">Refresh</button>
    ${res.data.length?res.data.map((p:any)=>html`<h3>${p.name} · ${p.status}</h3>
      <p>${p.tasks.filter(t=>t.state==='approved').length} approved · ${p.tasks.filter(t=>t.state==='rework').length} in rework</p>
      ${p.tasks.map(t=>html`<p>${t.title} · ${t.due_on||'No deadline'} · ${t.state}</p>`)}
    `):'No assigned projects yet.'}
  `);
}
