// Sutram account API (server only). Verifies the caller's Supabase session, checks
// agency/client membership, then uses the service role for account administration.
// Operational queries and commands always carry the caller's JWT. The service-role
// key never leaves this module; the browser receives only the public URL and anon key.
import { homepage, validateForRegistration } from './registrationResearch.js';
import { domainKey, factLabels, WebsiteError } from '../src/core/businessWebsite.js';
import { normalizeServices } from './businessProfile.js';

import { operations } from './operations.js';
import { computeNextTransition, resolveStage } from '../src/core/workflowEngine.js';
                                                                    
import { routeAiTask, evaluateQcGate, generateBriefFirstDraft, resolveRevisionWithAi } from './aiRouter.js';
                                                       
import {
  verifyEvidenceUrl,
  verifyClientLinksBatch,
  checkScopeCreep,
  buildExpansionDeck,
  computeChurnRadar,
  generateChurnRecoveryPlan,
} from './phase2Intel.js';
import {
  computeEvidenceDigest,
  mergeServiceCatalogue,
  redactGrowthAnalysisForClient,
  slugCatalogueId,
  validateWhitespaceAnalysis,
  OPPORTUNITY_STAGES,
                           
                                
                     
                        
                             
                              
                                
} from '../src/core/growthEngine.js';
import { buildGrowthPdfBytes, buildGrowthPdfFilename } from '../src/core/growthPdf.js';
import {
  buildKnowledgePromptDigest,
  createInitialBusinessKnowledgeBase,
  detectKnowledgeCatalogueConflicts,
  extractKeywordsFromText,
                                    
                        
} from '../src/core/businessKnowledgeBase.js';
import { extractKnowledgeDocumentText } from './kbExtractor.js';
import { runClientWhitespaceAiScan } from './growthIntel.js';
import {
  getIntegrationStatus,
  sendTeamsWebhook,
  sendResendEmail,
  buildGoogleOAuthUrl,
  exchangeGoogleOAuthCode,
} from './integrations.js';
import {
  sendTeamsNotification,
  buildTeamsDigestPayload,
  createApprovalShareToken,
  hashApprovalToken,
  isApprovalTokenValid,
  isEligibleFor48hNudge,
  dispatchApprovalEmail,
  buildGa4GscAuthUrl,
  setAgencyGoogleTokens,
  isAgencyGoogleConnected,
  saveClientGoogleMapping,
  syncClientGa4GscMetrics,
} from './phase4Intel.js';
import { listMcpTools } from './mcpRegistry.js';
                                                                    
import {
  buildCriticalEventPayload,
  buildRoleDigestPayload,
  buildTeamsAdaptiveCard,
  defaultTeamsScheduleConfig,
  evaluateDueSchedules,
  getLocalZonedClock,
                         
                         
                             
                       
                                
                           
} from '../src/core/teamsDigestEngine.js';
import {
  buildRecipientScopedData,
  dispatchTeamsPayload,
  maybeSynthesizeComplexSummary,
  normalizeRecipientRole,
  sendTeamsAdaptiveCard,
} from './teamsIntel.js';
import {
  buildClientPerformancePdfBytes,
                           
                        
} from '../src/core/clientReportPdf.js';
import { generateClientPerformanceReport } from './clientReportIntel.js';
import {
  runRuleBasedQualityCheck,
  generateCrossSellPitch,
  autoOnboardWebsiteAndSow,
  buildAskSutramPdfAttachment,
                              
} from './showdownIntel.js';
import { generateDocument, getAgencyBranding } from '../src/core/documentEngine.js';
import { buildProfessionalInvoicePdf, getOrganizationBillingProfile } from '../src/core/invoiceEngine.js';
import { collectClientDocuments, inferDocFileMeta } from './clientDocuments.js';
import { getPublicPricingPayload } from '../src/core/pricingPlans.js';
import {
  computeCanonicalFinance,
  computeCanonicalDelivery,
} from '../src/core/canonicalMetrics.js';
import {
  runClientCopilot,
  parseSowForOnboarding,
  extractMeetingActions,
  computeCollectionsAndForecast,
  generateCollectionNudge,
  runAskSutram,
  classifyAskSutramIntent,
} from './phase3Intel.js';

                                                     
                            
                                                                                                                            

export const employeeRoles = new Set([
  'super_admin', 'cod', 'finance_lead', 'account_manager', 'project_manager', 'seo_tl', 'content_tl', 'tech_tl', 'outreach_tl',
  'seo_exec', 'content_exec', 'tech_exec', 'outreach_exec', 'qa_exec', 'finance_exec', 'reddit_exec',
  'scrub_exec', 'people_exec',
]);
export const clientRoles = new Set(['client_admin']);
// Legacy read-only memberships must remain restricted to their own client.
const scopedClientRoles = new Set([...clientRoles, 'client_viewer']);
const jsonHeaders = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REGISTRATION_TTL_MS = 48 * 60 * 60 * 1000;
const INVITATION_TTL_MS = 24 * 60 * 60 * 1000;

function response(status        , body         )           {
  return Response.json(body, { status, headers: jsonHeaders });
}

function text(value         , max        )         {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function validWebsite(value        )          {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

function objectValue(value         )                          {
  return value && typeof value === 'object' && !Array.isArray(value) ? value                            : {};
}

function getError(status        , message        )           {
  return response(status, { error: message });
}

/** PostgREST `in` filter. Values are double-quoted because emails contain reserved characters such as ".". */
export function inList(values          )         {
  return `in.(${values.map((value) => encodeURIComponent(`"${value.replace(/["\\]/g, '')}"`)).join(',')})`;
}

/**
 * Staging safety gate for outgoing Auth email. SUTRAM_INVITE_ALLOWLIST is a comma-separated
 * list of exact addresses and/or domains (for example "you@gmail.com, test.example").
 * "*" allows every address and must only be used after launch approval.
 */
export function inviteAllowed(email        , allowlist                    )          {
  const entries = (allowlist || '').split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
  if (entries.includes('*')) return true;
  const address = email.toLowerCase();
  const domain = address.split('@')[1] || '';
  return entries.some((entry) => entry.includes('@') && !entry.startsWith('@')
    ? entry === address
    : entry.replace(/^@/, '') === domain);
}

/** Reserved test domains (RFC 2606/6761) that can never belong to a real person. */
const RESERVED_TEST_DOMAIN = /(^|\.)(test|example|invalid|localhost)$|^example\.(com|net|org)$/;

/**
 * Staging accepts only clearly fictional or explicitly approved Employee Master rows: a work email
 * on a reserved test domain or listed exactly (not as a domain) in SUTRAM_INVITE_ALLOWLIST, or no
 * email with an employee ID starting "TEST-". This keeps real staff rosters out of staging.
 */
export function stagingTestRecord(workEmail        , employeeCode        , allowlist                    )          {
  const email = workEmail.toLowerCase();
  if (!email) return /^test-/i.test(employeeCode);
  const domain = email.split('@')[1] || '';
  if (RESERVED_TEST_DOMAIN.test(domain)) return true;
  const exact = (allowlist || '').split(',').map((item) => item.trim().toLowerCase()).filter((item) => item.includes('@') && !item.startsWith('@'));
  return exact.includes(email);
}

class DbError extends Error {
  status        ;
  code        ;
  detail        ;
  constructor(status        , code        , detail        ) {
    super('Database operation failed.');
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export function createAccountHandler(
  env             = process.env,
  requestFetch          = fetch,
  assess                                                                                                = validateForRegistration,
) {
  const recent = new Map                  ();
  const baseUrl = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
  const anonKey = env.SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || '';
  const mode = env.SUTRAM_AUTH_MODE === 'production' || (!env.SUTRAM_AUTH_MODE && !!env.CONTEXT)
    ? 'production'
    : 'local';
  // Only an explicit SUTRAM_ENVIRONMENT=production allows real records; anything else is staging.
  const environment = env.SUTRAM_ENVIRONMENT === 'production' ? 'production' : 'staging';

  function configured()          {
    return !!baseUrl && !!anonKey && !!serviceKey;
  }

  function rateLimited(bucket        , req         , limit        )          {
    const ip = req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || 'local';
    const key = `${bucket}:${ip}`;
    const now = Date.now();
    const attempts = (recent.get(key) || []).filter((time) => now - time < 60_000);
    attempts.push(now);
    recent.set(key, attempts);
    return attempts.length > limit;
  }

  // Legacy service_role keys are JWTs and go in both headers. New-format secret keys
  // (sb_secret_…) are not JWTs: Supabase accepts them only in the apikey header.
  const serviceKeyIsJwt = serviceKey.split('.').length === 3;

  async function supabase(path        , init              = {}, token = serviceKey)                    {
    const asService = token === serviceKey;
    return requestFetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        apikey: asService ? serviceKey : anonKey,
        ...(asService && !serviceKeyIsJwt ? {} : { Authorization: `Bearer ${token}` }),
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    });
  }

  async function jsonFrom(res          )               {
    try { return await res.json(); } catch { return null; }
  }

