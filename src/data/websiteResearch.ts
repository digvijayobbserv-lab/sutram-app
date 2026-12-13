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

export async function registrationResearch(url:string):Promise<WebsiteResearchResult>{
  const response=await fetch('/api/registration/research',{
    method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
    headers:{'Content-Type':'application/json','X-Sutram-Registration':'1'},
    body:JSON.stringify({url}),signal:AbortSignal.timeout(16000)
  });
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
