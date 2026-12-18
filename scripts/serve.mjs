// Minimal static file server for dist/ (no dependencies). Usage: node scripts/serve.mjs [port]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname, normalize, dirname } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const envFile = join(root, '..', '.env');
// --rehearsal runs the local rehearsal workspace (operational demo) even when .env selects Supabase accounts.
// Environment variables that are already set win over .env, so this override sticks.
if (process.argv.includes('--rehearsal')) process.env.SUTRAM_AUTH_MODE = 'local';
if (typeof process.loadEnvFile === 'function' && existsSync(envFile)) process.loadEnvFile(envFile);
if(process.argv.includes('--workspace')){
  if(process.argv.includes('--rehearsal')||process.argv.includes('--presentation')||process.env.SUTRAM_ENVIRONMENT!=='staging')
    throw Error('Approved workspace mode requires a separate staging server.');
  process.env.SUTRAM_AUTH_MODE='production';
  process.env.SUTRAM_OPERATIONS='enabled';
  process.env.SUTRAM_WORKSPACE_ACCESS='approved';
  process.env.SUTRAM_TASK_ASSIGNMENT='enabled';
}
const presentation=process.argv.includes('--presentation');
const portArg = process.argv.slice(2).find((a) => /^\d+$/.test(a));
const port = Number(portArg || process.env.PORT || 5173);
// Production account mode calls Supabase Auth from the browser; allow exactly that origin.
const supabaseOrigin = (() => {
  try { return new URL(process.env.SUPABASE_URL || '').origin; } catch { return ''; }
})();
const connectSrc = process.env.SUTRAM_AUTH_MODE === 'production' && supabaseOrigin.startsWith('https://')
  ? `'self' ${supabaseOrigin}`
  : "'self'";
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.png': 'image/png', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' };

// One guard for every AI endpoint: same-origin, signed-in agency member (production) or this
// computer only (local rehearsal), per-agency limits. See server/aiGuard.ts.
const { createAiGuard } = await import('../server/aiGuard.ts');
const aiGuard = createAiGuard({
  mode: process.env.SUTRAM_AUTH_MODE === 'production' ? 'production' : 'local',
  allowRemote: process.env.SUTRAM_AI_ALLOW_REMOTE === '1',
  perMinute: Number(process.env.SUTRAM_AI_PER_MINUTE) || 8,
  perDay: Number(process.env.SUTRAM_AI_DAILY_LIMIT) || 60,
  maxConcurrent: Number(process.env.SUTRAM_AI_MAX_CONCURRENT) || 3,
  verify: async (authorization, agencyId) => {
    const { verifyAgencyMember } = await import('../server/accounts.ts');
    const out = await verifyAgencyMember(new Request('http://localhost/api/ai', { headers: { authorization } }), agencyId);
    if (!(out instanceof Response)) return out;
    let error = 'Access denied.';
    try { error = (await out.json()).error || error; } catch { /* keep default */ }
    return { status: out.status, error };
  },
});
const AI_PURPOSE = { '/api/ai/onboard-analyze': 'onboard', '/api/ai/sow-extract': 'sow', '/api/ai/website-research': 'research', '/api/qa-gate': 'qa' };
async function guardAi(req, purpose) {
  const result = await aiGuard.authorize({ headers: req.headers, remoteAddress: req.socket.remoteAddress || '' }, purpose);
  console.log(`[ai] ${purpose} ${result.ok ? `agency=${result.caller.tenant} role=${result.caller.role} allowed` : `denied ${result.status}`}`);
  return result;
}

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
};

