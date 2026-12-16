import { getLlm } from './aiProvider.js';

                   
              
                 
                     
 

const count=(n       )=>Number.isSafeInteger(n)&&n>=0&&n<=10000;

export async function advice(body        ,env=process.env) {
  if(!body || !count(body.late) || !count(body.missing) || !Array.isArray(body.freeHours) ||
      body.freeHours.length>64 || !body.freeHours.every(h=>Number.isFinite(h)&&h>=-10000&&h<=168))
    throw Error('Invalid demonstration workload.');
  // Round down to half-hour slots. Never send names, role strings, IDs or free-text questions.
  const slots=body.freeHours.map(h=>Math.max(0,Math.floor(h*2)));
  const eligible=slots.flatMap((n,index)=>n>0?[index]:[]);
  const choices         =[];
  if(body.late) choices.push('Review overdue work in deadline order. Clear the earliest blocking prerequisite first.');
  if(body.missing) choices.push('Request missing evidence before counting delivery. Reserve time for independent QC.');
  if(!eligible.length) choices.push('No spare half-hour slot. Escalate the capacity gap and negotiate deadlines before adding work.');
  if(!body.late&&!body.missing&&eligible.length) choices.push('Protect time for upcoming approvals and compare the next delivery target with verified work.');
  if(body.late&&eligible.length) choices.push('Review a parallel task with the team lead. Check skills, estimated effort and deadlines before reassigning.');
  try {
    if(env.GEMINI_API_KEY){
      const {client,provider}=await getLlm(env);
      if(client&&provider==='gemini'){
        const {data}=await client.json                                   (
          'Choose the best next action by zero-based index. Suggest a candidate for lead review with available capacity, preferring more free slots. Return -1 only if nobody has a free slot.',
          [],JSON.stringify({late:body.late,missing:body.missing,halfHourSlots:slots,choices}),
          {type:'object',properties:{choice:{type:'integer'},staffIndex:{type:'integer'}},required:['choice','staffIndex']},{fast:true});
        if(Number.isInteger(data.choice)&&data.choice>=0&&data.choice<choices.length&&
          (eligible.length?eligible.includes(data.staffIndex):data.staffIndex===-1))
          return {method:'Live Gemini recommendation',tip:choices[data.choice],staffIndex:data.staffIndex===-1?null:data.staffIndex};
      }
    }
  } catch { /* Fail closed to fixed guidance without exposing provider diagnostics. */ }
  return {method:'Rules fallback',tip:choices[eligible.length?0:choices.length-1],
    staffIndex:eligible.length?slots.indexOf(Math.max(...slots)):null};
}


//# sourceURL=server\showAdvice.ts