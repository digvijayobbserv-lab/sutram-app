import { handleWebsiteResearch } from '../../server/websiteResearch.ts';
import { guardFetchRequest } from '../../server/aiGuard.ts';

const recent = new Map<string, number[]>();
function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (recent.get(ip) || []).filter((time) => now - time < 60_000);
  hits.push(now);
  recent.set(ip, hits);
  return hits.length > 10;
}

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return Response.json({ error: 'Use POST' }, { status: 405 });
  const g = await guardFetchRequest(req, 'research');
  if (!g.ok) return Response.json({ error: g.error }, { status: g.status });
  try {
    const ip = req.headers.get('x-nf-client-connection-ip') || 'unknown';
    if (isRateLimited(ip)) return Response.json({ error: 'Too many website research requests in a minute. Wait and try again.' }, { status: 429 });
    let raw: string;
    try { raw = await req.text(); }
    catch { return Response.json({ error: 'Could not read the website research request.' }, { status: 400 }); }
    if (new TextEncoder().encode(raw).byteLength > 5_000) return Response.json({ error: 'The website research request is too large.' }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(raw); }
    catch { return Response.json({ error: 'Invalid JSON request.' }, { status: 400 }); }
    const [status, out] = await handleWebsiteResearch(body);
    return Response.json(out, { status, headers: { 'Cache-Control': 'no-store' } });
  } finally {
    g.release();
  }
};

export const config = { path: '/api/ai/website-research' };