// POST /api/ai/sow-extract — AI SOW extraction (server/sowExtract.ts). Loaded lazily so the
// static app still runs when the Anthropic SDK is not installed or no API key is set.
async function handleApi(req, res, url) {
  const send = (status, body) => {
    res.writeHead(status, { ...securityHeaders, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  if (presentation) {
    if(!['/api/show-contract','/api/show-advice','/api/show-pitch'].includes(url.pathname)||
      req.method!=='POST'||req.headers.origin!=='http://127.0.0.1:'+port||
      !req.headers['content-type']?.startsWith('application/json'))return send(403,{});
    const gate=await guardAi(req,'onboard');
    if(!gate.ok)return send(gate.status,{});
    try {
      let raw='';
      for await(const chunk of req){raw+=chunk;if(raw.length>3000)return send(413,{});}
      const mod=await import('../server/presentation.ts');
      return send(200,await mod.showcase(url.pathname,JSON.parse(raw)));
    }catch{return send(422,{});}
    finally{gate.release();}
  }
  if(url.pathname==='/api/registration/research'){
    if(req.method!=='POST'||![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host))return send(403,{error:'Invalid registration request.'});
    const {handleRegistrationResearch}=await import('../server/registrationResearch.ts');
    const request=new Request('http://'+req.headers.host+url.pathname,{
      method:'POST',headers:req.headers,body:Readable.toWeb(req),duplex:'half'
    });
    const result=await handleRegistrationResearch(request,req.socket.remoteAddress);
    if(result.headers.get('content-type')==='application/x-ndjson'){
      res.writeHead(result.status,{...securityHeaders,...Object.fromEntries(result.headers)});
      Readable.fromWeb(result.body).pipe(res);
      return;
    }
    return send(result.status,await result.json());
  }
  const isSow = url.pathname === '/api/ai/sow-extract';
  const isResearch = url.pathname === '/api/ai/website-research';
  const isOnboard = url.pathname === '/api/ai/onboard-analyze';
  if (
    url.pathname.startsWith('/api/accounts/') ||
    url.pathname.startsWith('/api/content/') ||
    url.pathname.startsWith('/api/execution/') ||
    url.pathname.startsWith('/api/growth/') ||
    url.pathname.startsWith('/api/intelligence/') ||
    url.pathname.startsWith('/api/integrations/') ||
    url.pathname.startsWith('/api/approvals/') ||
    url.pathname.startsWith('/api/public/') ||
    url.pathname.startsWith('/api/mcp/') ||
    url.pathname.startsWith('/api/client/') ||
    url.pathname.startsWith('/api/onboarding/') ||
    url.pathname.startsWith('/api/meetings/') ||
    url.pathname.startsWith('/api/finance/') ||
    url.pathname.startsWith('/api/ask/') ||
    url.pathname === '/api/ai/check-scope-creep' ||
    url.pathname === '/api/ai/quality-check'
  ) {
    let mod;
    try { mod = await import('../server/accounts.ts'); }
    catch (e) {
      console.error('[accounts] could not load', e.message);
      return send(503, { error: 'Supabase account services could not be loaded.' });
    }
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) headers.set(key, value.join(', '));
      else if (value) headers.set(key, value);
    }
    headers.delete('x-nf-client-connection-ip');
    if (req.socket.remoteAddress) headers.set('x-forwarded-for', req.socket.remoteAddress);
    let request;
    try {
      const reqHost = req.headers.host || `localhost:${port}`;
      request = new Request(`http://${reqHost}${url.pathname}${url.search}`, {
        method: req.method,
        headers,
        ...(req.method === 'GET' || req.method === 'HEAD' ? {} : { body: Readable.toWeb(req), duplex: 'half' }),
      });
    } catch { return send(400, { error: 'Could not read the account request.' }); }
    const accountResponse = await mod.handleAccounts(request);
    res.writeHead(accountResponse.status, Object.fromEntries(accountResponse.headers.entries()));
    if (accountResponse.headers.get('content-type')?.includes('text/event-stream') && accountResponse.body) {
      Readable.fromWeb(accountResponse.body).pipe(res);
      return;
    }
    res.end(Buffer.from(await accountResponse.arrayBuffer()));
    return;
  }
  if (!isSow && !isResearch && !isOnboard) return send(404, { error: 'Not found' });
  if (req.method !== 'POST') return send(405, { error: 'Use POST' });
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) return send(415, { error: 'Send JSON' });
  const gate = await guardAi(req, AI_PURPOSE[url.pathname]);
  if (!gate.ok) return send(gate.status, { error: gate.error });
  try {
    return await runAi(req, send, isSow, isResearch, isOnboard);
  } finally {
    gate.release();
  }
}

