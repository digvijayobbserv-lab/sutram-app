// Access control and usage limits for every AI endpoint (/api/ai/*, /api/qa-gate).
//
// - Same-origin only: a POST must come from a Sutram page served by this server, so another
//   website cannot drive the AI (and spend the API key) through a visitor's browser.
// - Production accounts (SUTRAM_AUTH_MODE=production): a verified Supabase session with an
//   active role in the agency named by X-Sutram-Agency (checked server-side; never trusted
//   from the browser).
// - Local rehearsal: the workspace lives in the browser, so there is no server identity;
//   requests are accepted from this computer only (loopback), unless SUTRAM_AI_ALLOW_REMOTE=1.
// - Tenant isolation: every limit and log line is keyed by agency; handlers are stateless and
//   never share results between agencies.
// - Usage limits: per agency+user per minute, per agency per day, and concurrent calls overall.

                                                              

const PLANNERS = ['platform_owner', 'super_admin', 'account_manager', 'project_manager'];
const ROLES                                 = {
  onboard: new Set(PLANNERS),
  sow: new Set(PLANNERS),
  research: new Set(PLANNERS),
  qa: new Set([...PLANNERS, 'qa_exec', 'seo_tl', 'content_tl', 'tech_tl', 'outreach_tl']),
};

                               
                                                         
                        
 

                                                                                                        
                         
                                                       
                                                 

                               
                               
                        
                     
                  
                         
                                                                                    
                                                                                                                                  
                     
 

const TENANT = /^[A-Za-z0-9_-]{3,64}$/;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function header(req              , name        )         {
  const v = req.headers[name];
  return (Array.isArray(v) ? v[0] : v || '').trim();
}

function sameOrigin(req              )          {
  const host = header(req, 'host');
  const origin = header(req, 'origin');
  const site = header(req, 'sec-fetch-site');
  if (site && site !== 'same-origin') return false;
  if (!origin) return site === 'same-origin';
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function createAiGuard(opts              ) {
  const perMinute = opts.perMinute ?? 8;
  const perDay = opts.perDay ?? 60;
  const maxConcurrent = opts.maxConcurrent ?? 3;
  const now = opts.now || Date.now;
  const minute = new Map                  ();
  const daily = new Map                                        ();
  let inFlight = 0;

  async function authorize(req              , purpose           )                       {
    const deny = (status        , error        )              => ({ ok: false, status, error });
    if (!sameOrigin(req)) return deny(403, 'AI requests must come from the Sutram app.');
    const tenant = header(req, 'x-sutram-agency');
    if (!TENANT.test(tenant)) return deny(400, 'Your agency could not be identified. Reload the page and sign in again.');

    let caller          ;
    if (opts.mode === 'production') {
      const auth = header(req, 'authorization');
      if (!/^Bearer\s+\S+/i.test(auth)) return deny(401, 'Sign in with a verified Sutram account.');
      if (!opts.verify) return deny(503, 'Account verification is not available on this server.');
      const member = await opts.verify(auth, tenant);
      if ('status' in member) return deny(member.status, member.error);
      caller = { tenant, userId: member.id, role: member.role, mode: 'production' };
    } else {
      if (!opts.allowRemote && !LOOPBACK.has(req.remoteAddress)) return deny(403, 'AI analysis in the local rehearsal is available only on this computer.');
      const userId = header(req, 'x-sutram-user').slice(0, 64) || 'local';
      const role = header(req, 'x-sutram-role').slice(0, 40);
      caller = { tenant, userId, role, mode: 'local' };
    }
    // Local roles come from the browser workspace: still checked, so the UI and server agree.
    if (!ROLES[purpose].has(caller.role)) return deny(403, 'Your role cannot run this AI analysis.');

    const t = now();
    const key = `${caller.tenant}:${caller.userId}`;
    const recent = (minute.get(key) || []).filter((x) => t - x < 60_000);
    if (recent.length >= perMinute) return deny(429, 'Too many AI requests in a minute. Wait a moment and try again.');
    const day = new Date(t).toISOString().slice(0, 10);
    const used = daily.get(caller.tenant);
    const count = used && used.day === day ? used.count : 0;
    if (count >= perDay) return deny(429, `Your agency has used today's AI analysis allowance (${perDay}). It resets at midnight UTC.`);
    if (inFlight >= maxConcurrent) return deny(429, 'The AI service is busy. Try again in a few seconds.');

    recent.push(t);
    minute.set(key, recent);
    daily.set(caller.tenant, { day, count: count + 1 });
    inFlight++;
    let released = false;
    return { ok: true, caller, release: () => { if (!released) { released = true; inFlight--; } } };
  }

  return { authorize, usage: (tenant        ) => daily.get(tenant)?.count || 0 };
}

// Shared guard for serverless functions (Netlify). Production accounts need a verified session;
// without account mode there is no identity on a hosted site, so AI is refused there by default.
let shared                                          = null;
export async function guardFetchRequest(req         , purpose           )                       {
  const env = process.env;
  shared ||= createAiGuard({
    mode: env.SUTRAM_AUTH_MODE === 'production' ? 'production' : 'local',
    allowRemote: env.SUTRAM_AI_ALLOW_REMOTE === '1',
    perMinute: Number(env.SUTRAM_AI_PER_MINUTE) || 8,
    perDay: Number(env.SUTRAM_AI_DAILY_LIMIT) || 60,
    maxConcurrent: Number(env.SUTRAM_AI_MAX_CONCURRENT) || 3,
    verify: async (authorization, agencyId) => {
      const { verifyAgencyMember } = await import('./accounts.js');
      const out = await verifyAgencyMember(new Request('http://localhost/api/ai', { headers: { authorization } }), agencyId);
      if (!(out instanceof Response)) return out;
      const body = await out.json().catch(() => ({}));
      return { status: out.status, error: body.error || 'Access denied.' };
    },
  });
  const headers                         = {};
  req.headers.forEach((v, k) => { headers[k] = v; });
  return shared.authorize({ headers, remoteAddress: req.headers.get('x-nf-client-connection-ip') || 'remote' }, purpose);
}


//# sourceURL=server\aiGuard.ts