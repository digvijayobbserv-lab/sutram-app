import type { WebsiteResearch } from '../core/research.ts';

export interface WebsiteResearchResult {
  research: WebsiteResearch;
  model: string;
  logoDataUrl?: string;
  logoWarning?: string;
}

export async function researchWebsite(url: string): Promise<WebsiteResearchResult> {
  const response = await fetch('/api/ai/website-research', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  let result: { research?: WebsiteResearch; model?: string; logoDataUrl?: string; logoWarning?: string; error?: string };
  try { result = await response.json(); }
  catch { throw new Error(`Website research returned an unreadable response (HTTP ${response.status}).`); }
  if (!response.ok) throw new Error(result.error || `Website research failed (HTTP ${response.status}).`);
  if (!result.research || typeof result.research.sourceUrl !== 'string' || !result.research.sourceUrl) {
    throw new Error('Website research returned an incomplete result.');
  }
  return { research: result.research, model: result.model || '', logoDataUrl: result.logoDataUrl, logoWarning: result.logoWarning };
}
