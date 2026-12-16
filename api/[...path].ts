import type { IncomingMessage, ServerResponse } from 'node:http';

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const ch of req) chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch));
  return Buffer.concat(chunks);
}

function toWebRequest(req: IncomingMessage, bodyBuf: Buffer): Request {
  const proto = (req.headers['x-forwarded-proto'] as string) || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost';
  const rawPath = req.url || '/';
  const url = `${proto}://${host}${rawPath.startsWith('/') ? rawPath : '/' + rawPath}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined) continue;
    headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  }
  const method = (req.method || 'GET').toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD' && bodyBuf.length > 0;
  return new Request(url, { method, headers, body: hasBody ? new Uint8Array(bodyBuf) : undefined });
}

async function sendWebResponse(res: ServerResponse, webRes: Response): Promise<void> {
  res.statusCode = webRes.status;
  webRes.headers.forEach((v, k) => res.setHeader(k, v));
  const buf = Buffer.from(await webRes.arrayBuffer());
  res.end(buf);
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const bodyBuf = await readBody(req);
    const webReq = toWebRequest(req, bodyBuf);
    const path = new URL(webReq.url).pathname;
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '0.0.0.0';

    let out: Response;
    if (path.startsWith('/api/accounts/')) {
      const { handleAccounts } = await import('../server/accounts.ts');
      out = await handleAccounts(webReq);
    } else if (path === '/api/registration/research') {
      const { handleRegistrationResearch } = await import('../server/registrationResearch.ts');
      out = await handleRegistrationResearch(webReq, ip);
    } else if (
      path === '/api/ai/onboard-analyze' ||
      path === '/api/ai/sow-extract' ||
      path === '/api/ai/website-research' ||
      path === '/api/qa-gate'
    ) {
      if (webReq.method !== 'POST') {
        out = Response.json({ error: 'Use POST' }, { status: 405 });
      } else {
        const { guardFetchRequest } = await import('../server/aiGuard.ts');
        const purpose =
          path === '/api/ai/onboard-analyze'
            ? 'onboard'
            : path === '/api/ai/sow-extract'
              ? 'sow'
              : path === '/api/ai/website-research'
                ? 'research'
                : 'qa';
        const g = await guardFetchRequest(webReq, purpose);
        if (!g.ok) {
          out = Response.json({ error: g.error }, { status: g.status });
        } else {
          try {
            const parsed = JSON.parse(bodyBuf.toString('utf8') || 'null');
            if (path === '/api/ai/onboard-analyze') {
              const { handleOnboardAnalyze } = await import('../server/onboardAnalyze.ts');
              const [status, data] = await handleOnboardAnalyze(parsed);
              out = Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
            } else if (path === '/api/ai/sow-extract') {
              const { handleExtract } = await import('../server/sowExtract.ts');
              const [status, data] = await handleExtract(parsed);
              out = Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
            } else if (path === '/api/ai/website-research') {
              const { handleWebsiteResearch } = await import('../server/websiteResearch.ts');
              const [status, data] = await handleWebsiteResearch(parsed);
              out = Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
            } else {
              const { handleQaGate } = await import('../server/qaGate.ts');
              const qa = await handleQaGate(parsed);
              out = Response.json(qa.body, { status: qa.status, headers: { 'Cache-Control': 'no-store' } });
            }
          } catch {
            out = Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
          } finally {
            g.release();
          }
        }
      }
    } else {
      out = Response.json({ error: 'Not found', path }, { status: 404 });
    }

    await sendWebResponse(res, out);
  } catch (err) {
    console.error('[api] unhandled error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Server error' }));
  }
}
