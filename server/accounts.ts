type AccountEnv = Record<string, string | undefined>;
type Fetcher = typeof fetch;

const employeeRoles = new Set([
  'super_admin', 'account_manager', 'project_manager', 'seo_tl', 'content_tl', 'tech_tl', 'outreach_tl',
  'seo_exec', 'content_exec', 'tech_exec', 'outreach_exec', 'qa_exec', 'finance_exec', 'reddit_exec',
  'scrub_exec', 'people_exec',
]);
const clientRoles = new Set(['client_admin', 'client_viewer']);
const jsonHeaders = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

function response(status: number, body: unknown): Response {
  return Response.json(body, { status, headers: jsonHeaders });
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function validWebsite(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

function canonicalWebsite(value: string): string {
  return new URL(value).origin.toLowerCase();
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function getError(status: number, message: string): Response {
  return response(status, { error: message });
}

export function createAccountHandler(
  env: AccountEnv = process.env,
  requestFetch: Fetcher = fetch,
) {
  const recent = new Map<string, number[]>();
  const baseUrl = (env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
  const anonKey = env.SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || '';
  const mode = env.SUTRAM_AUTH_MODE === 'production' || (!env.SUTRAM_AUTH_MODE && !!env.CONTEXT)
    ? 'production'
    : 'local';

  function configured(): boolean {
    return !!baseUrl && !!anonKey && !!serviceKey;
  }

  async function supabase(path: string, init: RequestInit = {}, token = serviceKey): Promise<Response> {
    return requestFetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        apikey: token === serviceKey ? serviceKey : anonKey,
        Authorization: `Bearer ${token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    });
  }

  async function jsonFrom(res: Response): Promise<any> {
    try { return await res.json(); } catch { return null; }
  }

  async function currentUser(req: Request): Promise<{ id: string; email: string } | null> {
    const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return null;
    const res = await supabase('/auth/v1/user', { method: 'GET' }, token);
    if (!res.ok) return null;
    const user = await jsonFrom(res);
    return user?.id && user?.email ? { id: String(user.id), email: String(user.email).toLowerCase() } : null;
  }

  async function rows(path: string): Promise<any[]> {
    const res = await supabase(`/rest/v1/${path}`);
    const data = await jsonFrom(res);
    if (!res.ok || !Array.isArray(data)) throw new Error('Database operation failed.');
    return data;
  }

  async function write(path: string, method: string, body: unknown, prefer = 'return=representation'): Promise<any[]> {
    const res = await supabase(`/rest/v1/${path}`, {
      method,
      headers: { Prefer: prefer },
      body: JSON.stringify(body),
    });
    const data = await jsonFrom(res);
    if (!res.ok) {
      const error = new Error('Database operation failed.') as Error & { status?: number; code?: string };
      error.status = res.status;
      error.code = data?.code;
      throw error;
    }
    return Array.isArray(data) ? data : data ? [data] : [];
  }

  async function isPlatformOwner(userId: string): Promise<boolean> {
    return (await rows(`platform_owners?user_id=eq.${encodeURIComponent(userId)}&active=eq.true&select=user_id&limit=1`)).length > 0;
  }

  async function agencyRole(userId: string, agencyId: string): Promise<string | null> {
    const memberships = await rows(
      `agency_memberships?user_id=eq.${encodeURIComponent(userId)}&agency_id=eq.${encodeURIComponent(agencyId)}&status=eq.active&select=role&limit=1`,
    );
    if (memberships[0]) return String(memberships[0].role);
    const clients = await rows(
      `client_memberships?user_id=eq.${encodeURIComponent(userId)}&agency_id=eq.${encodeURIComponent(agencyId)}&status=eq.active&select=role&limit=1`,
    );
    return clients[0] ? String(clients[0].role) : null;
  }

  async function requireUser(req: Request): Promise<{ id: string; email: string } | Response> {
    const user = await currentUser(req);
    return user || getError(401, 'Sign in with a verified Sutram account.');
  }

  async function requireAgencyAdmin(req: Request, agencyId: string): Promise<{ id: string; email: string } | Response> {
    const user = await requireUser(req);
    if (user instanceof Response) return user;
    if (await isPlatformOwner(user.id)) return user;
    const role = await agencyRole(user.id, agencyId);
    if (role !== 'super_admin') return getError(403, 'An active Super Admin membership for this agency is required.');
    const agencies = await rows(`agencies?id=eq.${encodeURIComponent(agencyId)}&status=eq.Active&select=id&limit=1`);
    return agencies.length ? user : getError(403, 'This agency is not active.');
  }

  async function readBody(req: Request, maxBytes = 20_000): Promise<Record<string, unknown> | Response> {
    if (!String(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
      return response(415, { error: 'Send JSON.' });
    }
    const reader = req.body?.getReader();
    if (!reader) return getError(400, 'Could not read the request.');
    const chunks: Uint8Array[] = [];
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
    const raw = new TextDecoder().decode(bytes);
    try { return objectValue(JSON.parse(raw)); } catch { return getError(400, 'Send a valid JSON object.'); }
  }

  async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const pathname = url.pathname.replace(/\/+$/, '');

    if (pathname === '/api/accounts/config' && req.method === 'GET') {
      if (mode === 'local') return response(200, { mode });
      if (!baseUrl || !anonKey || !serviceKey) return getError(503, 'Production Supabase account services are not completely configured.');
      return response(200, { mode, supabaseUrl: baseUrl, anonKey });
    }
    if (!configured()) return getError(503, 'Supabase account services are not configured on this server.');

    if (pathname === '/api/accounts/registrations' && req.method === 'POST') {
      const ip = req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || 'local';
      const now = Date.now();
      const attempts = (recent.get(ip) || []).filter((time) => now - time < 60_000);
      if (attempts.length >= 5) return getError(429, 'Too many registration requests. Wait and try again.');
      attempts.push(now);
      recent.set(ip, attempts);
      const body = await readBody(req);
      if (body instanceof Response) return body;
      const name = text(body.name, 160);
      const legalName = text(body.legalName, 200);
      const websiteInput = text(body.website, 500);
      const website = validWebsite(websiteInput) ? canonicalWebsite(websiteInput) : '';
      const country = text(body.country, 100);
      const timeZone = text(body.timeZone, 80);
      const currency = text(body.currency, 3).toUpperCase();
      const administratorName = text(body.administratorName, 160);
      const administratorEmail = text(body.administratorEmail, 254).toLowerCase();
      const administratorPhone = text(body.administratorPhone, 40);
      if (!name || !legalName || !validWebsite(website) || !country || !timeZone ||
          !/^[A-Z]{3}$/.test(currency) || !administratorName ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(administratorEmail)) {
        return getError(400, 'Provide a valid agency website, company details, administrator work email, country, time zone and currency.');
      }
      const services = Array.isArray(body.services)
        ? body.services.filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, 100)).filter(Boolean).slice(0, 30)
        : [];
      const insert = {
        name, legal_name: legalName, website, industry: text(body.industry, 120), services,
        public_contact: objectValue(body.publicContact), country, time_zone: timeZone, currency,
        logo_url: text(body.logoUrl, 1000), administrator_name: administratorName,
        administrator_email: administratorEmail, administrator_phone: administratorPhone,
        research_evidence: objectValue(body.researchEvidence), status: 'awaiting_email',
      };
      try {
        const created = await write('agency_registration_requests', 'POST', insert);
        if (!created[0]?.id) return getError(503, 'Registration could not be saved.');
        return response(201, { registrationId: created[0].id, email: administratorEmail });
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (status === 409) return getError(409, 'An agency or registration already uses these details.');
        return getError(503, 'Registration could not be saved. Check the Supabase schema setup.');
      }
    }

    if (pathname === '/api/accounts/agencies' && req.method === 'GET') {
      const user = await requireUser(req);
      if (user instanceof Response) return user;
      if (!await isPlatformOwner(user.id)) return getError(403, 'Sutram Product Owner access is required.');
      try {
        const agencies = await rows('agencies?select=*&order=created_at.desc');
        const registrations = await rows('agency_registration_requests?select=id,name,website,administrator_name,administrator_email,status,created_at&order=created_at.desc');
        const subscriptions = await rows('platform_subscriptions?select=*&order=updated_at.desc');
        return response(200, { agencies, registrations, subscriptions });
      } catch {
        return getError(503, 'Agency Master could not be loaded.');
      }
    }

    if (pathname === '/api/accounts/activate-registration' && req.method === 'POST') {
      const user = await requireUser(req);
      if (user instanceof Response) return user;
      if (!await isPlatformOwner(user.id)) return getError(403, 'Sutram Product Owner access is required.');
      const body = await readBody(req, 2_000);
      if (body instanceof Response) return body;
      const registrationId = text(body.registrationId, 50);
      if (!/^[0-9a-f-]{36}$/i.test(registrationId)) return getError(400, 'A valid registration ID is required.');
      try {
        const result = await supabase('/rest/v1/rpc/activate_agency_registration', {
          method: 'POST', body: JSON.stringify({ p_registration_id: registrationId }),
        });
        if (!result.ok) return getError(result.status === 400 ? 409 : 503, 'This registration is not verified and ready for activation.');
        return response(200, { agencyId: await result.json() });
      } catch {
        return getError(503, 'Agency activation failed. Check the Supabase migration and registration status.');
      }
    }

    if (pathname === '/api/accounts/invitations' && (req.method === 'GET' || req.method === 'POST')) {
      const agencyId = text(url.searchParams.get('agencyId'), 50);
      if (!/^[0-9a-f-]{36}$/i.test(agencyId)) return getError(400, 'A valid agency ID is required.');
      const actor = await requireAgencyAdmin(req, agencyId);
      if (actor instanceof Response) return actor;
      if (req.method === 'GET') {
        try {
          const invitations = await rows(`account_invitations?agency_id=eq.${encodeURIComponent(agencyId)}&select=id,agency_id,client_id,invite_type,email,name,role,department,status,created_by,sent_at,expires_at,accepted_at,created_at&order=created_at.desc`);
          return response(200, { invitations });
        } catch { return getError(503, 'Invitations could not be loaded.'); }
      }
      const body = await readBody(req);
      if (body instanceof Response) return body;
      const inputs = Array.isArray(body.invitations) ? body.invitations : [body];
      if (!inputs.length || inputs.length > 100) return getError(400, 'Provide between 1 and 100 invitation records.');
      const invitations: Record<string, unknown>[] = [];
      const normalizedEmails = new Set<string>();
      for (const raw of inputs) {
        const input = objectValue(raw);
        const inviteType = input.inviteType === 'client' ? 'client' : input.inviteType === 'employee' ? 'employee' : '';
        const email = text(input.email, 254).toLowerCase();
        const name = text(input.name, 160);
        const role = text(input.role, 50);
        const department = text(input.department, 100);
        const clientId = inviteType === 'client' ? text(input.clientId, 50) : null;
        if (!inviteType || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            (inviteType === 'employee' && !employeeRoles.has(role)) ||
            (inviteType === 'client' && (!clientRoles.has(role) || !/^[0-9a-f-]{36}$/i.test(clientId || ''))) ||
            normalizedEmails.has(email)) {
          return getError(400, 'Each invitation needs a valid name, unique email and an allowed role.');
        }
        normalizedEmails.add(email);
        invitations.push({
          agency_id: agencyId, client_id: clientId, invite_type: inviteType, email, name, role,
          department, status: 'draft', created_by: actor.id,
        });
      }
      try {
        const created = await write('account_invitations', 'POST', invitations);
        return response(201, { invitations: created });
      } catch (error) {
        if ((error as { status?: number }).status === 409) return getError(409, 'A pending invitation already exists for this email.');
        return getError(400, 'Invitation could not be saved. Confirm that the selected client belongs to this agency.');
      }
    }

    if (pathname === '/api/accounts/clients' && (req.method === 'GET' || req.method === 'POST')) {
      const agencyId = text(url.searchParams.get('agencyId'), 50);
      if (!/^[0-9a-f-]{36}$/i.test(agencyId)) return getError(400, 'A valid agency ID is required.');
      const user = await requireUser(req);
      if (user instanceof Response) return user;
      const role = await agencyRole(user.id, agencyId);
      if (role !== 'super_admin' && role !== 'client_admin' && role !== 'client_viewer' && !await isPlatformOwner(user.id)) {
        return getError(403, 'An active agency or client membership is required.');
      }
      if (req.method === 'GET') {
        try {
          const scopedClient = role === 'client_admin' || role === 'client_viewer'
            ? (await rows(`client_memberships?agency_id=eq.${encodeURIComponent(agencyId)}&user_id=eq.${encodeURIComponent(user.id)}&status=eq.active&select=client_id`)).map((item) => item.client_id)
            : null;
          if (scopedClient && !scopedClient.length) return response(200, { clients: [] });
          const filter = scopedClient ? `&id=in.(${scopedClient.map(encodeURIComponent).join(',')})` : '';
          const clients = await rows(`clients?agency_id=eq.${encodeURIComponent(agencyId)}${filter}&select=id,agency_id,name,legal_name,website,industry,country,status,created_at&order=name.asc`);
          return response(200, { clients });
        } catch { return getError(503, 'Client records could not be loaded.'); }
      }
      if (role !== 'super_admin' && !await isPlatformOwner(user.id)) return getError(403, 'Agency Super Admin access is required to create clients.');
      const body = await readBody(req, 5_000);
      if (body instanceof Response) return body;
      const name = text(body.name, 160);
      const legalName = text(body.legalName, 200);
      const website = text(body.website, 500);
      if (!name || (website && !validWebsite(website))) return getError(400, 'Provide a client name and a valid HTTPS website when available.');
      try {
        const created = await write('clients', 'POST', {
          agency_id: agencyId, name, legal_name: legalName, website,
          industry: text(body.industry, 120), country: text(body.country, 100),
        });
        return response(201, { client: created[0] });
      } catch (error) {
        if ((error as { status?: number }).status === 409) return getError(409, 'A client with this name already exists in the agency.');
        return getError(503, 'Client could not be saved.');
      }
    }

    if (pathname === '/api/accounts/employees/import' && req.method === 'POST') {
      const body = await readBody(req, 600_000);
      if (body instanceof Response) return body;
      const agencyId = text(body.agencyId, 50);
      if (!/^[0-9a-f-]{36}$/i.test(agencyId)) return getError(400, 'A valid agency ID is required.');
      const actor = await requireAgencyAdmin(req, agencyId);
      if (actor instanceof Response) return actor;
      if (!Array.isArray(body.employees) || !body.employees.length || body.employees.length > 500) {
        return getError(400, 'Provide between 1 and 500 employee directory rows.');
      }
      const importRows: Record<string, unknown>[] = [];
      const seenKeys = new Set<string>();
      const seenEmails = new Set<string>();
      for (const raw of body.employees) {
        const employee = objectValue(raw);
        const name = text(employee.name, 160);
        const department = text(employee.department, 100);
        const designation = text(employee.designation, 120);
        const workEmail = text(employee.workEmail, 254).toLowerCase();
        const employeeCode = text(employee.employeeCode, 80);
        const sourceKey = (text(employee.sourceKey, 160) || employeeCode || workEmail).toLowerCase();
        if (!name || !department || !designation || !sourceKey ||
            (workEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(workEmail)) ||
            seenKeys.has(sourceKey.toLowerCase()) ||
            (workEmail && seenEmails.has(workEmail))) {
          return getError(400, 'Every employee requires a name, department, designation and stable source key, employee code or work email. Duplicate rows must be resolved first.');
        }
        seenKeys.add(sourceKey.toLowerCase());
        if (workEmail) seenEmails.add(workEmail);
        importRows.push({
          agency_id: agencyId, name, department, designation,
          work_email: workEmail || null, employee_code: employeeCode || null, source_key: sourceKey,
        });
      }
      try {
        const imported = await write(
          'employee_directory?on_conflict=agency_id%2Csource_key',
          'POST',
          importRows,
          'resolution=merge-duplicates,return=representation',
        );
        return response(200, { imported: imported.length, employees: imported });
      } catch (error) {
        if ((error as { status?: number }).status === 409) return getError(409, 'Import conflicts with an existing employee email or duplicate record. Resolve the match and retry.');
        return getError(503, 'Employee directory import failed.');
      }
    }

    const inviteMatch = pathname.match(/^\/api\/accounts\/invitations\/([0-9a-f-]{36})(?:\/(send|revoke))?$/i);
    if (inviteMatch && req.method === 'POST') {
      const [, invitationId, action = 'update'] = inviteMatch;
      let invitation: any;
      try {
        const found = await rows(`account_invitations?id=eq.${encodeURIComponent(invitationId)}&select=*&limit=1`);
        invitation = found[0];
      } catch { return getError(503, 'Invitation could not be loaded.'); }
      if (!invitation) return getError(404, 'Invitation not found.');
      const actor = await requireAgencyAdmin(req, String(invitation.agency_id));
      if (actor instanceof Response) return actor;

      if (action === 'revoke') {
        if (!['draft', 'sent'].includes(invitation.status)) return getError(409, 'Only a pending invitation can be revoked.');
        try {
          const revoked = await write(`account_invitations?id=eq.${invitation.id}&status=in.(draft,sent)`, 'PATCH', { status: 'revoked' });
          if (!revoked.length) return getError(409, 'Invitation changed before it could be revoked.');
          return response(200, { ok: true });
        } catch { return getError(503, 'Invitation could not be revoked.'); }
      }

      if (action === 'send') {
        if (!['draft', 'send_failed'].includes(invitation.status)) return getError(409, 'Only a draft or failed invitation can be sent.');
        const appBaseUrl = (env.APP_BASE_URL || '').replace(/\/+$/, '');
        let redirectTo: string;
        try {
          const redirect = new URL(appBaseUrl);
          if (redirect.protocol !== 'https:' && redirect.hostname !== 'localhost' && redirect.hostname !== '127.0.0.1') throw new Error();
          redirectTo = `${redirect.origin}/#/invite/accept`;
        } catch { return getError(503, 'Set APP_BASE_URL to the deployed Sutram application URL before sending invitations.'); }
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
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
          if (!inviteResponse.ok) throw new Error();
          const invitedUser = await jsonFrom(inviteResponse);
          if (invitedUser?.id) {
            await write(`account_invitations?id=eq.${invitation.id}&status=eq.sent`, 'PATCH', { auth_user_id: invitedUser.id }, 'return=minimal');
          }
          return response(200, { ok: true, expiresAt });
        } catch {
          try {
            await write(`account_invitations?id=eq.${invitation.id}&status=eq.sent`, 'PATCH', { status: 'send_failed' }, 'return=minimal');
          } catch { /* Leave the state visible as sent if the provider state is uncertain. */ }
          return getError(503, 'Supabase could not send this invitation. Confirm Auth email delivery settings and retry.');
        }
      }

      if (invitation.status !== 'accepted') return getError(409, 'Only an accepted invitation can be edited or deactivated.');
      const body = await readBody(req, 2_000);
      if (body instanceof Response) return body;
      const patch: Record<string, string> = {};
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
        return response(200, { ok: true });
      } catch { return getError(503, 'The account membership could not be updated.'); }
    }

    return getError(404, 'Account endpoint not found.');
  }

  return { handle };
}

export async function handleAccounts(req: Request): Promise<Response> {
  try {
    return await defaultHandler.handle(req);
  } catch (error) {
    console.error('[accounts] request failed', error instanceof Error ? error.message : 'unknown error');
    return getError(500, 'Account request failed.');
  }
}

const defaultHandler = createAccountHandler();
