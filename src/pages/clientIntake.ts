import {html} from '../ui/html.ts';
import {field,textarea,formError} from '../ui/components.ts';
import {actions,rerender} from '../app/core.ts';
import {accountApi} from '../data/authClient.ts';
import {operationalRepository} from '../data/operations.ts';
import {businessWebsite} from '../core/businessWebsite.ts';
import {periods,type Line,websiteFields,contractFields,reviewedItems,hundredths} from '../core/clientReview.ts';
import {businessSummary} from '../ui/research.ts';
import {openScope} from './pilot.ts';
import {services as pilotServices,template,generate} from '../core/pilot.ts';

function initial(){
 return {lines:[] as Line[],url:'',file:null as File|null,busy:false,saving:false,web:null as any,pdf:null as any,
  ai:null as any,values:{} as Record<string,string>,errors:{} as Record<string,string>,
  client:'',project:'',stored:'',failure:'',attempt:crypto.randomUUID()};
}
const sessions=new Map<string,ReturnType<typeof initial>>();
export function clearClients(){sessions.clear()}
const call=async(a:string,cmd:string,d:any={},p:string|null=null)=>
 (await accountApi<any>('/pilot',{method:'POST',body:{a,p,cmd,d}})).result;
function deliveryRows(lines:Line[]){
 return html`<div class="intake-items">
 ${lines.map((line,i)=>html`<div class="intake-item" data-row="${i}">
 <input aria-label="Deliverable ${i+1}" name="name" value="${line.name}" required placeholder="Deliverable">
 <input aria-label="Quantity ${i+1}" name="quantity" type="number" min="1" max="100000" value="${line.quantity}" required>
 <select aria-label="Frequency ${i+1}" name="quantityPeriod" required>
 <option value="">Frequency</option>
 ${Object.entries(periods).map(([key,label])=>html`<option value="${key}" ${key===line.quantityPeriod?html`selected`:''}>${label}</option>`)}
 </select>
 <button type="button" class="btn btn-sm" data-act="intake.remove" aria-label="Remove deliverable ${i+1}">×</button>
 </div>`)}
 <button type="button" class="btn btn-sm" data-act="intake.add">+ Add deliverable</button>
 </div>`;
}
const groups=[
 ['Business Profile',['name','Business name'],['industry','Industry'],['country','Country'],['business','Overview','text'],['offers','Products and services offered by this client','text']],
 ['Contract and Commercial Terms',['legal','Legal client name'],['start','Start date','date'],['end','End date','date'],['currency','Currency'],['fee','Monthly retainer'],['gst','GST (%)'],['tds','TDS (%)']],
 ['Purchased Services',['purchased','Services purchased from your agency','text']],
 ['Deliverables and Frequencies'],
 ['Billing Schedule',['billing','Billing terms and timing','text'],['credit','Payment terms (days)']],
 ['Operational Requirements',['approval','Approvals','text'],['requirements','Responsibilities and dependencies','text']]
] as const;

