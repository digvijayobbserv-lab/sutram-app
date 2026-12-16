// Keep public business suggestions separate from contractual commitments.
export function websiteFields(result    ){
 const p=result.profile;
 return {name:p.companyName.value||'',industry:p.industry.value||'',business:p.overview.value||'',
   offers:p.productsServices.value?.join(', ')||p.business?.facts?.targets?.values?.join(', ')||'',country:p.business.facts.country.values[0]||''};
}
export function contractFields(result    ){
 const f=result.facts;
 const lines=(items      )=>items.map(x=>x.text).join('\n');
  return {...Object.fromEntries(Object.entries(result.extra||{}).map(([key,x]    )=>[key,x.values.length===1?x.values[0]:''])),
   legal:f.clientName.value||'',start:f.startDate.value||'',end:f.endDate.value||'',
   purchased:f.services.value?.join(', ')||'',fee:String(f.monthlyFee.value??''),currency:f.currency.value||'',
   gst:/\b(?:IGST|GST)\b/i.test(f.taxRate.sourceQuote)?String(f.taxRate.value??''):'',tds:String(result.tds??''),credit:String(f.paymentTermsDays.value??''),
   billing:[f.billingModel.value,f.billingFrequency.value,lines(f.billingTerms)].filter(Boolean).join('\n'),
   approval:lines(f.approvals),requirements:lines(f.responsibilities),
   delivery:f.deliverables.map((d    )=>d.name+' × '+d.quantity+' '+d.quantityPeriod.replaceAll('_',' ')).join('\n')};
}
export const periods                      ={per_month:'Monthly',per_week:'Weekly',per_quarter:'Quarterly',per_contract_term:'Per contract',one_time:'Once',daily:'Daily',event:'On event'};
                                                                     
export function reviewedItems(lines       ){
 return lines.map(({name,quantity,quantityPeriod})=>{
   const frequency                      ={per_month:'monthly',per_week:'weekly',per_quarter:'quarterly',per_contract_term:'once',one_time:'once',daily:'daily',event:'event'};
   if(!name.trim()||!/^\d+$/.test(quantity)||Number(quantity)<1||Number(quantity)>100000||!Object.hasOwn(frequency,quantityPeriod))
     throw Error('Check each deliverable, quantity and frequency before saving.');
   return {name:name.trim(),qty:Number(quantity),frequency:frequency[quantityPeriod]};
 });
}
export function hundredths(raw       ){
 const clean=String(raw||'').trim().replace(/,/g,'').replace(/\s*%$/,'');
 if(clean==='')return null;
 if(!/^\d+(\.\d{1,2})?$/.test(clean))throw Error('Use positive amounts with at most two decimal places.');
 const [whole,part='']=clean.split('.');
 const value=Number(whole+part.padEnd(2,'0'));
 if(!Number.isSafeInteger(value))throw Error('Amount exceeds the supported range.');
 return String(value);
}
export function proposeTeam(tasks      ,staff      ){
 const remaining=new Map(staff.map(x=>[x.user,Number(x.free)]));
 return tasks.map(job=>{
   const skills=String(job.skills||'').toLowerCase().split(',').map(s=>s.trim());
   const match=staff.filter(x=>x.user&&job.minutes>0&&remaining.get(x.user) >=job.minutes&&skills.every(k=>k&&x.skills?.includes(k)))
    .sort((a,b)=>remaining.get(b.user) -remaining.get(a.user) ||a.user.localeCompare(b.user))[0];
   if(match)remaining.set(match.user,remaining.get(match.user) -job.minutes);
   return match?.name||'No eligible team member';
 });
}


//# sourceURL=src\core\clientReview.ts