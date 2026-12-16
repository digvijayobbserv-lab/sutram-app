import {compareDelivery,money} from './operationalAnswers.js';

                            

export function summarize(projects      ,from       ,to       ,today       ){
 const active=projects.filter(p=>p.status==='active'),views=active.map(p=>p.view);
 const work=views.flatMap(v=>v.work||[]).filter(t=>t.kind==='task'&&!['approved','cancelled'].includes(t.state));
 const tasks=work.filter(t=>!t.due||t.due>=from&&t.due<=to);
 const delivery=views.flatMap(v=>v.delivery||[]);
 const [period]=compareDelivery(delivery,from,to);
 const late=tasks.filter(t=>t.due&&t.due<today);
 const approvals=delivery.filter(d=>d.verified&&!d.accepted);
 const pipeline=views.flatMap(v=>v.pipeline||[]).filter(g=>!['won','lost'].includes(g.state));
 const services=[...new Set(views.flatMap(v=>v.purchased||[]))];
 const finance=views.filter(v=>v.finance);
 const totals           =[];
 for(const currency of new Set(finance.map(v=>v.currency))){
   const list=finance.filter(v=>v.currency===currency);
   const issued=list.flatMap(v=>v.invoices||[]).filter(i=>i.state==='historical'&&i.currency===currency);
   const inPeriod=issued.filter(i=>i.invoice_on>=from&&i.invoice_on<=to);
   const sum=(rows      ,field       )=>rows.some(v=>v[field]==null)?'Unavailable':money(currency,rows.reduce((n,v)=>n+Number(v[field]),0));
   totals.push(['Confirmed fee',sum(list,'fee')],['Scheduled revenue',sum(list,'expected')],['Invoiced',sum(inPeriod,'gross_minor')],['Collected on these invoices',sum(inPeriod,'collected')],['Outstanding · all invoices',sum(issued,'balance')]);
 }
 return {active,tasks,late,period,approvals,pipeline,services,totals};
}


//# sourceURL=src\core\portfolioMetrics.ts