// Netlify Function for AI SOW extraction, so the drag-and-drop/static deploy can use it too.
// Set ANTHROPIC_API_KEY in Netlify: Site configuration > Environment variables.
import { handleExtract } from '../../server/sowExtract.ts';

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return Response.json({ error: 'Use POST' }, { status: 405 });
  const body = await req.json().catch(() => null);
  const [status, out] = await handleExtract(body);
  return Response.json(out, { status, headers: { 'Cache-Control': 'no-store' } });
};

export const config = { path: '/api/ai/sow-extract' };
