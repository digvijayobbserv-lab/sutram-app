                                                           

export const identity=(value       )=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();

export function previewTeam(table                ,existing                                                                                   =[]){
 const problems         =[];
 const cell=(t                ,row         ,key                                 )=>row[t.mapping[key]??-1]?.trim()||'';
 const people=new Map                    ();
 const bind=(value       ,key       )=>{
   const ref=identity(value);if(!ref)return;
   const ids=people.get(ref)||new Set        ();ids.add(key);people.set(ref,ids);
 };
 for(const e of existing)for(const ref of [e.name,e.employee_code,e.work_email])if(ref)bind(ref,e.source_key);
 const seen=new Set        ();
 const rows=table.rows.flatMap((row,i)=>{
   const at=(k                                 )=>cell(table,row,k);
   const name=at('name'),department=at('team'),designation=at('jobTitle'),employeeCode=at('employeeCode'),workEmail=identity(at('officialEmail'));
   if(!name&&!department&&!designation&&!employeeCode&&!workEmail&&!at('manager'))return [];
   const sourceKey=identity(employeeCode||workEmail),prefix='Row '+(i+table.headerRow+2);
   const missing=[!name&&'name',!department&&'department',!designation&&'designation',!sourceKey&&'employee ID or email'].filter(Boolean);
   if(missing.length)problems.push(`${prefix}${name?` (${name})`:''} is missing: ${missing.join(', ')}.`);
   if(workEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(workEmail))problems.push(prefix+' has an invalid email.');
   for(const id of new Set([identity(employeeCode),workEmail].filter(Boolean))){
     if(seen.has(id)||[...(people.get(id)||[])].some(key=>key!==sourceKey))problems.push(prefix+' has a duplicate or conflicting identity.');
     seen.add(id);bind(id,sourceKey);
   }
   bind(name,sourceKey);
   return [{name,department,designation,workEmail,employeeCode,sourceKey,manager:at('manager'),managerKey:'',serviceGroups:at('serviceGroup').split(/[,;]/).map(x=>x.trim()).filter(Boolean)}];
 });
 const mapped=new Map(rows.map(r=>[r.sourceKey,r]));
 function resolve(value       ){
   const keys=people.get(identity(value));
   return keys?.size===1?[...keys][0]:'';
 }
 for(const r of rows)if(r.manager){
   r.managerKey=resolve(r.manager);
   if(!r.managerKey)problems.push('Reporting manager missing or ambiguous. Use a unique employee ID.');
 }
 for(const r of rows){
   const chain=new Set([r.sourceKey]);let k=r.managerKey;
   while(k){
     if(chain.has(k)){problems.push('Reporting hierarchy contains a cycle.');break}
     chain.add(k);k=mapped.get(k)?.managerKey||'';
   }
 }
 const ref=table.allocations;
 if(ref)for(const row of ref.rows){
   const key=resolve(cell(ref,row,'employeeCode')||cell(ref,row,'officialEmail')||cell(ref,row,'name'));
   const person=mapped.get(key),service=cell(ref,row,'serviceGroup');
   if(!person||!service){problems.push('Check Project Allocation employee reference and service group.');continue}
   if(!person.serviceGroups.some(x=>identity(x)===identity(service)))person.serviceGroups.push(service);
 }
 return {rows,problems};
}


//# sourceURL=src\core\teamImport.ts