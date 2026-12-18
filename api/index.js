import { Readable } from 'node:stream';
import { handleAccounts } from './_compiled/server/accounts.js';
import { handleRegistrationResearch } from './_compiled/server/registrationResearch.js';
import { handleOnboardAnalyze } from './_compiled/server/onboardAnalyze.js';
import { handleExtract } from './_compiled/server/sowExtract.js';
import { handleWebsiteResearch } from './_compiled/server/websiteResearch.js';
import { handleQaGate } from './_compiled/server/qaGate.js';
import { guardFetchRequest } from './_compiled/server/aiGuard.js';

async function readBody(req) {
  const chunks = [];
  for await (const ch of req) chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch));
  return Buffer.concat(chunks);
}

function toWebRequest(req, bodyBuf) {
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost';
  const rawUrl = req.url || '/';
  const parsed = new URL(`${proto}://${host}${rawUrl.startsWith('/') ? rawUrl : '/' + rawUrl}`);
  const rewrittenPath = parsed.searchParams.get('__path');
  if (rewrittenPath) {
    parsed.searchParams.delete('__path');
    parsed.pathname = rewrittenPath.startsWith('/') ? rewrittenPath : '/' + rewrittenPath;
  }
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined) continue;
    headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  }
  const method = (req.method || 'GET').toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD' && bodyBuf.length > 0;
  return new Request(parsed.toString(), { method, headers, body: hasBody ? new Uint8Array(bodyBuf) : undefined });
}

async function sendWebResponse(res, webRes) {
  res.statusCode = webRes.status;
  webRes.headers.forEach((v, k) => res.setHeader(k, v));
  if (webRes.headers.get('content-type')?.includes('text/event-stream') && webRes.body) {
    Readable.fromWeb(webRes.body).pipe(res);
    return;
  }
  const buf = Buffer.from(await webRes.arrayBuffer());
  res.end(buf);
}

export default async function handler(req, res) {
  try {
    const method = (req.method || 'GET').toUpperCase();
    const bodyBuf = method === 'GET' || method === 'HEAD' ? Buffer.alloc(0) : await readBody(req);
    const webReq = toWebRequest(req, bodyBuf);
    const path = new URL(webReq.url).pathname;
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '0.0.0.0';

    let out;
    if (
      path.startsWith('/api/accounts/') ||
      path.startsWith('/api/content/') ||
      path.startsWith('/api/execution/') ||
      path.startsWith('/api/growth/') ||
      path.startsWith('/api/intelligence/') ||
      path.startsWith('/api/integrations/') ||
      path.startsWith('/api/approvals/') ||
      path.startsWith('/api/public/') ||
      path.startsWith('/api/mcp/') ||
      path.startsWith('/api/client/') ||
      path.startsWith('/api/onboarding/') ||
      path.startsWith('/api/meetings/') ||
      path.startsWith('/api/finance/') ||
      path.startsWith('/api/ask/') ||
      path === '/api/ai/check-scope-creep' ||
      path === '/api/ai/quality-check'
    ) {
      out = await handleAccounts(webReq);
    } else if (path === '/api/registration/research') {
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
              const [status, data] = await handleOnboardAnalyze(parsed);
              out = Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
            } else if (path === '/api/ai/sow-extract') {
              const [status, data] = await handleExtract(parsed);
              out = Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
            } else if (path === '/api/ai/website-research') {
              const [status, data] = await handleWebsiteResearch(parsed);
              out = Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
            } else {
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
