import { aiFetch } from '../app/aiFetch.ts';
import type { WebsiteResearch } from '../core/research.ts';

export interface WebsiteResearchResult {
  research: WebsiteResearch;
  model: string;
  logoDataUrl?: string;
  logoWarning?: string;
}

export async function researchWebsite(url: string): Promise<WebsiteResearchResult> {
  const response = await aiFetch('/api/ai/website-research', { url });
  return readResult(response);
}

export async function registrationResearch(url:string,manual=false,progress=(stage:number)=>{}):Promise<WebsiteResearchResult>{
  const response=await fetch('/api/registration/research',{
    method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json','X-Sutram-Registration':'1',Accept:'application/x-ndjson'},
    body:JSON.stringify({url,manual}),signal:AbortSignal.timeout(80000)
  });
  if(response.headers.get('content-type')?.includes('ndjson')&&response.body){
    const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
    let raw='';
    for(;;){
      const {value,done}=await reader.read();
      if(done)throw Error('Research interrupted. Please retry.');
      raw+=value;
      const lines=raw.split('\n');raw=lines.pop()!;
      for(const line of lines){
        const item=JSON.parse(line);
        if(item.error)throw Error(item.error);
        if(item.research)return readResult(Response.json(item));
        if(Number.isInteger(item.stage))progress(item.stage);
      }
    }
  }
  return readResult(response);
}

async function readResult(response:Response):Promise<WebsiteResearchResult>{
  let result: { research?: WebsiteResearch; model?: string; logoDataUrl?: string; logoWarning?: string; error?: string };
  try { result = await response.json(); }
  catch { throw new Error(`Website research returned an unreadable response (HTTP ${response.status}).`); }
  if (!response.ok) throw new Error(result.error || `Website research failed (HTTP ${response.status}).`);
  if (!result.research || typeof result.research.sourceUrl !== 'string' || !result.research.sourceUrl) {
    throw new Error('Website research returned an incomplete result.');
  }
  return { research: result.research, model: result.model || '', logoDataUrl: result.logoDataUrl, logoWarning: result.logoWarning };
}
