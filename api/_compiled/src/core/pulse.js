import {compareDelivery} from './operationalAnswers.js';
                            
export function deliveryPulse(work      ,delivery      ,from       ,to       ){
 const tasks=work.filter(t=>t.kind==='task'&&t.state!=='cancelled'&&t.due>=from&&t.due<=to);
 const [p]=compareDelivery(delivery       ,from,to);
 const count=(state       )=>tasks.filter(t=>t.state===state).length;
 const verified=delivery.filter(d=>d.due>=from&&d.due<=to&&d.verified&&d.verified<=to);
 return [
 ['Planned units',p.contracted],['Verified units',p.verified],['Pending units',p.contracted-p.verified],
 ['Verified on time',verified.filter(d=>d.verified<=d.due).reduce((n,d)=>n+d.quantity,0)],
 ['Tasks due',tasks.length],['QA approved',count('approved')],['Awaiting QA',count('complete')],['Rework',count('rework')],
 ['Blocked open tasks',tasks.filter(t=>t.state==='open'&&t.ready===false).length]
 ];
}
export function pulseCsv(rows            ){
 return rows.map(row=>row.map(value=>{
   const s=String(value??'');
   return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
 }).join(',')).join('\r\n');
}


//# sourceURL=src\core\pulse.ts