async function runAi(req, send, isSow, isResearch, isOnboard) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > (isSow || isOnboard ? 15 * 1024 * 1024 : 5_000)) return send(413, { error: isSow || isOnboard ? 'The file is larger than 10 MB.' : 'The website research request is too large.' });
    chunks.push(c);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return send(400, { error: 'Invalid JSON' });
  }
  if (isOnboard) {
    let mod;
    try { mod = await import('../server/onboardAnalyze.ts'); }
    catch (e) {
      console.error('[onboard-analyze] could not load', e.message);
      return send(503, { error: 'Client onboarding analysis could not be loaded on this server.' });
    }
    const [status, out] = await mod.handleOnboardAnalyze(body);
    return send(status, out);
  }
  if (isResearch) {
    let mod;
    try { mod = await import('../server/websiteResearch.ts'); }
    catch (e) {
      console.error('[website-research] could not load', e.message);
      return send(503, { error: 'Website research is not installed on this server. Run npm install, then restart.' });
    }
    const [status, out] = await mod.handleWebsiteResearch(body);
    return send(status, out);
  }
  let mod;
  try { mod = await import('../server/sowExtract.ts'); }
  catch (e) {
    console.error('[sow-extract] could not load', e.message);
    return send(503, { error: 'AI extraction is not installed on this server. Run npm install, then restart.' });
  }
  const [status, out] = await mod.handleExtract(body);
  send(status, out);
}

// AI QA Gate endpoint (server/qaGate.ts). Loaded lazily so the static app still runs without the SDK installed.
const API_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
async function qaGateRoute(req, res) {
  if (req.method !== 'POST') { res.writeHead(405, { ...API_HEADERS, Allow: 'POST' }).end(JSON.stringify({ ok: false, error: 'Use POST.' })); return; }
  const gate = await guardAi(req, 'qa');
  if (!gate.ok) { res.writeHead(gate.status, API_HEADERS).end(JSON.stringify({ ok: false, error: gate.error })); return; }
  try { await qaGateRun(req, res); } finally { gate.release(); }
}
async function qaGateRun(req, res) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > 400_000) { res.writeHead(413, API_HEADERS).end(JSON.stringify({ ok: false, error: 'The post is too large.' })); return; }
    chunks.push(c);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { body = null; }
  let handleQaGate;
  try { ({ handleQaGate } = await import('../server/qaGate.ts')); }
  catch (e) { console.error(e); res.writeHead(503, API_HEADERS).end(JSON.stringify({ ok: false, error: 'The AI QA Gate needs `npm install` on the server.' })); return; }
  const out = await handleQaGate(body);
  res.writeHead(out.status, API_HEADERS).end(JSON.stringify(out.body));
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    if(presentation){
      if(!process.argv.includes('--rehearsal')||req.headers.host!=='127.0.0.1:'+port){res.writeHead(403).end();return;}
      if(url.pathname==='/show'){
        const page=(await readFile(join(root,'tool.html'),'utf8')).replace('/js/app/main.js','/js/app/presentation.js');
        res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store',
          'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; connect-src 'self'"});
        return res.end(page);
      }
      if(!url.pathname.startsWith('/api/show-')&&!/^\/(js\/|assets\/|styles\.css$)/.test(url.pathname)){res.writeHead(404).end();return;}
    }
    if (url.pathname === '/api/qa-gate') { await qaGateRoute(req, res); return; }
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method === 'POST') { res.writeHead(503, {'Content-Type':'text/plain; charset=utf-8'}).end('Contact submission is not enabled locally. Deploy to Netlify and enable Forms.'); return; }
    let path = normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '');
    if (path.includes('..')) { res.writeHead(400).end('Bad request'); return; }
    let file = join(root, path || 'index.html');
    const s = await stat(file).catch(() => null);
    if (!s) { res.writeHead(404).end('Not found'); return; }
    else if (s.isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': types[extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': `default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src ${connectSrc}; frame-ancestors 'none'`,
    });
    res.end(body);
  } catch (e) {
    res.writeHead(500).end('Server error');
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Sutram running at http://localhost:${port}`);
  if (process.env.CRON_SECRET && process.env.SUTRAM_AUTH_MODE === 'production') {
    setInterval(async () => {
      try {
        const mod = await import('../server/accounts.ts');
        await mod.handleAccounts(
          new Request(`http://localhost:${port}/api/integrations/teams/cron`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
          }),
        );
      } catch {
        // Silent background cron guard
      }
    }, 15 * 60 * 1000).unref();
  }
});