export function clientIntake(a:string){
 if(!sessions.has(a))sessions.set(a,initial());
 const s=sessions.get(a)!,v=s.values;
 const input=(s.web&&s.pdf)||s.saving||s.client?'':html`<form data-agency="${a}" data-submit="intake.analyze" data-input="intake.capture" class="intake-entry">
   <label class="field">Client website<input type="text" inputmode="url" name="url" value="${s.url}" placeholder="https://client.com" required></label>
   <label class="intake-drop"><strong>${s.file?.name||'Drop signed contract or browse'}</strong><small>PDF · up to 25 MB · 40 pages</small>
   <input type="file" aria-label="Signed contract PDF" name="contract" data-change="intake.file" accept="application/pdf,.pdf"></label>
   <button class="btn btn-primary" type="submit">${s.web||s.pdf?'Retry missing analysis':'Analyze Client'}</button>${formError()}</form>`;
 const conflict=v.legal&&v.name&&v.legal.toLowerCase().trim()!==v.name.toLowerCase().trim();
 const ready=s.web&&s.pdf;
 return html`<section class="intake card" data-agency="${a}">
 <div class="intake-title"><h2>${ready?'Review client':'Onboard a client'}</h2>
 ${s.web||s.pdf?html`<details class="intake-sources"><summary>Sources</summary>
 ${s.web?businessSummary(s.web.profile.business):''}
 ${s.pdf?html`<h3>Contract · ${s.pdf.pages} pages</h3>${Object.entries(s.pdf.evidence).map(([key,lines]:any)=>lines.length?html`<details><summary>${key}</summary>${lines.map((x:any)=>html`<p>Page ${x.page} · ${x.line}</p>`)}</details>`:'')}`:''}</details>`:''}</div>
 ${s.busy?html`<div role="status"><progress></progress> ${!s.web&&!s.errors.web?'Checking website and public sources… ':s.web?'Website reviewed. ':''}${!s.pdf&&!s.errors.pdf?'Reading contract and checking scanned pages…':s.pdf?'Contract read. ':''}${ready?'Checking research priorities…':''}</div>`:input}
 ${Object.entries(s.errors).map(([k,m])=>html`<p class="bi-note" role="alert">${k==='web'?'Website':k==='pdf'?'Contract':'AI suggestions'} · ${m}</p>`)}
 ${s.failure?html`<p role="alert" class="bi-note">${s.failure}</p>`:''}
 ${!s.web&&!s.pdf||s.busy?'':html`
 ${conflict||s.pdf?.conflict||s.pdf?.tdsConflict?html`<p class="bi-note">Review differences in ${conflict?'business and legal names ':''}${s.pdf?.conflict?'contract dates ':''}${s.pdf?.tdsConflict?'TDS rates':''} before confirming.</p>`:''}
 ${s.pdf?.review.length||s.pdf?.missing.length||s.ai?.priorities?html`<details class="compact-proof"><summary>Contract notes &amp; priorities${s.pdf?.review.length?` · ${s.pdf.review.length}`:''}</summary>
 ${s.pdf?.review.map((x:any)=>html`<p>${x.message}</p>`)||''}
 ${s.pdf?.missing.length?html`<p>Sections not detected: ${s.pdf.missing.join(', ')}</p>`:''}
 ${s.ai?.priorities?html`<p><strong>Suggested research priorities:</strong> ${s.ai.priorities.join(' · ')}</p>`:''}</details>`:''}
 ${s.errors.ai?html`<button class="btn" data-act="intake.ai">Retry AI suggestions</button>`:''}
 <form data-submit="intake.save" data-input="intake.capture" data-agency="${a}">
 <fieldset ${s.saving||s.client?html`disabled`:''} class="intake-fields">
 ${groups.map(([title,...rows],i)=>(i===0?s.web:s.pdf)?html`<details open><summary><strong>${title}</strong></summary>${i===3?deliveryRows(s.lines):''}<div class="intake-grid">
 ${rows.map(([name,label,type])=>{
 const opts={name,label,value:v[name]??'',required:name==='name',placeholder:'Not found · review'};
 return type==='text'?textarea({...opts,rows:2}):field({...opts,type:type||'text'});
 })}</div></details>`:'')}
 ${Object.keys(s.pdf?.extra||{}).length?html`<details open><summary>Additional agreement terms</summary>
 <div class="intake-grid">${Object.entries(s.pdf.extra).map(([name,x]:any)=>html`<div>
 ${x.values.length>1?html`<p role="alert">Conflicting ${x.label} values. Check Sources before confirming.</p>`:''}
 ${field({name,label:x.label,value:v[name]||'',required:x.values.length>1})}</div>`)}</div></details>`:''}
 </fieldset>
 ${ready?html`<p>Saving creates one client and a private draft. Confirm purchased scope and commercial terms in Projects before activation.</p>
 <button class="btn btn-primary" type="submit">${s.saving?'Saving…':s.client?'Resume private draft':'Save draft and review scope'}</button>`:''}${formError()}</form>`}
 </section>`;
}

