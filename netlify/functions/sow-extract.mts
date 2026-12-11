// Netlify Function for AI SOW extraction, so the drag-and-drop/static deploy can use it too.
// Set ANTHROPIC_API_KEY in Netlify: Site configuration > Environment variables.
import { handleExtract } from '../../server/sowExtract.ts';
import { guardFetchRequest } from '../../server/aiGuard.ts';

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return Response.json({ error: 'Use POST' }, { status: 405 });
  const g = await guardFetchRequest(req, 'sow');
  if (!g.ok) return Response.json({ error: g.error }, { status: g.status });
  try {
    const body = await req.json().catch(() => null);
    const [status, out] = await handleExtract(body);
    return Response.json(out, { status, headers: { 'Cache-Control': 'no-store' } });
  } finally {
    g.release();
  }
};

export const config = { path: '/api/ai/sow-extract' };
