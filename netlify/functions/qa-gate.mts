// Netlify Function for the AI QA Gate. Set ANTHROPIC_API_KEY in Site settings → Environment variables.
import { handleQaGate } from '../../server/qaGate.ts';
import { guardFetchRequest } from '../../server/aiGuard.ts';

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return Response.json({ ok: false, error: 'Use POST.' }, { status: 405 });
  const g = await guardFetchRequest(req, 'qa');
  if (!g.ok) return Response.json({ ok: false, error: g.error }, { status: g.status });
  try {
    const text = await req.text();
    if (text.length > 400_000) return Response.json({ ok: false, error: 'The post is too large.' }, { status: 413 });
    let body: unknown = null;
    try { body = JSON.parse(text); } catch { /* validated below */ }
    const out = await handleQaGate(body);
    return Response.json(out.body, { status: out.status, headers: { 'Cache-Control': 'no-store' } });
  } finally {
    g.release();
  }
};

export const config = { path: '/api/qa-gate' };