function get(el:HTMLElement){
 const a=el.closest<HTMLElement>('.intake')!.dataset.agency!;
 return {a,s:sessions.get(a)!};
}
async function priorities(a:string,s:ReturnType<typeof initial>){
 delete s.errors.ai;
 // Only catalogue identifiers and a closed industry category leave this request.
 const names=['SEO','AEO','GEO','Reddit Marketing'].filter(k=>s.values.purchased.toLowerCase().includes(k.toLowerCase()));
 if(!names.length)return;
 try{
   const result=await call(a,'recommend',{services:names,category:s.web.category});
   if(!result.priorities)throw Error();
   s.ai=result;
 }catch{s.errors.ai='No validated Gemini priorities returned. Your source evidence is still available.'}
}
actions({
 'intake.add':el=>{get(el).s.lines.push({name:'',quantity:'',quantityPeriod:''});rerender()},
 'intake.remove':el=>{get(el).s.lines.splice(Number(el.closest<HTMLElement>('[data-row]')!.dataset.row),1);rerender()},
 'intake.capture':(el,event)=>{
   const {s}=get(el),target=event.target as HTMLInputElement;
   const row=target.closest<HTMLElement>('[data-row]');
   if(row){s.lines[Number(row.dataset.row)][target.name as keyof Line]=target.value;return}
   if(target.name==='url')s.url=target.value;
   else if(target.name==='purchased'){s.ai=null;s.values.purchased=target.value}
   else if(target.name&&target.type!=='file')s.values[target.name]=target.value;
 },
 'intake.file':el=>{
   const {s}=get(el);
   const file=(el as HTMLInputElement).files?.[0];
   if(file){s.file=file;s.pdf=null;rerender()}
 },
 'intake.ai':async el=>{
   const {a,s}=get(el);if(s.busy||s.saving)return;
   s.busy=true;rerender();await priorities(a,s);s.busy=false;rerender();
 },
 'intake.analyze':async el=>{
   const {a,s}=get(el);
   if(s.busy||s.client)return;
   const file=s.file;
   if(!file||(file.type!=='application/pdf'&&!file.name.toLowerCase().endsWith('.pdf'))||!file.size||file.size>26214400)throw Error('Choose a signed PDF up to 25 MB.');
   const entered=String(new FormData(el as HTMLFormElement).get('url'));
   let url=entered;
   let invalid='';
   try{url=businessWebsite(entered).href}catch(e:any){invalid=e.message}
   if(s.web&&s.web.input!==url)s.web=null;
   s.busy=true;s.url=url;s.errors={};rerender();
   try{
     await Promise.all([
      s.web||(invalid?Promise.reject(Error(invalid)):call(a,'research',{url})).then(r=>{
       s.web={...r,input:url};Object.assign(s.values,websiteFields(r));
      }).catch(e=>{s.web=null;s.errors.web=e.message}).finally(rerender),
      s.pdf||accountApi<any>('/pilot?preview='+a,{method:'POST',pdf:file}).then(({result})=>{
       s.pdf=result;
       s.lines=result.facts.deliverables.map((x:any)=>({name:x.name,quantity:String(x.quantity),quantityPeriod:x.quantityPeriod}));
       Object.assign(s.values,contractFields(result));
      }).catch(e=>{s.pdf=null;s.errors.pdf=e.message}).finally(rerender)
     ]);
     if(sessions.get(a)===s&&s.web&&s.pdf)await priorities(a,s);
   }finally{s.busy=false;rerender()}
 },
 'intake.save':async el=>{
   const {a,s}=get(el),v=s.values;
   if(s.busy||s.saving||!s.web||!s.pdf||!s.file)return;
   const repo=operationalRepository(a);
   const current=()=>{if(sessions.get(a)!==s)throw Error('Session ended.')};
   s.failure='';s.saving=true;rerender();
   try{
     const items=reviewedItems(s.lines);
     v.delivery=items.map(x=>x.name+' × '+x.qty+' '+x.frequency).join('\n');
     if(new TextEncoder().encode(JSON.stringify([s.web,s.pdf,v,items])).length>400000)
       throw Error('The evidence exceeds the private draft limit. Use a shorter contract before saving.');
     const terms={legal:v.legal,start:v.start,end:v.end,fee:hundredths(v.fee),gst:hundredths(v.gst),tds:hundredths(v.tds),
       credit:v.credit,model:'defer',currency:v.currency,billing:v.billing};
     if(!v.name.trim())throw Error('Confirm the business name.');
     if(!s.client){
       const {client}=await accountApi<any>('/clients?agencyId='+a,{method:'POST',
        body:{attempt:s.attempt,name:v.name,legalName:v.legal,website:s.url,industry:v.industry,country:v.country}});
       s.client=client.id;
     }
     current();
     if(!s.project)s.project=await repo.createProject(s.client,v.name+' · Initial scope');
     current();
     if(!s.stored)s.stored=await repo.upload(s.project,'contract',s.file);
     current();
     const matchedServices=pilotServices.filter(svc=>{
       const low=String(v.purchased||'').toLowerCase();
       return svc==='Reddit Marketing'?/reddit/.test(low):low.includes(svc.toLowerCase());
     });
     if(!matchedServices.length&&items.length){
       matchedServices.push(items.some(x=>/reddit|thread|comment|subreddit/i.test(x.name))?'Reddit Marketing':'SEO');
     }
     const autoServices=matchedServices.map((svc,idx)=>{
       const tmpl=template(svc),pack=tmpl.packages[0];
       const svcItems=idx===0&&items.length?items:tmpl.packages[0].items.map(x=>({...x,frequency:'monthly'}));
       return {...pack,service:svc,package:pack.name,version:0,items:svcItems,stages:tmpl.stages};
     });
     const finding=s.web.profile?.overview?.value||'';
     const strategy=s.ai?.strategy||'Audit public competitor pages. Review audience questions and sentiment. Map search intent and gaps.';
     const draft:any={...s.web,url:s.url,client:s.client,review:v,analysis:s.pdf,file:s.stored,terms,
       requirements:[v.requirements,v.approval].filter(Boolean).join('\n'),services:autoServices,tasks:[],reviewedItems:items,
       finding,source:s.url,verified:!!finding,strategy,...s.ai};
     if(autoServices.length&&terms.start&&terms.end&&Date.parse(terms.end)>=Date.parse(terms.start)){
       try{draft.tasks=generate(draft);}catch{}
     }
     await call(a,'save',{revision:0,draft},s.project);
     current();sessions.delete(a);openScope(a,s.project);
   }catch(e:any){s.failure=(s.client?'Client saved. Resume this draft without creating another client. ':'')+e.message}
   finally{s.saving=false;rerender()}
 }
});
