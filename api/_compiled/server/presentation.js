import {getLlm} from './aiProvider.js';
import {recommend,research,inspectPages} from './pilot.js';
import {services} from '../src/core/pilot.js';
import {scenarios,sample} from '../src/core/presentation.js';

export async function showcase(path       ,input    ,env=process.env){
  if(path==='/api/show-advice')return (await import('./showAdvice.js')).advice(input,env);
  if(path==='/api/show-pitch'){
    const {service,type}=input;
    if(!services.includes(service)||!['upsell','cross','renewal'].includes(type))throw Error();
    const {client,provider}=await getLlm(env);
    if(client&&provider==='gemini'){
      const {data}=await client.json     ('Write one short invitation to discuss a measured service experiment. No invented facts, figures, rankings, guarantees, links or sales claims.',[],
        JSON.stringify({service,type}),{type:'object',properties:{pitch:{type:'string'}},required:['pitch']},{fast:true});
      if(typeof data.pitch==='string'&&data.pitch.length<=500&&!/\d|guarantee|promise|https?:/i.test(data.pitch))return {pitch:data.pitch};
    }
    throw Error();
  }
  if(path!=='/api/show-contract')throw Error();
  const text=sample(input.id);
  const doc=inspectPages([text]);
  const scope=scenarios[input.id                          ];
  const strategy=await recommend(scope.services,env);
  let website='Public research unavailable';
  if(input.url)try{
    const data=await research(input.url);
    website=data.source+' · '+data.observed+' · '+(data.profile.overview.value||'No overview available');
  }catch{}
  return {text,strategy,website,pages:doc.pages,missing:doc.missing,terms:doc.facts.paymentTermsDays?.value};
}


//# sourceURL=server\presentation.ts