  async function currentUser(req         )                              {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token || token === serviceKey || token === anonKey) return null;
    const res = await supabase('/auth/v1/user', { method: 'GET' }, token);
    if (!res.ok) return null;
    const user = await jsonFrom(res);
    return user?.id && user?.email ? { verified: !!user.email_confirmed_at, applicant: text(user.user_metadata?.trial_admin, 160), selectedPlan: ['Starter', 'Growth', 'Scale', 'Enterprise'].includes(user.user_metadata?.selected_plan) ? user.user_metadata.selected_plan : 'Trial', id: String(user.id), email: String(user.email).toLowerCase(), token } : null;
  }

  async function rows(path        )                 {
    const res = await supabase(`/rest/v1/${path}`);
    const data = await jsonFrom(res);
    if (!res.ok || !Array.isArray(data)) throw new DbError(res.status, data?.code || '', data?.message || '');
    return data;
  }

  async function userRows(path        , userToken        )                 {
    const res = await supabase(`/rest/v1/${path}`, { method: 'GET' }, userToken);
    const data = await jsonFrom(res);
    if (!res.ok || !Array.isArray(data)) throw new DbError(res.status, data?.code || '', data?.message || '');
    return data;
  }

  async function write(path        , method        , body         , prefer = 'return=representation')                 {
    const res = await supabase(`/rest/v1/${path}`, {
      method,
      headers: { Prefer: prefer },
      body: JSON.stringify(body),
    });
    const data = await jsonFrom(res);
    if (!res.ok) throw new DbError(res.status, data?.code || '', data?.message || '');
    return Array.isArray(data) ? data : data ? [data] : [];
  }

  /** Calls a Sutram RPC as the signed-in user, so auth.uid() inside the function is the caller. */
  async function rpcAsUser(user             , fn        , args                         )                    {
    const res = await supabase(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) }, user.token);
    const data = await jsonFrom(res);
    if (res.ok) return response(200, { result: data });
    if (fn === 'team_leave' && data?.code === 'PGRST202') return getError(503, 'Leave recording requires the Team Calendar database update.');
    // Messages raised by Sutram's own functions (P0001/P0002/28000) are written for users.
    if (['P0001', 'P0002', '28000'].includes(data?.code) && typeof data?.message === 'string') {
      return getError(data.code === 'P0002' ? 404 : data.code === '28000' ? 401 : 409, data.message);
    }
    return getError(503, 'The request could not be completed. Try again later.');
  }

  async function audit(agencyId               , actorId               , action        , targetType        , targetId        , details                          = {}) {
    try {
      await write('account_audit_events', 'POST', {
        agency_id: agencyId, actor_user_id: actorId, action, target_type: targetType, target_id: targetId, details,
      }, 'return=minimal');
    } catch (error) {
      console.error('[accounts] audit event was not recorded', action, error instanceof DbError ? error.code : '');
    }
  }

  async function isPlatformOwner(userId        )                   {
    return (await rows(`platform_owners?user_id=eq.${encodeURIComponent(userId)}&active=eq.true&select=user_id&limit=1`)).length > 0;
  }

  async function profileActive(userId        )                   {
    const profile = await rows(`account_profiles?user_id=eq.${encodeURIComponent(userId)}&select=active&limit=1`);
    return !profile[0] || profile[0].active !== false;
  }

  /** The caller's active role in an active agency: an agency role, else a client role, else null. */
  async function agencyRole(userId        , agencyId        )                         {
    if (!await profileActive(userId)) return null;
    const agencies = await rows(`agencies?id=eq.${encodeURIComponent(agencyId)}&status=eq.Active&select=id&limit=1`);
    if (!agencies.length) return null;
    const memberships = await rows(
      `agency_memberships?user_id=eq.${encodeURIComponent(userId)}&agency_id=eq.${encodeURIComponent(agencyId)}&status=eq.active&select=role&limit=1`,
    );
    if (memberships[0]) return String(memberships[0].role);
    const clients = await rows(
      `client_memberships?user_id=eq.${encodeURIComponent(userId)}&agency_id=eq.${encodeURIComponent(agencyId)}&status=eq.active&select=role&limit=1`,
    );
    return clients[0] ? String(clients[0].role) : null;
  }

  async function requireUser(req         )                                  {
    const user = await currentUser(req);
    return user || getError(401, 'Sign in with a verified Sutram account.');
  }

  async function requirePlatformOwner(req         )                                  {
    const user = await requireUser(req);
    if (user instanceof Response) return user;
    return await isPlatformOwner(user.id) && await profileActive(user.id) ? user : getError(403, 'Sutram Product Owner access is required.');
  }

  async function requireAgencyAdmin(req         , agencyId        )                                  {
    const user = await requireUser(req);
    if (user instanceof Response) return user;
    if (!await profileActive(user.id)) return getError(403, 'Account disabled.');
    if (await isPlatformOwner(user.id)) return user;
    const role = await agencyRole(user.id, agencyId);
    if (role !== 'super_admin') return getError(403, 'An active Super Admin membership for this agency is required.');
    return user;
  }

  async function readBody(req         , maxBytes = 20_000)                                              {
    if (!String(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
      return response(415, { error: 'Send JSON.' });
    }
    const bytes = await boundedBytes(req, maxBytes);
    if (bytes instanceof Response) return bytes;
    try { return objectValue(JSON.parse(new TextDecoder().decode(bytes))); } catch { return getError(400, 'Send a valid JSON object.'); }
  }

  async function boundedBytes(req         , maxBytes        ) {
    const reader = req.body?.getReader();
    if (!reader) return getError(400, 'Could not read the request.');
    const chunks               = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel();
          return getError(413, 'Request is too large.');
        }
        chunks.push(value);
      }
    } catch { return getError(400, 'Could not read the request.'); }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes;
  }

  function appRedirect(params                        )                {
    try {
      const redirect = new URL((env.APP_BASE_URL || '').replace(/\/+$/, ''));
      if (redirect.protocol !== 'https:' && redirect.hostname !== 'localhost' && redirect.hostname !== '127.0.0.1') return null;
      const target = new URL('/tool.html', redirect.origin);
      for (const [key, value] of Object.entries(params)) target.searchParams.set(key, value);
      return target.toString();
    } catch { return null; }
  }

  // ---------------------------------------------------------------- handlers

  async function me(req         )                    {
    const user = await requireUser(req);
    if (user instanceof Response) return user;
    const id = encodeURIComponent(user.id);
    const [profiles, owner, agencyRows, clientRows, invitations] = await Promise.all([
      rows(`account_profiles?user_id=eq.${id}&select=name,phone,active&limit=1`),
      isPlatformOwner(user.id),
      rows(`agency_memberships?user_id=eq.${id}&select=agency_id,role,department,status`),
      rows(`client_memberships?user_id=eq.${id}&select=agency_id,client_id,role,status`),
      rows(`account_invitations?email=eq.${encodeURIComponent(user.email)}&status=eq.sent&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=id,agency_id,client_id,invite_type,role,expires_at`),
    ]);
    const rights = await workspaces(user);
    const enabled = enrolledMode ? (owner || Object.keys(rights).length > 0) : pilot(user.id);
    const agencyIds = [...new Set([...agencyRows, ...clientRows, ...invitations].map((row) => String(row.agency_id)))];
    const clientIds = [...new Set([...clientRows, ...invitations].map((row) => row.client_id).filter(Boolean).map(String))];
    const agencies = agencyIds.length ? await rows(`agencies?id=${inList(agencyIds)}&select=id,name,status,logo_url`) : [];
    const clients = clientIds.length ? await rows(`clients?id=${inList(clientIds)}&select=id,name,status`) : [];
    const agency = (agencyId        ) => agencies.find((row) => row.id === agencyId);
    const client = (clientId        ) => clients.find((row) => row.id === clientId);
    return response(200, {
      user: { id: user.id, email: user.email, ...(user.verified && user.applicant && !agencyRows.length && !clientRows.length && !owner ? { trialAdmin: user.applicant, selectedPlan: user.selectedPlan } : {}) },
      profile: profiles[0] ? { name: profiles[0].name, phone: profiles[0].phone, active: profiles[0].active !== false } : null,
      platformOwner: owner && profiles[0]?.active !== false, ...(enabled ? { pilot: true } : {}),
      ...(enrolledMode ? { rights, subscriptionControls: owner } : {}),
      ...(enabled && env.SUTRAM_TASK_ASSIGNMENT === 'enabled' ? { taskAssignment: true } : {}),
      agencies: agencyRows.map((row) => ({
        agencyId: row.agency_id, agencyName: agency(row.agency_id)?.name || '', agencyStatus: agency(row.agency_id)?.status || '',
        logoUrl: agency(row.agency_id)?.logo_url || '', role: row.role, department: row.department, status: row.status,
      })),
      clients: clientRows.map((row) => ({
        agencyId: row.agency_id, agencyName: agency(row.agency_id)?.name || '', agencyStatus: agency(row.agency_id)?.status || '',
        clientId: row.client_id, clientName: client(row.client_id)?.name || '', clientStatus: client(row.client_id)?.status || '',
        role: row.role, status: row.status,
      })),
      pendingInvitations: invitations.map((row) => ({
        id: row.id, agencyId: row.agency_id, agencyName: agency(row.agency_id)?.name || '', inviteType: row.invite_type,
        clientName: row.client_id ? client(row.client_id)?.name || '' : '', role: row.role, expiresAt: row.expires_at,
      })),
    });
  }

  async function createRegistration(req         , applicant              )                    {
    if (rateLimited('registration', req, 5)) return getError(429, 'Too many registration requests. Wait and try again.');
    const body = await readBody(req);
    if (body instanceof Response) return body;
    const name = text(body.name, 160);
    const legalName = text(body.legalName, 200);
    let site     ;
    try { site = homepage(body.website); }
    catch (e) { return getError(400, e instanceof WebsiteError ? e.message : 'Check your website.'); }
    const host = domainKey(site.hostname);
    const website = 'https://' + host;
    if (body.reviewedWebsite && body.reviewedWebsite !== site.href) return getError(400, 'Website changed. Check the new domain first.');
    const country = text(body.country, 100);
    const timeZone = text(body.timeZone, 80);
    const currency = text(body.currency, 3).toUpperCase();
    const administratorName = text(body.administratorName, 160);
    const administratorEmail = applicant?.email || text(body.administratorEmail, 254).toLowerCase();
    const administratorPhone = text(body.administratorPhone, 40);
    if (!name || (!applicant && !legalName) || !validWebsite(website) || !country || !timeZone ||
      !/^[A-Z]{3}$/.test(currency) || !administratorName || !EMAIL.test(administratorEmail)) {
      return getError(400, 'Provide a valid agency website, company details, administrator work email, country, time zone and currency.');
    }
    const services = Array.isArray(body.services)
      ? body.services.filter((item)                 => typeof item === 'string').map((item) => item.trim().slice(0, 100)).filter(Boolean).slice(0, 30)
      : [];
    try {
      const evidence = await assess(site, body.manual === true).catch(e => getError(422, e instanceof WebsiteError ? e.message : 'Website validation failed. Please retry.'));
      if (evidence instanceof Response) return evidence;
      if (evidence.manualReviewRequired && body.manual !== true) return getError(422, 'Automated access is restricted. Restart using manual entry for domain review.');
      const supplied = objectValue(body.profile);
      const confirmed = Object.fromEntries(Object.keys(factLabels).map(key => [key, text(supplied[key], 800)]).filter(([, v]) => v));
      Object.assign(confirmed, { brandName: name, legalName, country, industry: text(body.industry, 120), services: normalizeServices(services).join(', ') });
      // Release unverified requests that have expired, so they no longer reserve a website or email.
      if (!(env.SUTRAM_ENVIRONMENT === 'staging' && env.SUTRAM_SYNTHETIC_RUN === '1')) await write(
        `agency_registration_requests?status=eq.awaiting_email&expires_at=lt.${encodeURIComponent(new Date().toISOString())}`,
        'PATCH', { status: 'expired', updated_at: new Date().toISOString() }, 'return=minimal',
      );
      const domains = inList([website, website + '/', 'https://www.' + host, 'https://www.' + host + '/']);
      const existing = await rows(`agencies?website=${domains}&select=id&limit=1`);
      const pending = existing.length ? [] : await rows(`agency_registration_requests?website=${domains}&status=in.(awaiting_email,email_verified)&select=id&limit=1`);
      if (existing.length || pending.length) return getError(409, 'An agency or registration already uses these details.');
      const payload = {
        name, legal_name: legalName, website, industry: text(body.industry, 120), services: normalizeServices(services),
        public_contact: confirmed, country, time_zone: timeZone, currency,
        logo_url: text(body.logoUrl, 1000), administrator_name: administratorName,
        administrator_email: administratorEmail, administrator_phone: administratorPhone,
        research_evidence: { ...evidence, sourceUrl: site.href, checkedAt: new Date().toISOString(), applicant: { status: 'User confirmed', values: confirmed } }, status: 'awaiting_email',
        expires_at: new Date(Date.now() + REGISTRATION_TTL_MS).toISOString(),
      };
      if (applicant) {
        if (!payload.industry || !payload.services.length) return getError(400, 'Select an industry and at least one service.');
        const activation = await supabase('/rest/v1/rpc/complete_trial', { method: 'POST', body: JSON.stringify({ principal: applicant.id, payload }) });
        if (!activation.ok) return activation.status === 409 ? getError(409, 'A trial already exists for this account or domain.') : getError(503, 'Automatic activation is unavailable. Your existing access is unchanged.');
        return response(201, await activation.json());
      }
      const created = await write('agency_registration_requests', 'POST', payload);
      if (!created[0]?.id) return getError(503, 'Registration could not be saved.');
      await audit(null, null, 'registration.requested', 'registration', String(created[0].id), { website });
      return response(201, { registrationId: created[0].id, email: administratorEmail });
    } catch (error) {
      if (error instanceof DbError && error.status === 409) return getError(409, 'An agency or registration already uses these details.');
      return getError(503, 'Registration could not be saved. Check the Supabase schema setup.');
    }
  }

  async function listInvitations(agencyId        )                    {
    try {
      const invitations = await rows(`account_invitations?agency_id=eq.${encodeURIComponent(agencyId)}&select=id,agency_id,client_id,employee_id,invite_type,email,name,role,department,status,created_by,sent_at,expires_at,accepted_at,created_at&order=created_at.desc`);
      return response(200, { invitations });
    } catch { return getError(503, 'Invitations could not be loaded.'); }
  }

  async function createInvitations(req         , agencyId        , actor             )                    {
    const body = await readBody(req, 60_000);
    if (body instanceof Response) return body;
    const inputs = Array.isArray(body.invitations) ? body.invitations : [body];
    if (!inputs.length || inputs.length > 100) return getError(400, 'Provide between 1 and 100 invitation records.');
    const invitations                            = [];
    const normalizedEmails = new Set        ();
    for (const raw of inputs) {
      const input = objectValue(raw);
      const inviteType = input.inviteType === 'client' ? 'client' : input.inviteType === 'employee' ? 'employee' : '';
      const email = text(input.email, 254).toLowerCase();
      const name = text(input.name, 160);
      const role = text(input.role, 50);
      const department = text(input.department, 100);
      const clientId = inviteType === 'client' ? text(input.clientId, 50) : null;
      const employeeId = inviteType === 'employee' ? text(input.employeeId, 50) || null : null;
      if (!inviteType || !name || !EMAIL.test(email) ||
        (inviteType === 'employee' && !employeeRoles.has(role)) ||
        (inviteType === 'client' && (!clientRoles.has(role) || !UUID.test(clientId || ''))) ||
        (employeeId && !UUID.test(employeeId)) ||
        normalizedEmails.has(email)) {
        return getError(400, 'Each invitation needs a valid name, unique email and an allowed role.');
      }
      normalizedEmails.add(email);
      invitations.push({
        agency_id: agencyId, client_id: clientId, employee_id: employeeId, invite_type: inviteType, email, name, role,
        department, status: 'draft', created_by: actor.id,
      });
    }
    try {
      // Refuse invitations for people who already hold that access in this agency.
      const emails = [...normalizedEmails];
      const profiles = await rows(`account_profiles?email=${inList(emails)}&select=user_id,email`);
      if (profiles.length) {
        const userIds = profiles.map((profile) => String(profile.user_id));
        const staff = await rows(`agency_memberships?agency_id=eq.${encodeURIComponent(agencyId)}&user_id=${inList(userIds)}&select=user_id`);
        const clientAccess = await rows(`client_memberships?agency_id=eq.${encodeURIComponent(agencyId)}&user_id=${inList(userIds)}&select=user_id,client_id`);
        const conflict = invitations.find((invite) => {
          const userId = profiles.find((profile) => String(profile.email).toLowerCase() === invite.email)?.user_id;
          if (!userId) return false;
          return invite.invite_type === 'employee'
            ? staff.some((row) => row.user_id === userId)
            : clientAccess.some((row) => row.user_id === userId && row.client_id === invite.client_id);
        });
        if (conflict) return getError(409, `${conflict.email} already has this access. Change the existing account instead.`);
      }
      const created = await write('account_invitations', 'POST', invitations);
      await audit(agencyId, actor.id, 'invitation.drafted', 'invitation', created.map((row) => row.id).join(','), { count: created.length });
      return response(201, { invitations: created });
    } catch (error) {
      if (error instanceof DbError && error.status === 409) return getError(409, 'A pending invitation already exists for this email.');
      return getError(400, 'Invitation could not be saved. Confirm that the selected client or employee record belongs to this agency.');
    }
  }

  async function sendInvitation(invitation     , actor             )                    {
    if (!['draft', 'send_failed'].includes(invitation.status)) return getError(409, 'Only a draft or failed invitation can be sent.');
    if (!inviteAllowed(String(invitation.email), env.SUTRAM_INVITE_ALLOWLIST)) {
      return getError(403, env.SUTRAM_INVITE_ALLOWLIST
        ? 'This address is outside the staging invitation allowlist (SUTRAM_INVITE_ALLOWLIST). No email was sent.'
        : 'Invitation email is disabled until SUTRAM_INVITE_ALLOWLIST is configured on the server. No email was sent.');
    }
    const redirectTo = appRedirect({ invitation: String(invitation.id) });
    if (!redirectTo) return getError(503, 'Set APP_BASE_URL to the deployed Sutram application URL before sending invitations.');
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString();
    try {
      const updated = await write(
        `account_invitations?id=eq.${invitation.id}&status=in.(draft,send_failed)`,
        'PATCH',
        { status: 'sent', sent_at: new Date().toISOString(), expires_at: expiresAt },
      );
      if (!updated.length) return getError(409, 'Invitation changed before it could be sent.');
    } catch { return getError(503, 'Invitation could not be prepared for sending.'); }
    try {
      const inviteResponse = await supabase(`/auth/v1/invite?redirect_to=${encodeURIComponent(redirectTo)}`, {
        method: 'POST',
        body: JSON.stringify({ email: invitation.email, data: { invitation_id: invitation.id } }),
      });
      let delivery = 'invite';
      if (inviteResponse.ok) {
        const invitedUser = await jsonFrom(inviteResponse);
        if (invitedUser?.id) {
          await write(`account_invitations?id=eq.${invitation.id}&status=eq.sent`, 'PATCH', { auth_user_id: invitedUser.id }, 'return=minimal');
        }
      } else if (inviteResponse.status === 422) {
        // The person already has a Sutram login (for example in another agency). Send a
        // sign-in link instead; they accept the invitation after signing in.
        const otp = await supabase(`/auth/v1/otp?redirect_to=${encodeURIComponent(redirectTo)}`, {
          method: 'POST',
          body: JSON.stringify({ email: invitation.email, create_user: false }),
        });
        if (!otp.ok) throw new Error('sign-in link failed');
        delivery = 'sign_in_link';
      } else {
        throw new Error('invite failed');
      }
      await audit(String(invitation.agency_id), actor.id, 'invitation.sent', 'invitation', String(invitation.id), { delivery });
      return response(200, { ok: true, expiresAt, delivery });
    } catch {
      try {
        await write(`account_invitations?id=eq.${invitation.id}&status=eq.sent`, 'PATCH', { status: 'send_failed' }, 'return=minimal');
      } catch { /* Leave the state visible as sent if the provider state is uncertain. */ }
      return getError(503, 'Supabase could not send this invitation. Confirm Auth email delivery settings and retry.');
    }
  }

  async function updateAcceptedAccount(req         , invitation     , actor             )                    {
    if (invitation.status !== 'accepted' || !invitation.auth_user_id) return getError(409, 'Only an accepted invitation can be edited or deactivated.');
    const body = await readBody(req, 2_000);
    if (body instanceof Response) return body;
    const patch                         = {};
    if (typeof body.active === 'boolean') patch.status = body.active ? 'active' : 'suspended';
    if (typeof body.role === 'string') {
      const role = text(body.role, 50);
      const allowed = invitation.invite_type === 'client' ? clientRoles : employeeRoles;
      if (!allowed.has(role)) return getError(400, 'The requested role is not allowed for this account.');
      patch.role = role;
    }
    if (!Object.keys(patch).length) return getError(400, 'Provide a valid role or active status change.');
    const table = invitation.invite_type === 'client' ? 'client_memberships' : 'agency_memberships';
    const membershipFilter = invitation.invite_type === 'client'
      ? `agency_id=eq.${invitation.agency_id}&client_id=eq.${invitation.client_id}&user_id=eq.${invitation.auth_user_id}`
      : `agency_id=eq.${invitation.agency_id}&user_id=eq.${invitation.auth_user_id}`;
    try {
      const updated = await write(`${table}?${membershipFilter}`, 'PATCH', patch);
      if (!updated.length) return getError(404, 'The invitation no longer has an active account membership.');
      await audit(String(invitation.agency_id), actor.id, 'membership.changed', table, String(invitation.auth_user_id), patch);
      return response(200, { ok: true });
    } catch (error) {
      if (error instanceof DbError && error.code === 'P0001') return getError(409, 'An agency must keep at least one active Super Admin.');
      return getError(503, 'The account membership could not be updated.');
    }
  }

  const enrolledMode = mode === 'production' && env.SUTRAM_ENVIRONMENT === 'staging' &&
    env.SUTRAM_OPERATIONS === 'enabled' && env.SUTRAM_WORKSPACE_ACCESS === 'approved';

  async function workspaces(user             )                                                                             {
    if (!enrolledMode) return {};
    const res = await supabase('/rest/v1/rpc/my_workspaces', { method: 'POST', body: '{}' }, user.token);
    if (!res.ok) throw Error('Workspace access unavailable');
    return await res.json();
  }
  async function approved(user             , a        ) {
    if (!enrolledMode) return pilot(user.id);
    return UUID.test(a) && Object.hasOwn(await workspaces(user), a);
  }
  function pilot(id        ) {
    return mode === 'production' && env.SUTRAM_ENVIRONMENT === 'staging' && env.SUTRAM_OPERATIONS === 'enabled'
      && !!env.SUTRAM_PILOT_USERS?.split(',').map(v => v.trim()).includes(id);
  }

  function taskAssignment(id        ) {
    return pilot(id) && env.SUTRAM_TASK_ASSIGNMENT === 'enabled';
  }

  const BUNDLE_CACHE_TTL_MS = 60_000;
  const INSIGHTS_CACHE_TTL_MS = 60_000;
  const workspaceBundleCache = new Map                                                          ();
  const founderInsightsCache = new Map                                                           ();

  function invalidateWorkspaceBundleCache(agencyId         )       {
    if (!agencyId) {
      workspaceBundleCache.clear();
      founderInsightsCache.clear();
      return;
    }
    const prefix = `${agencyId}:`;
    for (const k of workspaceBundleCache.keys()) {
      if (k.startsWith(prefix)) workspaceBundleCache.delete(k);
    }
    for (const k of founderInsightsCache.keys()) {
      if (k.startsWith(prefix)) founderInsightsCache.delete(k);
    }
  }

  async function handle(req         )                    {
    const url = new URL(req.url);
    const pathname = url.pathname.replace(/\/+$/, '');

    if (pathname === '/api/accounts/config' && req.method === 'GET') {
      if (mode === 'local') return response(200, { mode });
      if (!configured()) return getError(503, 'Production Supabase account services are not completely configured.');
      return response(200, {
        mode, supabaseUrl: baseUrl, anonKey, environment,
        ...(env.SUTRAM_OPERATIONS === 'enabled' ? { operations: true } : {})
      });
    }
    if (!configured()) return getError(503, 'Supabase account services are not configured on this server.');

    if (pathname === '/api/accounts/founder-insights' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 48000);
        if (body instanceof Response) return body;
        const { agencyId, snapshotHash = '', snapshot = {}, fallbackInsights = {} } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        const [owner, mRole] = await Promise.all([
          isPlatformOwner(user.id),
          agencyRole(user.id, String(agencyId)),
        ]);
        const allowedFounderRole = owner || (mRole && ['super_admin', 'cod', 'finance_lead', 'project_manager'].includes(mRole));
        if (!allowedFounderRole) {
          return getError(403, 'Founder Intelligence is restricted to Agency Admin, Founders, and authorized leadership roles.');
        }

        const cKey = `${agencyId}:${String(snapshotHash || 'default')}`;
        const cached = founderInsightsCache.get(cKey);
        if (cached && Date.now() - cached.at < INSIGHTS_CACHE_TTL_MS) {
          return response(200, { ok: true, insights: cached.insights, cached: true });
        }

        const fb = (fallbackInsights && typeof fallbackInsights === 'object') ? fallbackInsights : {};
        try {
          const schema = {
            type: 'object',
            properties: {
              revenueGapInsight: { type: 'string' },
              retainerMovementInsight: { type: 'string' },
              clientHealthInsight: { type: 'string' },
              retentionRiskInsight: { type: 'string' },
              growthReadinessInsight: { type: 'string' },
              executiveSummaryBullets: { type: 'array', items: { type: 'string' } },
            },
            required: ['revenueGapInsight', 'retainerMovementInsight', 'clientHealthInsight', 'retentionRiskInsight', 'growthReadinessInsight', 'executiveSummaryBullets'],
          };
          const { data: aiData } = await routeAiTask                     ({
            taskType: 'founder_bi_insights',
            system: 'You are an executive CFO & Agency COO analyst. Interpret the verified agency snapshot strictly using ONLY the supplied figures. Do NOT alter calculations, do NOT fabricate growth or churn history, keep each insight crisp (1-2 executive sentences), highlight intervention priorities and supporting client names.',
            prompt: JSON.stringify(snapshot).slice(0, 12000),
            schema,
            agencyId: String(agencyId),
            userId: user.id,
            env,
            onTelemetry: recordAiTelemetry,
          });
          const result = {
            source: 'ai',
            revenueGapInsight: String(aiData.revenueGapInsight || fb.revenueGapInsight || ''),
            retainerMovementInsight: String(aiData.retainerMovementInsight || fb.retainerMovementInsight || ''),
            clientHealthInsight: String(aiData.clientHealthInsight || fb.clientHealthInsight || ''),
            retentionRiskInsight: String(aiData.retentionRiskInsight || fb.retentionRiskInsight || ''),
            growthReadinessInsight: String(aiData.growthReadinessInsight || fb.growthReadinessInsight || ''),
            executiveSummaryBullets: Array.isArray(aiData.executiveSummaryBullets) && aiData.executiveSummaryBullets.length
              ? aiData.executiveSummaryBullets.slice(0, 3).map(String)
              : (Array.isArray(fb.executiveSummaryBullets) ? fb.executiveSummaryBullets : []),
          };
          founderInsightsCache.set(cKey, { at: Date.now(), insights: result });
          return response(200, { ok: true, insights: result, cached: false });
        } catch {
          const safeFb = { source: 'deterministic', ...fb };
          return response(200, { ok: true, insights: safeFb, cached: false });
        }
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Could not compute Founder insights.');
      }
    }

    if (pathname === '/api/accounts/founder-convert-action' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 16384);
        if (body instanceof Response) return body;
        const { agencyId, clientId = '', title, issue = '', action = '', priority = 'P2', impact = '', dueOn = '' } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !String(title || '').trim()) {
          return getError(400, 'Agency ID and action title are required.');
        }
        const [owner, mRole] = await Promise.all([
          isPlatformOwner(user.id),
          agencyRole(user.id, String(agencyId)),
        ]);
        const allowedFounderRole = owner || (mRole && ['super_admin', 'cod', 'finance_lead', 'project_manager'].includes(mRole));
        if (!allowedFounderRole) {
          return getError(403, 'Authorized leadership access is required to convert Founder recommendations into tasks.');
        }
        const projQuery = UUID.test(String(clientId || ''))
          ? `op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&status=eq.active&select=id,name&limit=1`
          : `op_projects?agency_id=eq.${agencyId}&status=eq.active&select=id,name&limit=1`;
        const projs = await userRows(projQuery, user.token).catch(() => []);
        const targetProject = projs[0];
        if (!targetProject?.id) return getError(404, 'No active project found to attach task.');

        const safeDue = /^\d{4}-\d{2}-\d{2}$/.test(String(dueOn || ''))
          ? String(dueOn)
          : new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

        const ins = await supabase('/rest/v1/op_work', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            agency_id: agencyId,
            project_id: targetProject.id,
            kind: 'task',
            title: String(title).slice(0, 260),
            due_on: safeDue,
            state: 'open',
            created_by: user.id,
            details: {
              source: 'founder_intelligence_action',
              priority: ['P1', 'P2', 'P3'].includes(String(priority)) ? priority : 'P2',
              issue: String(issue || ''),
              recommended_action: String(action || ''),
              impact: String(impact || ''),
              workflow_stage: 'Assigned — Not Started',
            },
          }),
        }, user.token);
        if (!ins.ok) {
          const err = await ins.json().catch(() => ({}));
          return getError(409, err.message || 'Could not convert recommendation into task.');
        }
        const created = await ins.json();
        await supabase('/rest/v1/op_audit', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            agency_id: agencyId,
            project_id: targetProject.id,
            actor: user.id,
            entity: 'op_work',
            record_id: Array.isArray(created) ? created[0]?.id : null,
            action: 'founder_convert_action',
            snapshot: { title, priority },
          }),
        }, user.token).catch(() => {});
        invalidateWorkspaceBundleCache(String(agencyId));
        return response(200, { ok: true, task: Array.isArray(created) ? created[0] : created });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Action conversion failed.');
      }
    }

    if (pathname === '/api/accounts/workspace-bundle' && req.method === 'GET') {
      const startedAt = Date.now();
      const agencyId = text(url.searchParams.get('agencyId'), 60);
      if (!UUID.test(agencyId)) return getError(400, 'A valid agency ID is required.');
      const user = await requireUser(req);
      if (user instanceof Response) return user;

      const requestedRole = text(url.searchParams.get('role'), 40) || 'agency_admin';
      const requestedClientId = text(url.searchParams.get('clientId'), 60);
      const forceFresh = url.searchParams.get('fresh') === '1';

      const uidEnc = encodeURIComponent(user.id);
      const aidEnc = encodeURIComponent(agencyId);
      const [owner, profList, agencyList, agMembers, clientMemberships] = await Promise.all([
        isPlatformOwner(user.id),
        rows(`account_profiles?user_id=eq.${uidEnc}&select=active&limit=1`).catch(() => []),
        rows(`agencies?id=eq.${aidEnc}&select=id,name,status&limit=1`).catch(() => []),
        rows(`agency_memberships?user_id=eq.${uidEnc}&agency_id=eq.${aidEnc}&status=eq.active&select=role&limit=1`).catch(() => []),
        rows(`client_memberships?agency_id=eq.${aidEnc}&user_id=eq.${uidEnc}&status=eq.active&select=client_id,role`).catch(() => []),
      ]);

      const profileOk = !profList[0] || profList[0].active !== false;
      const agencyActive = agencyList[0]?.status === 'Active';
      const memberRole = profileOk && agencyActive
        ? (agMembers[0]?.role ? String(agMembers[0].role) : (clientMemberships[0]?.role ? String(clientMemberships[0].role) : null))
        : null;
      const isClientOnly = (!agMembers[0] && clientMemberships.length > 0 && profileOk && agencyActive) || Boolean(memberRole && scopedClientRoles.has(memberRole));
      if (!owner && !memberRole) {
        return getError(403, 'An active agency or client membership is required.');
      }

      if (isClientOnly && clientMemberships.length === 0) {
        return getError(403, 'No active client workspace membership found.');
      }

      const effectiveRole = isClientOnly ? 'client' : requestedRole;
      const authorizedClientIds = isClientOnly
        ? clientMemberships.map((m) => String(m.client_id)).filter((id) => UUID.test(id))
        : (requestedClientId && UUID.test(requestedClientId) ? [requestedClientId] : []);

      if (isClientOnly && requestedClientId && !authorizedClientIds.includes(requestedClientId)) {
        return getError(403, 'Access denied for the requested client workspace.');
      }

      const clientCommercial = clientMemberships.some((m) => m.role === 'client_admin');
      const roleLow = String(effectiveRole).toLowerCase();
      const memberLow = String(memberRole || '').toLowerCase();
      const privilegedFinMember = owner || ['super_admin', 'cod', 'finance_lead', 'account_manager', 'project_manager', 'finance_exec'].includes(memberLow);
      const allowFinance = isClientOnly
        ? clientCommercial
        : privilegedFinMember && !['execution', 'content'].includes(roleLow);

      const scopedClientKey = authorizedClientIds.length ? authorizedClientIds.slice().sort().join(',') : 'all';
      const cacheRoleBucket = isClientOnly
        ? (allowFinance ? 'client_fin' : 'client_nofin')
        : ['execution', 'content'].includes(roleLow)
          ? roleLow
          : allowFinance ? 'internal_fin' : 'internal_nofin';
      const cacheKey = `${agencyId}:${cacheRoleBucket}:${scopedClientKey}`;

      if (!forceFresh) {
        const hit = workspaceBundleCache.get(cacheKey);
        if (hit && Date.now() - hit.at < BUNDLE_CACHE_TTL_MS) {
          return response(200, {
            ...hit.payload,
            cacheHit: true,
            queryMs: Date.now() - startedAt,
          });
        }
      }

      try {
        const clientFilter = authorizedClientIds.length ? `&id=${inList(authorizedClientIds)}` : '';
        const projClientFilter = authorizedClientIds.length ? `&client_id=${inList(authorizedClientIds)}` : '';

        const [
          clientsList,
          projectsList,
          contractsList,
          schedulesList,
          invoicesList,
          paymentsList,
          workList,
          balancesList,
          employeesRaw,
        ] = await Promise.all([
          rows(`clients?agency_id=eq.${aidEnc}${clientFilter}&select=id,agency_id,name,legal_name,website,industry,country,status,created_at&order=name.asc`).catch(() => []),
          userRows(`op_projects?agency_id=eq.${aidEnc}${projClientFilter}&select=id,agency_id,client_id,name,status,slot,created_at&order=name.asc`, user.token).catch(() => []),
          userRows(`op_contracts?agency_id=eq.${aidEnc}&select=*`, user.token).catch(() => []),
          allowFinance ? userRows(`op_schedules?agency_id=eq.${aidEnc}&select=*`, user.token).catch(() => []) : Promise.resolve([]),
          allowFinance ? userRows(`op_invoices?agency_id=eq.${aidEnc}&select=*&order=due_on.asc`, user.token).catch(() => []) : Promise.resolve([]),
          allowFinance ? userRows(`op_payments?agency_id=eq.${aidEnc}&select=*&order=paid_on.desc`, user.token).catch(() => []) : Promise.resolve([]),
          userRows(`op_work?agency_id=eq.${aidEnc}&select=id,agency_id,project_id,kind,title,period_start,due_on,assignee,parent_id,file_id,state,details,created_at&order=due_on.asc&limit=500`, user.token).catch(() => []),
          allowFinance ? userRows(`op_balances?agency_id=eq.${aidEnc}&select=*&order=id.asc`, user.token).catch(() => []) : Promise.resolve([]),
          effectiveRole !== 'client'
            ? rows(`employee_directory?agency_id=eq.${aidEnc}&select=id,user_id,name,department,designation,work_email,employee_code&order=name.asc`).catch(() => [])
            : Promise.resolve([]),
        ]);

        const employeesList = employeesRaw.map((e     ) => ({
          ...e,
          full_name: e.full_name || e.name || '',
          role: e.role || e.designation || e.department || '',
          active: e.active !== false,
        }));

        const authClientSet = authorizedClientIds.length ? new Set(authorizedClientIds) : null;
        const scopedClients = authClientSet
          ? clientsList.filter((c     ) => authClientSet.has(String(c.id)))
          : clientsList;
        const scopedProjects = authClientSet
          ? projectsList.filter((p     ) => authClientSet.has(String(p.client_id)))
          : projectsList;

        const projIds = new Set(scopedProjects.map((p     ) => String(p.id)));
        // Strip heavy PDF binaries and extracted KB document text so bundle stays tiny (<60KB) and instant
        const stripWorkRow = (w     ) => {
          if (!w || typeof w !== 'object' || !w.details || typeof w.details !== 'object') return w;
          const d = { ...w.details };
          if (typeof d.pdfBase64 === 'string') { d.hasPdf = true; delete d.pdfBase64; }
          if (typeof d.fileBase64 === 'string') { d.hasFile = true; delete d.fileBase64; }
          if (d.kb && typeof d.kb === 'object' && Array.isArray(d.kb.supportingDocuments)) {
            d.kb = { ...d.kb, supportingDocuments: d.kb.supportingDocuments.map((sd     ) => ({ ...sd, extractedText: undefined })) };
          }
          if (d.pdfData && typeof d.pdfData === 'object') {
            delete d.pdfData;
          }
          return { ...w, details: d };
        };
        const views                                     = [];
        const scopedContracts = authorizedClientIds.length
          ? contractsList.filter((c     ) => projIds.has(String(c.project_id)))
          : contractsList;
        const scopedSchedules = authorizedClientIds.length
          ? schedulesList.filter((s     ) => projIds.has(String(s.project_id)))
          : schedulesList;
        const scopedInvoicesRaw = authorizedClientIds.length
          ? invoicesList.filter((i     ) => projIds.has(String(i.project_id)))
          : invoicesList;
        const scopedInvoices = effectiveRole === 'client'
          ? scopedInvoicesRaw.filter((i     ) => i.state !== 'draft')
          : scopedInvoicesRaw;
        const scopedPayments = authorizedClientIds.length
          ? paymentsList.filter((pay     ) => projIds.has(String(pay.project_id)))
          : paymentsList;
        const rawScopedWork = authorizedClientIds.length
          ? workList.filter((w     ) => projIds.has(String(w.project_id)))
          : workList;
        const scopedWork = rawScopedWork.map(stripWorkRow);

        const paidByInvoice = new Map                                                ();
        for (const p of scopedPayments) {
          const invId = String(p.invoice_id || '');
          if (!invId) continue;
          const cur = paidByInvoice.get(invId) || { received: 0, withheld: 0 };
          if (p.verified_at != null || p.state === 'verified') {
            cur.received += Number(p.cash_minor || 0);
            cur.withheld += Number(p.tds_minor || 0);
          }
          paidByInvoice.set(invId, cur);
        }

        const computedBalances = scopedInvoices
          .filter((i     ) => i.state !== 'draft')
          .map((i     ) => {
            const paid = paidByInvoice.get(String(i.id)) || { received: 0, withheld: 0 };
            const gross = Number(i.gross_minor ?? (Number(i.base_minor || 0) + Number(i.gst_minor || 0)));
            const outstanding = Math.max(0, gross - (paid.received + paid.withheld));
            return {
              id: i.id,
              invoice_id: i.id,
              agency_id: i.agency_id,
              project_id: i.project_id,
              external_no: i.external_no,
              currency: i.currency || 'INR',
              due_on: i.due_on,
              gross_minor: gross,
              received_minor: paid.received,
              withheld_minor: paid.withheld,
              outstanding_minor: outstanding,
            };
          });
        const scopedBalancesList = balancesList.filter((b     ) => projIds.has(String(b.project_id)));
        const balances = scopedBalancesList.length
          ? scopedBalancesList.map((b     ) => ({ ...b, invoice_id: b.invoice_id || b.id }))
          : computedBalances;

        const reports = scopedWork.filter((w     ) => w.kind === 'report');
        const evidence = scopedWork.filter((w     ) => w.kind === 'evidence' || w.details?.evidence_url);
        const qaDecisions = scopedWork.filter((w     ) => w.details?.qc_score != null || w.details?.qc_decision);

        const nowIso = new Date().toISOString();
        const todayIst = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date());

        let integrationSyncs = [
          { source: 'Sutram Live Database', status: 'connected'         , syncedAt: nowIso },
        ];
        try {
          const st = getIntegrationStatus(env);
          integrationSyncs = [
            { source: 'Sutram Live Database', status: 'connected'         , syncedAt: nowIso },
            {
              source: 'Microsoft Teams',
              status: st?.teams?.configured ? 'connected'          : 'not_configured'         ,
              syncedAt: st?.teams?.configured ? nowIso : null,
            },
            {
              source: 'GA4 & Search Console',
              status: isAgencyGoogleConnected(agencyId) ? 'connected'          : (st?.google?.configured ? 'sync_required'          : 'not_configured'         ),
              syncedAt: isAgencyGoogleConnected(agencyId) ? nowIso : null,
            },
            {
              source: 'Resend Email Dispatch',
              status: st?.email?.configured ? 'connected'          : 'not_configured'         ,
              syncedAt: st?.email?.configured ? nowIso : null,
            },
          ];
        } catch { /* non-blocking status read */ }

        const payload = {
          ok: true,
          agencyId,
          agencyName: String(agencyList[0]?.name || 'Sutram Agency'),
          currency: 'INR',
          timeZone: 'Asia/Kolkata',
          fetchedAt: nowIso,
          today: todayIst,
          clients: scopedClients,
          projects: scopedProjects,
          contracts: scopedContracts,
          schedules: scopedSchedules,
          invoices: scopedInvoices,
          balances,
          payments: scopedPayments,
          tasks: scopedWork,
          evidence,
          qaDecisions,
          reports,
          employees: employeesList,
          views,
          integrationSyncs,
        };

        workspaceBundleCache.set(cacheKey, { at: Date.now(), payload });
        return response(200, {
          ...payload,
          cacheHit: false,
          queryMs: Date.now() - startedAt,
        });
      } catch {
        return getError(503, 'Workspace bundle could not be loaded.');
      }
    }

    if (pathname === '/api/accounts/remember' && mode === 'production') {
      try {
        if (rateLimited('remember', req, 60)) return getError(429, 'Please try again later.');
        const { remember } = await import('./remember.js');
        return await remember(req, baseUrl, anonKey, requestFetch);
      } catch { return getError(503, 'Session unavailable.'); }
    }

    const recordAiTelemetry = async (rec                   ) => {
      try {
        await write('ai_usage_logs', 'POST', rec, 'return=minimal');
      } catch { /* Non-blocking telemetry */ }
    };

    const readAgencyAiSettings = async (agencyId        ) => {
      try {
        const list = await rows(`agencies?id=eq.${agencyId}&select=ai_auto_advance_qc,ai_auto_advance_threshold`);
        const row = list[0] || null;
        return {
          autoAdvanceEnabled: row?.ai_auto_advance_qc !== false,
          autoAdvanceThreshold: Math.max(85, Math.min(98, Number(row?.ai_auto_advance_threshold || 90))),
        };
      } catch {
        return { autoAdvanceEnabled: true, autoAdvanceThreshold: 90 };
      }
    };

    if (pathname === '/api/accounts/ai-preferences' && req.method === 'GET') {
      const agencyId = url.searchParams.get('agencyId') || '';
      if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
      const user = await requireUser(req);
      if (user instanceof Response) return user;
      if (!await approved(user, agencyId) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
      const settings = await readAgencyAiSettings(agencyId);
      const monthStart = new Date().toISOString().slice(0, 7) + '-01T00:00:00Z';
      let logs        = [];
      try {
        const lr = await supabase(
          `/rest/v1/ai_usage_logs?agency_id=eq.${agencyId}&created_at=gte.${encodeURIComponent(monthStart)}&select=tier,model_used,fallback_triggered,input_tokens,output_tokens,status`,
          { method: 'GET' },
          user.token,
        );
        if (lr.ok) logs = await lr.json();
      } catch { logs = []; }
      const tier1Runs = logs.filter((l) => l.tier === 'tier_1').length;
      const tier2Runs = logs.filter((l) => l.tier === 'tier_2').length;
      const fallbackCount = logs.filter((l) => l.fallback_triggered).length;
      return response(200, {
        ...settings,
        usage: {
          totalRuns: logs.length,
          tier1Runs,
          tier2Runs,
          fallbackCount,
          activeProvider: env.ANTHROPIC_API_KEY ? 'Anthropic (Tier 2) + Gemini (Tier 1)' : env.GEMINI_API_KEY ? 'Google Gemini (Tier 1 & 2)' : 'Deterministic Fallback',
        },
      });
    }

    if (pathname === '/api/accounts/ai-preferences' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 2048);
        if (body instanceof Response) return body;
        const { agencyId, enabled, threshold } = body                       ;
        if (!UUID.test(String(agencyId || '')) || typeof enabled !== 'boolean') return getError(400, 'Invalid AI preference settings.');
        const thr = Math.round(Number(threshold));
        if (!Number.isFinite(thr) || thr < 85 || thr > 98) return getError(400, 'Minimum auto-advance score must be between 85 and 98.');
        const rpcRes = await rpcAsUser(user, 'update_ai_preferences', { a: agencyId, enabled, threshold: thr });
        if (!rpcRes.ok) {
          const err = await rpcRes.json().catch(() => ({}));
          return getError(rpcRes.status === 403 ? 403 : 400, err.message || 'Could not update AI preferences.');
        }
        return response(200, { result: await rpcRes.json() });
      } catch { return getError(500, 'Could not update AI preferences.'); }
    }

    if (pathname === '/api/content/generate-first-draft' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 32000);
        if (body instanceof Response) return body;
        const { agencyId, projectId, workId } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(projectId || '')) || !UUID.test(String(workId || ''))) {
          return getError(400, 'Invalid content draft request.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Workspace unavailable.');
        const curRes = await supabase(`/rest/v1/op_work?id=eq.${workId}&agency_id=eq.${agencyId}&project_id=eq.${projectId}&select=id,state,title,details`, {
          method: 'GET',
        }, user.token);
        const curRows = curRes.ok ? await curRes.json() : [];
        const cur = Array.isArray(curRows) ? curRows[0] : null;
        if (!cur) return getError(404, 'Content brief not found.');
        const details = (cur.details && typeof cur.details === 'object') ? cur.details : {};
        const service = String(details.service || 'Content');
        const clientName = String(details.client_name || 'Client');
        const brief = (details.brief && typeof details.brief === 'object') ? details.brief : { topic: cur.title };
        // Strictly query up to 3 recently approved pieces for the EXACT same project_id (client isolation)
        let approvedSamples                                       = [];
        try {
          const sr = await supabase(
            `/rest/v1/op_work?agency_id=eq.${agencyId}&project_id=eq.${projectId}&state=eq.approved&select=title,details&limit=3`,
            { method: 'GET' },
            user.token,
          );
          if (sr.ok) {
            const srows = await sr.json();
            approvedSamples = (Array.isArray(srows) ? srows : []).map((r     ) => ({
              title: String(r.title || ''),
              excerpt: String(r.details?.submitted_content || '').slice(0, 220),
            })).filter((x) => x.excerpt);
          }
        } catch { approvedSamples = []; }

        const generated = await generateBriefFirstDraft({
          agencyId: String(agencyId),
          clientId: String(projectId),
          clientName,
          userId: user.id,
          service,
          brief,
          brandGuidelines: details.brand_guidelines || undefined,
          approvedSamples,
          env,
          onTelemetry: recordAiTelemetry,
        });

        const now = new Date().toISOString();
        const versions = Array.isArray(details.versions) ? [...details.versions] : [];
        const nextVer = versions.length + 1;
        versions.push({
          version: nextVer,
          title: generated.title,
          body: generated.content,
          version_source: 'ai_first_draft',
          model_used: generated.modelUsed,
          submitted_by: `Sutram AI (${generated.modelUsed})`,
          submitted_at: now,
        });
        const nextDetails = {
          ...details,
          stage: resolveStage({ state: cur.state, details }) === 'assigned' ? 'in_progress' : resolveStage({ state: cur.state, details }),
          draft_title: generated.title,
          draft_body: generated.content,
          draft_updated_at: now,
          ai_first_draft_notes: generated.notes,
          ai_first_draft_model: generated.modelUsed,
          versions,
        };
        const rpcRes = await rpcAsUser(user, 'workflow_transition', {
          a: agencyId, p: projectId, work_id: workId, next_state: cur.state || 'open', next_details: nextDetails,
        });
        if (!rpcRes.ok) {
          const err = await rpcRes.json().catch(() => ({}));
          return getError(rpcRes.status === 403 ? 403 : 409, err.message || 'Generated draft could not be saved.');
        }
        return response(200, { ...generated, version: nextVer, details: nextDetails });
      } catch (e) {
        return getError(503, e instanceof Error ? e.message : 'AI first draft generation failed.');
      }
    }

    if (pathname === '/api/content/resolve-revision' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 64000);
        if (body instanceof Response) return body;
        const { agencyId, projectId, workId, draftOverride } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(projectId || '')) || !UUID.test(String(workId || ''))) {
          return getError(400, 'Invalid revision request.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Workspace unavailable.');
        const curRes = await supabase(`/rest/v1/op_work?id=eq.${workId}&agency_id=eq.${agencyId}&project_id=eq.${projectId}&select=id,state,title,details`, {
          method: 'GET',
        }, user.token);
        const curRows = curRes.ok ? await curRes.json() : [];
        const cur = Array.isArray(curRows) ? curRows[0] : null;
        if (!cur) return getError(404, 'Content item not found.');
        const details = (cur.details && typeof cur.details === 'object') ? cur.details : {};
        const currentDraft = String(draftOverride || details.draft_body || details.submitted_content || '').trim();
        if (!currentDraft) return getError(400, 'No draft content available to revise.');
        const reviewerFeedback = String(details.revision_reason || details.human_qc?.notes || details.client_approval?.notes || 'Address failed QC criteria.').trim();
        const failedCriteria = [
          ...(Array.isArray(details.ai_qc?.failed) ? details.ai_qc.failed : []),
          ...(Array.isArray(details.qc_report?.ai_result?.critical_flags) ? details.qc_report.ai_result.critical_flags : []),
        ];
        const resolved = await resolveRevisionWithAi({
          agencyId: String(agencyId),
          clientId: String(projectId),
          userId: user.id,
          service: String(details.service || 'Content'),
          currentDraft,
          reviewerFeedback,
          failedCriteria,
          brief: (details.brief && typeof details.brief === 'object') ? details.brief : { topic: cur.title },
          brandGuidelines: details.brand_guidelines || undefined,
          env,
          onTelemetry: recordAiTelemetry,
        });
        return response(200, resolved);
      } catch (e) {
        return getError(503, e instanceof Error ? e.message : 'AI revision resolver failed.');
      }
    }

    if (pathname === '/api/execution/verify-evidence-url' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 8192);
        if (body instanceof Response) return body;
        const { agencyId, projectId, workId, url: targetUrl, brandKeyword } = body                       ;
        if (!UUID.test(String(agencyId || '')) || typeof targetUrl !== 'string' || !targetUrl.trim()) {
          return getError(400, 'Agency ID and publication URL are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const verification = await verifyEvidenceUrl({
          url: targetUrl,
          checkedBy: user.email,
          brandKeyword: typeof brandKeyword === 'string' ? brandKeyword : undefined,
        });
        if (UUID.test(String(projectId || '')) && UUID.test(String(workId || ''))) {
          const curRes = await supabase(`/rest/v1/op_work?id=eq.${workId}&agency_id=eq.${agencyId}&project_id=eq.${projectId}&select=id,state,details`, { method: 'GET' }, user.token);
          const curRows = curRes.ok ? await curRes.json() : [];
          const cur = Array.isArray(curRows) ? curRows[0] : null;
          if (cur) {
            const details = (cur.details && typeof cur.details === 'object') ? cur.details : {};
            const trail = Array.isArray(details.audit_trail) ? [...details.audit_trail] : [];
            trail.push({
              from_stage: details.stage || 'evidence_submitted',
              to_stage: details.stage || 'evidence_submitted',
              action: 'verify_evidence_url',
              actor_id: user.id,
              actor_name: user.email,
              effective_role: 'verifier',
              at: verification.checked_at,
              comment: `URL ${verification.verification_status}: ${verification.url}`,
            });
            await rpcAsUser(user, 'workflow_transition', {
              a: agencyId,
              p: projectId,
              work_id: workId,
              next_state: cur.state || 'open',
              next_details: { ...details, link_verification: verification, audit_trail: trail.slice(-40) },
            });
            invalidateWorkspaceBundleCache(String(agencyId));
          }
        }
        return response(200, { result: verification });
      } catch (e) {
        return getError(400, e instanceof Error ? e.message : 'URL verification failed.');
      }
    }

    if (pathname === '/api/execution/verify-client-links' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 32000);
        if (body instanceof Response) return body;
        const { agencyId, items } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !Array.isArray(items)) return getError(400, 'Invalid batch verification request.');
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const results = await verifyClientLinksBatch({
          items: items.slice(0, 10).map((x     ) => ({
            workId: String(x.workId || ''),
            url: String(x.url || ''),
            brandKeyword: x.brandKeyword ? String(x.brandKeyword) : undefined,
          })),
          checkedBy: user.email,
        });
        return response(200, { results });
      } catch (e) {
        return getError(400, e instanceof Error ? e.message : 'Batch URL verification failed.');
      }
    }

    if (pathname === '/api/ai/check-scope-creep' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 64000);
        if (body instanceof Response) return body;
        const { agencyId, clientId, projectId, sourceType = 'client_request', textContent } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(clientId || '')) || typeof textContent !== 'string' || !textContent.trim()) {
          return getError(400, 'Agency, client, and request/meeting text are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const [clientRows, projRes] = await Promise.all([
          rows(`clients?id=eq.${clientId}&agency_id=eq.${agencyId}&select=id,name,industry`),
          supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&select=id,name,status`, { method: 'GET' }, user.token),
        ]);
        const client = clientRows[0];
        if (!client) return getError(404, 'Client not found.');
        const projs = projRes.ok ? await projRes.json() : [];
        const pid = UUID.test(String(projectId || '')) ? String(projectId) : projs[0]?.id;
        let signedSow                          = { services: projs.map((p     ) => p.name) };
        let monthSummary                          = { delivered: 0, in_progress: 0 };
        if (pid) {
          const [cRes, wRes] = await Promise.all([
            supabase(`/rest/v1/op_contracts?agency_id=eq.${agencyId}&project_id=eq.${pid}&select=terms&limit=1`, { method: 'GET' }, user.token),
            supabase(`/rest/v1/op_work?agency_id=eq.${agencyId}&project_id=eq.${pid}&kind=eq.task&select=state&limit=300`, { method: 'GET' }, user.token),
          ]);
          const contracts = cRes.ok ? await cRes.json() : [];
          if (contracts[0]?.terms) signedSow = contracts[0].terms;
          const workRows = wRes.ok ? await wRes.json() : [];
          if (Array.isArray(workRows)) {
            monthSummary = {
              delivered: workRows.filter((w     ) => w.state === 'approved').length,
              in_progress: workRows.filter((w     ) => w.state !== 'approved').length,
            };
          }
        }
        const analysis = await checkScopeCreep({
          agencyId: String(agencyId),
          clientId: String(clientId),
          clientName: client.name,
          userId: user.id,
          sourceType,
          textContent: textContent.trim(),
          signedSow,
          monthUsageSummary: monthSummary,
          env,
          onTelemetry: recordAiTelemetry,
        });
        return response(200, { result: analysis });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Scope-creep check failed.');
      }
    }

    if (pathname === '/api/growth/workspace' && req.method === 'GET') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const agencyId = String(url.searchParams.get('agencyId') || '');
        const reqClientId = String(url.searchParams.get('clientId') || '');
        const reqRole = String(url.searchParams.get('role') || 'agency_admin');
        if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
        const isAgencyMember = await approved(user, agencyId) || await isPlatformOwner(user.id);
        let isClientMember = false;
        if (!isAgencyMember) {
          if (!UUID.test(reqClientId)) return getError(403, 'Workspace access denied.');
          const cu = await rows(`client_memberships?agency_id=eq.${agencyId}&client_id=eq.${reqClientId}&user_id=eq.${user.id}&status=eq.active&select=id`);
          if (!cu.length) return getError(403, 'Client workspace access denied.');
          isClientMember = true;
        }
        const effectiveRole = isClientMember ? 'client' : reqRole;
        const isRestrictedRole = effectiveRole === 'client' || effectiveRole === 'execution' || effectiveRole === 'content';
        const canSeeCommercials = ['agency_admin', 'account_manager', 'finance', 'operations'].includes(effectiveRole);

        const [agRows, clientRows, projRes, conRes, schRes, workRes, empRows, fileRes] = await Promise.all([
          rows(`agencies?id=eq.${agencyId}&select=name`).catch(() => []),
          rows(`clients?agency_id=eq.${agencyId}&status=eq.Active&select=id,name,industry,website`).catch(() => []),
          supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&select=id,client_id,name,status`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_contracts?agency_id=eq.${agencyId}&select=id,project_id,effective_on,terms`, { method: 'GET' }, user.token),
          canSeeCommercials
            ? supabase(`/rest/v1/op_schedules?agency_id=eq.${agencyId}&select=id,project_id,base_minor`, { method: 'GET' }, user.token)
            : Promise.resolve(null),
          supabase(`/rest/v1/op_work?agency_id=eq.${agencyId}&kind=in.(task,dependency,report,sow)&select=id,project_id,kind,title,state,due_on,details,created_at&order=created_at.desc&limit=1000`, { method: 'GET' }, user.token),
          !isClientMember
            ? rows(`employee_directory?agency_id=eq.${agencyId}&select=user_id,full_name,designation,department&active=eq.true`).catch(() => [])
            : Promise.resolve([]),
          supabase(`/rest/v1/op_files?agency_id=eq.${agencyId}&select=id,project_id,category,object_key,created_at&limit=60`, { method: 'GET' }, user.token),
        ]);

        const projects = projRes.ok ? await projRes.json() : [];
        const contracts = conRes.ok ? await conRes.json() : [];
        const schedules = schRes && schRes.ok ? await schRes.json() : [];
        const workRows = workRes.ok ? await workRes.json() : [];
        const fileRows = fileRes.ok ? await fileRes.json() : [];

        const scopedClients = (UUID.test(reqClientId) ? clientRows.filter((c     ) => c.id === reqClientId) : clientRows);

        // Load merged service catalogue (O+, Reddify, Zedofy, SCRUB)
        const catRow = (Array.isArray(workRows) ? workRows : []).find(
          (w     ) => w.kind === 'sow' && w.details?.catalog_kind === 'growth_service_catalogue',
        );
        const customCatalog                          = Array.isArray(catRow?.details?.entries) ? catRow.details.entries : [];
        const serviceCatalogue = mergeServiceCatalogue(customCatalog, true);
        const zedofyNames = serviceCatalogue.filter((s) => s.parentBrand === 'Zedofy' && s.active).map((s) => s.offeringName);
        const kbRow = (Array.isArray(workRows) ? workRows : []).find(
          (w     ) => w.kind === 'sow' && w.details?.kb_kind === 'central_business_kb' && w.details?.kb,
        );
        const knowledgeBaseRaw                               = kbRow?.details?.kb
          ? (kbRow.details.kb                                )
          : createInitialBusinessKnowledgeBase(agencyId, agRows[0]?.name || 'Agency', zedofyNames);
        // Strip bulky extractedText from UI listing payload while preserving summaries & keywords
        const knowledgeBase                               = {
          ...knowledgeBaseRaw,
          supportingDocuments: (knowledgeBaseRaw.supportingDocuments || []).map((d) => ({ ...d, extractedText: '' })),
        };

        // Load latest cached scan per client
        const scanRows = (Array.isArray(workRows) ? workRows : []).filter(
          (w     ) => w.kind === 'report' && w.details?.report_kind === 'growth_whitespace_scan' && w.details?.analysis,
        );
        const latestAnalysisByClient = new Map                                  ();
        for (const r of scanRows) {
          const cid = String(r.details?.client_id || '');
          if (!cid || latestAnalysisByClient.has(cid)) continue;
          const aObj = r.details.analysis                            ;
          latestAnalysisByClient.set(cid, isRestrictedRole ? redactGrowthAnalysisForClient(aObj) : aObj);
        }

        // Load tracked opportunities from op_work
        const trackedMap = new Map                                  ();
        const oppRows = (Array.isArray(workRows) ? workRows : []).filter(
          (w     ) => w.kind === 'sow' && w.details?.growth_pipeline_kind === 'opportunity' && w.details?.opportunity,
        );
        for (const w of oppRows) {
          const opp = w.details.opportunity                            ;
          if (!opp?.id || trackedMap.has(opp.id)) continue;
          if (UUID.test(reqClientId) && opp.clientId !== reqClientId) continue;
          trackedMap.set(
            opp.id,
            canSeeCommercials
              ? opp
              : {
                  ...opp,
                  approvedMonthlyPotentialInr: null,
                  internalNotes: undefined,
                  commercialDiscussionLog: undefined,
                },
          );
        }

        // Load generated 5-page Growth Reports (client role only sees clientApproved === true & audience === 'client')
        const reportRows = (Array.isArray(workRows) ? workRows : []).filter(
          (w     ) => w.kind === 'report' && w.details?.report_kind === 'growth_intelligence_pdf' && w.details?.meta,
        );
        const reports                           = [];
        for (const w of reportRows) {
          const meta = w.details.meta                          ;
          if (!meta) continue;
          if (UUID.test(reqClientId) && meta.clientId !== reqClientId) continue;
          if (effectiveRole === 'client' && (meta.audience !== 'client' || !meta.clientApproved)) continue;
          reports.push({ ...meta, id: w.id });
        }

        // Client summaries
        const clientsOut = scopedClients.map((c     ) => {
          const cProjs = (Array.isArray(projects) ? projects : []).filter((p     ) => p.client_id === c.id && p.status === 'active');
          const pids = new Set(cProjs.map((p     ) => p.id));
          const cContracts = (Array.isArray(contracts) ? contracts : []).filter((ct     ) => pids.has(ct.project_id));
          const cSched = (Array.isArray(schedules) ? schedules : []).filter((sc     ) => pids.has(sc.project_id));
          const rawRetainer = cContracts.reduce((s        , ct     ) => s + Number(ct.terms?.monthly_retainer_inr || 0), 0)
            || Math.round(cSched.reduce((s        , sc     ) => s + Number(sc.base_minor || 0), 0) / 100);
          const scan = latestAnalysisByClient.get(c.id) || null;
          const cOpps = Array.from(trackedMap.values()).filter((o) => o.clientId === c.id);
          return {
            id: c.id,
            name: c.name,
            industry: c.industry || 'Digital',
            website: c.website || '',
            currentServices: cProjs.map((p     ) => String(p.name || '')).filter(Boolean),
            confirmedRetainerInr: canSeeCommercials ? rawRetainer : null,
            lastAnalysisDate: scan?.analyzedAt || null,
            identifiedCount: cOpps.length || scan?.opportunities?.length || 0,
            highestPriority: scan?.opportunities?.[0]?.priority || cOpps[0]?.priority || 'Needs Assessment',
            hasProject: cProjs.length > 0,
            primaryProjectId: cProjs[0]?.id || '',
            documentsCount: (Array.isArray(fileRows) ? fileRows : []).filter((f     ) => pids.has(f.project_id)).length,
          };
        });

        return response(200, {
          ok: true,
          agencyName: agRows[0]?.name || 'Agency',
          role: effectiveRole,
          canSeeCommercials,
          canManageCatalogue: effectiveRole === 'agency_admin',
          serviceCatalogue,
          knowledgeBase,
          clients: clientsOut,
          analyses: Array.from(latestAnalysisByClient.values()),
          opportunities: Array.from(trackedMap.values()),
          reports,
          owners: (Array.isArray(empRows) ? empRows : []).filter((e     ) =>
            ['Account Manager', 'Client Servicing', 'Operations', 'Management', 'SEO', 'Content'].some((d) =>
              String(e.department || e.designation || '').toLowerCase().includes(d.toLowerCase()),
            ) || true,
          ),
        });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Growth workspace load failed.');
      }
    }

    // -------------------------------------------------------------------------
    // CENTRAL BUSINESS KNOWLEDGE BASE: GET, UPDATE & FILE UPLOAD (PDF/DOCX/TXT/MD)
    // -------------------------------------------------------------------------
    if (pathname === '/api/knowledge-base' && (req.method === 'GET' || req.method === 'POST')) {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = req.method === 'POST' ? await readBody(req, 128000) : {};
        if (body instanceof Response) return body;
        const agencyId = String((req.method === 'GET' ? url.searchParams.get('agencyId') : (body       ).agencyId) || '');
        const role = String((req.method === 'GET' ? url.searchParams.get('role') : (body       ).role) || 'agency_admin');
        if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, agencyId) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');

        const [agRows, projRes, sowRes] = await Promise.all([
          rows(`agencies?id=eq.${agencyId}&select=name`).catch(() => []),
          supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&select=id&limit=1`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_work?agency_id=eq.${agencyId}&kind=eq.sow&select=id,details,created_at&order=created_at.desc&limit=100`, { method: 'GET' }, user.token),
        ]);
        const agencyName = agRows?.[0]?.name || 'Agency';
        const projs = projRes.ok ? await projRes.json() : [];
        const sowRows = sowRes.ok ? await sowRes.json() : [];
        const catRow = (Array.isArray(sowRows) ? sowRows : []).find((w     ) => w.details?.catalog_kind === 'growth_service_catalogue');
        const serviceCatalogue = mergeServiceCatalogue(Array.isArray(catRow?.details?.entries) ? catRow.details.entries : [], true);
        const zedofyNames = serviceCatalogue.filter((s) => s.parentBrand === 'Zedofy' && s.active).map((s) => s.offeringName);

        const kbRow = (Array.isArray(sowRows) ? sowRows : []).find((w     ) => w.details?.kb_kind === 'central_business_kb' && w.details?.kb);
        const currentKb                               = kbRow?.details?.kb
          ? (kbRow.details.kb                                )
          : createInitialBusinessKnowledgeBase(agencyId, agencyName, zedofyNames);

        if (req.method === 'GET') {
          return response(200, { ok: true, knowledgeBase: currentKb, serviceCatalogue });
        }

        if (role !== 'agency_admin') {
          return getError(403, 'Only Agency Admin can modify the Central Business Knowledge Base.');
        }

        const anchorProjectId = Array.isArray(projs) && projs[0]?.id ? projs[0].id : null;
        if (!anchorProjectId) return getError(400, 'At least one agency project is required before saving Knowledge Base.');

        const action = String((body       ).action || 'save');
        const nowIso = new Date().toISOString();
        const actor = user.applicant || user.email;
        let nextKb                               = { ...currentKb };

        if (action === 'resolve_conflict') {
          const conflictId = String((body       ).conflictId || '');
          const resolution = String((body       ).resolution || 'resolved_kept_existing')                                                 ;
          nextKb.conflictFlags = (nextKb.conflictFlags || []).map((f) =>
            f.id === conflictId ? { ...f, status: resolution } : f,
          );
          nextKb.version = Number(currentKb.version || 1) + 1;
          nextKb.lastUpdatedAt = nowIso;
          nextKb.updatedBy = actor;
          nextKb.versionHistory = [
            { version: nextKb.version, updatedAt: nowIso, updatedBy: actor, changeSummary: `Conflict ${conflictId} marked ${resolution}.` },
            ...(currentKb.versionHistory || []).slice(0, 24),
          ];
        } else if (action === 'add_case_study') {
          const cs = (body       ).caseStudy || {};
          const brand = (['O+', 'SCRUB', 'Reddify', 'Zedofy'].includes(String(cs.brand)) ? cs.brand : 'O+')                    ;
          if (!String(cs.title || '').trim() || !String(cs.verifiedOutcome || '').trim()) {
            return getError(400, 'Case study title and verified outcome are required.');
          }
          nextKb.caseStudies = [
            {
              id: `cs_${Date.now().toString(36)}`,
              brand,
              industry: String(cs.industry || 'All').slice(0, 80),
              title: String(cs.title).slice(0, 140),
              challenge: String(cs.challenge || '').slice(0, 400),
              solutionSummary: String(cs.solutionSummary || '').slice(0, 400),
              verifiedOutcome: String(cs.verifiedOutcome).slice(0, 300),
              addedAt: nowIso,
            },
            ...(currentKb.caseStudies || []).slice(0, 40),
          ];
          nextKb.version = Number(currentKb.version || 1) + 1;
          nextKb.lastUpdatedAt = nowIso;
          nextKb.updatedBy = actor;
          nextKb.versionHistory = [
            { version: nextKb.version, updatedAt: nowIso, updatedBy: actor, changeSummary: `Added verified case study: ${String(cs.title).slice(0, 80)}` },
            ...(currentKb.versionHistory || []).slice(0, 24),
          ];
        } else {
          const patch = (body       ).patch || body;
          const overview = typeof patch.businessOverview === 'string' && patch.businessOverview.trim()
            ? patch.businessOverview.trim().slice(0, 4000)
            : currentKb.businessOverview;
          const aiInst = typeof patch.aiInstructions === 'string' && patch.aiInstructions.trim()
            ? patch.aiInstructions.trim().slice(0, 4000)
            : currentKb.aiInstructions;
          const philosophy = typeof patch.corePhilosophy === 'string' && patch.corePhilosophy.trim()
            ? patch.corePhilosophy.trim().slice(0, 240)
            : currentKb.corePhilosophy;

          // Sync verified Zedofy offerings from catalogue automatically without overwriting custom entries
          nextKb = {
            ...currentKb,
            businessOverview: overview,
            aiInstructions: aiInst,
            corePhilosophy: philosophy,
            version: Number(currentKb.version || 1) + 1,
            lastUpdatedAt: nowIso,
            updatedBy: actor,
            solutionBrands: currentKb.solutionBrands.map((b) =>
              b.brand === 'Zedofy' ? { ...b, coreOfferings: zedofyNames, verifiedFromOrgKb: zedofyNames.length > 0 } : b,
            ),
            versionHistory: [
              {
                version: Number(currentKb.version || 1) + 1,
                updatedAt: nowIso,
                updatedBy: actor,
                changeSummary: String(patch.changeSummary || 'Updated Central Business Knowledge Base settings & AI instructions.').slice(0, 200),
              },
              ...(currentKb.versionHistory || []).slice(0, 24),
            ],
          };
        }

        const payload = { kb_kind: 'central_business_kb', kb: nextKb, updated_at: nowIso };
        const saveRes = kbRow?.id
          ? await supabase(`/rest/v1/op_work?id=eq.${kbRow.id}&agency_id=eq.${agencyId}`, {
              method: 'PATCH',
              headers: { Prefer: 'return=minimal' },
              body: JSON.stringify({ details: payload }),
            }, user.token)
          : await supabase(`/rest/v1/op_work`, {
              method: 'POST',
              headers: { Prefer: 'return=minimal' },
              body: JSON.stringify({
                agency_id: agencyId,
                project_id: anchorProjectId,
                kind: 'sow',
                title: 'Central Business Knowledge Base (O+, SCRUB, Reddify, Zedofy)',
                state: 'approved',
                created_by: user.id,
                details: payload,
              }),
            }, user.token);
        if (!saveRes.ok) {
          const dbErr = await saveRes.json().catch(() => ({}));
          return getError(500, dbErr.message || 'Could not persist Business Knowledge Base.');
        }
        invalidateWorkspaceBundleCache(agencyId);
        return response(200, { ok: true, knowledgeBase: nextKb });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Knowledge Base request failed.');
      }
    }

    if (pathname === '/api/knowledge-base/upload' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 8 * 1024 * 1024);
        if (body instanceof Response) return body;
        const { agencyId, role = 'agency_admin', filename, fileBase64 } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        if (String(role) !== 'agency_admin') return getError(403, 'Only Agency Admin can upload Business Knowledge documents.');
        if (!filename || typeof fileBase64 !== 'string' || fileBase64.length < 8) {
          return getError(400, 'Provide a valid PDF, DOCX, TXT, or Markdown file.');
        }

        const extracted = await extractKnowledgeDocumentText({ filename: String(filename), base64: fileBase64 });
        const keywords = extractKeywordsFromText(extracted.text);

        const [agRows, projRes, sowRes] = await Promise.all([
          rows(`agencies?id=eq.${agencyId}&select=name`).catch(() => []),
          supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&select=id&limit=1`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_work?agency_id=eq.${agencyId}&kind=eq.sow&select=id,details,created_at&order=created_at.desc&limit=100`, { method: 'GET' }, user.token),
        ]);
        const agencyName = agRows?.[0]?.name || 'Agency';
        const projs = projRes.ok ? await projRes.json() : [];
        const anchorProjectId = Array.isArray(projs) && projs[0]?.id ? projs[0].id : null;
        if (!anchorProjectId) return getError(400, 'At least one agency project is required before indexing knowledge documents.');

        const sowRows = sowRes.ok ? await sowRes.json() : [];
        const catRow = (Array.isArray(sowRows) ? sowRows : []).find((w     ) => w.details?.catalog_kind === 'growth_service_catalogue');
        const serviceCatalogue = mergeServiceCatalogue(Array.isArray(catRow?.details?.entries) ? catRow.details.entries : [], true);
        const zedofyNames = serviceCatalogue.filter((s) => s.parentBrand === 'Zedofy' && s.active).map((s) => s.offeringName);
        const kbRow = (Array.isArray(sowRows) ? sowRows : []).find((w     ) => w.details?.kb_kind === 'central_business_kb' && w.details?.kb);
        const currentKb                               = kbRow?.details?.kb
          ? (kbRow.details.kb                                )
          : createInitialBusinessKnowledgeBase(String(agencyId), agencyName, zedofyNames);

        const newConflicts = detectKnowledgeCatalogueConflicts({
          sourceName: String(filename),
          proposedTextOrBrandMap: extracted.text,
          existingCatalogue: serviceCatalogue,
        });

        const nowIso = new Date().toISOString();
        const actor = user.applicant || user.email;
        const docEntry = {
          id: `kbdoc_${Date.now().toString(36)}`,
          filename: String(filename).slice(0, 140),
          fileType: extracted.fileType,
          uploadedBy: actor,
          uploadedAt: nowIso,
          sizeBytes: Math.round((fileBase64.length * 3) / 4),
          extractedText: extracted.text.slice(0, 32000),
          indexedKeywords: keywords,
          summary: extracted.text.slice(0, 260).replace(/\s+/g, ' '),
        };

        const nextKb                               = {
          ...currentKb,
          version: Number(currentKb.version || 1) + 1,
          lastUpdatedAt: nowIso,
          updatedBy: actor,
          supportingDocuments: [docEntry, ...(currentKb.supportingDocuments || [])].slice(0, 25),
          conflictFlags: [...newConflicts, ...(currentKb.conflictFlags || [])].slice(0, 30),
          versionHistory: [
            {
              version: Number(currentKb.version || 1) + 1,
              updatedAt: nowIso,
              updatedBy: actor,
              changeSummary: `Indexed KB document ${docEntry.filename} (${extracted.fileType.toUpperCase()})${newConflicts.length ? ` — ${newConflicts.length} classification conflict(s) flagged for Admin review` : ''}.`,
            },
            ...(currentKb.versionHistory || []).slice(0, 24),
          ],
        };

        const payload = { kb_kind: 'central_business_kb', kb: nextKb, updated_at: nowIso };
        const saveRes = kbRow?.id
          ? await supabase(`/rest/v1/op_work?id=eq.${kbRow.id}&agency_id=eq.${agencyId}`, {
              method: 'PATCH',
              headers: { Prefer: 'return=minimal' },
              body: JSON.stringify({ details: payload }),
            }, user.token)
          : await supabase(`/rest/v1/op_work`, {
              method: 'POST',
              headers: { Prefer: 'return=minimal' },
              body: JSON.stringify({
                agency_id: agencyId,
                project_id: anchorProjectId,
                kind: 'sow',
                title: 'Central Business Knowledge Base (O+, SCRUB, Reddify, Zedofy)',
                state: 'approved',
                created_by: user.id,
                details: payload,
              }),
            }, user.token);
        if (!saveRes.ok) {
          const dbErr = await saveRes.json().catch(() => ({}));
          return getError(500, dbErr.message || 'Could not index uploaded knowledge document.');
        }

        invalidateWorkspaceBundleCache(String(agencyId));
        return response(200, {
          ok: true,
          document: docEntry,
          conflictsDetected: newConflicts,
          knowledgeBase: nextKb,
        });
      } catch (e) {
        return getError(422, e instanceof Error ? e.message : 'Document extraction failed.');
      }
    }

    if (pathname === '/api/growth/catalogue' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 32768);
        if (body instanceof Response) return body;
        const { agencyId, action = 'save', role = 'agency_admin', entry } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        if (String(role) !== 'agency_admin') return getError(403, 'Only Agency Admin can modify the group service catalogue.');

        const projRes = await supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&select=id&limit=1`, { method: 'GET' }, user.token);
        const projs = projRes.ok ? await projRes.json() : [];
        const anchorProjectId = Array.isArray(projs) && projs[0]?.id ? projs[0].id : null;
        if (!anchorProjectId) return getError(400, 'At least one agency project is required before saving catalogue configuration.');

        const workRes = await supabase(
          `/rest/v1/op_work?agency_id=eq.${agencyId}&kind=eq.sow&select=id,details&limit=500`,
          { method: 'GET' },
          user.token,
        );
        const workRows = workRes.ok ? await workRes.json() : [];
        const catRow = (Array.isArray(workRows) ? workRows : []).find(
          (w     ) => w.details?.catalog_kind === 'growth_service_catalogue',
        );
        const existingCustom                          = Array.isArray(catRow?.details?.entries) ? catRow.details.entries : [];
        const merged = mergeServiceCatalogue(existingCustom, true);

        const brand = (['O+', 'Zedofy', 'SCRUB', 'Reddify'].includes(String(entry?.parentBrand))
          ? String(entry.parentBrand)
          : 'Zedofy')                 ;
        const offeringName = String(entry?.offeringName || '').trim();
        if (!offeringName) return getError(400, 'Offering name is required.');
        const entryId = String(entry?.id || slugCatalogueId(brand, offeringName));
        const existingIdx = existingCustom.findIndex((x) => x.id === entryId);
        const defaultRef = merged.find((x) => x.id === entryId);

        let nextEntry                       ;
        if (action === 'toggle') {
          const cur = existingCustom[existingIdx] || defaultRef;
          if (!cur) return getError(404, 'Catalogue service not found.');
          nextEntry = { ...cur, active: entry?.active !== undefined ? Boolean(entry.active) : !cur.active };
        } else {
          nextEntry = {
            id: entryId,
            offeringName: offeringName.slice(0, 120),
            parentBrand: brand,
            category: String(entry?.category || (brand === 'Zedofy' ? 'Growth Solutions' : brand === 'SCRUB' ? 'Reputation & Brand Trust' : 'Organic Search')).slice(0, 80),
            description: String(entry?.description || '').slice(0, 500),
            applicableIndustries: Array.isArray(entry?.applicableIndustries)
              ? entry.applicableIndustries.map(String)
              : String(entry?.applicableIndustries || 'All').split(',').map((x) => x.trim()).filter(Boolean),
            businessChallenges: Array.isArray(entry?.businessChallenges)
              ? entry.businessChallenges.map(String)
              : String(entry?.businessChallenges || '').split(',').map((x) => x.trim()).filter(Boolean),
            expectedOutcomes: Array.isArray(entry?.expectedOutcomes)
              ? entry.expectedOutcomes.map(String)
              : String(entry?.expectedOutcomes || '').split(',').map((x) => x.trim()).filter(Boolean),
            requiredInputs: Array.isArray(entry?.requiredInputs)
              ? entry.requiredInputs.map(String)
              : String(entry?.requiredInputs || '').split(',').map((x) => x.trim()).filter(Boolean),
            identificationSignals: Array.isArray(entry?.identificationSignals)
              ? entry.identificationSignals.map(String)
              : String(entry?.identificationSignals || '').split(',').map((x) => x.trim()).filter(Boolean),
            deliverables: Array.isArray(entry?.deliverables)
              ? entry.deliverables.map(String)
              : String(entry?.deliverables || '').split(',').map((x) => x.trim()).filter(Boolean),
            approvedMonthlyPriceInr:
              entry?.approvedMonthlyPriceInr === '' || entry?.approvedMonthlyPriceInr === null || entry?.approvedMonthlyPriceInr === undefined
                ? null
                : Math.max(0, Number(entry.approvedMonthlyPriceInr)),
            active: entry?.active !== false,
            isDefault: Boolean(defaultRef?.isDefault),
          };
        }

        const nextCustom = [...existingCustom];
        if (existingIdx >= 0) nextCustom[existingIdx] = nextEntry;
        else nextCustom.push(nextEntry);

        const nextDetails = { catalog_kind: 'growth_service_catalogue', entries: nextCustom, updated_at: new Date().toISOString(), updated_by: user.id };
        if (catRow?.id) {
          await supabase(`/rest/v1/op_work?id=eq.${catRow.id}&agency_id=eq.${agencyId}`, {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ details: nextDetails }),
          }, user.token);
        } else {
          await supabase(`/rest/v1/op_work`, {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({
              agency_id: agencyId,
              project_id: anchorProjectId,
              kind: 'sow',
              title: 'Sutram Group Service Catalogue (O+ / Zedofy / SCRUB)',
              state: 'approved',
              created_by: user.id,
              details: nextDetails,
            }),
          }, user.token);
        }

        return response(200, { ok: true, entry: nextEntry, serviceCatalogue: mergeServiceCatalogue(nextCustom, true) });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Service catalogue update failed.');
      }
    }

    if (pathname === '/api/growth/detect-whitespace' && req.method === 'POST') {
      const requestId = `ws_${Date.now().toString(36)}`;
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 16000);
        if (body instanceof Response) return body;
        const { agencyId, clientId, forceRegenerate = false, businessObjectives = '' } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');

        const [agRows, clientList, projRes, conRes, schRes, workRes, fileRes] = await Promise.all([
          rows(`agencies?id=eq.${agencyId}&select=name`).catch(() => []),
          rows(`clients?agency_id=eq.${agencyId}&status=eq.Active&select=id,name,industry,website`),
          supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&select=id,client_id,name,status`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_contracts?agency_id=eq.${agencyId}&select=id,project_id,effective_on,terms`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_schedules?agency_id=eq.${agencyId}&select=id,project_id,base_minor`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_work?agency_id=eq.${agencyId}&kind=in.(task,dependency,report,sow)&select=id,project_id,kind,title,state,due_on,details,created_at&order=created_at.desc&limit=1000`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_files?agency_id=eq.${agencyId}&select=id,project_id,category,object_key,created_at&limit=100`, { method: 'GET' }, user.token),
        ]);
        const agencyName = agRows?.[0]?.name || 'Agency';
        const projects = projRes.ok ? await projRes.json() : [];
        const contracts = conRes.ok ? await conRes.json() : [];
        const schedules = schRes.ok ? await schRes.json() : [];
        const workRows = workRes.ok ? await workRes.json() : [];
        const files = fileRes.ok ? await fileRes.json() : [];
        const today = new Date().toISOString().slice(0, 10);

        const catRow = (Array.isArray(workRows) ? workRows : []).find(
          (w     ) => w.kind === 'sow' && w.details?.catalog_kind === 'growth_service_catalogue',
        );
        const catalogue = mergeServiceCatalogue(Array.isArray(catRow?.details?.entries) ? catRow.details.entries : [], true);
        const zedofyNames = catalogue.filter((s) => s.parentBrand === 'Zedofy' && s.active).map((s) => s.offeringName);

        const kbRow = (Array.isArray(workRows) ? workRows : []).find(
          (w     ) => w.kind === 'sow' && w.details?.kb_kind === 'central_business_kb' && w.details?.kb,
        );
        const knowledgeBase = kbRow?.details?.kb
          ? (kbRow.details.kb                                )
          : createInitialBusinessKnowledgeBase(String(agencyId), agencyName, zedofyNames);
        const kbDigest = buildKnowledgePromptDigest(knowledgeBase, 6000);

        const existingScans = new Map                                  ();
        const scanVersionByClient = new Map                ();
        for (const w of Array.isArray(workRows) ? workRows : []) {
          if (w.kind === 'report' && w.details?.report_kind === 'growth_whitespace_scan' && w.details?.analysis) {
            const cid = String(w.details.client_id || '');
            if (cid) {
              scanVersionByClient.set(cid, (scanVersionByClient.get(cid) || 0) + 1);
              if (!existingScans.has(cid)) existingScans.set(cid, w.details.analysis                            );
            }
          }
        }

        const existingOppIds = new Set        (
          (Array.isArray(workRows) ? workRows : [])
            .filter((w     ) => w.kind === 'sow' && w.details?.growth_pipeline_kind === 'opportunity' && w.details?.opportunity?.id)
            .map((w     ) => String(w.details.opportunity.id)),
        );

        const targetClients = (UUID.test(String(clientId || '')) ? clientList.filter((c     ) => c.id === clientId) : clientList).slice(0, 6);
        if (!targetClients.length) {
          return getError(404, 'Client record not found or inactive in this workspace.');
        }
        const analyses                             = [];
        const flatOpportunities        = [];
        const agencyFallbackProjId = (Array.isArray(projects) ? projects : []).find((p     ) => p?.id)?.id || '';

        for (const c of targetClients) {
          const cProjs = (Array.isArray(projects) ? projects : []).filter((p     ) => p.client_id === c.id);
          const pids = new Set(cProjs.map((p     ) => p.id));
          const cWork = (Array.isArray(workRows) ? workRows : []).filter((w     ) => pids.has(w.project_id));
          const cTasks = cWork.filter((w     ) => w.kind === 'task');
          const cDeps = cWork.filter((w     ) => w.kind === 'dependency');
          const cContracts = (Array.isArray(contracts) ? contracts : []).filter((ct     ) => pids.has(ct.project_id));
          const cSched = (Array.isArray(schedules) ? schedules : []).filter((sc     ) => pids.has(sc.project_id));
          const cFiles = (Array.isArray(files) ? files : []).filter((f     ) => pids.has(f.project_id));

          const verifiedCount = cTasks.filter((t     ) => t.state === 'approved' || t.details?.workflow_stage === 'Verified Completion').length;
          const overdueCount = cTasks.filter((t     ) => t.state !== 'approved' && t.due_on && t.due_on < today).length;
          const revisionCount = cTasks.filter((t     ) => t.state === 'rework').length;
          const blockedDeps = cDeps.filter((d     ) => d.state !== 'approved' && d.state !== 'complete').length;
          const ratio = cTasks.length ? verifiedCount / cTasks.length : 1;
          const healthLabel = overdueCount >= 5 || ratio < 0.4 ? 'At Risk' : overdueCount > 0 || ratio < 0.75 ? 'Needs Attention' : 'On Track';
          const retainerInr = cContracts.reduce((s        , ct     ) => s + Number(ct.terms?.monthly_retainer_inr || 0), 0)
            || Math.round(cSched.reduce((s        , sc     ) => s + Number(sc.base_minor || 0), 0) / 100);

          const momNotes = cWork
            .filter((w     ) => w.kind === 'report' && w.details?.meeting_summary)
            .map((w     ) => String(w.details.meeting_summary));
          const fbNotes = cTasks
            .map((t     ) => t.details?.client_approval?.comment || t.details?.feedback || '')
            .filter(Boolean);
          const ga4GscRows = cWork.filter((w     ) => w.kind === 'report' && (w.details?.ga4 || w.details?.gsc || w.details?.integration === 'google_analytics'));
          const priorAnalysis = existingScans.get(c.id);
          const nextVersion = (scanVersionByClient.get(c.id) || 0) + 1;

          const input                      = {
            agencyId: String(agencyId),
            clientId: c.id,
            clientName: c.name,
            industry: c.industry || 'Digital',
            website: c.website || '',
            activeServices: cProjs.map((p     ) => String(p.name || '')).filter(Boolean),
            confirmedRetainerInr: retainerInr,
            deliverableCount: cTasks.length,
            verifiedCount,
            overdueCount,
            revisionCount,
            blockedDependenciesCount: blockedDeps,
            clientHealthStatus: healthLabel,
            contractSummary: cContracts.map((ct     ) => ct.terms?.scope_summary || ct.terms?.title || '').filter(Boolean).join('; '),
            meetingNotes: momNotes,
            feedbackNotes: fbNotes,
            reportTitles: cWork.filter((w     ) => w.kind === 'report' && !w.details?.report_kind).map((w     ) => String(w.title || '')),
            documentNames: cFiles.map((f     ) => String(f.object_key || '').split('/').pop() || f.category),
            ga4Connected: ga4GscRows.some((r     ) => Boolean(r.details?.ga4)),
            gscConnected: ga4GscRows.some((r     ) => Boolean(r.details?.gsc)),
            ga4Summary: ga4GscRows.find((r     ) => r.details?.ga4)?.details?.ga4 ? JSON.stringify(ga4GscRows.find((r     ) => r.details?.ga4).details.ga4).slice(0, 500) : undefined,
            gscSummary: ga4GscRows.find((r     ) => r.details?.gsc)?.details?.gsc ? JSON.stringify(ga4GscRows.find((r     ) => r.details?.gsc).details.gsc).slice(0, 500) : undefined,
            businessObjectives: String(businessObjectives || ''),
            knowledgeBaseDigest: kbDigest,
            knowledgeBaseVersion: knowledgeBase.version,
            analysisVersion: nextVersion,
            previousAnalysisSummary: priorAnalysis?.executiveSummary || '',
            analysisPeriod: today.slice(0, 7),
            catalogue,
          };

          const digest = computeEvidenceDigest(input);
          const cached = existingScans.get(c.id);
          let analysis                          ;

          if (!forceRegenerate && cached && cached.evidenceDigest === digest) {
            analysis = { ...cached, cached: true };
          } else {
            analysis = await runClientWhitespaceAiScan({
              input,
              userId: user.id,
              env,
              onTelemetry: recordAiTelemetry,
            });
            const check = validateWhitespaceAnalysis(analysis);
            if (!check.valid) {
              console.error(`[${requestId}] Invalid AI analysis schema:`, check.errors);
              return getError(422, `Analysis validation failed (${requestId}): ${check.errors.join('; ')}`);
            }
            const anchorProjId = cProjs[0]?.id || agencyFallbackProjId;
            if (!anchorProjId) {
              return getError(400, `Cannot persist analysis (${requestId}): no project workspace initialized in this agency.`);
            }
            const scanIns = await supabase(`/rest/v1/op_work`, {
              method: 'POST',
              headers: { Prefer: 'return=representation' },
              body: JSON.stringify({
                agency_id: agencyId,
                project_id: anchorProjId,
                kind: 'report',
                title: `Growth White Space Scan · ${c.name}`.slice(0, 280),
                period_start: `${today.slice(0, 7)}-01`,
                state: 'complete',
                created_by: user.id,
                details: {
                  report_kind: 'growth_whitespace_scan',
                  client_id: c.id,
                  evidence_digest: digest,
                  kb_version: knowledgeBase.version,
                  analysis_version: analysis.analysisVersion || nextVersion,
                  analysis,
                },
              }),
            }, user.token);
            if (!scanIns.ok) {
              const dbErr = await scanIns.json().catch(() => ({}));
              console.error(`[${requestId}] Failed to persist growth_whitespace_scan:`, dbErr?.message || scanIns.status);
              return getError(500, `Could not save White Space analysis (${requestId}): ${dbErr?.message || 'Database persistence error'}`);
            }
            invalidateWorkspaceBundleCache(String(agencyId));
          }

          const anchorProjId = cProjs[0]?.id || agencyFallbackProjId;
          for (const opp of analysis.opportunities) {
            flatOpportunities.push({
              ...opp,
              targetService: opp.recommendedService,
              rationale: opp.identifiedGap,
              evidenceSummary: opp.supportingEvidence,
              recommendedOffer: opp.recommendedNextAction,
            });
            if (anchorProjId && !existingOppIds.has(opp.id)) {
              const tracked                           = {
                id: opp.id,
                agencyId: String(agencyId),
                clientId: c.id,
                clientName: c.name,
                analysisId: analysis.analysisId,
                opportunityName: opp.opportunityName,
                recommendedService: opp.recommendedService,
                parentBrand: opp.parentBrand,
                priority: opp.priority,
                weightedScore: opp.score.weightedTotal,
                stage: opp.priority === 'Needs Assessment' ? 'Under Assessment' : 'Qualified',
                identifiedGap: opp.identifiedGap,
                supportingEvidence: opp.supportingEvidence,
                expectedBusinessImpact: opp.expectedBusinessImpact,
                recommendedNextAction: opp.recommendedNextAction,
                approvedMonthlyPotentialInr: opp.approvedMonthlyPotentialInr,
                updatedAt: new Date().toISOString(),
              };
              await supabase(`/rest/v1/op_work`, {
                method: 'POST',
                headers: { Prefer: 'return=minimal' },
                body: JSON.stringify({
                  agency_id: agencyId,
                  project_id: anchorProjId,
                  kind: 'sow',
                  title: opp.opportunityName,
                  state: 'open',
                  created_by: user.id,
                  details: { growth_pipeline_kind: 'opportunity', opportunity: tracked },
                }),
              }, user.token);
              existingOppIds.add(opp.id);
            }
          }
          analyses.push(analysis);
        }

        return response(200, { ok: true, analysis: analyses[0] || null, analyses, opportunities: flatOpportunities });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'White-space scan failed.');
      }
    }

    if (pathname === '/api/growth/report' && req.method === 'POST') {
      const requestId = `gr_${Date.now().toString(36)}`;
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 32768);
        if (body instanceof Response) return body;
        const {
          agencyId,
          clientId,
          role = 'agency_admin',
          audience = 'internal',
          action = 'generate',
          reportId = '',
          forceRegenerate = false,
          commercialStage = 'Qualified',
        } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');

        const isAgencyMember = await approved(user, String(agencyId)) || await isPlatformOwner(user.id);
        let isClientMember = false;
        if (!isAgencyMember) {
          if (!UUID.test(String(clientId || ''))) return getError(403, 'Workspace access denied.');
          const cu = await rows(`client_memberships?agency_id=eq.${agencyId}&client_id=eq.${clientId}&user_id=eq.${user.id}&status=eq.active&select=id`);
          if (!cu.length) return getError(403, 'Client workspace access denied.');
          isClientMember = true;
        }
        const effectiveRole = isClientMember ? 'client' : String(role || 'agency_admin');
        const effectiveAudience                        = effectiveRole === 'client' ? 'client' : audience === 'client' ? 'client' : 'internal';

        if (action === 'share_client' && !['agency_admin', 'account_manager'].includes(effectiveRole)) {
          return getError(403, 'Account Manager or Agency Admin approval is required to share client growth reports.');
        }

        const isValidPdfB64 = (b64         ) =>
          typeof b64 === 'string' &&
          b64.length > 100 &&
          Buffer.from(b64, 'base64').subarray(0, 5).toString('ascii') === '%PDF-';

        // 1. Direct fetch / download by explicit reportId (no scanning all reports in the agency)
        if (reportId) {
          const singleRes = await supabase(
            `/rest/v1/op_work?id=eq.${reportId}&agency_id=eq.${agencyId}&select=id,project_id,title,state,file_id,details,created_at`,
            { method: 'GET' },
            user.token,
          );
          const singleRows = singleRes.ok ? await singleRes.json() : [];
          const row = Array.isArray(singleRows) ? singleRows[0] : null;
          if (!row?.details?.meta) return getError(404, `Saved Growth Report not found (${requestId}).`);
          if (effectiveRole === 'client' && (row.details.meta.audience !== 'client' || !row.details.meta.clientApproved || row.details.meta.clientId !== clientId)) {
            return getError(403, 'Client permission restricted to approved client growth reports.');
          }

          if (action === 'share_client') {
            if (row.details.meta.audience !== 'client') {
              return getError(400, 'Generate the Client Growth Opportunity Report (redacted) before sharing to the Client Workspace.');
            }
            const targetClientId = row.details.meta.clientId;
            const cProjRes = targetClientId
              ? await supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${targetClientId}&select=id&limit=1`, { method: 'GET' }, user.token)
              : null;
            const cProjs = cProjRes?.ok ? await cProjRes.json() : [];
            const clientProjectId = Array.isArray(cProjs) && cProjs[0]?.id ? String(cProjs[0].id) : row.project_id;
            const updatedDetails = {
              ...row.details,
              doc_category: 'Growth Intelligence Reports',
              meta: {
                ...row.details.meta,
                clientApproved: true,
                clientApprovedBy: user.email,
                clientApprovedAt: new Date().toISOString(),
              },
            };
            const updRes = await supabase(`/rest/v1/op_work?id=eq.${reportId}&agency_id=eq.${agencyId}`, {
              method: 'PATCH',
              headers: { Prefer: 'return=minimal' },
              body: JSON.stringify({ project_id: clientProjectId, state: 'published', details: updatedDetails }),
            }, user.token);
            if (!updRes.ok) return getError(500, `Could not publish report (${requestId}).`);
            invalidateWorkspaceBundleCache(String(agencyId));
            return response(200, { ok: true, requestId, shared: true, meta: updatedDetails.meta });
          }

          let pdfB64 = row.details.pdfBase64;
          let repairedPdf = false;
          // If record exists without binary PDF, rebuild cleanly from stored analysis
          if (!isValidPdfB64(pdfB64)) {
            const scanRes = await supabase(
              `/rest/v1/op_work?agency_id=eq.${agencyId}&kind=eq.report&select=id,details,created_at&order=created_at.desc&limit=80`,
              { method: 'GET' },
              user.token,
            );
            const scans = scanRes.ok ? await scanRes.json() : [];
            const targetScan = (Array.isArray(scans) ? scans : []).find(
              (s     ) =>
                s.details?.report_kind === 'growth_whitespace_scan' &&
                s.details?.client_id === row.details.meta.clientId &&
                s.details?.analysis,
            );
            if (!targetScan?.details?.analysis) {
              return getError(404, `Stored PDF binary is missing and no source analysis was found (${requestId}).`);
            }
            const ag = (await rows(`agencies?id=eq.${agencyId}&select=name`))[0];
            const rebuiltBytes = buildGrowthPdfBytes({
              analysis: targetScan.details.analysis                            ,
              audience: row.details.meta.audience || 'internal',
              agencyName: ag?.name || 'Agency',
              commercialStage: String(commercialStage || 'Qualified'),
              reportVersion: row.details.meta.version || 1,
              generatedDate: String(row.details.meta.generatedAt || new Date().toISOString()).slice(0, 10),
              generatedBy: row.details.meta.generatedBy || user.email,
            });
            pdfB64 = Buffer.from(rebuiltBytes).toString('base64');
            repairedPdf = true;
            await supabase(`/rest/v1/op_work?id=eq.${reportId}&agency_id=eq.${agencyId}`, {
              method: 'PATCH',
              headers: { Prefer: 'return=minimal' },
              body: JSON.stringify({ details: { ...row.details, pdfBase64: pdfB64 } }),
            }, user.token).catch(() => {});
          }

          return response(200, {
            ok: true,
            requestId,
            reused: !repairedPdf,
            repairedPdf,
            stages: ['Retrieving stored report', 'Validating permissions', 'Validating PDF binary', 'Report ready'],
            meta: { ...row.details.meta, id: row.id, fileId: row.file_id || row.details.meta.fileId },
            documentId: row.id,
            fileId: row.file_id || row.details.meta.fileId || null,
            filename: row.details.meta.filename || buildGrowthPdfFilename(row.details.meta.clientName || 'Client'),
            mimeType: 'application/pdf',
            base64: pdfB64,
          });
        }

        if (!UUID.test(String(clientId || ''))) return getError(400, 'Select a valid client.');

        const workRes = await supabase(
          `/rest/v1/op_work?agency_id=eq.${agencyId}&kind=eq.report&select=id,project_id,title,state,file_id,details,created_at&order=created_at.desc&limit=120`,
          { method: 'GET' },
          user.token,
        );
        if (!workRes.ok) {
          return getError(500, `Could not query growth reports (${requestId}).`);
        }
        const allReports = await workRes.json();

        // Client role cannot trigger arbitrary fresh unapproved report synthesis
        if (effectiveRole === 'client') {
          const approvedClientRow = (Array.isArray(allReports) ? allReports : []).find(
            (r     ) => r.details?.report_kind === 'growth_intelligence_pdf' && r.details?.meta?.clientId === clientId && r.details?.meta?.audience === 'client' && r.details?.meta?.clientApproved && isValidPdfB64(r.details?.pdfBase64),
          );
          if (!approvedClientRow) return getError(403, 'No approved Client Growth Opportunity Report is shared for this client yet.');
          return response(200, {
            ok: true,
            requestId,
            reused: true,
            stages: ['Report ready'],
            meta: { ...approvedClientRow.details.meta, id: approvedClientRow.id, fileId: approvedClientRow.file_id || approvedClientRow.details.meta?.fileId },
            documentId: approvedClientRow.id,
            fileId: approvedClientRow.file_id || approvedClientRow.details.meta?.fileId || null,
            filename: approvedClientRow.details.meta.filename,
            mimeType: 'application/pdf',
            base64: approvedClientRow.details.pdfBase64,
          });
        }

        // Find latest persisted scan for this client
        const scanRow = (Array.isArray(allReports) ? allReports : []).find(
          (r     ) => r.details?.report_kind === 'growth_whitespace_scan' && r.details?.client_id === clientId && r.details?.analysis,
        );
        if (!scanRow?.details?.analysis) {
          return getError(404, `Run "Scan White Space Opportunity" for this client first (${requestId}).`);
        }
        const analysis = scanRow.details.analysis                            ;

        // Reuse existing valid stored PDF for same analysis + audience unless forceRegenerate
        const existingPdfRow = !forceRegenerate
          ? (Array.isArray(allReports) ? allReports : []).find(
              (r     ) =>
                r.details?.report_kind === 'growth_intelligence_pdf' &&
                r.details?.meta?.clientId === clientId &&
                r.details?.meta?.analysisId === analysis.analysisId &&
                r.details?.meta?.audience === effectiveAudience &&
                isValidPdfB64(r.details?.pdfBase64),
            )
          : null;

        if (existingPdfRow) {
          return response(200, {
            ok: true,
            requestId,
            reused: true,
            stages: ['Retrieving saved analysis', 'Reusing stored 5-page PDF', 'Report ready'],
            meta: { ...existingPdfRow.details.meta, id: existingPdfRow.id, fileId: existingPdfRow.file_id || existingPdfRow.details.meta?.fileId },
            documentId: existingPdfRow.id,
            fileId: existingPdfRow.file_id || existingPdfRow.details.meta?.fileId || null,
            filename: existingPdfRow.details.meta.filename,
            mimeType: 'application/pdf',
            base64: existingPdfRow.details.pdfBase64,
          });
        }

        const priorCount = (Array.isArray(allReports) ? allReports : []).filter(
          (r     ) => r.details?.report_kind === 'growth_intelligence_pdf' && r.details?.meta?.clientId === clientId,
        ).length;
        const ag = (await rows(`agencies?id=eq.${agencyId}&select=name`))[0];
        const agencyName = ag?.name || 'Agency';
        const today = new Date().toISOString().slice(0, 10);
        const version = priorCount + 1;
        const filename = buildGrowthPdfFilename(analysis.clientName, today);

        const pdfBytes = buildGrowthPdfBytes({
          analysis,
          audience: effectiveAudience,
          agencyName,
          commercialStage: String(commercialStage || 'Qualified'),
          reportVersion: version,
          generatedDate: today,
          generatedBy: user.email,
        });
        if (!pdfBytes || pdfBytes.length < 200 || Buffer.from(pdfBytes.subarray(0, 5)).toString('ascii') !== '%PDF-') {
          console.error(`[${requestId}] PDF rendering failure: invalid bytes`);
          return getError(500, `PDF rendering failed (${requestId}). Please retry.`);
        }
        const base64 = Buffer.from(pdfBytes).toString('base64');

        // Resolve anchor client project if provisioned
        const cProjRes = await supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&select=id&limit=1`, { method: 'GET' }, user.token);
        const cProjs = cProjRes.ok ? await cProjRes.json() : [];
        const targetProjectId = Array.isArray(cProjs) && cProjs[0]?.id ? String(cProjs[0].id) : scanRow.project_id;

        // Register in op_files document storage registry
        let fileId                    ;
        const fRes = await supabase(`/rest/v1/op_files`, {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            agency_id: agencyId,
            project_id: targetProjectId,
            category: 'report',
            object_key: `growth-reports/${filename.toLowerCase()}`,
            uploader: user.id,
          }),
        }, user.token);
        if (fRes.ok) {
          const fRows = await fRes.json();
          fileId = Array.isArray(fRows) && fRows[0]?.id ? String(fRows[0].id) : undefined;
        }

        const meta                         = {
          id: '',
          reportKind: 'growth_intelligence_pdf',
          agencyId: String(agencyId),
          clientId: String(clientId),
          clientName: analysis.clientName,
          analysisId: analysis.analysisId,
          audience: effectiveAudience,
          version,
          filename,
          generatedAt: new Date().toISOString(),
          generatedBy: user.email,
          clientApproved: false,
          ...(fileId ? { fileId } : {}),
        };

        const ins = await supabase(`/rest/v1/op_work`, {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            agency_id: agencyId,
            project_id: targetProjectId,
            kind: 'report',
            title: `${analysis.clientName} · Growth Intelligence Report (v${version} · ${effectiveAudience === 'client' ? 'Client Edition' : 'Internal'})`.slice(0, 280),
            period_start: `${today.slice(0, 7)}-01`,
            state: 'complete',
            ...(fileId ? { file_id: fileId } : {}),
            created_by: user.id,
            details: {
              report_kind: 'growth_intelligence_pdf',
              doc_category: 'Growth Intelligence Reports',
              client_id: clientId,
              analysis_version: analysis.analysisVersion || 1,
              kb_version: analysis.knowledgeBaseVersion || 1,
              file_id: fileId || null,
              filename,
              mimeType: 'application/pdf',
              meta,
              pdfBase64: base64,
            },
          }),
        }, user.token);
        if (!ins.ok) {
          const dbErr = await ins.json().catch(() => ({}));
          console.error(`[${requestId}] Failed to save Growth PDF record:`, dbErr?.message || ins.status);
          return getError(500, `Could not persist generated Growth Report (${requestId}): ${dbErr?.message || 'Storage error'}`);
        }
        const saved = await ins.json();
        const savedId = Array.isArray(saved) && saved[0]?.id ? String(saved[0].id) : '';
        if (!savedId) return getError(500, `Report record ID missing after persistence (${requestId}).`);
        meta.id = savedId;
        invalidateWorkspaceBundleCache(String(agencyId));

        return response(200, {
          ok: true,
          requestId,
          reused: false,
          stages: ['Retrieving saved analysis', 'Preparing report', 'Rendering PDF', 'Saving document', 'Report ready'],
          meta,
          documentId: savedId,
          fileId: fileId || null,
          filename,
          mimeType: 'application/pdf',
          base64,
        });
      } catch (e) {
        console.error(`[${requestId}] Growth report unhandled error:`, e instanceof Error ? e.message : e);
        return getError(500, `${e instanceof Error ? e.message : 'Growth report generation failed.'} (${requestId})`);
      }
    }

    if (pathname === '/api/growth/opportunity' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 32768);
        if (body instanceof Response) return body;
        const {
          agencyId,
          opportunityId,
          action = 'update_stage',
          role = 'agency_admin',
          stage,
          ownerUserId,
          ownerName,
          deadline,
          followUpAction,
          internalNotes,
          discussionNote,
          linkedProjectId,
          createTask = true,
          approvedMonthlyInr,
          confirmConversion = false,
        } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !opportunityId) {
          return getError(400, 'Valid agencyId and opportunityId are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        if (['client', 'execution', 'content'].includes(String(role))) return getError(403, 'Role not authorized for pipeline management.');

        const workRes = await supabase(
          `/rest/v1/op_work?agency_id=eq.${agencyId}&kind=eq.sow&select=id,project_id,details&limit=500`,
          { method: 'GET' },
          user.token,
        );
        const rowsList = workRes.ok ? await workRes.json() : [];
        const targetRow = (Array.isArray(rowsList) ? rowsList : []).find(
          (w     ) => w.details?.growth_pipeline_kind === 'opportunity' && w.details?.opportunity?.id === opportunityId,
        );
        if (!targetRow) return getError(404, 'Tracked opportunity not found.');
        const opp                           = { ...targetRow.details.opportunity };

        if (stage && OPPORTUNITY_STAGES.includes(stage                    )) {
          opp.stage = stage                    ;
        }
        if (ownerUserId !== undefined) opp.ownerUserId = String(ownerUserId || '');
        if (ownerName !== undefined) opp.ownerName = String(ownerName || '');
        if (deadline !== undefined) opp.deadline = String(deadline || '');
        if (followUpAction !== undefined) opp.followUpAction = String(followUpAction || '');
        if (internalNotes !== undefined) opp.internalNotes = String(internalNotes || '');
        if (linkedProjectId !== undefined) opp.linkedProjectId = String(linkedProjectId || '');
        if (discussionNote && String(discussionNote).trim()) {
          opp.commercialDiscussionLog = [
            ...(opp.commercialDiscussionLog || []),
            { at: new Date().toISOString(), by: user.email, note: String(discussionNote).trim().slice(0, 400) },
          ];
        }

        const today = new Date().toISOString().slice(0, 10);
        let createdTaskId                    ;

        if (action === 'create_action' && followUpAction && createTask) {
          const insTask = await supabase(`/rest/v1/op_work`, {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({
              agency_id: agencyId,
              project_id: opp.linkedProjectId || targetRow.project_id,
              kind: 'task',
              title: `[Growth Follow-up] ${opp.clientName}: ${String(followUpAction).slice(0, 180)}`,
              period_start: `${today.slice(0, 7)}-01`,
              due_on: opp.deadline || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
              state: 'open',
              ...(UUID.test(String(opp.ownerUserId || '')) ? { assignee: opp.ownerUserId } : {}),
              created_by: user.id,
              details: {
                service: opp.recommendedService,
                deliverable_type: 'Account Growth Follow-Up',
                workflow_stage: 'Assigned — Not Started',
                stage: 'assigned',
                source: 'growth_intelligence',
                opportunity_id: opp.id,
              },
            }),
          }, user.token);
          if (insTask.ok) {
            const tJson = await insTask.json();
            createdTaskId = Array.isArray(tJson) ? tJson[0]?.id : undefined;
            opp.linkedTaskId = createdTaskId;
          }
        }

        // Explicit Commercial Conversion -> Creates Service Project + Approved Retainer Contract/Schedule + Operations Kickoff Task
        let convertedProject      = null;
        if (action === 'convert') {
          if (!confirmConversion) {
            return getError(400, 'Explicit commercial approval confirmation is required before converting an opportunity.');
          }
          const finalRetainerInr = Math.max(0, Number(approvedMonthlyInr ?? opp.approvedMonthlyPotentialInr ?? 0));
          const projIns = await supabase(`/rest/v1/op_projects`, {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({
              agency_id: agencyId,
              client_id: opp.clientId,
              name: `${opp.parentBrand} ${opp.recommendedService}`,
              status: 'active',
              created_by: user.id,
            }),
          }, user.token);
          if (!projIns.ok) return getError(409, 'Could not provision converted service engagement project.');
          const pData = await projIns.json();
          convertedProject = Array.isArray(pData) ? pData[0] : pData;

          if (convertedProject?.id) {
            const contractIns = await supabase(`/rest/v1/op_contracts`, {
              method: 'POST',
              headers: { Prefer: 'return=representation' },
              body: JSON.stringify({
                agency_id: agencyId,
                project_id: convertedProject.id,
                effective_on: today,
                terms: {
                  title: `${opp.parentBrand} ${opp.recommendedService} Expansion SOW`,
                  service: opp.recommendedService,
                  parent_brand: opp.parentBrand,
                  monthly_retainer_inr: finalRetainerInr,
                  converted_from_opportunity: opp.id,
                  approved_by: user.email,
                  approved_at: new Date().toISOString(),
                },
              }),
            }, user.token);
            const cData = contractIns.ok ? await contractIns.json() : [];
            const contractId = Array.isArray(cData) ? cData[0]?.id : undefined;

            if (contractId && finalRetainerInr > 0) {
              await supabase(`/rest/v1/op_schedules`, {
                method: 'POST',
                headers: { Prefer: 'return=minimal' },
                body: JSON.stringify({
                  agency_id: agencyId,
                  project_id: convertedProject.id,
                  contract_id: contractId,
                  service_on: `${today.slice(0, 7)}-01`,
                  bill_on: today,
                  phase: 'monthly',
                  installment: 1,
                  base_minor: Math.round(finalRetainerInr * 100),
                  gst_bps: 1800,
                  tds_bps: 1000,
                  credit_days: 15,
                  currency: 'INR',
                }),
              }, user.token);
            }

            await supabase(`/rest/v1/op_work`, {
              method: 'POST',
              headers: { Prefer: 'return=minimal' },
              body: JSON.stringify({
                agency_id: agencyId,
                project_id: convertedProject.id,
                kind: 'task',
                title: `Operations Onboarding & Team Allocation: ${opp.clientName} (${opp.recommendedService})`,
                period_start: `${today.slice(0, 7)}-01`,
                due_on: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
                state: 'open',
                created_by: user.id,
                details: {
                  service: opp.recommendedService,
                  deliverable_type: 'Operations Onboarding',
                  workflow_stage: 'Awaiting Operations Allocation',
                  stage: 'awaiting_allocation',
                  source: 'growth_conversion',
                  opportunity_id: opp.id,
                },
              }),
            }, user.token);

            await sendTeamsNotification({
              webhookUrl: env.TEAMS_WEBHOOK_URL,
              title: `Growth Opportunity Converted: ${opp.clientName}`,
              text: `Approved expansion **${opp.parentBrand} ${opp.recommendedService}** (₹${finalRetainerInr.toLocaleString('en-IN')}/mo) handed off to Operations & Finance.`,
            });

            opp.convertedProjectId = convertedProject.id;
            opp.convertedAt = new Date().toISOString();
            opp.approvedMonthlyPotentialInr = finalRetainerInr;
          }
          opp.stage = 'Converted';
        }

        opp.updatedAt = new Date().toISOString();
        await supabase(`/rest/v1/op_work?id=eq.${targetRow.id}&agency_id=eq.${agencyId}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            state: opp.stage === 'Converted' ? 'approved' : opp.stage === 'Closed' ? 'complete' : 'open',
            details: { ...targetRow.details, opportunity: opp },
          }),
        }, user.token);
        invalidateWorkspaceBundleCache(String(agencyId));

        return response(200, { ok: true, opportunity: opp, createdTaskId, convertedProject });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Opportunity update failed.');
      }
    }

    if (pathname === '/api/growth/generate-upsell-deck' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 16000);
        if (body instanceof Response) return body;
        const { agencyId, clientId, clientName, industry, activeServices = [], verifiedCount = 0, targetService, rationale, recommendedOffer } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !clientName || !targetService) return getError(400, 'Client and target service are required.');
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const ag = (await rows(`agencies?id=eq.${agencyId}&select=name`))[0];
        const doc = await buildExpansionDeck({
          agencyId: String(agencyId),
          agencyName: ag?.name || 'Opositive',
          generatedBy: user.email,
          clientId: String(clientId || agencyId),
          clientName: String(clientName),
          industry: String(industry || 'Digital'),
          activeServices: Array.isArray(activeServices) ? activeServices.map(String) : [],
          verifiedCount: Number(verifiedCount || 0),
          targetService: String(targetService),
          rationale: String(rationale || `Expand ${clientName} into ${targetService} based on active delivery performance.`),
          recommendedOffer: String(recommendedOffer || `Structured ${targetService} monthly pilot.`),
        });
        return response(200, {
          filename: doc.filename,
          mimeType: doc.mimeType,
          base64: Buffer.from(doc.bytes).toString('base64'),
        });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Expansion deck generation failed.');
      }
    }

    if (pathname === '/api/reports/client/list' && req.method === 'GET') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const agencyId = String(url.searchParams.get('agencyId') || '');
        const reqClientId = String(url.searchParams.get('clientId') || '');
        const reqRole = String(url.searchParams.get('role') || 'account_manager');
        if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
        const isAgencyMember = await approved(user, agencyId) || await isPlatformOwner(user.id);
        let isClientMember = false;
        if (!isAgencyMember) {
          if (!UUID.test(reqClientId)) return getError(403, 'Workspace access denied.');
          const cu = await rows(`client_memberships?agency_id=eq.${agencyId}&client_id=eq.${reqClientId}&user_id=eq.${user.id}&status=eq.active&select=id`);
          if (!cu.length) return getError(403, 'Client workspace access denied.');
          isClientMember = true;
        }
        const effectiveRole = isClientMember ? 'client' : reqRole;

        const workRes = await supabase(
          `/rest/v1/op_work?agency_id=eq.${agencyId}&kind=eq.report&select=id,project_id,title,state,period_start,details,created_at&order=created_at.desc&limit=300`,
          { method: 'GET' },
          user.token,
        );
        const rowsList = workRes.ok ? await workRes.json() : [];
        const items        = [];
        for (const w of Array.isArray(rowsList) ? rowsList : []) {
          if (w.details?.report_kind !== 'client_performance_pdf' || !w.details?.meta) continue;
          const meta = w.details.meta;
          if (UUID.test(reqClientId) && meta.clientId !== reqClientId) continue;
          const status = meta.status || (w.state === 'published' ? 'Published' : w.state === 'rework' ? 'Failed' : 'Draft');
          if (effectiveRole === 'client' && status !== 'Published') continue;
          items.push({
            id: w.id,
            reportName: w.title,
            clientId: meta.clientId,
            clientName: meta.clientName,
            projectId: w.project_id,
            projectName: meta.projectName,
            reportingPeriod: `${meta.periodFrom} to ${meta.periodTo}`,
            periodFrom: meta.periodFrom,
            periodTo: meta.periodTo,
            reportType: meta.reportType || 'Monthly',
            createdBy: meta.createdBy || '',
            status,
            publishedAt: meta.publishedAt || null,
            publishedBy: meta.publishedBy || null,
            version: Number(meta.version || 1),
            filename: meta.filename,
            hasValidPdf: Boolean(w.details?.pdfBase64 && String(w.details.pdfBase64).length > 100),
            errorMessage: meta.errorMessage || null,
            insights: w.details?.pdfData?.insights || null,
            additionalNotes: w.details?.pdfData?.additionalNotes || '',
            createdAt: w.created_at,
          });
        }
        return response(200, { ok: true, reports: items });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Could not load client reports.');
      }
    }

    if (pathname === '/api/reports/client/generate' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 32768);
        if (body instanceof Response) return body;
        const {
          agencyId,
          clientId,
          projectId = '',
          reportType = 'Monthly',
          fromDate,
          toDate,
          additionalInsights = '',
          role = 'account_manager',
        } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(clientId || ''))) {
          return getError(400, 'Select a valid agency and client.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        if (['client', 'execution', 'content'].includes(String(role))) {
          return getError(403, 'Account Manager or Agency Admin role required to generate client reports.');
        }

        const pFrom = String(fromDate || `${new Date().toISOString().slice(0, 7)}-01`).slice(0, 10);
        const pTo = String(toDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(pFrom) || !/^\d{4}-\d{2}-\d{2}$/.test(pTo) || pFrom > pTo) {
          return getError(400, 'Choose a valid From and Through date range.');
        }
        const safeType                   = reportType === 'Weekly' || reportType === 'Custom' ? reportType : 'Monthly';

        const [agRows, clientRows, projRes, conRes, workRes] = await Promise.all([
          rows(`agencies?id=eq.${agencyId}&select=name`).catch(() => []),
          rows(`clients?agency_id=eq.${agencyId}&id=eq.${clientId}&select=id,name,industry,website`).catch(() => []),
          supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&select=id,client_id,name,status`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_contracts?agency_id=eq.${agencyId}&select=id,project_id,terms`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_work?agency_id=eq.${agencyId}&kind=in.(task,dependency,report)&select=id,project_id,kind,title,state,due_on,period_start,details,created_at&order=created_at.desc&limit=1000`, { method: 'GET' }, user.token),
        ]);
        const client = clientRows[0];
        if (!client) return getError(404, 'Client record not found.');
        const projects = projRes.ok ? await projRes.json() : [];
        const activeProj = (Array.isArray(projects) ? projects : []).filter((p     ) => p.status === 'active');
        const targetProj = UUID.test(String(projectId || ''))
          ? activeProj.find((p     ) => p.id === projectId) || projects.find((p     ) => p.id === projectId)
          : activeProj[0] || projects[0];
        if (!targetProj?.id) return getError(404, 'No project/service engagement found for this client.');

        const contracts = conRes.ok ? await conRes.json() : [];
        const workRows = workRes.ok ? await workRes.json() : [];

        // Find prior reports for version numbering & previous completion comparison
        const priorClientReports = (Array.isArray(workRows) ? workRows : []).filter(
          (w     ) => w.kind === 'report' && w.details?.report_kind === 'client_performance_pdf' && w.details?.meta?.clientId === clientId,
        );
        const version = priorClientReports.length + 1;
        const previousPct = priorClientReports[0]?.details?.pdfData?.completionPct ?? null;

        try {
          const gen = await generateClientPerformanceReport({
            input: {
              agencyId: String(agencyId),
              agencyName: agRows[0]?.name || 'Opositive',
              clientId: client.id,
              clientName: client.name,
              clientIndustry: client.industry || 'Digital',
              clientWebsite: client.website || '',
              projectId: UUID.test(String(projectId || '')) ? String(projectId) : undefined,
              projectName: UUID.test(String(projectId || '')) ? targetProj.name : undefined,
              reportType: safeType,
              periodFrom: pFrom,
              periodTo: pTo,
              accountManagerName: user.applicant || user.email,
              version,
              projects: Array.isArray(projects) ? projects : [],
              workRows: Array.isArray(workRows) ? workRows : [],
              contracts: Array.isArray(contracts) ? contracts : [],
              previousReportPct: previousPct,
              additionalNotes: String(additionalInsights || '').trim().slice(0, 600),
            },
            userId: user.id,
            env,
            onTelemetry: recordAiTelemetry,
          });

          const headerStr = new TextDecoder().decode(gen.pdfBytes.slice(0, 8));
          if (!headerStr.startsWith('%PDF-')) {
            throw new Error('Generated PDF header failed verification.');
          }
          const pdfBase64 = Buffer.from(gen.pdfBytes).toString('base64');
          const meta = {
            clientId: client.id,
            clientName: client.name,
            projectId: targetProj.id,
            projectName: gen.pdfData.projectName,
            reportType: safeType,
            periodFrom: pFrom,
            periodTo: pTo,
            version,
            filename: gen.filename,
            createdBy: user.email,
            modelUsed: gen.modelUsed,
            status: 'Draft',
            generatedAt: new Date().toISOString(),
          };
          const reportTitle = `${client.name} · ${safeType} Performance Report (${pFrom} to ${pTo}) v${version}`;
          const ins = await supabase(`/rest/v1/op_work`, {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({
              agency_id: agencyId,
              project_id: targetProj.id,
              kind: 'report',
              title: reportTitle,
              period_start: pFrom,
              state: 'complete',
              created_by: user.id,
              details: {
                report_kind: 'client_performance_pdf',
                client_id: client.id,
                meta,
                pdfData: gen.pdfData,
                pdfBase64,
              },
            }),
          }, user.token);
          if (!ins.ok) return getError(500, 'Could not persist generated report draft.');
          const saved = await ins.json();
          const savedId = Array.isArray(saved) && saved[0]?.id ? saved[0].id : '';
          invalidateWorkspaceBundleCache(String(agencyId));

          return response(200, {
            ok: true,
            report: {
              id: savedId,
              reportName: reportTitle,
              ...meta,
              reportingPeriod: `${pFrom} to ${pTo}`,
              hasValidPdf: true,
              insights: gen.pdfData.insights,
              additionalNotes: gen.pdfData.additionalNotes || '',
            },
            filename: gen.filename,
            mimeType: 'application/pdf',
            base64: pdfBase64,
          });
        } catch (genErr) {
          const msg = genErr instanceof Error ? genErr.message : 'PDF rendering failed';
          const failMeta = {
            clientId: client.id,
            clientName: client.name,
            projectId: targetProj.id,
            projectName: targetProj.name,
            reportType: safeType,
            periodFrom: pFrom,
            periodTo: pTo,
            version,
            filename: `${client.name.replace(/[^a-zA-Z0-9]+/g, '_')}_Performance_Report.pdf`,
            createdBy: user.email,
            status: 'Failed',
            errorMessage: msg,
          };
          await supabase(`/rest/v1/op_work`, {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({
              agency_id: agencyId,
              project_id: targetProj.id,
              kind: 'report',
              title: `${client.name} · ${safeType} Performance Report (Failed v${version})`,
              period_start: pFrom,
              state: 'rework',
              created_by: user.id,
              details: { report_kind: 'client_performance_pdf', client_id: client.id, meta: failMeta },
            }),
          }, user.token).catch(() => {});
          return getError(500, `Report generation failed: ${msg}`);
        }
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Report generation failed.');
      }
    }

    if (pathname === '/api/reports/client/download' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 16384);
        if (body instanceof Response) return body;
        const { agencyId, clientId = '', reportId, role = 'account_manager' } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !reportId) {
          return getError(400, 'Valid agencyId and reportId are required.');
        }
        const isAgencyMember = await approved(user, String(agencyId)) || await isPlatformOwner(user.id);
        let isClientMember = false;
        if (!isAgencyMember) {
          if (!UUID.test(String(clientId || ''))) return getError(403, 'Workspace access denied.');
          const cu = await rows(`client_memberships?agency_id=eq.${agencyId}&client_id=eq.${clientId}&user_id=eq.${user.id}&status=eq.active&select=id`);
          if (!cu.length) return getError(403, 'Client workspace access denied.');
          isClientMember = true;
        }
        const effectiveRole = isClientMember ? 'client' : String(role || 'account_manager');

        const rRes = await supabase(
          `/rest/v1/op_work?id=eq.${reportId}&agency_id=eq.${agencyId}&select=id,project_id,title,state,details`,
          { method: 'GET' },
          user.token,
        );
        const rRows = rRes.ok ? await rRes.json() : [];
        const row = Array.isArray(rRows) ? rRows[0] : null;
        if (!row || row.details?.report_kind !== 'client_performance_pdf') {
          return getError(404, 'Stored client report not found.');
        }
        const meta = row.details.meta || {};
        const status = meta.status || (row.state === 'published' ? 'Published' : 'Draft');
        if (effectiveRole === 'client' && (status !== 'Published' || (UUID.test(String(clientId || '')) && meta.clientId !== clientId) || (!UUID.test(String(clientId || '')) && isClientMember))) {
          return getError(403, 'Access restricted: clients may download only published reports for their own workspace.');
        }
        if (!row.details.pdfBase64) return getError(409, 'No valid generated PDF is stored for this report.');

        return response(200, {
          ok: true,
          cachedPdf: true,
          filename: meta.filename || 'Client_Performance_Report.pdf',
          mimeType: 'application/pdf',
          base64: row.details.pdfBase64,
          meta: { ...meta, id: row.id, status },
        });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Report download failed.');
      }
    }

    if (pathname === '/api/reports/client/publish' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 32768);
        if (body instanceof Response) return body;
        const { agencyId, reportId, role = 'account_manager', editedInsights, additionalNotes } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !reportId) {
          return getError(400, 'Valid agencyId and reportId are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        if (['client', 'execution', 'content'].includes(String(role))) {
          return getError(403, 'Account Manager or Agency Admin approval is required to publish client reports.');
        }

        const rRes = await supabase(
          `/rest/v1/op_work?id=eq.${reportId}&agency_id=eq.${agencyId}&select=id,project_id,title,state,details`,
          { method: 'GET' },
          user.token,
        );
        const rRows = rRes.ok ? await rRes.json() : [];
        const row = Array.isArray(rRows) ? rRows[0] : null;
        if (!row || row.details?.report_kind !== 'client_performance_pdf') {
          return getError(404, 'Client performance report draft not found.');
        }

        let pdfBase64 = String(row.details.pdfBase64 || '');
        let pdfData = row.details.pdfData                                   ;
        const meta = { ...(row.details.meta || {}) };

        // If Account Manager edited insights before publishing, re-render fresh 5-page PDF
        if (pdfData && (editedInsights || additionalNotes !== undefined)) {
          pdfData = {
            ...pdfData,
            ...(editedInsights ? { insights: { ...pdfData.insights, ...editedInsights } } : {}),
            ...(additionalNotes !== undefined ? { additionalNotes: String(additionalNotes || '') } : {}),
          };
          const bytes = buildClientPerformancePdfBytes(pdfData);
          pdfBase64 = Buffer.from(bytes).toString('base64');
        }

        if (!pdfBase64 || pdfBase64.length < 100) {
          return getError(400, 'Cannot publish: generate a valid 5-page PDF report first.');
        }
        const decodedPrefix = Buffer.from(pdfBase64.slice(0, 16), 'base64').toString('ascii');
        if (!decodedPrefix.startsWith('%PDF-')) {
          return getError(400, 'Cannot publish: stored PDF failed binary validation.');
        }

        // Persist reference inside op_files storage registry
        let fileId = row.details.file_id || null;
        if (!fileId && row.project_id) {
          const objKey = `reports/${meta.clientId || agencyId}/${String(meta.filename || 'report.pdf').replace(/[^a-zA-Z0-9._-]+/g, '_')}-${Date.now().toString(36)}`;
          const fRes = await supabase(`/rest/v1/op_files`, {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({
              agency_id: agencyId,
              project_id: row.project_id,
              category: 'evidence',
              object_key: objKey,
              uploader: user.id,
            }),
          }, user.token).catch(() => null);
          if (fRes && fRes.ok) {
            const fRows = await fRes.json();
            fileId = Array.isArray(fRows) ? fRows[0]?.id : null;
          }
        }

        const publishedAt = new Date().toISOString();
        const publishedBy = user.applicant || user.email;
        const nextMeta = {
          ...meta,
          status: 'Published',
          publishedAt,
          publishedBy,
          fileId,
        };
        const updRes = await supabase(`/rest/v1/op_work?id=eq.${reportId}&agency_id=eq.${agencyId}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            state: 'published',
            ...(fileId ? { file_id: fileId } : {}),
            details: { ...row.details, pdfData, pdfBase64, file_id: fileId, status: 'Published', meta: nextMeta },
          }),
        }, user.token);
        if (!updRes.ok) return getError(500, 'Could not mark client report as Published.');
        invalidateWorkspaceBundleCache(String(agencyId));

        // Notify Client & Account Manager via Microsoft Teams Smart Digest + optional Resend Email
        void emitCriticalTeamsEvent({
          agencyId: String(agencyId),
          eventType: 'monthly_report_ready',
          clientId: meta.clientId,
          clientName: String(meta.clientName || 'Client'),
          projectName: String(meta.projectName || 'Engagement'),
          itemTitle: String(row.title || meta.filename || 'Performance Report'),
          reason: `Published by ${publishedBy} (${meta.periodFrom} to ${meta.periodTo})`,
          entityId: String(reportId),
          actorId: user.id,
          token: user.token,
          targetRoles: ['client', 'account_manager'],
        });

        return response(200, {
          ok: true,
          published: true,
          report: { id: reportId, reportName: row.title, ...nextMeta, base64: pdfBase64 },
          filename: nextMeta.filename,
          base64: pdfBase64,
        });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Report publication failed.');
      }
    }

    // -------------------------------------------------------------------------
    // CLIENT DOCUMENT CENTRE: UNIFIED LIST, LAZY BINARY DOWNLOAD & SHARE/RECOVERY
    // -------------------------------------------------------------------------
    if (pathname === '/api/client/documents' && req.method === 'GET') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const agencyId = String(url.searchParams.get('agencyId') || '');
        const clientId = String(url.searchParams.get('clientId') || '');
        const requestedRole = String(url.searchParams.get('role') || 'client');
        if (!UUID.test(agencyId) || !UUID.test(clientId)) return getError(400, 'Choose a valid agency and client.');

        const [clientRows, isAgencyMember] = await Promise.all([
          rows(`clients?id=eq.${clientId}&agency_id=eq.${agencyId}&select=id,name,industry`),
          approved(user, agencyId).then(async (ok) => ok || await isPlatformOwner(user.id)),
        ]);
        const clientRow = Array.isArray(clientRows) ? clientRows[0] : null;
        if (!clientRow) return getError(404, 'Client workspace not found in this agency.');

        let membershipRole = '';
        if (!isAgencyMember) {
          const cm = await rows(
            `client_memberships?agency_id=eq.${agencyId}&client_id=eq.${clientId}&user_id=eq.${user.id}&status=eq.active&select=id,role`,
          );
          if (!Array.isArray(cm) || !cm.length) return getError(403, 'Access denied to this client workspace.');
          membershipRole = String(cm[0]?.role || 'client_viewer');
        }

        const isCommercialAllowed =
          (isAgencyMember && requestedRole !== 'client_viewer') ||
          (!isAgencyMember && membershipRole !== 'client_viewer');

        const projRes = await supabase(
          `/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&select=id,client_id,name,status`,
          { method: 'GET' },
          user.token,
        );
        const projects        = projRes.ok ? await projRes.json() : [];
        const pidList = (Array.isArray(projects) ? projects : []).map((p) => p.id).filter(Boolean);
        const pidFilter = pidList.length ? `&project_id=in.(${pidList.join(',')})` : `&project_id=eq.00000000-0000-0000-0000-000000000000`;

        const [contractsRes, invRes, payRes, workRes, filesRes] = await Promise.all([
          supabase(`/rest/v1/op_contracts?agency_id=eq.${agencyId}${pidFilter}&select=*`, { method: 'GET' }, user.token),
          isCommercialAllowed
            ? supabase(`/rest/v1/op_invoices?agency_id=eq.${agencyId}${pidFilter}&select=*`, { method: 'GET' }, user.token)
            : Promise.resolve(null),
          isCommercialAllowed
            ? supabase(`/rest/v1/op_payments?agency_id=eq.${agencyId}${pidFilter}&select=*`, { method: 'GET' }, user.token)
            : Promise.resolve(null),
          supabase(
            `/rest/v1/op_work?agency_id=eq.${agencyId}${pidFilter}&select=id,project_id,kind,state,title,period_start,period_end,due_on,completed_on,verified_on,file_id,details,created_at,updated_at&limit=350`,
            { method: 'GET' },
            user.token,
          ),
          supabase(
            `/rest/v1/op_files?agency_id=eq.${agencyId}${pidFilter}&select=id,project_id,category,object_key,created_at&limit=200`,
            { method: 'GET' },
            user.token,
          ),
        ]);

        const contracts = contractsRes?.ok ? await contractsRes.json() : [];
        const invoices = invRes?.ok ? await invRes.json() : [];
        const payments = payRes?.ok ? await payRes.json() : [];
        const workItems = workRes?.ok ? await workRes.json() : [];
        const files = filesRes?.ok ? await filesRes.json() : [];

        const collected = collectClientDocuments({
          agencyId,
          clientId,
          clientName: clientRow.name,
          projects: Array.isArray(projects) ? projects : [],
          contracts: Array.isArray(contracts) ? contracts : [],
          invoices: Array.isArray(invoices) ? invoices : [],
          payments: Array.isArray(payments) ? payments : [],
          workItems: Array.isArray(workItems) ? workItems : [],
          files: Array.isArray(files) ? files : [],
        });

        const visibleDocs = isCommercialAllowed
          ? collected.documents
          : collected.documents.filter((d) => d.category !== 'Billing & Invoices');

        return response(200, {
          ok: true,
          clientId,
          clientName: clientRow.name,
          documents: visibleDocs,
          recoveryFlags: isAgencyMember ? collected.recoveryFlags : [],
          summary: collected.summary,
        });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Failed to load client documents.');
      }
    }

    if (pathname === '/api/client/documents/download' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 32768);
        if (body instanceof Response) return body;
        const { agencyId, clientId, documentId } = body       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(clientId || '')) || !documentId) {
          return getError(400, 'Provide agencyId, clientId, and documentId.');
        }

        const [clientRows, isAgencyMember] = await Promise.all([
          rows(`clients?id=eq.${clientId}&agency_id=eq.${agencyId}&select=id,name`),
          approved(user, String(agencyId)).then(async (ok) => ok || await isPlatformOwner(user.id)),
        ]);
        const clientRow = Array.isArray(clientRows) ? clientRows[0] : null;
        if (!clientRow) return getError(404, 'Client workspace not found.');

        let membershipRole = '';
        if (!isAgencyMember) {
          const cm = await rows(
            `client_memberships?agency_id=eq.${agencyId}&client_id=eq.${clientId}&user_id=eq.${user.id}&status=eq.active&select=id,role`,
          );
          if (!Array.isArray(cm) || !cm.length) return getError(403, 'Access denied to this client document.');
          membershipRole = String(cm[0]?.role || 'client_viewer');
        }

        const projRes = await supabase(
          `/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&select=id,client_id,name,status`,
          { method: 'GET' },
          user.token,
        );
        const projects        = projRes.ok ? await projRes.json() : [];
        const pidList = (Array.isArray(projects) ? projects : []).map((p) => p.id).filter(Boolean);
        const pidFilter = pidList.length ? `&project_id=in.(${pidList.join(',')})` : `&project_id=eq.00000000-0000-0000-0000-000000000000`;

        const [contractsRes, invRes, payRes, workRes, filesRes] = await Promise.all([
          supabase(`/rest/v1/op_contracts?agency_id=eq.${agencyId}${pidFilter}&select=*`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_invoices?agency_id=eq.${agencyId}${pidFilter}&select=*`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_payments?agency_id=eq.${agencyId}${pidFilter}&select=*`, { method: 'GET' }, user.token),
          supabase(
            `/rest/v1/op_work?agency_id=eq.${agencyId}${pidFilter}&select=id,project_id,kind,state,title,period_start,period_end,due_on,completed_on,verified_on,file_id,details,created_at,updated_at&limit=350`,
            { method: 'GET' },
            user.token,
          ),
          supabase(
            `/rest/v1/op_files?agency_id=eq.${agencyId}${pidFilter}&select=id,project_id,category,object_key,created_at&limit=200`,
            { method: 'GET' },
            user.token,
          ),
        ]);

        const collected = collectClientDocuments({
          agencyId: String(agencyId),
          clientId: String(clientId),
          clientName: clientRow.name,
          projects: Array.isArray(projects) ? projects : [],
          contracts: contractsRes?.ok ? await contractsRes.json() : [],
          invoices: invRes?.ok ? await invRes.json() : [],
          payments: payRes?.ok ? await payRes.json() : [],
          workItems: workRes?.ok ? await workRes.json() : [],
          files: filesRes?.ok ? await filesRes.json() : [],
        });

        const doc = collected.documents.find((d) => d.id === String(documentId));
        if (!doc) return getError(404, 'Document not found or not shared with this client.');
        if (!isAgencyMember && membershipRole === 'client_viewer' && doc.category === 'Billing & Invoices') {
          return getError(403, 'Billing documents require commercial stakeholder access.');
        }

        // 1. Resolve inline binary stored in linked op_work record
        const workList        = workRes?.ok ? await (async () => {
          // Use exact single-record lookup when sourceWorkId is known so details are fresh
          if (!doc.sourceWorkId) return [];
          const wr = await supabase(`/rest/v1/op_work?id=eq.${doc.sourceWorkId}&agency_id=eq.${agencyId}&select=id,details`, { method: 'GET' }, user.token);
          return wr.ok ? await wr.json() : [];
        })() : [];
        const srcWork = Array.isArray(workList) ? workList[0] : null;
        const inlineBase64 = srcWork?.details?.pdfBase64 || srcWork?.details?.fileBase64;
        if (typeof inlineBase64 === 'string' && inlineBase64.length > 20) {
          return response(200, {
            ok: true,
            documentId: doc.id,
            filename: doc.filename,
            mimeType: doc.mimeType,
            fileExt: doc.fileExt,
            base64: inlineBase64,
          });
        }

        // 2. Fallback: fetch binary from Supabase Storage sutram-operations bucket
        if (doc.storageKey) {
          const storageRes = await supabase(
            `/storage/v1/object/authenticated/sutram-operations/${doc.storageKey}`,
            { method: 'GET' },
            user.token,
          );
          if (storageRes.ok) {
            const bytes = Buffer.from(await storageRes.arrayBuffer());
            if (bytes.length > 0) {
              return response(200, {
                ok: true,
                documentId: doc.id,
                filename: doc.filename,
                mimeType: doc.mimeType,
                fileExt: doc.fileExt,
                base64: bytes.toString('base64'),
              });
            }
          }
        }

        // 3. External approved deliverable link
        if (doc.externalUrl) {
          return response(200, {
            ok: true,
            documentId: doc.id,
            filename: doc.filename,
            mimeType: doc.mimeType,
            fileExt: doc.fileExt,
            externalUrl: doc.externalUrl,
          });
        }

        // Zero fake file fabrication: explicitly report missing binary for Admin recovery
        return response(404, {
          ok: false,
          missingFile: true,
          documentId: doc.id,
          error: 'Stored document file is missing or unavailable. Agency Administrator has been flagged for document recovery.',
        });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Document download failed.');
      }
    }

    if (pathname === '/api/client/documents/share' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 6 * 1024 * 1024);
        if (body instanceof Response) return body;
        const {
          agencyId,
          clientId,
          projectId,
          title,
          filename,
          mimeType,
          fileBase64,
          category = 'Strategy & Deliverables',
          service,
          period,
          recoveryInvoiceId,
          recoveryContractId,
        } = body       ;

        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(clientId || ''))) {
          return getError(400, 'Select a valid agency and client.');
        }
        const isAgencyMember = await approved(user, String(agencyId)) || await isPlatformOwner(user.id);
        if (!isAgencyMember) return getError(403, 'Only authorized agency team members can share or recover client documents.');

        if (typeof fileBase64 !== 'string' || fileBase64.length < 16) {
          return getError(400, 'Attach a valid document file to share.');
        }

        let targetProjectId = String(projectId || '');
        if (!UUID.test(targetProjectId)) {
          const pr = await supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&select=id&limit=1`, { method: 'GET' }, user.token);
          const pRows = pr.ok ? await pr.json() : [];
          targetProjectId = Array.isArray(pRows) && pRows[0]?.id ? String(pRows[0].id) : '';
        }
        if (!UUID.test(targetProjectId)) return getError(400, 'Client has no active project to attach this document.');

        const meta = inferDocFileMeta(filename || title, mimeType, 'pdf');
        const safeCategory = [
          'Contracts & Agreements',
          'Billing & Invoices',
          'Performance Reports',
          'Strategy & Deliverables',
          'Meeting Documents',
        ].includes(String(category))
          ? String(category)
          : 'Strategy & Deliverables';
        const storageCat =
          safeCategory === 'Contracts & Agreements' ? 'contract'
          : safeCategory === 'Billing & Invoices' ? 'invoice'
          : safeCategory === 'Meeting Documents' ? 'meeting'
          : 'deliverable';
        const cleanFilename = String(filename || `${title || 'Document'}.${meta.fileExt}`).trim().slice(0, 140);

        const fRes = await supabase(`/rest/v1/op_files`, {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            agency_id: agencyId,
            project_id: targetProjectId,
            category: storageCat,
            object_key: `${storageCat}/${Date.now()}-${cleanFilename.toLowerCase().replace(/[^a-z0-9.-]+/g, '-')}`,
            uploader: user.id,
          }),
        }, user.token);
        const fRows = fRes.ok ? await fRes.json() : [];
        const fileId = Array.isArray(fRows) ? fRows[0]?.id || null : null;

        const kind = safeCategory === 'Contracts & Agreements' ? 'sow' : 'report';
        const reportKind =
          safeCategory === 'Meeting Documents' ? 'meeting_doc'
          : safeCategory === 'Billing & Invoices' ? 'invoice_pdf'
          : safeCategory === 'Performance Reports' ? 'client_shared_report'
          : undefined;

        const wRes = await supabase(`/rest/v1/op_work`, {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            agency_id: agencyId,
            project_id: targetProjectId,
            kind,
            state: 'published',
            title: String(title || cleanFilename).slice(0, 160),
            ...(fileId ? { file_id: fileId } : {}),
            details: {
              doc_category: safeCategory,
              ...(reportKind ? { report_kind: reportKind } : {}),
              ...(recoveryInvoiceId ? { invoice_pdf_for: recoveryInvoiceId } : {}),
              ...(recoveryContractId ? { contract_id: recoveryContractId } : {}),
              client_shared: true,
              approved_for_client: true,
              filename: cleanFilename,
              mimeType: meta.mimeType,
              fileExt: meta.fileExt,
              service: String(service || '').slice(0, 80) || undefined,
              period: String(period || '').slice(0, 80) || undefined,
              sharedOn: new Date().toISOString().slice(0, 10),
              sharedBy: user.applicant || user.email,
              file_id: fileId,
              fileBase64,
            },
          }),
        }, user.token);
        if (!wRes.ok) {
          const err = await wRes.json().catch(() => ({}));
          return getError(409, err.message || 'Could not save shared client document.');
        }

        if (recoveryInvoiceId && fileId && UUID.test(String(recoveryInvoiceId))) {
          await supabase(`/rest/v1/op_invoices?id=eq.${recoveryInvoiceId}&agency_id=eq.${agencyId}`, {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ file_id: fileId }),
          }, user.token).catch(() => {});
        }

        const createdWork = await wRes.json();
        invalidateWorkspaceBundleCache(String(agencyId));
        return response(200, {
          ok: true,
          shared: true,
          workId: Array.isArray(createdWork) ? createdWork[0]?.id : createdWork?.id,
          fileId,
          category: safeCategory,
          filename: cleanFilename,
        });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Sharing document failed.');
      }
    }

    if (pathname === '/api/intelligence/churn-radar' && (req.method === 'GET' || req.method === 'POST')) {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = req.method === 'POST' ? await readBody(req, 8192) : {};
        if (body instanceof Response) return body;
        const agencyId = String((req.method === 'GET' ? url.searchParams.get('agencyId') : (body       ).agencyId) || '');
        if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, agencyId) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const [clientList, projRes, workRes, invRes] = await Promise.all([
          rows(`clients?agency_id=eq.${agencyId}&status=eq.Active&select=id,name,industry`),
          supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&status=eq.active&select=id,client_id,name`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_work?agency_id=eq.${agencyId}&kind=eq.task&select=project_id,state,due_on&limit=500`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_invoices?agency_id=eq.${agencyId}&select=project_id,state,due_on&limit=200`, { method: 'GET' }, user.token),
        ]);
        const projects = projRes.ok ? await projRes.json() : [];
        const workRows = workRes.ok ? await workRes.json() : [];
        const invRows = invRes.ok ? await invRes.json() : [];
        const today = new Date().toISOString().slice(0, 10);
        const inputs = clientList.map((c     ) => {
          const cProjs = (Array.isArray(projects) ? projects : []).filter((p     ) => p.client_id === c.id);
          const pids = new Set(cProjs.map((p     ) => p.id));
          const cWork = (Array.isArray(workRows) ? workRows : []).filter((w     ) => pids.has(w.project_id));
          const expectedToDate = cWork.filter((w     ) => !w.due_on || w.due_on <= today).length;
          const verifiedToDate = cWork.filter((w     ) => w.state === 'approved' && (!w.due_on || w.due_on <= today)).length;
          const overdueTasks = cWork.filter((w     ) => w.state !== 'approved' && w.due_on && w.due_on < today).length;
          const revisionCount = cWork.filter((w     ) => w.state === 'rework').length;
          const totalReviewed = cWork.filter((w     ) => ['approved', 'rework', 'complete'].includes(w.state)).length;
          const overdueInvoicesCount = (Array.isArray(invRows) ? invRows : []).filter((i     ) => pids.has(i.project_id) && i.state !== 'draft' && i.due_on && i.due_on < today).length;
          return {
            clientId: c.id,
            clientName: c.name,
            services: cProjs.map((p     ) => String(p.name || '')),
            expectedToDate,
            verifiedToDate,
            overdueTasks,
            unresolvedDependencies: 0,
            revisionCount,
            totalReviewed,
            overdueInvoicesCount,
          };
        });
        const radar = computeChurnRadar(inputs);
        const targetClientId = req.method === 'POST' ? String((body       ).clientId || '') : '';
        if (targetClientId) {
          const entry = radar.find((r) => r.clientId === targetClientId);
          if (!entry) return getError(404, 'Client not found in radar.');
          const recovery = await generateChurnRecoveryPlan({ agencyId, userId: user.id, entry, env, onTelemetry: recordAiTelemetry });
          return response(200, { radar, entry, recovery });
        }
        return response(200, { radar });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Churn radar calculation failed.');
      }
    }

    if (pathname === '/api/integrations/status' && req.method === 'GET') {
      const user = await requireUser(req);
      if (user instanceof Response) return user;
      const agencyId = String(url.searchParams.get('agencyId') || '');
      if (agencyId && UUID.test(agencyId)) {
        if (!await approved(user, agencyId) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
      }
      return response(200, {
        ...getIntegrationStatus(env),
        googleOAuthConnected: agencyId ? isAgencyGoogleConnected(agencyId) : false,
        mcpToolsCount: listMcpTools(env, agencyId).length,
      });
    }

    // Teams Smart Digest helpers (role-scoped config, delivery logs, retry queue, critical alerts)
    async function loadTeamsState(agencyId        , token         )           
                                  
                           
                               
                                                                   
                         
                     
                      
                       
                       
                      
                      
                      
                       
                               
                                                                                                                             
       {
      const readUrl = (path        ) =>
        supabase(`/rest/v1/${path}`, { method: 'GET' }, token);
      const [agRows, clientRows, projRes, conRes, schRes, invRes, balRes, workRes, empRows, cmRows] = await Promise.all([
        rows(`agencies?id=eq.${agencyId}&select=name`).catch(() => []),
        rows(`clients?agency_id=eq.${agencyId}&status=eq.Active&select=id,name,industry,website`).catch(() => []),
        readUrl(`op_projects?agency_id=eq.${agencyId}&select=id,client_id,name,status`),
        readUrl(`op_contracts?agency_id=eq.${agencyId}&select=id,project_id,effective_on,terms`),
        readUrl(`op_schedules?agency_id=eq.${agencyId}&select=id,project_id,base_minor`),
        readUrl(`op_invoices?agency_id=eq.${agencyId}&state=neq.draft&select=id,project_id,external_no,base_minor,gst_minor,gross_minor,invoice_on,due_on&limit=200`),
        readUrl(`op_balances?agency_id=eq.${agencyId}&select=id,received_minor,withheld_minor,outstanding_minor&limit=200`),
        readUrl(`op_work?agency_id=eq.${agencyId}&kind=in.(task,dependency,report,sow)&select=id,project_id,kind,title,state,due_on,period_start,assignee,details,created_at&order=created_at.desc&limit=1000`),
        rows(`employee_directory?agency_id=eq.${agencyId}&select=user_id,full_name,email,designation,department&active=eq.true`).catch(() => []),
        rows(`client_memberships?agency_id=eq.${agencyId}&status=eq.active&select=user_id,client_id,role`).catch(() => []),
      ]);
      const projects = projRes.ok ? await projRes.json() : [];
      const contracts = conRes.ok ? await conRes.json() : [];
      const schedules = schRes.ok ? await schRes.json() : [];
      const invoices = invRes.ok ? await invRes.json() : [];
      const rawBal = balRes.ok ? await balRes.json() : [];
      const balances = (Array.isArray(rawBal) ? rawBal : []).map((b     ) => ({ ...b, invoice_id: b.invoice_id || b.id, tds_minor: b.tds_minor ?? b.withheld_minor ?? 0 }));
      const workRows = workRes.ok ? await workRes.json() : [];
      const baseCfg = defaultTeamsScheduleConfig(agencyId);
      const cfgRow = (Array.isArray(workRows) ? workRows : []).find(
        (w     ) => w.kind === 'sow' && w.details?.teams_config_kind === 'smart_digest_config',
      );
      const savedCfg = cfgRow?.details?.config || {};
      const config                      = {
        ...baseCfg,
        ...savedCfg,
        agencyId,
        weeklySchedule: { ...baseCfg.weeklySchedule, ...(savedCfg.weeklySchedule || {}) },
        dailySchedule: { ...baseCfg.dailySchedule, ...(savedCfg.dailySchedule || {}) },
        monthlySchedule: { ...baseCfg.monthlySchedule, ...(savedCfg.monthlySchedule || {}) },
        criticalEvents: { ...baseCfg.criticalEvents, ...(savedCfg.criticalEvents || {}) },
        recipients: Array.isArray(savedCfg.recipients) ? savedCfg.recipients : [],
      };
      const recByUser = new Map                                  (config.recipients.map((r) => [r.userId, r]));
      for (const e of Array.isArray(empRows) ? empRows : []) {
        if (!e.user_id) continue;
        if (!recByUser.has(e.user_id)) {
          recByUser.set(e.user_id, {
            userId: e.user_id,
            name: e.full_name || e.email || 'Team Member',
            email: e.email || '',
            role: normalizeRecipientRole(e.designation, e.department),
            assignedClientIds: [],
            paused: false,
            allowEmailFallback: true,
            weeklyEnabled: true,
            dailyEnabled: true,
            monthlyEnabled: true,
            suppressAllClear: config.dailySchedule.suppressAllClear,
          });
        }
      }
      config.recipients = Array.from(recByUser.values());
      const logs = (Array.isArray(workRows) ? workRows : [])
        .filter((w     ) => w.kind === 'report' && w.details?.teams_log_kind === 'delivery_log' && w.details?.entry)
        .map((w     ) => ({ rowId: w.id, entry: w.details.entry                          }));
      const growthOpportunities = (Array.isArray(workRows) ? workRows : [])
        .filter((w     ) => w.kind === 'sow' && w.details?.growth_pipeline_kind === 'opportunity' && w.details?.opportunity)
        .map((w     ) => ({
          clientName: String(w.details.opportunity.clientName || ''),
          service: String(w.details.opportunity.recommendedService || ''),
          monthlyPotentialInr: w.details.opportunity.approvedMonthlyPotentialInr ?? null,
          stage: String(w.details.opportunity.stage || 'Qualified'),
        }));

      return {
        config,
        configRowId: cfgRow?.id,
        anchorProjectId: Array.isArray(projects) && projects[0]?.id ? projects[0].id : undefined,
        logs,
        agencyName: agRows[0]?.name || 'Sutram Agency',
        clients: Array.isArray(clientRows) ? clientRows : [],
        projects: Array.isArray(projects) ? projects : [],
        contracts: Array.isArray(contracts) ? contracts : [],
        schedules: Array.isArray(schedules) ? schedules : [],
        invoices: Array.isArray(invoices) ? invoices : [],
        balances,
        workRows: Array.isArray(workRows) ? workRows : [],
        employees: Array.isArray(empRows) ? empRows : [],
        clientMemberships: Array.isArray(cmRows) ? cmRows : [],
        growthOpportunities,
      };
    }

    async function persistTeamsDeliveryLog(
      agencyId        ,
      anchorProjectId                    ,
      actorId        ,
      entry                       ,
      token         ,
      existingRowId         ,
    )                {
      if (!anchorProjectId) return;
      const bodyObj = existingRowId
        ? { state: entry.status === 'delivered' ? 'approved' : entry.status === 'failed' ? 'rework' : 'complete', details: { teams_log_kind: 'delivery_log', entry } }
        : {
            agency_id: agencyId,
            project_id: anchorProjectId,
            kind: 'report',
            title: `Teams ${entry.kind}: ${entry.recipientName}`,
            period_start: entry.createdAt.slice(0, 10),
            state: entry.status === 'delivered' ? 'approved' : entry.status === 'failed' ? 'rework' : 'complete',
            created_by: actorId,
            details: { teams_log_kind: 'delivery_log', entry },
          };
      const path = existingRowId ? `/rest/v1/op_work?id=eq.${existingRowId}&agency_id=eq.${agencyId}` : `/rest/v1/op_work`;
      await supabase(
        path,
        { method: existingRowId ? 'PATCH' : 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(bodyObj) },
        token,
      ).catch(() => {});
    }

    async function emitCriticalTeamsEvent(opts   
                       
                                   
                        
                         
                           
                        
                     
                      
                       
                      
                     
                                       
     )                {
      try {
        const st = await loadTeamsState(opts.agencyId, opts.token);
        if (st.config.paused || !st.config.criticalEvents[opts.eventType]) return;
        const clock = getLocalZonedClock(new Date(), st.config.timeZone);
        const targetRoles = opts.targetRoles ? new Set(opts.targetRoles) : null;
        const matchingRecipients = st.config.recipients.filter((r) => {
          if (r.paused) return false;
          if (r.criticalEvents && r.criticalEvents[opts.eventType] === false) return false;
          if (targetRoles && !targetRoles.has(r.role)) return false;
          if (r.role === 'client' && opts.clientId && !r.assignedClientIds.includes(opts.clientId)) return false;
          return true;
        });
        const targets = matchingRecipients.length
          ? matchingRecipients.slice(0, 5)
          : [{
              userId: opts.actorId,
              name: st.agencyName,
              email: '',
              role: (opts.targetRoles?.[0] || 'agency_admin')                    ,
              assignedClientIds: opts.clientId ? [opts.clientId] : [],
              paused: false,
            }];
        for (const rec of targets) {
          const payload = buildCriticalEventPayload({
            eventType: opts.eventType,
            agencyId: opts.agencyId,
            agencyName: st.agencyName,
            recipient: rec,
            clientId: opts.clientId,
            clientName: opts.clientName,
            projectName: opts.projectName,
            itemTitle: opts.itemTitle,
            dueOn: opts.dueOn,
            reason: opts.reason,
            entityId: opts.entityId,
            dateIso: clock.dateIso,
            appBaseUrl: String(env.APP_BASE_URL || url.origin),
          });
          const out = await dispatchTeamsPayload({
            payload,
            config: st.config,
            recipient: rec,
            existingLogs: st.logs.map((l) => l.entry),
            sharedWebhookUrl: env.TEAMS_WEBHOOK_URL,
            resendApiKey: env.RESEND_API_KEY,
            fetcher: requestFetch,
          });
          if (!out.skippedDuplicate) {
            await persistTeamsDeliveryLog(opts.agencyId, st.anchorProjectId, opts.actorId, out.entry, opts.token);
          }
        }
      } catch {
        // Non-blocking alert emission
      }
    }

    if (pathname === '/api/integrations/teams/config' && (req.method === 'GET' || req.method === 'POST')) {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        if (req.method === 'GET') {
          const agencyId = String(url.searchParams.get('agencyId') || '');
          const reqRole = String(url.searchParams.get('role') || 'agency_admin');
          if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
          const isMember = await approved(user, agencyId) || await isPlatformOwner(user.id);
          if (!isMember) return getError(403, 'Access denied.');
          const st = await loadTeamsState(agencyId, user.token);
          const canManageDefaults = reqRole === 'agency_admin';
          const safeRecipients = st.config.recipients.map((r) => ({
            ...r,
            privateWebhookUrl: r.userId === user.id || canManageDefaults ? (r.privateWebhookUrl ? 'https://configured.private' : '') : undefined,
          }));
          const ownPref = st.config.recipients.find((r) => r.userId === user.id) || {
            userId: user.id,
            name: user.applicant || user.email,
            email: user.email,
            role: normalizeRecipientRole(reqRole),
            assignedClientIds: [],
            paused: false,
            allowEmailFallback: true,
            weeklyEnabled: true,
            dailyEnabled: true,
            monthlyEnabled: true,
            suppressAllClear: st.config.dailySchedule.suppressAllClear,
          };
          const lastDelivered = st.logs.find((l) => l.entry.status === 'delivered')?.entry || null;
          return response(200, {
            ok: true,
            teamsConfigured: /^https:\/\/.+/i.test(String(env.TEAMS_WEBHOOK_URL || '')),
            resendConfigured: Boolean(env.RESEND_API_KEY),
            canManageDefaults,
            config: { ...st.config, recipients: canManageDefaults ? safeRecipients : safeRecipients.filter((r) => r.userId === user.id) },
            ownPreference: ownPref,
            lastSuccessfulDelivery: lastDelivered?.lastAttemptAt || null,
            failedCount: st.logs.filter((l) => l.entry.status === 'failed').length,
            history: st.logs.slice(0, 25).map((l) => ({
              ...l.entry,
              payloadSnapshot: undefined,
            })),
          });
        }

        const body = await readBody(req, 32768);
        if (body instanceof Response) return body;
        const { agencyId, role = 'agency_admin', agencyDefaults, ownPreference } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const st = await loadTeamsState(String(agencyId), user.token);
        if (!st.anchorProjectId) return getError(400, 'At least one project is required before saving integration settings.');

        let nextConfig = { ...st.config };
        if (agencyDefaults && String(role) === 'agency_admin') {
          nextConfig = {
            ...nextConfig,
            paused: agencyDefaults.paused !== undefined ? Boolean(agencyDefaults.paused) : nextConfig.paused,
            channelName: agencyDefaults.channelName ? String(agencyDefaults.channelName).slice(0, 80) : nextConfig.channelName,
            allowConfidentialOnSharedChannel: Boolean(agencyDefaults.allowConfidentialOnSharedChannel),
            timeZone: String(agencyDefaults.timeZone || nextConfig.timeZone),
            workingDays: Array.isArray(agencyDefaults.workingDays) && agencyDefaults.workingDays.length ? agencyDefaults.workingDays : nextConfig.workingDays,
            weeklySchedule: { ...nextConfig.weeklySchedule, ...(agencyDefaults.weeklySchedule || {}) },
            dailySchedule: { ...nextConfig.dailySchedule, ...(agencyDefaults.dailySchedule || {}) },
            monthlySchedule: { ...nextConfig.monthlySchedule, ...(agencyDefaults.monthlySchedule || {}) },
            criticalEvents: { ...nextConfig.criticalEvents, ...(agencyDefaults.criticalEvents || {}) },
          };
        }
        if (ownPreference) {
          const idx = nextConfig.recipients.findIndex((r) => r.userId === user.id);
          const cur                           = idx >= 0
            ? nextConfig.recipients[idx]
            : {
                userId: user.id,
                name: user.applicant || user.email,
                email: user.email,
                role: normalizeRecipientRole(String(role)),
                assignedClientIds: [],
                paused: false,
              };
          const upd                           = {
            ...cur,
            paused: ownPreference.paused !== undefined ? Boolean(ownPreference.paused) : cur.paused,
            allowEmailFallback: ownPreference.allowEmailFallback !== undefined ? Boolean(ownPreference.allowEmailFallback) : cur.allowEmailFallback,
            weeklyEnabled: ownPreference.weeklyEnabled !== undefined ? Boolean(ownPreference.weeklyEnabled) : cur.weeklyEnabled,
            dailyEnabled: ownPreference.dailyEnabled !== undefined ? Boolean(ownPreference.dailyEnabled) : cur.dailyEnabled,
            monthlyEnabled: ownPreference.monthlyEnabled !== undefined ? Boolean(ownPreference.monthlyEnabled) : cur.monthlyEnabled,
            suppressAllClear: ownPreference.suppressAllClear !== undefined ? Boolean(ownPreference.suppressAllClear) : cur.suppressAllClear,
            ...(typeof ownPreference.privateWebhookUrl === 'string' && ownPreference.privateWebhookUrl !== 'https://configured.private'
              ? { privateWebhookUrl: ownPreference.privateWebhookUrl.trim() }
              : {}),
            ...(Array.isArray(ownPreference.assignedClientIds) ? { assignedClientIds: ownPreference.assignedClientIds } : {}),
            ...(ownPreference.criticalEvents ? { criticalEvents: { ...(cur.criticalEvents || {}), ...ownPreference.criticalEvents } } : {}),
          };
          if (idx >= 0) nextConfig.recipients[idx] = upd;
          else nextConfig.recipients.push(upd);
        }
        nextConfig.updatedAt = new Date().toISOString();

        const detailsObj = { teams_config_kind: 'smart_digest_config', config: nextConfig };
        if (st.configRowId) {
          await supabase(`/rest/v1/op_work?id=eq.${st.configRowId}&agency_id=eq.${agencyId}`, {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ details: detailsObj }),
          }, user.token);
        } else {
          await supabase(`/rest/v1/op_work`, {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({
              agency_id: agencyId,
              project_id: st.anchorProjectId,
              kind: 'sow',
              title: 'Microsoft Teams Smart Digest Configuration',
              state: 'approved',
              created_by: user.id,
              details: detailsObj,
            }),
          }, user.token);
        }
        return response(200, { ok: true, config: nextConfig });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Teams configuration failed.');
      }
    }

    if (pathname === '/api/integrations/teams/preview' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 16384);
        if (body instanceof Response) return body;
        const { agencyId, role = 'agency_admin', clientId = '', kind = 'daily' } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        const isMember = await approved(user, String(agencyId)) || await isPlatformOwner(user.id);
        if (!isMember) return getError(403, 'Access denied.');
        const st = await loadTeamsState(String(agencyId), user.token);
        const targetRole = (['agency_admin', 'operations', 'account_manager', 'execution', 'content', 'finance', 'client'].includes(String(role))
          ? String(role)
          : 'agency_admin')                    ;
        const savedRec = st.config.recipients.find((r) => r.userId === user.id);
        const recipient                           = {
          ...(savedRec || {
            userId: user.id,
            name: user.applicant || user.email,
            email: user.email,
            role: targetRole,
            assignedClientIds: [],
            paused: false,
          }),
          role: targetRole,
          ...(UUID.test(String(clientId || '')) ? { assignedClientIds: [String(clientId)] } : {}),
        };
        const now = new Date();
        const clock = getLocalZonedClock(now, st.config.timeZone);
        const digestKind = (['weekly', 'daily', 'monthly_end_readiness', 'monthly_start_action'].includes(String(kind))
          ? String(kind)
          : 'daily')                                              ;
        const periodStamp = digestKind === 'weekly' ? clock.isoWeek : digestKind.startsWith('monthly') ? clock.dateIso.slice(0, 7) : clock.dateIso;
        const scoped = buildRecipientScopedData({
          agencyId: String(agencyId),
          agencyName: st.agencyName,
          appBaseUrl: String(env.APP_BASE_URL || url.origin),
          recipient,
          now,
          timeZone: st.config.timeZone,
          clients: st.clients,
          projects: st.projects,
          contracts: st.contracts,
          schedules: st.schedules,
          invoices: st.invoices,
          balances: st.balances,
          workRows: st.workRows,
          growthOpportunities: st.growthOpportunities,
        });
        const payload = buildRoleDigestPayload({ kind: digestKind, data: scoped, periodStamp });
        const adaptiveCard = buildTeamsAdaptiveCard(payload);
        return response(200, { ok: true, payload, adaptiveCard });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Preview generation failed.');
      }
    }

    if (pathname === '/api/integrations/teams/digest' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 16384);
        if (body instanceof Response) return body;
        const { agencyId, role = 'agency_admin', clientId = '', kind = 'daily', scope = 'self', force = true } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const st = await loadTeamsState(String(agencyId), user.token);
        if (st.config.paused && !force) return getError(409, 'Teams notifications are currently paused for this agency.');

        const now = new Date();
        const clock = getLocalZonedClock(now, st.config.timeZone);
        const digestKind = (['weekly', 'daily', 'monthly_end_readiness', 'monthly_start_action'].includes(String(kind))
          ? String(kind)
          : 'daily')                                              ;
        const periodStamp = digestKind === 'weekly' ? clock.isoWeek : digestKind.startsWith('monthly') ? clock.dateIso.slice(0, 7) : clock.dateIso;

        const targetRole = (['agency_admin', 'operations', 'account_manager', 'execution', 'content', 'finance', 'client'].includes(String(role))
          ? String(role)
          : 'agency_admin')                    ;
        const targets                             =
          scope === 'agency' && targetRole === 'agency_admin' && st.config.recipients.length
            ? st.config.recipients.filter((r) => !r.paused).slice(0, 20)
            : [{
                ...(st.config.recipients.find((r) => r.userId === user.id) || {
                  userId: user.id,
                  name: user.applicant || user.email,
                  email: user.email,
                  role: targetRole,
                  assignedClientIds: [],
                  paused: false,
                }),
                role: targetRole,
                ...(UUID.test(String(clientId || '')) ? { assignedClientIds: [String(clientId)] } : {}),
              }];

        const results                          = [];
        for (const recipient of targets) {
          const scoped = buildRecipientScopedData({
            agencyId: String(agencyId),
            agencyName: st.agencyName,
            appBaseUrl: String(env.APP_BASE_URL || url.origin),
            recipient,
            now,
            timeZone: st.config.timeZone,
            clients: st.clients,
            projects: st.projects,
            contracts: st.contracts,
            schedules: st.schedules,
            invoices: st.invoices,
            balances: st.balances,
            workRows: st.workRows,
            growthOpportunities: st.growthOpportunities,
          });
          const aiSummaryNote = await maybeSynthesizeComplexSummary({
            payloadData: scoped,
            kind: digestKind,
            env,
            onTelemetry: recordAiTelemetry,
          });
          const payload = buildRoleDigestPayload({ kind: digestKind, data: scoped, periodStamp, aiSummaryNote });
          const out = await dispatchTeamsPayload({
            payload,
            config: st.config,
            recipient,
            existingLogs: st.logs.map((l) => l.entry),
            sharedWebhookUrl: env.TEAMS_WEBHOOK_URL,
            resendApiKey: env.RESEND_API_KEY,
            force: Boolean(force),
            fetcher: requestFetch,
          });
          results.push(out.entry);
          if (!out.skippedDuplicate) {
            await persistTeamsDeliveryLog(String(agencyId), st.anchorProjectId, user.id, out.entry, user.token);
          }
        }
        const primary = results[0];
        return response(200, {
          ok: primary?.status === 'delivered',
          delivered: primary?.status === 'delivered',
          deliveryChannel: primary?.deliveryChannel,
          status: primary?.status,
          reason: primary?.errorMessage,
          results,
        });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Teams digest failed.');
      }
    }

    if (pathname === '/api/integrations/teams/test' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 8192);
        if (body instanceof Response) return body;
        const agencyId = String((body       ).agencyId || '');
        if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, agencyId) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const st = await loadTeamsState(agencyId, user.token);
        const rec = st.config.recipients.find((r) => r.userId === user.id);
        const targetWebhook = String(rec?.privateWebhookUrl || env.TEAMS_WEBHOOK_URL || '').trim();
        if (!targetWebhook) return getError(400, 'TEAMS_WEBHOOK_URL (or personal recipient webhook) is not configured.');
        const payload                    = {
          kind: 'critical_event',
          agencyId,
          agencyName: st.agencyName,
          recipientUserId: user.id,
          recipientName: user.applicant || user.email,
          recipientEmail: user.email,
          recipientRole: rec?.role || 'agency_admin',
          confidential: false,
          allClear: false,
          suppressDelivery: false,
          title: String((body       ).title || `${st.agencyName} · Teams Smart Digest Connected`),
          subtitle: 'Adaptive Card & Webhook Delivery Verification',
          periodLabel: new Date().toISOString().slice(0, 10),
          greeting: `Hi ${String(user.applicant || user.email).split(' ')[0]},`,
          summaryText: String((body       ).text || `Verified Teams Smart Digest connectivity from Sutram Integrations.`),
          facts: [
            { title: 'Timezone', value: st.config.timeZone },
            { title: 'Working Days', value: st.config.workingDays.join(', ') },
          ],
          priorities: [],
          sections: [],
          actions: [{ label: 'Open Sutram Workspace', url: `${String(env.APP_BASE_URL || url.origin)}/tool.html#/agency/${agencyId}/overview` }],
          dedupeKey: `test:${agencyId}:${user.id}:${Date.now()}`,
        };
        const out = await sendTeamsAdaptiveCard({ webhookUrl: targetWebhook, payload, fetcher: requestFetch });
        const logEntry                        = {
          id: `tlog_${Date.now().toString(36)}`,
          agencyId,
          recipientUserId: user.id,
          recipientName: user.applicant || user.email,
          recipientRole: rec?.role || 'agency_admin',
          kind: 'critical_event',
          title: payload.title,
          deliveryChannel: rec?.privateWebhookUrl ? 'private_webhook' : 'shared_webhook',
          status: 'delivered',
          attempts: 1,
          dedupeKey: payload.dedupeKey,
          createdAt: new Date().toISOString(),
          lastAttemptAt: new Date().toISOString(),
        };
        await persistTeamsDeliveryLog(agencyId, st.anchorProjectId, user.id, logEntry, user.token);
        return response(200, { ok: true, status: out.status, deliveryChannel: logEntry.deliveryChannel });
      } catch (e) {
        return getError(502, e instanceof Error ? e.message : 'Teams webhook delivery failed.');
      }
    }

    if (pathname === '/api/integrations/teams/retry' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 8192);
        if (body instanceof Response) return body;
        const agencyId = String((body       ).agencyId || '');
        if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, agencyId) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const st = await loadTeamsState(agencyId, user.token);
        const failed = st.logs.filter((l) => l.entry.status === 'failed' && l.entry.attempts < 4 && l.entry.payloadSnapshot).slice(0, 10);
        let retried = 0;
        let recovered = 0;
        for (const item of failed) {
          const snap = item.entry.payloadSnapshot ;
          const rec = st.config.recipients.find((r) => r.userId === item.entry.recipientUserId) || {
            userId: item.entry.recipientUserId,
            name: item.entry.recipientName,
            email: snap.recipientEmail,
            role: item.entry.recipientRole,
            assignedClientIds: [],
            paused: false,
          };
          const out = await dispatchTeamsPayload({
            payload: snap,
            config: st.config,
            recipient: rec,
            existingLogs: [],
            sharedWebhookUrl: env.TEAMS_WEBHOOK_URL,
            resendApiKey: env.RESEND_API_KEY,
            force: true,
            fetcher: requestFetch,
          });
          out.entry.attempts = item.entry.attempts + 1;
          await persistTeamsDeliveryLog(agencyId, st.anchorProjectId, user.id, out.entry, user.token, item.rowId);
          retried++;
          if (out.entry.status === 'delivered') recovered++;
        }
        return response(200, { ok: true, retried, recovered });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Retry failed.');
      }
    }

    if (pathname === '/api/integrations/teams/cron' && (req.method === 'GET' || req.method === 'POST')) {
      try {
        const cronSecret = String(env.CRON_SECRET || '').trim();
        const authHdr = String(req.headers.get('authorization') || '');
        const hasCronBearer = cronSecret && authHdr === `Bearer ${cronSecret}`;
        let actorId = '';
        let actorToken                    ;
        let targetAgencyId = String(url.searchParams.get('agencyId') || '');
        let bodyNowIso = '';

        if (!hasCronBearer) {
          const user = await requireUser(req);
          if (user instanceof Response) return user;
          actorId = user.id;
          actorToken = user.token;
          if (req.method === 'POST') {
            const body = await readBody(req, 8192).catch(() => ({}));
            if (!(body instanceof Response)) {
              if ((body       ).agencyId) targetAgencyId = String((body       ).agencyId);
              if ((body       ).nowIso) bodyNowIso = String((body       ).nowIso);
            }
          }
          if (!UUID.test(targetAgencyId) || (!await approved(user, targetAgencyId) && !await isPlatformOwner(user.id))) {
            return getError(403, 'Authorized CRON_SECRET or agency admin membership required.');
          }
        } else {
          if (req.method === 'POST') {
            const body = await readBody(req, 8192).catch(() => ({}));
            if (!(body instanceof Response)) {
              if ((body       ).agencyId) targetAgencyId = String((body       ).agencyId);
              if ((body       ).nowIso) bodyNowIso = String((body       ).nowIso);
            }
          }
        }

        const agencyIds = UUID.test(targetAgencyId)
          ? [targetAgencyId]
          : (await rows(`agencies?status=eq.Active&select=id`).catch(() => [])).map((a     ) => String(a.id)).slice(0, 25);

        const now = bodyNowIso ? new Date(bodyNowIso) : new Date();
        let sentCount = 0;
        let dedupedCount = 0;
        let retriedCount = 0;

        for (const aid of agencyIds) {
          const st = await loadTeamsState(aid, actorToken);
          const effectiveActor = actorId || st.config.recipients[0]?.userId || aid;

          const nowMs = now.getTime();
          const retryDue = st.logs.filter(
            (l) => l.entry.status === 'failed' && l.entry.attempts < 4 && l.entry.payloadSnapshot && (!l.entry.nextRetryAt || Date.parse(l.entry.nextRetryAt) <= nowMs),
          );
          for (const failItem of retryDue.slice(0, 10)) {
            const rec = st.config.recipients.find((r) => r.userId === failItem.entry.recipientUserId) || {
              userId: failItem.entry.recipientUserId,
              name: failItem.entry.recipientName,
              email: failItem.entry.payloadSnapshot .recipientEmail,
              role: failItem.entry.recipientRole,
              assignedClientIds: [],
              paused: false,
            };
            const rOut = await dispatchTeamsPayload({
              payload: failItem.entry.payloadSnapshot ,
              config: st.config,
              recipient: rec,
              existingLogs: [],
              sharedWebhookUrl: env.TEAMS_WEBHOOK_URL,
              resendApiKey: env.RESEND_API_KEY,
              force: true,
              fetcher: requestFetch,
            });
            rOut.entry.attempts = failItem.entry.attempts + 1;
            await persistTeamsDeliveryLog(aid, st.anchorProjectId, effectiveActor, rOut.entry, actorToken, failItem.rowId);
            retriedCount++;
          }

          const { clock, dueKinds } = evaluateDueSchedules(st.config, now);
          if (!dueKinds.length) continue;

          for (const kind of dueKinds) {
            if (kind === 'critical_event') continue;
            const periodStamp = kind === 'weekly' ? clock.isoWeek : kind.startsWith('monthly') ? clock.dateIso.slice(0, 7) : clock.dateIso;
            for (const rec of st.config.recipients) {
              if (rec.paused) continue;
              if (kind === 'weekly' && rec.weeklyEnabled === false) continue;
              if (kind === 'daily' && rec.dailyEnabled === false) continue;
              if (kind.startsWith('monthly') && rec.monthlyEnabled === false) continue;

              const scoped = buildRecipientScopedData({
                agencyId: aid,
                agencyName: st.agencyName,
                appBaseUrl: String(env.APP_BASE_URL || url.origin),
                recipient: rec,
                now,
                timeZone: st.config.timeZone,
                clients: st.clients,
                projects: st.projects,
                contracts: st.contracts,
                schedules: st.schedules,
                invoices: st.invoices,
                balances: st.balances,
                workRows: st.workRows,
                growthOpportunities: st.growthOpportunities,
              });
              const payload = buildRoleDigestPayload({ kind, data: scoped, periodStamp });
              const out = await dispatchTeamsPayload({
                payload,
                config: st.config,
                recipient: rec,
                existingLogs: st.logs.map((l) => l.entry),
                sharedWebhookUrl: env.TEAMS_WEBHOOK_URL,
                resendApiKey: env.RESEND_API_KEY,
                fetcher: requestFetch,
              });
              if (out.skippedDuplicate) {
                dedupedCount++;
              } else {
                await persistTeamsDeliveryLog(aid, st.anchorProjectId, effectiveActor, out.entry, actorToken);
                if (out.entry.status === 'delivered') sentCount++;
              }
            }
          }
        }

        return response(200, { ok: true, sentCount, dedupedCount, retriedCount });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Scheduled Teams cron run failed.');
      }
    }

    if (pathname === '/api/integrations/email/test' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 8192);
        if (body instanceof Response) return body;
        const agencyId = String((body       ).agencyId || '');
        if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, agencyId) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const apiKey = String(env.RESEND_API_KEY || '').trim();
        if (!apiKey) return getError(400, 'RESEND_API_KEY is not configured on the server.');
        const to = String((body       ).to || user.email || '').trim();
        const result = await sendResendEmail({
          apiKey,
          from: String(env.RESEND_FROM_EMAIL || '').trim() || undefined,
          to,
          subject: String((body       ).subject || 'Sutram Agency OS — Email Integration Verified'),
        });
        return response(200, result);
      } catch (e) {
        return getError(502, e instanceof Error ? e.message : 'Email delivery via Resend failed.');
      }
    }

    if (pathname === '/api/integrations/google/auth-url' && req.method === 'GET') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const agencyId = String(url.searchParams.get('agencyId') || '');
        if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, agencyId) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const clientId = String(env.GOOGLE_CLIENT_ID || '').trim();
        if (!clientId || !String(env.GOOGLE_CLIENT_SECRET || '').trim()) {
          return getError(400, 'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not configured on the server.');
        }
        const origin = new URL(req.url).origin;
        const redirectUri = `${origin}/api/integrations/google/callback`;
        const authUrl = buildGa4GscAuthUrl({ clientId, redirectUri, state: agencyId });
        return response(200, { ok: true, authUrl, redirectUri });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Could not build Google OAuth URL.');
      }
    }

    if (pathname === '/api/integrations/google/callback' && req.method === 'GET') {
      const code = String(url.searchParams.get('code') || '');
      const agencyId = String(url.searchParams.get('state') || '');
      const origin = new URL(req.url).origin;
      const targetBase = UUID.test(agencyId)
        ? `${origin}/tool.html#/agency/${agencyId}/integrations`
        : `${origin}/tool.html`;
      if (!code) {
        return Response.redirect(`${targetBase}?google=error`, 302);
      }
      try {
        const tokenRes = await exchangeGoogleOAuthCode({
          clientId: String(env.GOOGLE_CLIENT_ID || '').trim(),
          clientSecret: String(env.GOOGLE_CLIENT_SECRET || '').trim(),
          code,
          redirectUri: `${origin}/api/integrations/google/callback`,
        });
        if (UUID.test(agencyId) && (tokenRes       ).accessToken) {
          setAgencyGoogleTokens(agencyId, { accessToken: (tokenRes       ).accessToken });
        }
        return Response.redirect(`${targetBase}?google=connected`, 302);
      } catch {
        return Response.redirect(`${targetBase}?google=error`, 302);
      }
    }

    if (pathname === '/api/integrations/google/map-client' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 8192);
        if (body instanceof Response) return body;
        const { agencyId, clientId, ga4PropertyId = '', gscSiteUrl = '' } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(clientId || ''))) {
          return getError(400, 'Valid agencyId and clientId are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const mapping = saveClientGoogleMapping(String(agencyId), {
          clientId: String(clientId),
          ga4PropertyId: String(ga4PropertyId || '').trim(),
          gscSiteUrl: String(gscSiteUrl || '').trim(),
        });
        return response(200, { ok: true, mapping });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Could not save property mapping.');
      }
    }

    if (pathname === '/api/integrations/google/sync-metrics' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 8192);
        if (body instanceof Response) return body;
        const { agencyId, clientId } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(clientId || ''))) {
          return getError(400, 'Valid agencyId and clientId are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const snapshot = await syncClientGa4GscMetrics({ agencyId: String(agencyId), clientId: String(clientId) });
        return response(200, { ok: true, snapshot });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'GA4/GSC sync failed.');
      }
    }

    if (pathname === '/api/approvals/create-share-link' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 8192);
        if (body instanceof Response) return body;
        const { agencyId, projectId, workId, recipientEmail = '' } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(workId || ''))) {
          return getError(400, 'Valid agencyId and workId are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const curRes = await supabase(`/rest/v1/op_work?id=eq.${workId}&agency_id=eq.${agencyId}&select=id,title,project_id,due_on,details`, { method: 'GET' }, user.token);
        const curRows = curRes.ok ? await curRes.json() : [];
        const cur = Array.isArray(curRows) ? curRows[0] : null;
        if (!cur) return getError(404, 'Deliverable not found.');
        const { rawToken, record } = createApprovalShareToken({ recipientEmail: String(recipientEmail || '').trim() || undefined });
        const nextDetails = { ...(cur.details || {}), approval_share: record };
        const upd = await supabase(`/rest/v1/op_work?id=eq.${workId}&agency_id=eq.${agencyId}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({ details: nextDetails }),
        }, user.token);
        if (!upd.ok) return getError(500, 'Could not persist approval link.');
        const origin = new URL(req.url).origin;
        const approvalUrl = `${origin}/tool.html#/approve/${rawToken}`;
        const emailResult = await dispatchApprovalEmail({
          resendApiKey: env.RESEND_API_KEY,
          to: recipientEmail ? String(recipientEmail) : undefined,
          clientName: String(cur.details?.client_name || 'Client'),
          deliverableTitle: cur.title,
          approvalUrl,
        });
        return response(200, { ok: true, approvalUrl, token: rawToken, expiresAt: record.expires_at, emailSent: emailResult.sent });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Approval link creation failed.');
      }
    }

    if (pathname === '/api/public/pricing' && req.method === 'GET') {
      return response(200, { ok: true, ...getPublicPricingPayload() });
    }

    if (pathname === '/api/public/contact' && req.method === 'POST') {
      try {
        const body = await readBody(req, 16384);
        if (body instanceof Response) return body;
        const b = body                       ;
        const name = b.fullName || b.name || '';
        const email = b.workEmail || b.email || '';
        const company = b.companyName || b.company || '';
        const phone = b.phoneNumber || b.phone || '';
        const teamSize = b.agencySize || b.teamSize || '';
        const clients = b.activeClients || b.clients || '';
        const interest = b.interest || 'General';
        const message = b.message || '';
        const cleanEmail = String(email || '').trim();
        const cleanMsg = String(message || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanMsg.length < 3) {
          return getError(400, 'Please enter a valid work email and message.');
        }
        const summaryText =
          `• Name: ${String(name || 'Website Visitor')}\n` +
          `• Email: ${cleanEmail}\n` +
          `• Company: ${String(company || '—')}\n` +
          (phone ? `• Phone: ${String(phone)}\n` : '') +
          `• Team Size: ${String(teamSize || '—')} | Clients: ${String(clients || '—')}\n` +
          `• Interest: ${String(interest || 'General')}\n` +
          `• Message: ${cleanMsg.slice(0, 600)}`;
        const teamsRes = await sendTeamsNotification({
          webhookUrl: env.TEAMS_WEBHOOK_URL,
          title: `New Sutram Contact Enquiry — ${String(company || cleanEmail)}`,
          text: summaryText,
        });
        const resendKey = String(env.RESEND_API_KEY || env.EMAIL_PROVIDER_API_KEY || '').trim();
        const rawFrom = String(env.RESEND_FROM_EMAIL || env.EMAIL_FROM || '').trim();
        const fromEmail = rawFrom && !/\.example\b|your-agency-domain/i.test(rawFrom) ? rawFrom : undefined;
        let emailSent = false;
        let emailNote = '';
        if (resendKey) {
          let toEmail = String(env.CONTACT_TO_EMAIL || env.ADMIN_EMAIL || '').trim();
          if (!toEmail) {
            try {
              const owners = await rows('platform_owners?select=user_id&limit=1');
              if (owners[0]?.user_id) {
                const profs = await rows(`profiles?id=eq.${owners[0].user_id}&select=email`);
                if (profs[0]?.email) toEmail = String(profs[0].email).trim();
              }
            } catch { /* fallback below */ }
          }
          if (!toEmail) toEmail = 'digvijay.obbserv@gmail.com';
          try {
            await sendResendEmail({
              apiKey: resendKey,
              from: fromEmail,
              to: toEmail,
              subject: `Sutram Contact Enquiry: ${String(company || cleanEmail)}`,
              html: `<pre style="font-family:sans-serif;white-space:pre-wrap">${summaryText.replace(/</g, '&lt;')}</pre>`,
            });
            emailSent = true;
          } catch (e) {
            emailNote = e instanceof Error ? e.message : 'Resend delivery failed';
          }
        } else {
          emailNote = 'RESEND_API_KEY not configured';
        }
        return response(200, {
          ok: true,
          message: 'Thank you for connecting with us. Your enquiry has been received.',
          teamsSent: teamsRes.delivered,
          emailSent,
          ...(emailNote ? { emailNote } : {}),
        });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Could not submit enquiry.');
      }
    }

    if (pathname.startsWith('/api/public/approval/') && req.method === 'GET') {
      const token = pathname.replace('/api/public/approval/', '').replace(/\/$/, '');
      if (!/^[a-f0-9]{24,64}$/i.test(token)) return getError(400, 'Invalid approval token.');
      const tokenHash = hashApprovalToken(token);
      const found = await rows(`op_work?details->approval_share->>token_hash=eq.${tokenHash}&select=id,agency_id,project_id,title,due_on,details`);
      const work = found[0];
      if (!work) return getError(404, 'Approval link not found.');
      const check = isApprovalTokenValid(work.details?.approval_share);
      if (!check.ok) return getError(410, check.reason || 'Approval link is no longer valid.');
      const projRows = await rows(`op_projects?id=eq.${work.project_id}&select=client_id,name`);
      const clientId = projRows[0]?.client_id;
      const clientRows = clientId ? await rows(`clients?id=eq.${clientId}&select=name`) : [];
      return response(200, {
        ok: true,
        item: {
          title: work.title,
          clientName: clientRows[0]?.name || 'Client',
          service: work.details?.service || projRows[0]?.name || 'Service',
          version: work.details?.current_version || 1,
          dueOn: work.due_on || '',
          contentPreview: String(work.details?.submitted_content || '').slice(0, 600),
          expiresAt: work.details?.approval_share?.expires_at,
        },
      });
    }

    if (pathname.startsWith('/api/public/approval/') && pathname.endsWith('/respond') && req.method === 'POST') {
      try {
        const token = pathname.replace('/api/public/approval/', '').replace(/\/respond$/, '');
        if (!/^[a-f0-9]{24,64}$/i.test(token)) return getError(400, 'Invalid approval token.');
        const body = await readBody(req, 8192);
        if (body instanceof Response) return body;
        const { decision, feedback = '' } = body                       ;
        if (decision !== 'approve' && decision !== 'request_changes') {
          return getError(400, 'Decision must be approve or request_changes.');
        }
        if (decision === 'request_changes' && !String(feedback || '').trim()) {
          return getError(400, 'Feedback is required when requesting changes.');
        }
        const tokenHash = hashApprovalToken(token);
        const found = await rows(`op_work?details->approval_share->>token_hash=eq.${tokenHash}&select=id,agency_id,project_id,title,state,details`);
        const work = found[0];
        if (!work) return getError(404, 'Approval link not found.');
        const check = isApprovalTokenValid(work.details?.approval_share);
        if (!check.ok) return getError(410, check.reason || 'Approval link is no longer valid.');

        const currentStage = resolveStage({ state: work.state, details: work.details || {} });
        const computed = computeNextTransition({
          currentStage,
          action: decision === 'approve' ? 'client_approve' : 'client_request_changes',
          actorName: 'Client (1-Click Link)',
          effectiveRole: 'client',
          comment: String(feedback || (decision === 'approve' ? 'Approved via 1-Click Approval Link' : '')),
          details: work.details || {},
        });
        if (!computed.ok) return getError(409, computed.error || 'Workflow transition unavailable.');

        const nextDetails = {
          ...(computed.nextDetails || {}),
          approval_share: {
            ...(work.details?.approval_share || {}),
            status: 'used',
            responded_at: new Date().toISOString(),
            decision,
          },
        };
        const upd = await fetch(`${env.SUPABASE_URL}/rest/v1/op_work?id=eq.${work.id}`, {
          method: 'PATCH',
          headers: { ...serviceHeaders(), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({ state: computed.nextDbState, details: nextDetails }),
        });
        if (!upd.ok) return getError(500, 'Could not save approval response.');

        await sendTeamsNotification({
          webhookUrl: env.TEAMS_WEBHOOK_URL,
          title: decision === 'approve' ? `Client Approved: ${work.title}` : `Client Requested Changes: ${work.title}`,
          text: decision === 'approve'
            ? `Deliverable **${work.title}** was approved via 1-Click Link and is now Ready for Execution.`
            : `Feedback on **${work.title}**: ${String(feedback).slice(0, 200)}`,
        });

        return response(200, { ok: true, decision, nextStage: computed.nextStage });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Approval submission failed.');
      }
    }

    if (pathname === '/api/approvals/run-nudges' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 8192);
        if (body instanceof Response) return body;
        const agencyId = String((body       ).agencyId || '');
        if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, agencyId) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const workRes = await supabase(`/rest/v1/op_work?agency_id=eq.${agencyId}&kind=eq.task&select=id,title,details&limit=500`, { method: 'GET' }, user.token);
        const workRows = workRes.ok ? await workRes.json() : [];
        const eligible = (Array.isArray(workRows) ? workRows : []).filter((w     ) =>
          w.details?.workflow_stage === 'Awaiting Client Approval' &&
          isEligibleFor48hNudge(w.details?.approval_share, w.details?.am_approved_at),
        );
        let nudgedCount = 0;
        for (const w of eligible.slice(0, 10)) {
          const share = {
            ...(w.details?.approval_share || {}),
            nudge_count: Number(w.details?.approval_share?.nudge_count || 0) + 1,
            last_nudge_at: new Date().toISOString(),
          };
          await supabase(`/rest/v1/op_work?id=eq.${w.id}&agency_id=eq.${agencyId}`, {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ details: { ...(w.details || {}), approval_share: share } }),
          }, user.token);
          nudgedCount += 1;
        }
        if (nudgedCount > 0) {
          await sendTeamsNotification({
            webhookUrl: env.TEAMS_WEBHOOK_URL,
            title: `48h Client Approval Nudge (${nudgedCount} item(s))`,
            text: `Sent 48h reminder for ${nudgedCount} pending client approval(s).`,
          });
        }
        return response(200, { ok: true, nudgedCount });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : '48h nudge check failed.');
      }
    }

    if (pathname === '/api/mcp/tools' && req.method === 'GET') {
      const user = await requireUser(req);
      if (user instanceof Response) return user;
      const agencyId = String(url.searchParams.get('agencyId') || '');
      if (agencyId && UUID.test(agencyId)) {
        if (!await approved(user, agencyId) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
      }
      return response(200, { ok: true, tools: listMcpTools(env, agencyId || undefined) });
    }

    if (pathname === '/api/ask/sutram' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 2621440);
        if (body instanceof Response) return body;
        const {
          agencyId,
          clientId = '',
          role = 'agency_admin',
          question,
          context = {},
          history = [],
          userName = '',
          timeZone = 'Asia/Kolkata',
          document: rawDoc = null,
          stream = false,
        } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        const isAgencyMember = await approved(user, String(agencyId)) || await isPlatformOwner(user.id);
        if (!isAgencyMember) {
          if (String(role) !== 'client' || !UUID.test(String(clientId || ''))) {
            return getError(403, 'Workspace access denied.');
          }
          const cu = await rows(`client_memberships?agency_id=eq.${agencyId}&client_id=eq.${clientId}&user_id=eq.${user.id}&status=eq.active&select=id`);
          if (!cu.length) return getError(403, 'Client workspace access denied.');
        }
        const effectiveRole = isAgencyMember ? String(role || 'agency_admin') : 'client';
        const canViewFinance = !['execution', 'content', 'client'].includes(effectiveRole);
        const qStr = String(question || '');
        const docInput = rawDoc && typeof rawDoc === 'object' && (rawDoc.text || rawDoc.pdfBase64)
          ? {
            name: String(rawDoc.name || 'document').slice(0, 120),
            mimeType: rawDoc.mimeType ? String(rawDoc.mimeType).slice(0, 80) : undefined,
            text: rawDoc.text ? String(rawDoc.text).slice(0, 40000) : undefined,
            pdfBase64: rawDoc.pdfBase64 ? String(rawDoc.pdfBase64).slice(0, 2200000) : undefined,
          }
          : null;
        const enrichedContext                          = (context && typeof context === 'object') ? { ...context } : {};
        if (!canViewFinance) {
          delete enrichedContext.financial_totals_inr_before_tax;
          delete enrichedContext.invoices_summary;
          delete enrichedContext.pending_invoices;
          delete enrichedContext.agency_bank_details;
        }

        let resolvedUserName = String(userName || '').trim();
        if (!resolvedUserName) {
          const prof = await rows(`account_profiles?user_id=eq.${user.id}&select=name`).catch(() => []);
          resolvedUserName = String(prof[0]?.name || user.applicant || user.email?.split('@')[0] || '').trim();
        }

        const prelimMode = classifyAskSutramIntent({
          question: qStr,
          hasDocument: Boolean(docInput),
          history: Array.isArray(history) ? history : [],
        });
        const skipHeavyDbQueries =
          prelimMode === 'general' &&
          !/\b(pdf|report|invoice|contract|agency\s+overview)\b/i.test(qStr);

        // Fetch lean live Supabase context (contracts, schedules, invoices, payments, deliverables, files, employees, dependencies, audit) for grounded answers & PDFs
        let liveClients        = [];
        let liveContracts        = [];
        let liveSchedules        = [];
        let liveInvoices        = [];
        let liveBalances        = [];
        let livePayments        = [];
        let liveWork        = [];
        let liveFiles        = [];
        let liveEmployees        = [];
        let liveAudit        = [];
        let enrichedInvoices                           = [];
        let enrichedWork                                                                                                                                                   = [];
        let agencyName = 'Opositive';
        const asOfTimestamp = new Date().toISOString();
        if (!skipHeavyDbQueries) {
          try {
          const [agRows, cRows, projsRes, conRes, schRes, invRes, balRes, payRes, workRes, fileRes, empRawRows, audRes] = await Promise.all([
            rows(`agencies?id=eq.${agencyId}&select=name`).catch(() => []),
            rows(`clients?agency_id=eq.${agencyId}&status=eq.Active&select=id,name,legal_name,industry,website`).catch(() => []),
            supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&select=id,client_id,name,status`, { method: 'GET' }, user.token),
            supabase(`/rest/v1/op_contracts?agency_id=eq.${agencyId}&select=id,project_id,effective_on,ends_on,terms&limit=50`, { method: 'GET' }, user.token),
            canViewFinance ? supabase(`/rest/v1/op_schedules?agency_id=eq.${agencyId}&select=id,project_id,service_on,bill_on,phase,base_minor,gst_bps,tds_bps&limit=100`, { method: 'GET' }, user.token) : Promise.resolve(null),
            canViewFinance ? supabase(`/rest/v1/op_invoices?agency_id=eq.${agencyId}&state=neq.draft&select=id,project_id,external_no,phase,currency,base_minor,gst_minor,expected_tds_minor,gross_minor,invoice_on,due_on&limit=150`, { method: 'GET' }, user.token) : Promise.resolve(null),
            canViewFinance ? supabase(`/rest/v1/op_balances?agency_id=eq.${agencyId}&select=id,received_minor,withheld_minor,outstanding_minor&limit=150`, { method: 'GET' }, user.token) : Promise.resolve(null),
            canViewFinance ? supabase(`/rest/v1/op_payments?agency_id=eq.${agencyId}&select=invoice_id,reference,paid_on,cash_minor,tds_minor,verified_at&limit=150`, { method: 'GET' }, user.token) : Promise.resolve(null),
            supabase(`/rest/v1/op_work?agency_id=eq.${agencyId}&kind=in.(task,dependency)&select=id,project_id,kind,title,state,due_on,assignee,details&limit=1000`, { method: 'GET' }, user.token),
            supabase(`/rest/v1/op_files?agency_id=eq.${agencyId}&select=id,project_id,object_key,category,created_at&limit=40`, { method: 'GET' }, user.token),
            effectiveRole !== 'client' ? rows(`employee_directory?agency_id=eq.${agencyId}&select=user_id,name,designation,department`).catch(() => []) : Promise.resolve([]),
            supabase(`/rest/v1/op_audit?agency_id=eq.${agencyId}&select=action,entity,created_at,snapshot&order=created_at.desc&limit=15`, { method: 'GET' }, user.token),
          ]);
          if (agRows[0]?.name) agencyName = String(agRows[0].name);
          const projs = projsRes.ok ? await projsRes.json() : [];
          const projMap = new Map((Array.isArray(projs) ? projs : []).map((p     ) => [p.id, p]));
          liveClients = UUID.test(String(clientId || '')) ? cRows.filter((c     ) => c.id === clientId) : cRows;
          const allowedClientIds = new Set(liveClients.map((c     ) => c.id));
          const allowedProj = (pid        ) => {
            const pr      = projMap.get(pid);
            return !UUID.test(String(clientId || '')) || (pr && allowedClientIds.has(pr.client_id));
          };
          liveContracts = (conRes.ok ? await conRes.json() : []).filter((x     ) => allowedProj(x.project_id));
          liveSchedules = (schRes && schRes.ok ? await schRes.json() : []).filter((x     ) => allowedProj(x.project_id));
          liveInvoices = (invRes && invRes.ok ? await invRes.json() : []).filter((x     ) => allowedProj(x.project_id));
          const rawBal = balRes && balRes.ok ? await balRes.json() : [];
          liveBalances = (Array.isArray(rawBal) ? rawBal : []).map((b     ) => ({
            ...b,
            invoice_id: b.invoice_id || b.id,
            tds_minor: b.tds_minor ?? b.withheld_minor ?? 0,
          }));
          livePayments = payRes && payRes.ok ? await payRes.json() : [];
          liveWork = (workRes.ok ? await workRes.json() : []).filter((x     ) => allowedProj(x.project_id));
          liveFiles = (fileRes.ok ? await fileRes.json() : []).filter((x     ) => !x.project_id || allowedProj(x.project_id));
          liveEmployees = (Array.isArray(empRawRows) ? empRawRows : []).map((e     ) => ({
            ...e,
            full_name: e.full_name || e.name || 'Team Member',
            role: e.role || e.designation || e.department || 'Team',
          }));
          liveAudit = audRes.ok ? await audRes.json() : [];

          const empNameById = new Map(liveEmployees.map((e     ) => [e.user_id, `${e.full_name} (${e.role || e.department || 'Team'})`]));
          const defaultAm = liveEmployees.find((e     ) => /account/i.test(String(e.role || e.department || '')))?.full_name || 'Assigned Account Manager';
          const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
          const activePeriod = (enrichedContext.reportingPeriod && typeof enrichedContext.reportingPeriod === 'object')
            ? (enrichedContext.reportingPeriod                       )
            : null;
          const pFrom = String(activePeriod?.from || `${todayIso.slice(0, 7)}-01`).slice(0, 10);
          const pTo = String(activePeriod?.to || todayIso).slice(0, 10);
          const canonFin = canViewFinance
            ? computeCanonicalFinance({
              contracts: liveContracts,
              schedules: liveSchedules,
              invoices: liveInvoices,
              payments: livePayments,
              balances: liveBalances,
              periodFrom: pFrom,
              periodTo: pTo,
              today: todayIso,
            })
            : null;
          const canonDeliv = computeCanonicalDelivery(liveWork, [], todayIso);

          enrichedContext.reporting_period = `${pFrom} to ${pTo}`;
          enrichedContext.last_updated_at = asOfTimestamp;
          if (canViewFinance && canonFin) {
            enrichedContext.financial_totals_inr_before_tax = {
              active_monthly_retainer_inr: Math.round(canonFin.mrrMinor / 100),
              invoice_raised_net_inr: Math.round(canonFin.invoicedBaseMinor / 100),
              gst_total_inr: Math.round(canonFin.invoicedGstMinor / 100),
              invoice_raised_gross_inr: Math.round(canonFin.invoicedGrossMinor / 100),
              collected_net_inr: Math.round(canonFin.collectedBaseMinor / 100),
              collected_gross_inr: Math.round(canonFin.collectedTotalMinor / 100),
              outstanding_net_inr: Math.round(canonFin.outstandingBaseMinor / 100),
              outstanding_gross_inr: Math.round(canonFin.outstandingMinor / 100),
              overdue_net_inr: Math.round(canonFin.overdueBaseMinor / 100),
              overdue_gross_inr: Math.round(canonFin.overdueMinor / 100),
              unbilled_retainer_inr: Math.round(canonFin.unbilledMinor / 100),
            };
            try {
              const cf60 = buildCashflowForecastAndTdsChecks({
                schedules: liveSchedules.map((s     ) => ({ ...s, project_name: (projMap.get(s.project_id)       )?.name || '' })),
                invoices: liveInvoices.map((i     ) => ({ ...i, project_name: (projMap.get(i.project_id)       )?.name || '' })),
                balances: liveBalances,
                today: todayIso,
              });
              enrichedContext.cashflow_60d = {
                days_1_to_30_inr: Math.round(cf60.forecast.days1to30.totalExpectedInflowMinor / 100),
                days_31_to_60_inr: Math.round(cf60.forecast.days31to60.totalExpectedInflowMinor / 100),
                discrepancies_count: cf60.discrepancies.length,
              };
            } catch { /* non-blocking forecast */ }
          }
          enrichedContext.delivery_totals = {
            monthly_scope: canonDeliv.committed,
            completed: canonDeliv.verified,
            pending: Math.max(0, canonDeliv.committed - canonDeliv.verified),
            expected_to_date: canonDeliv.expectedToDate,
            overdue: canonDeliv.overdue,
            awaiting_client_approval: canonDeliv.clientApprovals,
            open_dependencies: canonDeliv.openDependencies,
          };

          enrichedContext.clients = liveClients.map((c     ) => {
            const cPids = new Set((Array.isArray(projs) ? projs : []).filter((p     ) => p.client_id === c.id).map((p     ) => p.id));
            const cw = liveWork.filter((w     ) => cPids.has(w.project_id));
            const cd = computeCanonicalDelivery(cw, [], todayIso);
            const effectiveHealth = cd.committed === 0
              ? 'Insufficient Data'
              : cd.overdue > 0 && cd.deliveryHealth.label === 'At Risk'
                ? 'At Risk'
                : cd.overdue > 0 || cd.deliveryHealth.label === 'Needs Attention' || cd.clientApprovals > 0
                  ? 'Needs Attention'
                  : cd.deliveryHealth.label === 'On Schedule'
                    ? 'On Track'
                    : cd.deliveryHealth.label;
            const cf = canViewFinance
              ? computeCanonicalFinance({
                contracts: liveContracts.filter((x     ) => cPids.has(x.project_id)),
                schedules: liveSchedules.filter((x     ) => cPids.has(x.project_id)),
                invoices: liveInvoices.filter((x     ) => cPids.has(x.project_id)),
                payments: livePayments,
                balances: liveBalances,
                today: todayIso,
              })
              : null;
            const teamNames = Array.from(
              new Set(cw.map((w     ) => empNameById.get(w.assignee)).filter(Boolean)),
            ).slice(0, 4);
            return {
              name: c.name,
              industry: c.industry,
              ...(effectiveRole !== 'client' ? { account_manager: defaultAm, team_members: teamNames } : {}),
              ...(canViewFinance && cf
                ? {
                  retainer_inr: Math.round(cf.mrrMinor / 100),
                  invoiced_net_inr: Math.round(cf.invoicedBaseMinor / 100),
                  collected_net_inr: Math.round(cf.collectedBaseMinor / 100),
                  outstanding_net_inr: Math.round(cf.outstandingBaseMinor / 100),
                  overdue_net_inr: Math.round(cf.overdueBaseMinor / 100),
                  unbilled_inr: Math.round(cf.unbilledMinor / 100),
                }
                : {}),
              scope: cd.committed,
              completed: cd.verified,
              pending: Math.max(0, cd.committed - cd.verified),
              overdue_tasks: cd.overdue,
              delivery_health: effectiveHealth,
              delivery_pct: cd.deliveryHealth.pct,
            };
          });
          enrichedContext.stored_contracts = liveContracts.map((c     ) => ({
            client: liveClients.find((cl     ) => cl.id === (projMap.get(c.project_id)       )?.client_id)?.name || 'Client',
            title: c.terms?.title || 'Signed SOW Contract',
            summary: c.terms?.summary || JSON.stringify(c.terms || {}).slice(0, 260),
            contract_text: c.terms?.contract_text || c.terms?.sow_text || c.terms?.summary || '',
            credit_days: c.terms?.credit_days || 15,
            signed_on: c.effective_on,
          }));
          enrichedContext.stored_documents = liveFiles.slice(0, 20).map((f     ) => ({
            client: liveClients.find((cl     ) => cl.id === (projMap.get(f.project_id)       )?.client_id)?.name || 'Agency',
            name: f.object_key || f.name || 'Document',
            kind: f.category || f.kind || 'file',
            created_at: f.created_at,
          }));
          const bMap = new Map((Array.isArray(liveBalances) ? liveBalances : []).map((b     ) => [b.invoice_id, b]));
          const payMap = new Map((Array.isArray(livePayments) ? livePayments : []).map((p     ) => [p.invoice_id, p]));

          if (canViewFinance) {
            enrichedInvoices = liveInvoices.map((i     ) => {
              const proj      = projMap.get(i.project_id);
              const cl = liveClients.find((c     ) => c.id === proj?.client_id);
              const bal      = bMap.get(i.id);
              const pay      = payMap.get(i.id);
              const baseMinor = Number(i.base_minor || 0);
              const gstMinor = Number(i.gst_minor || 0);
              const grossMinor = Number(i.gross_minor || baseMinor + gstMinor);
              const tdsMinor = Number(i.expected_tds_minor ?? bal?.tds_minor ?? 0);
              const receivedMinor = Number(bal?.received_minor ?? 0);
              const outMinor = Number(bal?.outstanding_minor ?? grossMinor);
              const status                                   =
                outMinor <= 0 ? 'Paid' : receivedMinor > 0 ? 'Partially Paid' : i.due_on && i.due_on < todayIso ? 'Overdue' : 'Pending';
              return {
                client: cl?.legal_name || cl?.name || 'Client',
                invoice_no: i.external_no || i.phase || 'INV-2026',
                service: proj?.name || 'Agency Retainer Services',
                invoice_on: i.invoice_on || todayIso,
                due_on: i.due_on || todayIso,
                base_minor: baseMinor,
                gst_minor: gstMinor,
                gross_minor: grossMinor,
                tds_minor: tdsMinor,
                received_minor: receivedMinor,
                outstanding_minor: Math.max(0, outMinor),
                status,
                payment_ref: pay?.reference || undefined,
              };
            });

            enrichedContext.invoices_summary = enrichedInvoices.map((i) => ({
              client: i.client,
              invoice_no: i.invoice_no,
              base_inr: Math.round(i.base_minor / 100),
              gst_inr: Math.round(i.gst_minor / 100),
              tds_inr: Math.round(i.tds_minor / 100),
              gross_inr: Math.round(i.gross_minor / 100),
              outstanding_gross_inr: Math.round(i.outstanding_minor / 100),
              status: i.status,
              due_on: i.due_on,
            }));
            enrichedContext.pending_invoices = enrichedContext.invoices_summary.filter((i     ) => i.outstanding_gross_inr > 0);
            enrichedContext.agency_bank_details = {
              agency_name: `${agencyName} Digital Solutions Pvt Ltd`,
              gstin: '29AABCO1234F1Z5',
              bank_name: 'HDFC Bank (MG Road, Bengaluru)',
              account_number: '123456789101',
              ifsc: 'HDFC0000123',
            };
          }

          enrichedWork = liveWork.map((w     ) => {
            const proj      = projMap.get(w.project_id);
            const cl = liveClients.find((c     ) => c.id === proj?.client_id);
            const stage = String(w.details?.stage || w.details?.workflow_stage || w.state || 'open');
            return {
              client: cl?.name || 'Client',
              title: w.title,
              kind: w.kind,
              stage,
              due_on: w.due_on,
              assigned_to: w.assignee || undefined,
              score: w.details?.ai_quality?.overall_score ?? w.details?.qc_score,
              ...(w.details?.next_team ? { next_team: w.details.next_team } : {}),
            };
          });
          enrichedContext.deliverables_all = enrichedWork.slice(0, 60);
          enrichedContext.ai_qc_decisions = liveWork
            .filter((w     ) => w.details?.ai_quality)
            .slice(0, 10)
            .map((w     ) => {
              const proj      = projMap.get(w.project_id);
              const cl = liveClients.find((c     ) => c.id === proj?.client_id);
              return {
                client: cl?.name || 'Client',
                title: w.title,
                overall_score: w.details.ai_quality.overall_score,
                auto_approved_internal: w.details.ai_quality.auto_approved_internal,
                decision_rationale: w.details.ai_quality.decision_rationale,
                client_quality_summary: w.details.ai_quality.client_quality_summary,
                rule_checks: w.details.ai_quality.rule_checks,
              };
            });
          if (effectiveRole !== 'client') {
            const deptMap = new Map                                                                                  ();
            for (const w of liveWork) {
              const proj      = projMap.get(w.project_id);
              const pname = String(proj?.name || 'Operations');
              const dept = /reddit/i.test(pname) ? 'Reddit Marketing' : /seo/i.test(pname) ? 'SEO & Content' : /geo|aeo/i.test(pname) ? 'GEO / AEO' : 'Agency Operations';
              const rec = deptMap.get(dept) || { department: dept, open: 0, completed: 0, overdue: 0 };
              if (w.state === 'approved' || w.details?.workflow_stage === 'Verified Completion') rec.completed++;
              else {
                rec.open++;
                if (w.due_on && w.due_on < todayIso) rec.overdue++;
              }
              deptMap.set(dept, rec);
            }
            enrichedContext.department_workload = Array.from(deptMap.values());
          }
          enrichedContext.pending_dependencies = enrichedWork.filter((w) => w.kind === 'dependency' && w.stage !== 'approved' && w.stage !== 'completed');
          enrichedContext.blocked_by_content = enrichedWork.filter((w) => w.kind === 'task' && /content|revision_required|in_progress/i.test(w.stage) && w.stage !== 'released_to_client');
          enrichedContext.pending_client_approvals = enrichedWork.filter((w) => w.kind === 'task' && w.stage === 'awaiting_client_approval');
          enrichedContext.pending_am_reviews = enrichedWork.filter((w) => w.kind === 'task' && ['awaiting_am_approval', 'awaiting_final_am_release'].includes(w.stage));
          enrichedContext.vardaan_pending_deliverables = enrichedWork.filter((w) => w.client === 'Vardaan FinTech' && w.kind === 'task' && w.stage !== 'released_to_client' && w.stage !== 'approved');
          enrichedContext.growth_opportunities =
            effectiveRole !== 'client'
              ? liveContracts
                .flatMap((c     ) => (Array.isArray(c.terms?.growth_opportunities) ? c.terms.growth_opportunities : []))
                .slice(0, 8)
              : [];
          enrichedContext.recent_changes_today = liveAudit.slice(0, 8).map((a     ) => ({
            action: a.action,
            entity: a.entity,
            at: a.created_at,
            summary: a.snapshot?.title || a.snapshot?.external_no || a.snapshot?.state || a.entity,
          }));
          try {
            const kbLookup = await supabase(
              `/rest/v1/op_work?agency_id=eq.${agencyId}&kind=eq.sow&select=details,created_at&order=created_at.desc&limit=60`,
              { method: 'GET' },
              user.token,
            );
            const sowRows = kbLookup.ok ? await kbLookup.json() : [];
            const kbRow = (Array.isArray(sowRows) ? sowRows : []).find((w     ) => w.details?.kb_kind === 'central_business_kb' && w.details?.kb);
            const catRow = (Array.isArray(sowRows) ? sowRows : []).find((w     ) => w.details?.catalog_kind === 'growth_service_catalogue');
            const cat = mergeServiceCatalogue(Array.isArray(catRow?.details?.entries) ? catRow.details.entries : [], true);
            const zNames = cat.filter((s) => s.parentBrand === 'Zedofy' && s.active).map((s) => s.offeringName);
            const kbObj = kbRow?.details?.kb
              ? (kbRow.details.kb                                )
              : createInitialBusinessKnowledgeBase(String(agencyId), 'Agency', zNames);
            (enrichedContext       ).__kbDigest = buildKnowledgePromptDigest(kbObj, 3500);
          } catch {
            // Non-blocking: Ask Sutram falls back cleanly to initial Central Business Knowledge Base
          }
        } catch (ctxErr) {
          console.error('[ask/sutram context error]', ctxErr instanceof Error ? ctxErr.message : ctxErr);
        }
        }

        const businessKbDigest = String((enrichedContext       ).__kbDigest || '');
        if ('__kbDigest' in enrichedContext) delete (enrichedContext       ).__kbDigest;

        const result = await runAskSutram({
          agencyId: String(agencyId),
          userId: user.id,
          userName: resolvedUserName,
          timeZone: String(timeZone || 'Asia/Kolkata'),
          role: effectiveRole,
          clientId: UUID.test(String(clientId || '')) ? String(clientId) : undefined,
          question: qStr,
          context: enrichedContext,
          history: Array.isArray(history) ? history : [],
          document: docInput,
          businessKnowledgeBaseDigest: businessKbDigest,
          env,
          onTelemetry: recordAiTelemetry,
        });

        const pdfAttachment = (canViewFinance && result.intelligenceMode !== 'general')
          ? buildAskSutramPdfAttachment({
            agencyId: String(agencyId),
            agencyName,
            question: qStr,
            answer: result.answer,
            highlights: result.highlights,
            userEmail: user.email,
            audience: effectiveRole === 'client' ? 'client' : 'internal',
            primaryClientName: liveClients[0]?.name,
            invoices: enrichedInvoices,
            contracts: (enrichedContext.stored_contracts         ) || [],
            workItems: enrichedWork,
          })
          : undefined;

        const fullResult = { ...result, ...(pdfAttachment ? { pdfAttachment } : {}) };

        if (stream === true) {
          const enc = new TextEncoder();
          const answerText = String(fullResult.answer || '');
          const chunks = answerText.match(/.{1,36}(?:\s|$)|.{1,36}/g) || [answerText];
          let cancelled = false;
          const sseStream = new ReadableStream({
            async start(controller) {
              try {
                controller.enqueue(
                  enc.encode(
                    `event: meta\ndata: ${JSON.stringify({
                      intelligenceMode: fullResult.intelligenceMode || 'business',
                      sourceNote: fullResult.sourceNote,
                      modelUsed: fullResult.modelUsed,
                    })}\n\n`,
                  ),
                );
                for (const part of chunks) {
                  if (cancelled) break;
                  controller.enqueue(enc.encode(`event: delta\ndata: ${JSON.stringify({ delta: part })}\n\n`));
                  await new Promise((r) => setTimeout(r, 12));
                }
                if (!cancelled) {
                  controller.enqueue(enc.encode(`event: done\ndata: ${JSON.stringify({ ok: true, result: fullResult })}\n\n`));
                }
              } finally {
                try { controller.close(); } catch {}
              }
            },
            cancel() {
              cancelled = true;
            },
          });
          return new Response(sseStream, {
            status: 200,
            headers: {
              'Content-Type': 'text/event-stream; charset=utf-8',
              'Cache-Control': 'no-cache, no-transform',
              Connection: 'keep-alive',
            },
          });
        }

        return response(200, { ok: true, result: fullResult });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Ask Sutram failed.');
      }
    }

    if (pathname === '/api/ai/quality-check' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 32768);
        if (body instanceof Response) return body;
        const { agencyId, workId, projectId, title = 'Deliverable', deliverableType = 'Reddit Thread', clientName = 'Client', content = '', briefContext = '' } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');

        const settings = await readAgencyAiSettings(String(agencyId));
        const qc = await runRuleBasedQualityCheck({
          agencyId: String(agencyId),
          userId: user.id,
          title: String(title),
          deliverableType: String(deliverableType),
          clientName: String(clientName),
          content: String(content),
          briefContext: String(briefContext),
          threshold: Number(settings.ai_auto_advance_threshold || 85),
          env,
          onTelemetry: recordAiTelemetry,
        });

        if (UUID.test(String(workId || ''))) {
          const curRes = await supabase(`/rest/v1/op_work?id=eq.${workId}&agency_id=eq.${agencyId}&select=id,state,details`, { method: 'GET' }, user.token);
          const curRows = curRes.ok ? await curRes.json() : [];
          const cur = Array.isArray(curRows) ? curRows[0] : null;
          if (cur) {
            const nextStage = qc.auto_approved_internal ? 'Awaiting Client Approval' : 'Revision Required';
            const nextDbState = qc.auto_approved_internal ? 'complete' : 'rework';
            const nextDetails = {
              ...(cur.details || {}),
              workflow_stage: nextStage,
              ai_approved_internal: qc.auto_approved_internal,
              qc_auto_advanced: qc.auto_approved_internal,
              qc_score: qc.overall_score,
              ai_quality: qc,
            };
            await supabase(`/rest/v1/op_work?id=eq.${workId}&agency_id=eq.${agencyId}`, {
              method: 'PATCH',
              headers: { Prefer: 'return=minimal' },
              body: JSON.stringify({ state: nextDbState, details: nextDetails }),
            }, user.token);
          }
        }
        invalidateWorkspaceBundleCache(String(agencyId));
        return response(200, { ok: true, qc });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Quality check failed.');
      }
    }

    if (pathname === '/api/growth/generate-cross-sell-pitch' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 16384);
        if (body instanceof Response) return body;
        const { agencyId, clientId } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(clientId || ''))) {
          return getError(400, 'Valid agencyId and clientId are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const [cRows, projRes, workRes] = await Promise.all([
          rows(`clients?id=eq.${clientId}&agency_id=eq.${agencyId}&select=id,name,industry`),
          supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&status=eq.active&select=id,name`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_work?agency_id=eq.${agencyId}&kind=eq.task&state=eq.approved&select=project_id&limit=300`, { method: 'GET' }, user.token),
        ]);
        if (!cRows.length) return getError(404, 'Client not found.');
        const projs = projRes.ok ? await projRes.json() : [];
        const pids = new Set((Array.isArray(projs) ? projs : []).map((p     ) => p.id));
        const verifiedUnits = (workRes.ok ? await workRes.json() : []).filter((w     ) => pids.has(w.project_id)).length;
        const pitch = await generateCrossSellPitch({
          agencyId: String(agencyId),
          clientId: String(clientId),
          clientName: cRows[0].name,
          industry: cRows[0].industry || 'Digital Growth',
          userId: user.id,
          activeServices: (Array.isArray(projs) ? projs : []).map((p     ) => String(p.name || '')),
          verifiedUnits,
          env,
          onTelemetry: recordAiTelemetry,
        });
        return response(200, { ok: true, pitch });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Cross-sell pitch generation failed.');
      }
    }

    if (pathname === '/api/onboarding/auto-onboard' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 64000);
        if (body instanceof Response) return body;
        const { agencyId, clientName = 'New Client', websiteUrl = '', sowText = '' } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const empRaw = await rows(`employee_directory?agency_id=eq.${agencyId}&select=user_id,name,designation,department`).catch(() => []);
        const empRows = empRaw.map((e     ) => ({ ...e, full_name: e.name, role: e.designation || e.department }));
        const out = await autoOnboardWebsiteAndSow({
          agencyId: String(agencyId),
          userId: user.id,
          clientName: String(clientName || 'New Client'),
          websiteUrl: String(websiteUrl || ''),
          sowText: String(sowText || ''),
          employees: Array.isArray(empRows) ? empRows : [],
          env,
          onTelemetry: recordAiTelemetry,
        });
        invalidateWorkspaceBundleCache(String(agencyId));
        return response(200, { ok: true, ...out });
      } catch (e) {
        return getError(400, e instanceof Error ? e.message : 'Auto-onboarding failed.');
      }
    }

    if (pathname === '/api/client/copilot' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 16384);
        if (body instanceof Response) return body;
        const { agencyId, clientId, question, isCommercial = false, context = {}, history = [] } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(clientId || ''))) {
          return getError(400, 'Valid agencyId and clientId are required.');
        }
        const canAccess = await approved(user, String(agencyId)) || await isPlatformOwner(user.id);
        if (!canAccess) {
          // Also check direct client portal membership
          const cu = await rows(`client_memberships?agency_id=eq.${agencyId}&client_id=eq.${clientId}&user_id=eq.${user.id}&status=eq.active&select=id`);
          if (!cu.length) return getError(403, 'Client workspace access denied.');
        }
        const allClientRows = await rows(`clients?agency_id=eq.${agencyId}&status=eq.Active&select=id,name`);
        const ownClientRow = allClientRows.find((c     ) => c.id === clientId);
        if (!ownClientRow) return getError(404, 'Client not found.');
        const clientName = ownClientRow.name;
        const knownOtherClients = allClientRows.filter((c     ) => c.id !== clientId).map((c     ) => String(c.name || ''));
        const qStr = String(question || '');
        let contractSummary                                                                                        = null;
        if (/\b(contract|agreement|sow|onboard|scope|terms)\b/i.test(qStr)) {
          try {
            const [pRes, cRes] = await Promise.all([
              supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&select=id`, { method: 'GET' }, user.token),
              supabase(`/rest/v1/op_contracts?agency_id=eq.${agencyId}&select=project_id,effective_on,terms&limit=10`, { method: 'GET' }, user.token),
            ]);
            const pids = new Set((pRes.ok ? await pRes.json() : []).map((p     ) => p.id));
            const con = (cRes.ok ? await cRes.json() : []).find((c     ) => pids.has(c.project_id));
            if (con) {
              contractSummary = {
                title: con.terms?.title || 'Signed Client Retainer Agreement',
                signedOn: con.effective_on,
                summary: con.terms?.summary || '',
                contractText: con.terms?.contract_text || con.terms?.summary || '',
              };
            }
          } catch {
            // Optional contract lookup
          }
        }
        const result = await runClientCopilot({
          agencyId: String(agencyId),
          clientId: String(clientId),
          userId: user.id,
          question: qStr,
          isCommercial: Boolean(isCommercial),
          history: Array.isArray(history) ? history : [],
          context: {
            clientName,
            today: String(context.today || new Date().toISOString().slice(0, 10)),
            services: Array.isArray(context.services) ? context.services.map(String) : [],
            committedUnits: Number(context.committedUnits || 0),
            verifiedUnits: Number(context.verifiedUnits || 0),
            dueToDate: Number(context.dueToDate || 0),
            verifiedToDate: Number(context.verifiedToDate || 0),
            healthLabel: String(context.healthLabel || 'On Track'),
            healthScore: context.healthScore ?? null,
            pendingApprovals: Array.isArray(context.pendingApprovals) ? context.pendingApprovals : [],
            pendingActions: Array.isArray(context.pendingActions) ? context.pendingActions : [],
            recentReports: Array.isArray(context.recentReports) ? context.recentReports : [],
            contractSummary,
            knownOtherClients,
            commercial: isCommercial && context.commercial ? context.commercial : null,
          },
          env,
          onTelemetry: recordAiTelemetry,
        });

        let clientPdf                                                                    ;
        if (/\b(pdf|export|download|statement|report|invoice|bill|receipt)\b|रिपोर्ट|इनवॉइस|बिल/i.test(qStr)) {
          try {
            const [projsRes, invRes, balRes] = await Promise.all([
              supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&select=id,name`, { method: 'GET' }, user.token),
              isCommercial ? supabase(`/rest/v1/op_invoices?agency_id=eq.${agencyId}&state=neq.draft&select=id,project_id,external_no,phase,base_minor,gst_minor,expected_tds_minor,gross_minor,invoice_on,due_on&limit=30`, { method: 'GET' }, user.token) : Promise.resolve(null),
              isCommercial ? supabase(`/rest/v1/op_invoice_balances?agency_id=eq.${agencyId}&select=invoice_id,received_minor,tds_minor,outstanding_minor&limit=30`, { method: 'GET' }, user.token) : Promise.resolve(null),
            ]);
            const projs = projsRes.ok ? await projsRes.json() : [];
            const projMap = new Map((Array.isArray(projs) ? projs : []).map((p     ) => [p.id, p]));
            const invs = invRes && invRes.ok ? (await invRes.json()).filter((i     ) => projMap.has(i.project_id)) : [];
            const bals = balRes && balRes.ok ? await balRes.json() : [];
            const bMap = new Map((Array.isArray(bals) ? bals : []).map((b     ) => [b.invoice_id, b]));
            const todayIso = new Date().toISOString().slice(0, 10);
            const clientInvoices                           = invs.map((i     ) => {
              const bal      = bMap.get(i.id);
              const baseMinor = Number(i.base_minor || 0);
              const gstMinor = Number(i.gst_minor || 0);
              const grossMinor = Number(i.gross_minor || baseMinor + gstMinor);
              const outMinor = Number(bal?.outstanding_minor ?? grossMinor);
              const recMinor = Number(bal?.received_minor ?? 0);
              return {
                client: clientName,
                invoice_no: i.external_no || i.phase || 'INV-2026',
                service: (projMap.get(i.project_id)       )?.name || 'Agency Services',
                invoice_on: i.invoice_on || todayIso,
                due_on: i.due_on || todayIso,
                base_minor: baseMinor,
                gst_minor: gstMinor,
                gross_minor: grossMinor,
                tds_minor: Number(i.expected_tds_minor ?? bal?.tds_minor ?? 0),
                received_minor: recMinor,
                outstanding_minor: Math.max(0, outMinor),
                status: outMinor <= 0 ? 'Paid' : recMinor > 0 ? 'Partially Paid' : i.due_on < todayIso ? 'Overdue' : 'Pending',
              };
            });
            clientPdf = buildAskSutramPdfAttachment({
              agencyId: String(agencyId),
              question: qStr,
              answer: result.answer,
              highlights: result.highlights,
              userEmail: user.email,
              audience: 'client',
              primaryClientName: clientName,
              invoices: clientInvoices,
            });
          } catch {
            // Best-effort PDF generation
          }
        }
        return response(200, { ok: true, result: { ...result, ...(clientPdf ? { pdfAttachment: clientPdf } : {}) } });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Client copilot failed.');
      }
    }

    if (pathname === '/api/onboarding/parse-sow' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 64000);
        if (body instanceof Response) return body;
        const { agencyId, clientName = 'New Client', sowText, engagementStartDate, billingCycle } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const out = await parseSowForOnboarding({
          agencyId: String(agencyId),
          userId: user.id,
          clientName: String(clientName || 'New Client'),
          sowText: String(sowText || ''),
          engagementStartDate: engagementStartDate ? String(engagementStartDate) : undefined,
          billingCycle: billingCycle ? String(billingCycle) : undefined,
          env,
          onTelemetry: recordAiTelemetry,
        });
        invalidateWorkspaceBundleCache(String(agencyId));
        return response(200, { ok: true, ...out });
      } catch (e) {
        return getError(400, e instanceof Error ? e.message : 'SOW parsing failed.');
      }
    }

    if (pathname === '/api/meetings/extract-actions' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 48000);
        if (body instanceof Response) return body;
        const { agencyId, clientId, transcriptText } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(clientId || ''))) {
          return getError(400, 'Valid agencyId and clientId are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const [clientRows, projRes, empRows] = await Promise.all([
          rows(`clients?id=eq.${clientId}&agency_id=eq.${agencyId}&select=id,name`),
          supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&status=eq.active&select=id,name`, { method: 'GET' }, user.token),
          rows(`employee_directory?agency_id=eq.${agencyId}&select=user_id,name,designation,department`).then((list) => list.map((e     ) => ({ ...e, full_name: e.name, role: e.designation || e.department }))).catch(() => []),
        ]);
        if (!clientRows.length) return getError(404, 'Client not found.');
        const projects = projRes.ok ? await projRes.json() : [];
        const teamMembers = (Array.isArray(empRows) ? empRows : [])
          .filter((e     ) => e.user_id)
          .map((e     ) => ({ id: String(e.user_id), name: String(e.full_name || 'Member'), role: String(e.role || 'member') }));
        const out = await extractMeetingActions({
          agencyId: String(agencyId),
          clientId: String(clientId),
          clientName: clientRows[0].name,
          userId: user.id,
          transcriptText: String(transcriptText || ''),
          activeServices: (Array.isArray(projects) ? projects : []).map((p     ) => String(p.name || '')),
          teamMembers,
          env,
          onTelemetry: recordAiTelemetry,
        });
        invalidateWorkspaceBundleCache(String(agencyId));
        return response(200, { ok: true, ...out });
      } catch (e) {
        return getError(400, e instanceof Error ? e.message : 'Meeting action extraction failed.');
      }
    }

    if (pathname === '/api/meetings/confirm-actions' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 32000);
        if (body instanceof Response) return body;
        const { agencyId, clientId, items = [] } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(clientId || ''))) {
          return getError(400, 'Valid agencyId and clientId are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        if (!Array.isArray(items) || !items.length) return getError(400, 'Select at least one action item.');
        const projRes = await supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&status=eq.active&select=id,name&limit=1`, { method: 'GET' }, user.token);
        const projects = projRes.ok ? await projRes.json() : [];
        if (!Array.isArray(projects) || !projects.length) {
          return getError(400, 'No active project found for this client to attach tasks.');
        }
        const projectId = projects[0].id;
        const todayMs = Date.now();
        const created        = [];
        for (const it of items.slice(0, 15)) {
          const dueDays = Math.max(1, Math.min(60, Number(it.due_in_days || 3)));
          const dueOn = new Date(todayMs + dueDays * 86400000).toISOString().slice(0, 10);
          const rowPayload = {
            agency_id: agencyId,
            project_id: projectId,
            kind: 'task',
            title: String(it.title || 'Meeting Action Item').slice(0, 140),
            due_on: dueOn,
            assignee: it.recommended_assignee_id && UUID.test(String(it.recommended_assignee_id)) ? it.recommended_assignee_id : null,
            state: 'open',
            created_by: user.id,
            details: {
              source: 'meeting_auto_action',
              description: String(it.description || ''),
              is_client_dependency: Boolean(it.is_client_dependency),
              is_out_of_scope_flag: Boolean(it.is_out_of_scope_flag),
              workflow_stage: 'Assigned — Not Started',
            },
          };
          const ins = await supabase('/rest/v1/op_work', {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify(rowPayload),
          }, user.token);
          if (ins.ok) {
            const insRows = await ins.json().catch(() => []);
            if (Array.isArray(insRows) && insRows[0]) created.push(insRows[0]);
          }
        }
        invalidateWorkspaceBundleCache(String(agencyId));
        return response(200, { ok: true, createdCount: created.length, created });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Could not create meeting tasks.');
      }
    }

    if (pathname === '/api/finance/collections-and-forecast' && req.method === 'GET') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const agencyId = String(url.searchParams.get('agencyId') || '');
        if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, agencyId) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const [clientList, projRes, invRes, balRes, schRes] = await Promise.all([
          rows(`clients?agency_id=eq.${agencyId}&select=id,name`),
          supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&select=id,client_id,name`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_invoices?agency_id=eq.${agencyId}&select=id,project_id,external_no,phase,currency,state,gross_minor,due_on&limit=200`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_invoice_balances?agency_id=eq.${agencyId}&select=invoice_id,received_minor,tds_minor,outstanding_minor&limit=200`, { method: 'GET' }, user.token),
          supabase(`/rest/v1/op_billing_schedule?agency_id=eq.${agencyId}&select=id,project_id,phase,currency,gross_minor,bill_on,billed&limit=200`, { method: 'GET' }, user.token),
        ]);
        const projects = projRes.ok ? await projRes.json() : [];
        const invRows = invRes.ok ? await invRes.json() : [];
        const balRows = balRes.ok ? await balRes.json() : [];
        const schRows = schRes.ok ? await schRes.json() : [];
        const cMap = new Map((Array.isArray(clientList) ? clientList : []).map((c     ) => [c.id, c.name]));
        const pClient = new Map((Array.isArray(projects) ? projects : []).map((p     ) => [p.id, cMap.get(p.client_id) || 'Client']));
        const bMap = new Map((Array.isArray(balRows) ? balRows : []).map((b     ) => [b.invoice_id, b]));
        const invoices = (Array.isArray(invRows) ? invRows : []).map((i     ) => {
          const b      = bMap.get(i.id);
          return {
            id: i.id,
            project_id: i.project_id,
            clientName: pClient.get(i.project_id) || 'Client',
            invoiceNo: i.external_no || i.phase || 'Invoice',
            currency: i.currency || 'INR',
            state: i.state || 'issued',
            grossMinor: Number(i.gross_minor || 0),
            receivedMinor: Number(b?.received_minor || 0),
            tdsMinor: Number(b?.tds_minor || 0),
            outstandingMinor: Number(b?.outstanding_minor ?? i.gross_minor ?? 0),
            dueOn: String(i.due_on || ''),
          };
        });
        const schedules = (Array.isArray(schRows) ? schRows : []).map((s     ) => ({
          id: s.id,
          project_id: s.project_id,
          clientName: pClient.get(s.project_id) || 'Client',
          label: s.phase || 'Scheduled Retainer',
          currency: s.currency || 'INR',
          amountMinor: Number(s.gross_minor || 0),
          billOn: String(s.bill_on || ''),
          billed: Boolean(s.billed),
        }));
        const forecast = computeCollectionsAndForecast({ invoices, schedules });
        return response(200, { ok: true, forecast });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Collections forecast failed.');
      }
    }

    if (pathname === '/api/finance/generate-collection-nudge' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 8192);
        if (body instanceof Response) return body;
        const { agencyId, clientName, invoiceNo, currency = 'INR', outstandingFormatted, dueOn, daysOverdue = 0 } = body                       ;
        if (!UUID.test(String(agencyId || ''))) return getError(400, 'Choose a valid agency.');
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) return getError(403, 'Access denied.');
        const nudge = await generateCollectionNudge({
          agencyId: String(agencyId),
          userId: user.id,
          clientName: String(clientName || 'Client'),
          invoiceNo: String(invoiceNo || 'Invoice'),
          currency: String(currency || 'INR'),
          outstandingFormatted: String(outstandingFormatted || '₹0'),
          dueOn: String(dueOn || ''),
          daysOverdue: Number(daysOverdue || 0),
          env,
          onTelemetry: recordAiTelemetry,
        });
        return response(200, { ok: true, nudge });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Collection reminder generation failed.');
      }
    }

    if (pathname === '/api/finance/raise-invoice' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 16384);
        if (body instanceof Response) return body;
        const { agencyId, invoiceId, externalNo, gstBps = 1800, tdsBps = 1000, invoiceOn, dueOn } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(invoiceId || ''))) {
          return getError(400, 'Valid agencyId and invoiceId are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) {
          return getError(403, 'Finance access denied.');
        }
        const invRes = await supabase(`/rest/v1/op_invoices?id=eq.${invoiceId}&agency_id=eq.${agencyId}&select=*`, { method: 'GET' }, user.token);
        const invRows = invRes.ok ? await invRes.json() : [];
        const inv = Array.isArray(invRows) ? invRows[0] : null;
        if (!inv) return getError(404, 'Invoice record not found.');

        const baseMinor = Number(inv.base_minor || 0);
        const safeGstBps = Math.max(0, Math.min(2800, Number(gstBps ?? 1800)));
        const safeTdsBps = Math.max(0, Math.min(2000, Number(tdsBps ?? 1000)));
        const gstMinor = Math.round((baseMinor * safeGstBps) / 10000);
        const tdsMinor = Math.round((baseMinor * safeTdsBps) / 10000);
        const cleanNo = String(externalNo || inv.external_no || `INV-${String(inv.id).slice(0, 6).toUpperCase()}`).trim().slice(0, 100);
        const todayIso = new Date().toISOString().slice(0, 10);

        let fileId = inv.file_id;
        if (!fileId) {
          const fRes = await supabase(`/rest/v1/op_files`, {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({
              agency_id: agencyId,
              project_id: inv.project_id,
              category: 'invoice',
              object_key: `invoices/${cleanNo.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}.pdf`,
              uploader: user.id,
            }),
          }, user.token);
          const createdFiles = fRes.ok ? await fRes.json() : [];
          fileId = Array.isArray(createdFiles) ? createdFiles[0]?.id : null;
        }
        if (!fileId) return getError(409, 'Could not generate invoice PDF file reference.');

        const updRes = await supabase(`/rest/v1/op_invoices?id=eq.${invoiceId}&agency_id=eq.${agencyId}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            state: 'historical',
            external_no: cleanNo,
            file_id: fileId,
            gst_minor: gstMinor,
            expected_tds_minor: tdsMinor,
            invoice_on: invoiceOn || inv.invoice_on || todayIso,
            due_on: dueOn || inv.due_on || new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
          }),
        }, user.token);
        if (!updRes.ok) {
          const err = await updRes.json().catch(() => ({}));
          return getError(409, err.message || 'Could not raise invoice.');
        }
        const updated = await updRes.json();
        // Also persist real Tax Invoice PDF bytes linked to this invoice so Finance & Client Document Centre serve the same genuine PDF
        try {
          const projRows = await rows(`op_projects?id=eq.${inv.project_id}&agency_id=eq.${agencyId}&select=name,client_id`);
          const proj = Array.isArray(projRows) ? projRows[0] : null;
          const clientRows = proj?.client_id ? await rows(`clients?id=eq.${proj.client_id}&agency_id=eq.${agencyId}&select=name`) : [];
          const agRows = await rows(`agencies?id=eq.${agencyId}&select=name`);
          const org = getOrganizationBillingProfile(String(agencyId), agRows?.[0]?.name || 'Sutram Partner Agency');
          const clientName = String(clientRows?.[0]?.name || 'Client');
          const issueDate = String(invoiceOn || inv.invoice_on || todayIso);
          const dueDate = String(dueOn || inv.due_on || new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10));
          const pdfBytes = buildProfessionalInvoicePdf({
            org,
            client: { legalName: clientName, brandName: clientName },
            invoice: {
              number: cleanNo,
              issueDate,
              dueDate,
              period: String(inv.phase && inv.phase !== 'pre' ? inv.phase : issueDate.slice(0, 7)),
              currency: String(inv.currency || 'INR'),
              supplyType: 'Intra-State (CGST + SGST)',
              tdsMinor,
              paymentStatus: 'Issued',
            },
            lines: [{
              description: `${proj?.name || 'Agency Retainer Services'} (${cleanNo})`,
              hsnSac: '998314',
              qty: 1,
              rateMinor: baseMinor,
              taxRateBps: safeGstBps,
            }],
          });
          await supabase(`/rest/v1/op_work`, {
            method: 'POST',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({
              agency_id: agencyId,
              project_id: inv.project_id,
              kind: 'report',
              state: 'published',
              title: `${cleanNo} — Tax Invoice`,
              file_id: fileId,
              details: {
                report_kind: 'invoice_pdf',
                invoice_pdf_for: invoiceId,
                file_id: fileId,
                filename: `${cleanNo}.pdf`,
                mimeType: 'application/pdf',
                pdfBase64: Buffer.from(pdfBytes).toString('base64'),
              },
            }),
          }, user.token);
        } catch {
          // Non-blocking: invoice row and file reference already updated cleanly
        }
        await supabase(`/rest/v1/op_audit`, {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            agency_id: agencyId,
            project_id: inv.project_id,
            actor: user.id,
            entity: 'op_invoices',
            record_id: invoiceId,
            action: 'raise_invoice',
            previous: { state: inv.state },
            snapshot: { state: 'historical', external_no: cleanNo, base_minor: baseMinor, gst_minor: gstMinor },
          }),
        }, user.token).catch(() => { });
        invalidateWorkspaceBundleCache(String(agencyId));
        return response(200, { ok: true, invoice: Array.isArray(updated) ? updated[0] : updated });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Raise invoice failed.');
      }
    }

    if (pathname === '/api/finance/record-payment' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 16384);
        if (body instanceof Response) return body;
        const { agencyId, invoiceId, reference, paidOn, cashInr = 0, tdsInr = 0 } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(invoiceId || ''))) {
          return getError(400, 'Valid agencyId and invoiceId are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) {
          return getError(403, 'Finance access denied.');
        }
        const invRes = await supabase(`/rest/v1/op_invoices?id=eq.${invoiceId}&agency_id=eq.${agencyId}&select=*`, { method: 'GET' }, user.token);
        const invRows = invRes.ok ? await invRes.json() : [];
        const inv = Array.isArray(invRows) ? invRows[0] : null;
        if (!inv) return getError(404, 'Invoice not found.');

        const cashMinor = Math.max(0, Math.round(Number(cashInr || 0) * 100));
        const tdsMinor = Math.max(0, Math.round(Number(tdsInr || 0) * 100));
        if (cashMinor + tdsMinor <= 0) return getError(400, 'Payment amount must be greater than zero.');
        const ref = String(reference || `UTR-${Date.now()}`).trim().slice(0, 120);
        const todayIso = new Date().toISOString().slice(0, 10);

        let fileId = inv.file_id;
        if (!fileId) {
          const fRes = await supabase(`/rest/v1/op_files`, {
            method: 'POST',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({
              agency_id: agencyId,
              project_id: inv.project_id,
              category: 'receipt',
              object_key: `receipts/${ref.toLowerCase().replace(/[^a-z0-9-]+/g, '-')}.pdf`,
              uploader: user.id,
            }),
          }, user.token);
          const cf = fRes.ok ? await fRes.json() : [];
          fileId = Array.isArray(cf) ? cf[0]?.id : null;
        }
        if (!fileId) return getError(409, 'Could not attach payment receipt metadata.');

        const payRes = await supabase(`/rest/v1/op_payments`, {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            agency_id: agencyId,
            project_id: inv.project_id,
            invoice_id: invoiceId,
            reference: ref,
            paid_on: paidOn || todayIso,
            cash_minor: cashMinor,
            tds_minor: tdsMinor,
            file_id: fileId,
            submitted_by: user.id,
            verified_by: user.id,
            verified_at: new Date().toISOString(),
          }),
        }, user.token);
        if (!payRes.ok) {
          const err = await payRes.json().catch(() => ({}));
          return getError(409, err.message || 'Could not record payment.');
        }
        const created = await payRes.json();
        await supabase(`/rest/v1/op_audit`, {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify({
            agency_id: agencyId,
            project_id: inv.project_id,
            actor: user.id,
            entity: 'op_payments',
            record_id: invoiceId,
            action: 'record_payment',
            snapshot: { reference: ref, cash_minor: cashMinor, tds_minor: tdsMinor },
          }),
        }, user.token).catch(() => { });
        invalidateWorkspaceBundleCache(String(agencyId));
        return response(200, { ok: true, payment: Array.isArray(created) ? created[0] : created });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Record payment failed.');
      }
    }

    if (pathname === '/api/growth/convert-to-task' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 16384);
        if (body instanceof Response) return body;
        const { agencyId, clientId, title, service = 'SEO / GEO Growth', dueInDays = 7 } = body                       ;
        if (!UUID.test(String(agencyId || '')) || !UUID.test(String(clientId || '')) || !title) {
          return getError(400, 'Valid agencyId, clientId, and title are required.');
        }
        if (!await approved(user, String(agencyId)) && !await isPlatformOwner(user.id)) {
          return getError(403, 'Access denied.');
        }
        const projRes = await supabase(`/rest/v1/op_projects?agency_id=eq.${agencyId}&client_id=eq.${clientId}&status=eq.active&select=id&limit=1`, { method: 'GET' }, user.token);
        const projs = projRes.ok ? await projRes.json() : [];
        const projectId = Array.isArray(projs) ? projs[0]?.id : null;
        if (!projectId) return getError(404, 'Active project not found for client.');
        const todayIso = new Date().toISOString().slice(0, 10);
        const dueOn = new Date(Date.now() + Math.max(1, Number(dueInDays || 7)) * 86400000).toISOString().slice(0, 10);
        const ins = await supabase(`/rest/v1/op_work`, {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            agency_id: agencyId,
            project_id: projectId,
            kind: 'task',
            title: String(title).slice(0, 280),
            period_start: `${todayIso.slice(0, 7)}-01`,
            due_on: dueOn,
            state: 'open',
            created_by: user.id,
            details: {
              service: String(service),
              deliverable_type: 'Growth Expansion Action',
              workflow_stage: 'Assigned — Not Started',
              stage: 'assigned',
              source: 'growth_intelligence',
            },
          }),
        }, user.token);
        if (!ins.ok) return getError(409, 'Could not create growth task.');
        const created = await ins.json();
        invalidateWorkspaceBundleCache(String(agencyId));
        return response(200, { ok: true, task: Array.isArray(created) ? created[0] : created });
      } catch (e) {
        return getError(500, e instanceof Error ? e.message : 'Growth task creation failed.');
      }
    }

    if (pathname === '/api/accounts/workflow' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 120000);
        if (body instanceof Response) return body;
        const { a, p, workId, action, payload = {}, effectiveRole = 'agency_admin', actorName } = body                       ;
        if (!UUID.test(String(a || '')) || !UUID.test(String(p || '')) || !UUID.test(String(workId || '')) || typeof action !== 'string') {
          return getError(400, 'Invalid workflow request.');
        }
        if (!await approved(user, String(a)) && !await isPlatformOwner(user.id)) {
          return getError(403, 'Workspace unavailable.');
        }
        const curRes = await supabase(`/rest/v1/op_work?id=eq.${workId}&agency_id=eq.${a}&project_id=eq.${p}&select=id,title,state,due_on,details`, {
          method: 'GET',
        }, user.token);
        const curRows = curRes.ok ? await curRes.json() : [];
        const cur = Array.isArray(curRows) ? curRows[0] : null;
        if (!cur) return getError(404, 'Work item not found.');
        const details = (cur.details && typeof cur.details === 'object') ? cur.details : {};
        const currentStage = resolveStage({ state: cur.state, details });
        const computed = computeNextTransition({
          currentStage,
          currentState: String(cur.state || 'open'),
          action: action                  ,
          details,
          payload: (payload && typeof payload === 'object') ? payload : {},
          actorId: user.id,
          actorName: typeof actorName === 'string' && actorName.trim() ? actorName.trim() : user.email,
          effectiveRole: String(effectiveRole || 'agency_admin'),
        });
        let { nextStage, nextState, nextDetails } = computed;

        // Feature 02: Confidence-Based Auto-Advance QC (Backend Only)
        if (action === 'submit_content' || action === 'submit_evidence' || action === 'submit_strategy') {
          const aiSettings = await readAgencyAiSettings(String(a));
          const isEv = action === 'submit_evidence' || action === 'submit_strategy';
          const outcome = await evaluateQcGate({
            agencyId: String(a),
            clientId: String(p),
            userId: user.id,
            autoAdvanceEnabled: aiSettings.autoAdvanceEnabled,
            autoAdvanceThreshold: aiSettings.autoAdvanceThreshold,
            service: String(details.service || 'General'),
            title: String(isEv ? (nextDetails.evidence?.submission_title || cur.title) : (nextDetails.submitted_title || cur.title)),
            body: String(isEv ? (nextDetails.evidence?.work_description || nextDetails.evidence?.execution_notes || nextDetails.submitted_content || '') : (nextDetails.submitted_content || '')),
            brief: (details.brief && typeof details.brief === 'object') ? details.brief : { topic: cur.title, word_count: details.word_count },
            publicationUrl: isEv ? String(nextDetails.evidence?.publication_url || '') : '',
            isEvidence: isEv,
            env,
            onTelemetry: recordAiTelemetry,
          });
          nextDetails.qc_report = outcome;
          nextDetails.qc_score = outcome.score;
          nextDetails.qc_auto_advanced = outcome.auto_advance;
          if (outcome.auto_advance && action !== 'submit_strategy') {
            const fromStg = nextStage;
            nextStage = isEv ? 'awaiting_final_am_release' : 'awaiting_am_approval';
            nextState = 'complete';
            nextDetails.stage = nextStage;
            nextDetails.human_qc = {
              status: 'approved',
              reviewer: `Sutram AI QC (${outcome.model_used})`,
              reviewed_at: new Date().toISOString(),
              notes: `Auto-advanced by Sutram AI QC (Score: ${outcome.score}%, 0 critical flags)`,
            };
            const trail = Array.isArray(nextDetails.audit_trail) ? [...nextDetails.audit_trail] : [];
            trail.push({
              from_stage: fromStg,
              to_stage: nextStage,
              action: 'ai_auto_advance_qc',
              actor_id: user.id,
              actor_name: 'Sutram AI QC Gate',
              effective_role: 'ai_qc_gate',
              at: new Date().toISOString(),
              comment: `Auto-advanced by Sutram AI QC (Score: ${outcome.score}%, 0 critical flags)`,
            });
            nextDetails.audit_trail = trail.slice(-40);
          }
        }

        // If Execution creates/submits a Content Brief, activate linked Content task (without duplicating)
        if (action === 'submit_brief' && nextDetails.brief) {
          const linkedId = String(details.linked_content_task_id || '');
          if (UUID.test(linkedId)) {
            const lnkRes = await supabase(`/rest/v1/op_work?id=eq.${linkedId}&agency_id=eq.${a}&select=id,project_id,details`, { method: 'GET' }, user.token);
            const lnkRows = lnkRes.ok ? await lnkRes.json() : [];
            const lnk = Array.isArray(lnkRows) ? lnkRows[0] : null;
            if (lnk) {
              const lnkDetails = {
                ...(lnk.details || {}),
                brief: nextDetails.brief,
                brief_ready: true,
                content_required: true,
                stage: 'in_progress',
                word_count: nextDetails.brief.word_count || lnk.details?.word_count || 350,
              };
              await rpcAsUser(user, 'workflow_transition', {
                a, p: lnk.project_id, work_id: lnk.id, next_state: 'open', next_details: lnkDetails,
              }).catch(() => { });
            }
          }
        }

        const rpcRes = await rpcAsUser(user, 'workflow_transition', {
          a, p, work_id: workId, next_state: nextState, next_details: nextDetails,
        });
        if (!rpcRes.ok) {
          const err = await rpcRes.json().catch(() => ({}));
          return getError(rpcRes.status === 403 ? 403 : 409, err.message || 'Workflow transition could not be saved.');
        }

        // Persist allocation due_on update if provided by Operations
        if (action === 'allocate_task' && payload.due_on && /^\d{4}-\d{2}-\d{2}$/.test(String(payload.due_on))) {
          await supabase(`/rest/v1/op_work?id=eq.${workId}&agency_id=eq.${a}`, {
            method: 'PATCH',
            headers: { Prefer: 'return=minimal' },
            body: JSON.stringify({ due_on: String(payload.due_on) }),
          }, user.token).catch(() => { });
        }

        const updated = await rpcRes.json().catch(() => null);
        invalidateWorkspaceBundleCache(String(a));

        // Emit non-blocking Real-Time Critical Workflow Alert to authorized Microsoft Teams recipients
        const evMap                                                                                   = {
          allocate_task: { type: 'task_allocated', roles: ['execution', 'content', 'operations'] },
          submit_content: { type: nextDetails.qc_auto_advanced ? 'am_approval_required' : 'content_ready_for_qc', roles: nextDetails.qc_auto_advanced ? ['account_manager', 'agency_admin'] : ['execution', 'operations'] },
          submit_evidence: { type: nextDetails.qc_auto_advanced ? 'am_approval_required' : 'content_ready_for_qc', roles: nextDetails.qc_auto_advanced ? ['account_manager', 'agency_admin'] : ['operations', 'execution'] },
          approve_qc: { type: 'execution_qc_completed', roles: ['account_manager', 'operations'] },
          am_approve: { type: 'client_approval_required', roles: ['client', 'account_manager'] },
          client_approve: { type: 'client_feedback_received', roles: ['account_manager', 'execution', 'operations'] },
          reject_qc: { type: 'deliverable_rejected', roles: ['content', 'execution', 'operations'] },
          request_revision: { type: 'deliverable_rejected', roles: ['content', 'execution'] },
          client_request_changes: { type: 'deliverable_rejected', roles: ['account_manager', 'content', 'execution'] },
        };
        const evCfg = evMap[action];
        if (evCfg) {
          void emitCriticalTeamsEvent({
            agencyId: String(a),
            eventType: evCfg.type,
            clientName: String(details.client_name || 'Active Client'),
            projectName: String(details.service || 'Engagement'),
            itemTitle: String(cur.title || 'Deliverable'),
            dueOn: cur.due_on ? String(cur.due_on) : undefined,
            reason: `Stage transitioned to ${nextStage.replace(/_/g, ' ')}`,
            entityId: String(workId),
            actorId: user.id,
            token: user.token,
            targetRoles: evCfg.roles,
          });
        }

        return response(200, { result: updated, nextStage, nextState, autoAdvanced: Boolean(nextDetails.qc_auto_advanced), qcScore: nextDetails.qc_score });
      } catch (e) {
        return getError(400, e instanceof Error ? e.message : 'Workflow transition failed.');
      }
    }

    if (pathname === '/api/accounts/workspace' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        const body = await readBody(req, 26000);
        if (body instanceof Response) return body;
        const { a, p, cmd, d } = body;
        if (!enrolledMode || typeof a !== 'string' || typeof p !== 'string' || !UUID.test(p) || !await approved(user, a))
          return getError(403, 'Workspace unavailable.');
        if (cmd === 'pitch') {
          const view = await rpcAsUser(user, 'workspace_command', { a, p, cmd: 'view', d: {} });
          const scope = (await view.json()).result;
          const item = scope?.pipeline?.find((x     ) => x.id === (d       )?.id);
          if (!scope?.growth || !item) return getError(403, 'Opportunity unavailable.');
          const cross = !scope.purchased?.includes(item.target_service);
          const fallback = 'Could we review a limited ' + (cross ? 'new service' : 'scope expansion') + ' pilot together?';
          try {
            if (env.GEMINI_API_KEY) {
              const { getLlm } = await import('./aiProvider.js');
              const { client, provider } = await getLlm(env);
              if (client && provider === 'gemini') {
                const { data } = await client.json                  ('Write a short question proposing a pilot. No numbers, results, proper names or guarantees.',
                  [], cross ? 'Additional service' : 'Existing service expansion', { type: 'object', properties: { line: { type: 'string' } }, required: ['line'] }, { fast: true });
                if (typeof data.line === 'string' && /^[a-zA-Z ,'-]{8,160}\?$/.test(data.line))
                  return response(200, { result: { line: data.line, method: 'AI suggestion. Review before use.' } });
              }
            }
          } catch { /* Use local text without exposing provider errors. */ }
          return response(200, { result: { line: fallback, method: 'Template suggestion' } });
        }
        const res = await rpcAsUser(user, 'workspace_command', { a, p, cmd, d });
        if (cmd !== 'view') invalidateWorkspaceBundleCache(String(a));
        return res;
      } catch { return getError(503, 'Workspace unavailable.'); }
    }

    if (pathname === '/api/accounts/task-assignment' && req.method === 'POST') {
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        if (!enrolledMode && !taskAssignment(user.id)) return getError(403, 'Task assignment unavailable.');
        const body = await readBody(req, 2048);
        if (body instanceof Response) return body;
        const { a, p, task, member, previous } = body;
        if (![a, p, task, member, ...(previous === null ? [] : [previous])].every(v => typeof v === 'string' && UUID.test(v))
          || member === previous) return getError(400, 'Check the task and employee references.');
        if (env.SUTRAM_TASK_ASSIGNMENT !== 'enabled' || !await approved(user, String(a))) return getError(403, 'Assignment unavailable.');
        const assigned = await rpcAsUser(user, 'assign_reviewed_task', { a, p, task, member, previous });
        invalidateWorkspaceBundleCache(String(a));
        return assigned;
      } catch { return getError(503, 'Task assignment unavailable.'); }
    }

    if (pathname === '/api/accounts/pilot' && req.method === 'POST') {
      let phase = 'access';
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        if (!enrolledMode && !pilot(user.id)) return getError(403, 'Staging access required.');
        const preview = url.searchParams.get('preview');
        const body = preview ? { a: preview, cmd: 'preview' } : await readBody(req, 500000);
        if (body instanceof Response) return body;
        const { a, p = null, cmd, d = {} } = body       ;
        if (cmd === 'preview' && !preview) return getError(400, 'Select a PDF.');
        if (!UUID.test(a) || (p !== null && !UUID.test(p))) return getError(400, 'Invalid reference.');
        if (enrolledMode && ['settings', 'configure'].includes(cmd)) {
          if (!await isPlatformOwner(user.id) || !await profileActive(user.id)) return getError(403, 'Owner access required.');
          if (cmd === 'configure') return rpcAsUser(user, 'set_agency_subscription', { a, d });
        } else if (enrolledMode && !await approved(user, a)) return getError(403, 'Workspace access unavailable.');
        if (!['preview', 'extract', 'research', 'recommend'].includes(cmd)) return rpcAsUser(user, 'pilot_request', { a, p, cmd, d });
        const check = await rpcAsUser(user, 'pilot_request', { a, p: null, cmd: 'snapshot', d: {} });
        if (!check.ok) return check;
        const { result } = await check.json();
        if (!['preview', 'extract'].includes(cmd) && !result.modules.includes('research')) return getError(403, 'Research disabled.');
        if (rateLimited('pilot-' + user.id, req, 15)) return getError(429, 'Try later.');
        phase = cmd;
        const api = await import('./pilot.js');
        if (preview) {
          if (req.headers.get('content-type') !== 'application/pdf') return getError(415, 'Choose a PDF.');
          const bytes = await boundedBytes(req, 26214400);
          if (bytes instanceof Response) return bytes;
          if (Buffer.from(bytes.subarray(0, 5)).toString() !== '%PDF-') return getError(415, 'Invalid PDF signature.');
          return response(200, { result: await api.extract(Buffer.from(bytes)) });
        }
        if (cmd === 'extract') {
          if (!p || !UUID.test(d.file)) return getError(400, 'Choose a contract.');
          const file = await supabase('/storage/v1/object/authenticated/sutram-operations/' + [a, p, 'contract', d.file].join('/'), {}, user.token);
          if (!file.ok) return getError(403, 'Private contract unavailable.');
          return response(200, { result: await api.extract(Buffer.from(await file.arrayBuffer())) });
        }
        return response(200, { result: cmd === 'research' ? await api.research(d.url) : await api.recommend(d.services, env, d.category) });
      } catch (err     ) {
        const kind = phase === 'research' ? 'website' : phase === 'preview' || phase === 'extract' ? 'contract' : 'request';
        const code = err?.name === 'PasswordException' ? 'locked' : /robots\.txt/.test(err?.message) ? 'robots' :
          /Page limit|Page size/.test(err?.message) ? 'size' : /OCR/.test(err?.message) ? 'ocr' : 'unavailable';
        console.warn('[client-analysis]', kind, code);
        if (kind === 'website') return getError(422, err instanceof WebsiteError ? err.message : 'Website research failed. Check the domain and retry.');
        if (kind === 'contract') return getError(422, code === 'locked' ? 'Choose an unlocked PDF.' : code === 'size' ? 'Use a smaller PDF of up to 40 pages.' : code === 'ocr' ? 'OCR could not read this document. Try a clearer PDF.' : 'Unable to extract this PDF. Check the file and retry.');
        return getError(422, 'Workspace request failed. Check your access and retry.');
      }
    }

    if (pathname === '/api/accounts/operations') {
      if (mode !== 'production' || env.SUTRAM_OPERATIONS !== 'enabled') return getError(503, 'Operational storage is disabled.');
      try {
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        if (env.SUTRAM_ENVIRONMENT === 'staging' && !await approved(user, url.searchParams.get('agency') || '')) return getError(403, 'Staging access required.');
        const body = req.method === 'POST' ? await readBody(req, 131072) : {};
        if (body instanceof Response) return body;
        return await operations(req, body, (path, init) => supabase(path, init, user.token), user.id);
      } catch { return getError(503, 'Operational storage is unavailable.'); }
    }

    if (pathname === '/api/accounts/me' && req.method === 'GET') {
      try { return await me(req); } catch { return getError(503, 'Your account could not be loaded.'); }
    }

    if (pathname === '/api/accounts/trial-policy' && enrolledMode && ['GET', 'POST'].includes(req.method)) {
      const owner = await requirePlatformOwner(req);
      if (owner instanceof Response) return owner;
      if (req.method === 'GET') return rpcAsUser(owner, 'trial_policy', { new_days: null });
      const body = await readBody(req, 500);
      if (body instanceof Response) return body;
      if (!Number.isInteger(body.days) || Number(body.days) < 1 || Number(body.days) > 365) return getError(400, 'Choose 1 to 365 full days.');
      return rpcAsUser(owner, 'trial_policy', { new_days: body.days });
    }
    if (pathname === '/api/accounts/trial' && req.method === 'POST') {
      const user = await requireUser(req);
      if (user instanceof Response) return user;
      if (!enrolledMode || !user.verified || !user.applicant) return getError(403, 'Verify your administrator account before continuing.');
      if (user.selectedPlan !== 'Trial') return getError(409, 'Checkout is unavailable. A paid subscription requires verified payment.');
      return createRegistration(req, user);
    }
    if (pathname === '/api/accounts/team-leave' && req.method === 'POST') {
      const body = await readBody(req, 1024);
      if (body instanceof Response) return body;
      const { a, employee, first_day, last_day, fraction } = body;
      if (!enrolledMode || typeof a !== 'string' || !UUID.test(a)) return getError(403, 'Workspace unavailable.');
      const actor = await requireAgencyAdmin(req, a);
      if (actor instanceof Response) return actor;
      if (!await approved(actor, a)) return getError(403, 'Operational enrollment required.');
      const valid = (v         ) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
      if (typeof employee !== 'string' || !UUID.test(employee) || !valid(first_day) || !valid(last_day) || !['half', 'full'].includes(String(fraction)))
        return getError(400, 'Select a scheduled employee and valid leave dates.');
      return rpcAsUser(actor, 'team_leave', { a, employee, first_day, last_day, fraction });
    }
    if (pathname === '/api/accounts/agency-profile' && req.method === 'GET') {
      const id = new URL(req.url).searchParams.get('agencyId') || '';
      const admin = await requireAgencyAdmin(req, id); if (admin instanceof Response) return admin;
      const [profile] = await rows('agencies?id=eq.' + encodeURIComponent(id) + '&select=name,website,industry,services,public_contact');
      const [request] = await rows('agency_registration_requests?agency_id=eq.' + encodeURIComponent(id) + '&select=research_evidence');
      const [subscription] = await rows('platform_subscriptions?agency_id=eq.' + encodeURIComponent(id) + '&select=plan,status,current_period_start,current_period_end,currency,monthly_amount');
      return response(200, { profile, business: request?.research_evidence?.business, subscription });
    }
    if (pathname === '/api/accounts/registrations' && req.method === 'POST') return createRegistration(req);

    const registrationMatch = pathname.match(/^\/api\/accounts\/registrations\/([0-9a-f-]{36})\/(claim|reject)$/i);
    if (registrationMatch && req.method === 'POST' && UUID.test(registrationMatch[1])) {
      const [, registrationId, action] = registrationMatch;
      if (action === 'claim') {
        if (rateLimited('claim', req, 10)) return getError(429, 'Too many attempts. Wait and try again.');
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        return rpcAsUser(user, 'claim_agency_registration', { p_registration_id: registrationId });
      }
      const owner = await requirePlatformOwner(req);
      if (owner instanceof Response) return owner;
      const body = await readBody(req, 2_000);
      if (body instanceof Response) return body;
      const reason = text(body.reason, 500);
      if (!reason) return getError(400, 'Give a reason for rejecting this registration.');
      try {
        const rejected = await write(
          `agency_registration_requests?id=eq.${registrationId}&status=in.(awaiting_email,email_verified)`,
          'PATCH',
          { status: 'rejected', rejection_reason: reason, reviewed_by: owner.id, reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() },
        );
        if (!rejected.length) return getError(409, 'Only a pending registration can be rejected.');
        await audit(null, owner.id, 'registration.rejected', 'registration', registrationId, { reason });
        return response(200, { ok: true });
      } catch { return getError(503, 'The registration could not be rejected.'); }
    }

    if (pathname === '/api/accounts/agencies' && req.method === 'GET') {
      const owner = await requirePlatformOwner(req);
      if (owner instanceof Response) return owner;
      try {
        const agencies = await rows('agencies?select=*&order=created_at.desc');
        const registrations = await rows('agency_registration_requests?select=id,name,legal_name,website,industry,country,time_zone,currency,manual_review:research_evidence->manualReviewRequired,administrator_name,administrator_email,status,rejection_reason,expires_at,created_at&order=created_at.desc');
        const subscriptions = await rows('platform_subscriptions?select=*&order=updated_at.desc');
        return response(200, { agencies, registrations, subscriptions });
      } catch {
        return getError(503, 'Agency Master could not be loaded.');
      }
    }

    if (pathname === '/api/accounts/activate-registration' && req.method === 'POST') {
      const owner = await requirePlatformOwner(req);
      if (owner instanceof Response) return owner;
      const body = await readBody(req, 2_000);
      if (body instanceof Response) return body;
      const registrationId = text(body.registrationId, 50);
      if (!UUID.test(registrationId)) return getError(400, 'A valid registration ID is required.');
      try {
        const [registration] = await rows(`agency_registration_requests?id=eq.${registrationId}&select=manual_review:research_evidence->manualReviewRequired`);
        if (registration?.manual_review && body.domainReviewed !== true) return getError(409, 'Complete the manual domain review first.');
        const result = await supabase('/rest/v1/rpc/activate_agency_registration', {
          method: 'POST', body: JSON.stringify({ p_registration_id: registrationId }),
        });
        if (!result.ok) return getError(result.status === 400 ? 409 : 503, 'This registration is not verified and ready for activation.');
        const agencyId = await result.json();
        await write(`agency_registration_requests?id=eq.${registrationId}`, 'PATCH', { reviewed_by: owner.id, reviewed_at: new Date().toISOString() }, 'return=minimal').catch(() => undefined);
        await audit(typeof agencyId === 'string' ? agencyId : null, owner.id, 'registration.activated', 'registration', registrationId);
        return response(200, { agencyId });
      } catch {
        return getError(503, 'Agency activation failed. Check the Supabase migration and registration status.');
      }
    }

    if (pathname === '/api/accounts/invitations' && (req.method === 'GET' || req.method === 'POST')) {
      const agencyId = text(url.searchParams.get('agencyId'), 50);
      if (!UUID.test(agencyId)) return getError(400, 'A valid agency ID is required.');
      const actor = await requireAgencyAdmin(req, agencyId);
      if (actor instanceof Response) return actor;
      return req.method === 'GET' ? listInvitations(agencyId) : createInvitations(req, agencyId, actor);
    }

    if (pathname === '/api/accounts/clients' && (req.method === 'GET' || req.method === 'POST')) {
      const agencyId = text(url.searchParams.get('agencyId'), 50);
      if (!UUID.test(agencyId)) return getError(400, 'A valid agency ID is required.');
      const user = await requireUser(req);
      if (user instanceof Response) return user;
      const owner = await isPlatformOwner(user.id);
      const role = await agencyRole(user.id, agencyId);
      if (!role && !owner) return getError(403, 'An active agency or client membership is required.');
      if (req.method === 'GET') {
        try {
          const scopedClient = role && scopedClientRoles.has(role)
            ? (await rows(`client_memberships?agency_id=eq.${encodeURIComponent(agencyId)}&user_id=eq.${encodeURIComponent(user.id)}&status=eq.active&select=client_id`)).map((item) => String(item.client_id))
            : null;
          if (scopedClient && !scopedClient.length) return response(200, { clients: [] });
          const filter = scopedClient ? `&id=${inList(scopedClient)}` : '';
          const clients = await rows(`clients?agency_id=eq.${encodeURIComponent(agencyId)}${filter}&select=id,agency_id,name,legal_name,website,industry,country,status,created_at&order=name.asc`);
          return response(200, { clients });
        } catch { return getError(503, 'Client records could not be loaded.'); }
      }
      if (role !== 'super_admin' && !owner) return getError(403, 'Agency Super Admin access is required to create clients.');
      if (enrolledMode && !await approved(user, agencyId)) return getError(403, 'Client creation requires an active subscription.');
      const body = await readBody(req, 5_000);
      if (body instanceof Response) return body;
      const name = text(body.name, 160);
      const legalName = text(body.legalName, 200);
      const website = text(body.website, 500);
      if (!name || (website && !validWebsite(website))) return getError(400, 'Provide a client name and a valid HTTPS website when available.');
      try {
        const attempt = typeof body.attempt === 'string' && UUID.test(body.attempt) ? body.attempt : null;
        if (attempt) {
          const prior = await rows('clients?agency_id=eq.' + agencyId + '&id=eq.' + attempt + '&select=id,name,website');
          if (prior.length) return prior[0].name === name && prior[0].website === website
            ? response(200, { client: prior[0] }) : getError(409, 'Reload the client portfolio before saving.');
        }
        const created = await write('clients', 'POST', {
          ...(attempt ? { id: attempt } : {}),
          agency_id: agencyId, name, legal_name: legalName, website,
          industry: text(body.industry, 120), country: text(body.country, 100),
        });
        await audit(agencyId, user.id, 'client.created', 'client', String(created[0]?.id || ''), { name });
        invalidateWorkspaceBundleCache(agencyId);
        return response(201, { client: created[0] });
      } catch (error) {
        if (error instanceof DbError && error.code === 'P0001' && error.detail === 'Active client limit reached')
          return getError(409, 'Active client limit reached. Request a capacity upgrade.');
        if (error instanceof DbError && error.status === 409) return getError(409, 'A client with this name already exists in the agency.');
        return getError(503, 'Client could not be saved.');
      }
    }

    if (pathname === '/api/accounts/employees' && req.method === 'GET') {
      const agencyId = text(url.searchParams.get('agencyId'), 50);
      if (!UUID.test(agencyId)) return getError(400, 'A valid agency ID is required.');
      const actor = await requireAgencyAdmin(req, agencyId);
      if (actor instanceof Response) return actor;
      try {
        const employees = await rows(`employee_directory?agency_id=eq.${encodeURIComponent(agencyId)}&select=id,name,department,designation,work_email,employee_code,user_id,source_key,updated_at&order=name.asc`);
        return response(200, { employees });
      } catch { return getError(503, 'Employee Master could not be loaded.'); }
    }

    if (pathname === '/api/accounts/employees/import' && req.method === 'POST') {
      const body = await readBody(req, 600_000);
      if (body instanceof Response) return body;
      const agencyId = text(body.agencyId, 50);
      if (!UUID.test(agencyId)) return getError(400, 'A valid agency ID is required.');
      const actor = await requireAgencyAdmin(req, agencyId);
      if (actor instanceof Response) return actor;
      if (!Array.isArray(body.employees) || !body.employees.length || body.employees.length > 500) {
        return getError(400, 'Provide between 1 and 500 employee directory rows.');
      }
      // Explicit confirmation of the target agency, the full row count and the environment.
      const confirmation = objectValue(body.confirmation);
      const confirmedTotal = Number(confirmation.totalRows);
      if (confirmation.agencyId !== agencyId || confirmation.environment !== environment ||
        !Number.isInteger(confirmedTotal) || confirmedTotal < body.employees.length) {
        return getError(428, 'Confirm the target agency, employee count and environment before importing.');
      }
      if (environment === 'staging' && env.SUTRAM_ALLOW_EMPLOYEE_IMPORT !== '1') {
        const nonTest = body.employees.filter((raw) => {
          const employee = objectValue(raw);
          return !stagingTestRecord(text(employee.workEmail, 254), text(employee.employeeCode, 80), env.SUTRAM_INVITE_ALLOWLIST);
        }).length;
        if (nonTest) {
          return getError(422, `This is a staging workspace for testing. ${nonTest} row(s) look like real employee records and were not imported. Use test records only: an email on a test domain (such as example.com) or listed exactly in SUTRAM_INVITE_ALLOWLIST, or no email with an employee ID starting "TEST-". Nothing was saved.`);
        }
      }
      if (body.individual === true && body.employees.length !== 1) return getError(400, 'Submit one employee profile.');
      const importRows                            = [];
      const seenKeys = new Set        ();
      const seenEmails = new Set        ();
      for (const raw of body.employees) {
        const employee = objectValue(raw);
        const name = text(employee.name, 160);
        const department = text(employee.department, 100);
        const designation = text(employee.designation, 120);
        const workEmail = text(employee.workEmail, 254).toLowerCase();
        const employeeCode = text(employee.employeeCode, 80);
        const sourceKey = (employeeCode || workEmail).normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
        const manager = text(employee.managerKey, 160);
        const groups = Array.isArray(employee.serviceGroups) ? employee.serviceGroups.map(x => text(x, 100)).filter(Boolean) : [];
        if (manager === sourceKey && manager) return getError(422, 'Employees cannot report to themselves.');
        if (groups.length > 100) return getError(422, 'Too many service groups.');
        if (!name || !department || !designation || !sourceKey || (body.individual === true && (!workEmail || !employeeCode)) ||
          (workEmail && !EMAIL.test(workEmail)) ||
          seenKeys.has(sourceKey) ||
          (workEmail && seenEmails.has(workEmail))) {
          return getError(400, 'Every employee requires a name, department, designation and stable source key, employee code or work email. Duplicate rows must be resolved first.');
        }
        seenKeys.add(sourceKey);
        if (workEmail) seenEmails.add(workEmail);
        importRows.push({
          agency_id: agencyId, name, department, designation,
          work_email: workEmail || null, employee_code: employeeCode || null, source_key: sourceKey,
          ...(manager ? { manager_key: manager } : {}), ...(groups.length ? { service_groups: groups } : {}),
        });
      }
      try {
        // PostgREST bulk inserts require uniform keys. Include optional columns only when mapped.
        for (const key of ['manager_key', 'service_groups']) {
          if (importRows.some(row => key in row)) for (const row of importRows) row[key] ??= key === 'manager_key' ? null : [];
        }
        const imported = await write(
          'employee_directory?on_conflict=agency_id%2Csource_key',
          'POST',
          importRows,
          body.individual === true ? 'return=representation' : 'resolution=merge-duplicates,return=representation',
        );
        await audit(agencyId, actor.id, 'employees.imported', 'employee_directory', '', { rows: imported.length });
        return response(200, { imported: imported.length, employees: imported });
      } catch (error) {
        if (error instanceof DbError && error.code === 'PGRST204') return getError(503, 'Reporting managers and service groups require the Team Directory database update. Nothing in this batch was saved.');
        if (error instanceof DbError && ['23503', 'P0001'].includes(error.code)) return getError(422, 'Check reporting managers for missing references or cycles.');
        if (error instanceof DbError && error.status === 409) return getError(409, 'Import conflicts with an existing employee email or duplicate record. Resolve the match and retry.');
        return getError(503, 'Employee directory import failed.');
      }
    }

    const inviteMatch = pathname.match(/^\/api\/accounts\/invitations\/([0-9a-f-]{36})(?:\/(send|revoke|accept))?$/i);
    if (inviteMatch && req.method === 'POST' && UUID.test(inviteMatch[1])) {
      const [, invitationId, action = 'update'] = inviteMatch;
      if (action === 'accept') {
        if (rateLimited('accept', req, 10)) return getError(429, 'Too many attempts. Wait and try again.');
        const user = await requireUser(req);
        if (user instanceof Response) return user;
        return rpcAsUser(user, 'accept_invitation', { p_invitation_id: invitationId });
      }
      let invitation     ;
      try {
        const found = await rows(`account_invitations?id=eq.${encodeURIComponent(invitationId)}&select=*&limit=1`);
        invitation = found[0];
      } catch { return getError(503, 'Invitation could not be loaded.'); }
      if (!invitation) return getError(404, 'Invitation not found.');
      const actor = await requireAgencyAdmin(req, String(invitation.agency_id));
      if (actor instanceof Response) return actor;

      if (action === 'revoke') {
        if (!['draft', 'sent', 'send_failed'].includes(invitation.status)) return getError(409, 'Only a pending invitation can be revoked.');
        try {
          const revoked = await write(`account_invitations?id=eq.${invitation.id}&status=in.(draft,sent,send_failed)`, 'PATCH', { status: 'revoked' });
          if (!revoked.length) return getError(409, 'Invitation changed before it could be revoked.');
          await audit(String(invitation.agency_id), actor.id, 'invitation.revoked', 'invitation', String(invitation.id));
          return response(200, { ok: true });
        } catch { return getError(503, 'Invitation could not be revoked.'); }
      }
      if (action === 'send') return sendInvitation(invitation, actor);
      return updateAcceptedAccount(req, invitation, actor);
    }

    return getError(404, 'Account endpoint not found.');
  }

  /** For other server routes (AI): the signed-in caller's active role in an agency, or an error response. */
  async function agencyMember(req         , agencyId        )                                                   {
    if (!configured()) return getError(503, 'Account services are not configured on this server.');
    if (!UUID.test(agencyId)) return getError(400, 'Choose a valid agency.');
    const user = await requireUser(req);
    if (user instanceof Response) return user;
    if (!await profileActive(user.id)) return getError(403, 'Account disabled.');
    if (await isPlatformOwner(user.id)) return { id: user.id, role: 'platform_owner' };
    const role = await agencyRole(user.id, agencyId);
    return role ? { id: user.id, role } : getError(403, 'You do not have access to this agency.');
  }

  return { handle, agencyMember };
}

export async function handleAccounts(req         )                    {
  try {
    return await defaultHandler.handle(req);
  } catch (error) {
    console.error('[accounts] request failed', error instanceof Error ? error.message : 'unknown error');
    return getError(500, 'Account request failed.');
  }
}

const defaultHandler = createAccountHandler();

export async function verifyAgencyMember(req         , agencyId        )                                                   {
  try {
    return await defaultHandler.agencyMember(req, agencyId);
  } catch {
    return getError(503, 'Could not verify your account. Try again later.');
  }
}


//# sourceURL=server\accounts.ts