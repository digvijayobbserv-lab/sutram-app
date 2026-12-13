import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountHandler, inviteAllowed, inList, stagingTestRecord } from '../server/accounts.ts';

const AGENCY = '123e4567-e89b-12d3-a456-426614174000';
const env = {
  SUPABASE_URL: 'https://sutram-test.supabase.co',
  SUPABASE_ANON_KEY: 'public-test-key',
  SUPABASE_SERVICE_ROLE_KEY: 'server-only-test-key',
  APP_BASE_URL: 'https://sutram.example',
  SUTRAM_AUTH_MODE: 'production',
  SUTRAM_INVITE_ALLOWLIST: 'agency.test',
};

function request(path: string, method = 'GET', body?: unknown, token = 'user-token') {
  return new Request(`https://sutram.example${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

type Route = (url: string, init: RequestInit | undefined, method: string) => Response | undefined | Promise<Response | undefined>;
type Call = { method: string; url: string; init?: RequestInit };

/**
 * Fake Supabase. `route` handles the requests a test cares about; anything else falls back to
 * an active agency Super Admin session, or fails the test as an unexpected request.
 */
function fakeSupabase(route: Route, options: { role?: string | null; owner?: boolean } = {}) {
  const calls: Call[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    calls.push({ method, url, init });
    const handled = await route(url, init, method);
    if (handled) return handled;
    if (url.endsWith('/auth/v1/user')) return jsonResponse(200, { id: 'admin-id', email: 'admin@agency.test' });
    if (url.includes('/platform_owners?')) return jsonResponse(200, options.owner ? [{ user_id: 'admin-id' }] : []);
    if (url.includes('/account_profiles?user_id=')) return jsonResponse(200, [{ active: true }]);
    if (url.includes('/account_profiles?email=')) return jsonResponse(200, []);
    if (url.includes('/agencies?id=eq.')) return jsonResponse(200, [{ id: AGENCY }]);
    if (url.includes('/agency_memberships?user_id=')) {
      const role = options.role === undefined ? 'super_admin' : options.role;
      return jsonResponse(200, role ? [{ role }] : []);
    }
    if (url.includes('/client_memberships?user_id=')) return jsonResponse(200, []);
    if (url.endsWith('/rest/v1/account_audit_events')) return new Response(null, { status: 201 });
    throw new Error(`Unexpected request: ${method} ${url}`);
  }) as typeof fetch;
  return { fetcher, calls };
}

test('client capacity errors request an upgrade without exposing database details', async () => {
  const { fetcher } = fakeSupabase((url, _, method) => {
    if (method === 'POST' && url.endsWith('/rest/v1/clients'))
      return jsonResponse(400, { code: 'P0001', message: 'Active client limit reached', details: 'private diagnostic' });
  });
  const res = await createAccountHandler(env, fetcher).handle(request('/api/accounts/clients?agencyId=' + AGENCY,
    'POST', { name: 'Synthetic' }));
  assert.equal(res.status, 409);
  assert.deepEqual(await res.json(), { error: 'Active client limit reached. Request a capacity upgrade.' });
});

test('account config exposes only public Supabase credentials', async () => {
  const handler = createAccountHandler(env, fetch);
  const res = await handler.handle(request('/api/accounts/config'));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    mode: 'production',
    supabaseUrl: env.SUPABASE_URL,
    anonKey: env.SUPABASE_ANON_KEY,
    environment: 'staging',
  });
  assert.doesNotMatch(await (await handler.handle(request('/api/accounts/config'))).text(), /server-only-test-key/);
});

test('local mode reports local and does not require Supabase', async () => {
  const handler = createAccountHandler({ SUTRAM_AUTH_MODE: 'local' }, fetch);
  const res = await handler.handle(request('/api/accounts/config'));
  assert.deepEqual(await res.json(), { mode: 'local' });
});

test('agency registration rejects invalid or non-HTTPS websites before database access', async () => {
  const { fetcher, calls } = fakeSupabase(() => jsonResponse(201, [{ id: 'registration-id' }]));
  const handler = createAccountHandler(env, fetcher,async()=>({manualReviewRequired:false,business:{}}));
  const res = await handler.handle(request('/api/accounts/registrations', 'POST', {
    name: 'Acme', legalName: 'Acme Ltd', website: 'http://example.test',
    country: 'IN', timeZone: 'Asia/Kolkata', currency: 'INR',
    administratorName: 'Admin', administratorEmail: 'admin@example.test',
  }, ''));
  assert.equal(res.status, 400);
  assert.equal(calls.length, 0);
});

test('agency registration releases expired requests, then stores reviewed details without credentials', async () => {
  let saved: Record<string, unknown> | null = null;
  const { fetcher, calls } = fakeSupabase((url, init, method) => {
    if (method === 'PATCH' && url.includes('/agency_registration_requests?status=eq.awaiting_email&expires_at=lt.')) {
      assert.equal(JSON.parse(String(init?.body)).status, 'expired');
      return new Response(null, { status: 204 });
    }
    if (url.includes('?website=in.')) return jsonResponse(200, []);
    if (method === 'POST' && url.endsWith('/rest/v1/agency_registration_requests')) {
      saved = JSON.parse(String(init?.body));
      return jsonResponse(201, [{ id: 'b98d87c0-7b77-4f2e-a17c-2298098fce64' }]);
    }
  });
  const handler = createAccountHandler(env, fetcher,async()=>({manualReviewRequired:false,business:{}}));
  const res = await handler.handle(request('/api/accounts/registrations', 'POST', {
    name: 'Acme', legalName: 'Acme Ltd', website: 'https://acme.com',
    country: 'IN', timeZone: 'Asia/Kolkata', currency: 'inr',
    administratorName: 'Admin', administratorEmail: 'ADMIN@example.test',
    services: ['SEO', 2], researchEvidence: { source: 'reviewed' },
  }, ''));
  assert.equal(res.status, 201);
  assert.equal((await res.json() as { registrationId: string }).registrationId, 'b98d87c0-7b77-4f2e-a17c-2298098fce64');
  assert.equal(saved?.administrator_email, 'admin@example.test');
  assert.deepEqual(saved?.services, ['SEO']);
  assert.equal(saved?.status, 'awaiting_email');
  assert.ok(Date.parse(String(saved?.expires_at)) > Date.now());
  assert.equal('password' in (saved || {}), false);
  assert.ok(calls.findIndex((call) => call.method === 'PATCH') < calls.findIndex((call) => call.method === 'POST'));
});

test('agency registration is refused when an active agency already uses the website', async () => {
  const { fetcher, calls } = fakeSupabase((url, _init, method) => {
    if (method === 'PATCH') return new Response(null, { status: 204 });
    if (url.includes('/agencies?website=in.')) return jsonResponse(200, [{ id: AGENCY }]);
  });
  const handler = createAccountHandler(env, fetcher,async()=>({manualReviewRequired:false,business:{}}));
  const res = await handler.handle(request('/api/accounts/registrations', 'POST', {
    name: 'Copy', legalName: 'Copy Ltd', website: 'www.acme.com',
    country: 'IN', timeZone: 'Asia/Kolkata', currency: 'INR',
    administratorName: 'Admin', administratorEmail: 'admin@example.test',
  }, ''));
  assert.equal(res.status, 409);
  assert.equal(calls.some((call) => call.method === 'POST'), false);
});

test('restricted domains need manual entry and explicit owner review, stale and forged evidence rejected',async()=>{
 const id='b98d87c0-7b77-4f2e-a17c-2298098fce64';
 let record:any;
 const {fetcher,calls}=fakeSupabase((url,init,method)=>{
   if(method==='PATCH')return new Response(null,{status:204});
   if(url.includes('?website=in.'))return jsonResponse(200,[]);
   if(url.includes('?id=eq.'+id+'&select=manual_review'))return jsonResponse(200,[{manual_review:true}]);
   if(url.endsWith('/agency_registration_requests')&&method==='POST'){
     record=JSON.parse(String(init?.body));return jsonResponse(201,[{id}]);
   }
 },{owner:true});
 const handler=createAccountHandler(env,fetcher,async()=>({manualReviewRequired:true,business:{}}));
 const data={name:'Acme',legalName:'Acme Inc',website:'www.acme.com',country:'US',timeZone:'UTC',currency:'USD',
   administratorName:'Manager',administratorEmail:'manager@example.test',researchEvidence:{manualReviewRequired:false}};
 const send=(extra:object)=>handler.handle(request('/api/accounts/registrations','POST',{...data,...extra},''));
 assert.equal((await send({reviewedWebsite:'https://other.com/',manual:true})).status,400);
 assert.equal((await send({})).status,422);
 assert.equal(calls.length,0);
 assert.equal((await send({manual:true})).status,201);
 assert.equal(record.website,'https://acme.com');
 assert.equal(record.research_evidence.manualReviewRequired,true);
 assert.equal(record.research_evidence.applicant.status,'User confirmed');
 assert.equal((await handler.handle(request('/api/accounts/activate-registration','POST',{registrationId:id}))).status,409);
 assert.equal(calls.some(c=>c.url.includes('/rpc/activate_agency_registration')),false);
});

test('registration claim and invitation acceptance run as the signed-in user, never with the service key', async () => {
  const registrationId = 'b98d87c0-7b77-4f2e-a17c-2298098fce64';
  const invitationId = 'c8c0f0b2-7b6f-4e51-95bd-8191b2c0397a';
  const { fetcher, calls } = fakeSupabase((url) => {
    if (url.endsWith('/rpc/claim_agency_registration')) return jsonResponse(200, 'email_verified');
    if (url.endsWith('/rpc/accept_invitation')) return jsonResponse(200, 'accepted');
  });
  const handler = createAccountHandler(env, fetcher);
  const claim = await handler.handle(request(`/api/accounts/registrations/${registrationId}/claim`, 'POST', {}));
  assert.equal(claim.status, 200);
  assert.deepEqual(await claim.json(), { result: 'email_verified' });
  const accept = await handler.handle(request(`/api/accounts/invitations/${invitationId}/accept`, 'POST', {}));
  assert.deepEqual(await accept.json(), { result: 'accepted' });
  for (const call of calls.filter((item) => item.url.includes('/rpc/'))) {
    const headers = call.init?.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer user-token');
    assert.equal(headers.apikey, env.SUPABASE_ANON_KEY);
  }
});

test('database messages from Sutram functions are returned; other database errors are not', async () => {
  const invitationId = 'c8c0f0b2-7b6f-4e51-95bd-8191b2c0397a';
  let code = 'P0002';
  const { fetcher } = fakeSupabase((url) => {
    if (url.endsWith('/rpc/accept_invitation')) return jsonResponse(400, { code, message: code === 'P0002' ? 'Invitation not found for this account.' : 'relation secret_table does not exist' });
  });
  const handler = createAccountHandler(env, fetcher);
  const notFound = await handler.handle(request(`/api/accounts/invitations/${invitationId}/accept`, 'POST', {}));
  assert.equal(notFound.status, 404);
  assert.match(await notFound.text(), /Invitation not found/);
  code = '42P01';
  const hidden = await handler.handle(request(`/api/accounts/invitations/${invitationId}/accept`, 'POST', {}));
  assert.equal(hidden.status, 503);
  assert.doesNotMatch(await hidden.text(), /secret_table/);
});

test('/me returns memberships and pending invitations, but no secrets', async () => {
  const { fetcher } = fakeSupabase((url) => {
    if (url.includes('/account_profiles?user_id=') && url.includes('select=name')) return jsonResponse(200, [{ name: 'Admin', phone: '', active: true }]);
    if (url.includes('/agency_memberships?user_id=')) return jsonResponse(200, [{ agency_id: AGENCY, role: 'super_admin', department: 'Management', status: 'active' }]);
    if (url.includes('/account_invitations?email=eq.admin%40agency.test&status=eq.sent')) return jsonResponse(200, []);
    if (url.includes('/agencies?id=in.')) return jsonResponse(200, [{ id: AGENCY, name: 'Test Agency', status: 'Active', logo_url: '' }]);
  });
  const handler = createAccountHandler(env, fetcher);
  const res = await handler.handle(request('/api/accounts/me'));
  assert.equal(res.status, 200);
  const body = await res.json() as { agencies: Array<{ agencyName: string; role: string }>; platformOwner: boolean };
  assert.equal(body.platformOwner, false);
  assert.deepEqual(body.agencies.map((item) => [item.agencyName, item.role]), [['Test Agency', 'super_admin']]);
  const raw = JSON.stringify(body);
  assert.doesNotMatch(raw, /server-only-test-key|user-token/);
});

test('/me refuses a request without a verified session', async () => {
  const { fetcher } = fakeSupabase((url) => {
    if (url.endsWith('/auth/v1/user')) return jsonResponse(401, { message: 'invalid JWT' });
  });
  const handler = createAccountHandler(env, fetcher);
  assert.equal((await handler.handle(request('/api/accounts/me'))).status, 401);
  assert.equal((await handler.handle(request('/api/accounts/me', 'GET', undefined, env.SUPABASE_SERVICE_ROLE_KEY))).status, 401);
});

test('creating an invitation only saves a draft; sending is a separate explicit request', async () => {
  const { fetcher, calls } = fakeSupabase((url, init) => {
    if (url.endsWith('/rest/v1/account_invitations')) {
      assert.equal((JSON.parse(String(init?.body)) as Array<{ status: string }>)[0].status, 'draft');
      return jsonResponse(201, [{ id: 'invite-id', status: 'draft' }]);
    }
  });
  const handler = createAccountHandler(env, fetcher);
  const res = await handler.handle(request(`/api/accounts/invitations?agencyId=${AGENCY}`, 'POST', {
    inviteType: 'employee',
    email: 'new@agency.test',
    name: 'New Employee',
    role: 'seo_exec',
    department: 'SEO',
  }));
  assert.equal(res.status, 201);
  assert.equal(calls.some((call) => call.url.includes('/auth/v1/')), calls.some((call) => call.url.endsWith('/auth/v1/user')));
  assert.equal(calls.some((call) => call.url.includes('/auth/v1/invite')), false);
});

test('bulk invitation creation validates all rows and leaves them as drafts', async () => {
  const { fetcher } = fakeSupabase((url, init) => {
    if (url.endsWith('/rest/v1/account_invitations')) {
      const body = JSON.parse(String(init?.body)) as Array<{ status: string }>;
      assert.equal(body.length, 2);
      assert.ok(body.every((row) => row.status === 'draft'));
      return jsonResponse(201, [{ id: 'one' }, { id: 'two' }]);
    }
  });
  const handler = createAccountHandler(env, fetcher);
  const res = await handler.handle(request(`/api/accounts/invitations?agencyId=${AGENCY}`, 'POST', {
    invitations: [
      { inviteType: 'employee', email: 'one@agency.test', name: 'One', role: 'seo_exec', department: 'SEO' },
      { inviteType: 'employee', email: 'two@agency.test', name: 'Two', role: 'content_exec', department: 'Content' },
    ],
  }));
  assert.equal(res.status, 201);
  assert.equal((await res.json() as { invitations: unknown[] }).invitations.length, 2);
});

test('an invitation for someone who is already an agency member is refused', async () => {
  const { fetcher, calls } = fakeSupabase((url) => {
    if (url.includes('/account_profiles?email=in.')) return jsonResponse(200, [{ user_id: 'existing-id', email: 'one@agency.test' }]);
    if (url.includes(`/agency_memberships?agency_id=eq.${AGENCY}&user_id=in.`)) return jsonResponse(200, [{ user_id: 'existing-id' }]);
    if (url.includes(`/client_memberships?agency_id=eq.${AGENCY}&user_id=in.`)) return jsonResponse(200, []);
  });
  const handler = createAccountHandler(env, fetcher);
  const res = await handler.handle(request(`/api/accounts/invitations?agencyId=${AGENCY}`, 'POST', {
    inviteType: 'employee', email: 'one@agency.test', name: 'One', role: 'seo_exec', department: 'SEO',
  }));
  assert.equal(res.status, 409);
  assert.equal(calls.some((call) => call.method === 'POST' && call.url.endsWith('/rest/v1/account_invitations')), false);
});

test('employee directory import is idempotent by stable source key and never provisions logins', async () => {
  let inserted: Array<Record<string, unknown>> = [];
  let importUrl = '';
  const { fetcher } = fakeSupabase((url, init) => {
    if (url.includes('/employee_directory?on_conflict=')) {
      importUrl = url;
      inserted = JSON.parse(String(init?.body));
      return jsonResponse(200, inserted.map((row, index) => ({ id: `employee-${index}`, ...row })));
    }
  });
  const handler = createAccountHandler(env, fetcher);
  const res = await handler.handle(request('/api/accounts/employees/import', 'POST', {
    agencyId: AGENCY,
    confirmation: { agencyId: AGENCY, totalRows: 1, environment: 'staging' },
    employees: [{ name: 'Employee', department: 'SEO', designation: 'Analyst', workEmail: 'person@agency.test', employeeCode: 'E-1' }],
  }));
  assert.equal(res.status, 200);
  assert.match(importUrl, /on_conflict=agency_id%2Csource_key/);
  assert.equal(inserted[0].source_key, 'e-1');
  assert.equal('user_id' in inserted[0], false);
  assert.equal('password' in inserted[0], false);
});

test('unauthorized callers cannot access agency invitations or Employee Master', async () => {
  const { fetcher } = fakeSupabase(() => undefined, { role: 'seo_exec' });
  const handler = createAccountHandler(env, fetcher);
  assert.equal((await handler.handle(request(`/api/accounts/invitations?agencyId=${AGENCY}`))).status, 403);
  assert.equal((await handler.handle(request(`/api/accounts/employees?agencyId=${AGENCY}`))).status, 403);
});

test('a suspended profile loses agency admin access even with an active membership', async () => {
  const { fetcher } = fakeSupabase((url) => {
    if (url.includes('/account_profiles?user_id=')) return jsonResponse(200, [{ active: false }]);
  });
  const handler = createAccountHandler(env, fetcher);
  assert.equal((await handler.handle(request(`/api/accounts/invitations?agencyId=${AGENCY}`))).status, 403);
});

test('agency employees can list their agency clients; outsiders cannot', async () => {
  const { fetcher } = fakeSupabase((url) => {
    if (url.includes(`/clients?agency_id=eq.${AGENCY}`)) return jsonResponse(200, [{ id: 'c1', name: 'Client' }]);
  }, { role: 'account_manager' });
  const handler = createAccountHandler(env, fetcher);
  const res = await handler.handle(request(`/api/accounts/clients?agencyId=${AGENCY}`));
  assert.equal(res.status, 200);
  assert.equal((await res.json() as { clients: unknown[] }).clients.length, 1);
  const outsider = createAccountHandler(env, fakeSupabase(() => undefined, { role: null }).fetcher);
  assert.equal((await outsider.handle(request(`/api/accounts/clients?agencyId=${AGENCY}`))).status, 403);
});

test('client users only receive their own client records', async () => {
  const { fetcher, calls } = fakeSupabase((url) => {
    if (url.includes('/client_memberships?user_id=') && url.includes('select=role')) return jsonResponse(200, [{ role: 'client_admin' }]);
    if (url.includes(`/client_memberships?agency_id=eq.${AGENCY}&user_id=`)) return jsonResponse(200, [{ client_id: 'own-client' }]);
    if (url.includes(`/clients?agency_id=eq.${AGENCY}&id=in.`)) return jsonResponse(200, [{ id: 'own-client' }]);
  }, { role: null });
  const handler = createAccountHandler(env, fetcher);
  const res = await handler.handle(request(`/api/accounts/clients?agencyId=${AGENCY}`));
  assert.equal(res.status, 200);
  assert.ok(calls.some((call) => call.url.includes('id=in.(%22own-client%22)')));
});

const invitationId = 'c8c0f0b2-7b6f-4e51-95bd-8191b2c0397a';
function draftInvitation(email = 'new@agency.test') {
  return {
    id: invitationId, agency_id: AGENCY, invite_type: 'employee',
    email, name: 'New Employee', role: 'seo_exec', department: 'SEO', status: 'draft',
  };
}

test('sending a draft invitation calls Supabase Auth only after explicit send action', async () => {
  const { fetcher, calls } = fakeSupabase((url, init, method) => {
    if (url.includes(`/account_invitations?id=eq.${invitationId}&select=*`)) return jsonResponse(200, [draftInvitation()]);
    if (url.includes(`/account_invitations?id=eq.${invitationId}&status=in.(draft,send_failed)`)) return jsonResponse(200, [{ id: invitationId, status: 'sent' }]);
    if (url.includes('/auth/v1/invite?redirect_to=')) {
      assert.equal(method, 'POST');
      assert.match(decodeURIComponent(url), new RegExp(`redirect_to=https://sutram.example/tool.html\\?invitation=${invitationId}`));
      assert.deepEqual(JSON.parse(String(init?.body)), { email: 'new@agency.test', data: { invitation_id: invitationId } });
      return jsonResponse(200, { id: 'new-user-id' });
    }
    if (url.includes(`/account_invitations?id=eq.${invitationId}&status=eq.sent`)) return new Response(null, { status: 204 });
  });
  const handler = createAccountHandler(env, fetcher);
  const res = await handler.handle(request(`/api/accounts/invitations/${invitationId}/send`, 'POST', {}));
  assert.equal(res.status, 200);
  assert.equal((await res.json() as { delivery: string }).delivery, 'invite');
  assert.ok(calls.some((call) => call.url.includes('/auth/v1/invite?redirect_to=')));
  assert.ok(calls.some((call) => call.method === 'PATCH' && call.url.includes('status=in.(draft,send_failed)')));
});

test('invitation email is blocked unless the address is on the staging allowlist', async () => {
  for (const [allowlist, email] of [[undefined, 'new@agency.test'], ['agency.test', 'real.person@company.example']] as const) {
    const { fetcher, calls } = fakeSupabase((url) => {
      if (url.includes(`/account_invitations?id=eq.${invitationId}&select=*`)) return jsonResponse(200, [draftInvitation(email)]);
    });
    const handler = createAccountHandler({ ...env, SUTRAM_INVITE_ALLOWLIST: allowlist }, fetcher);
    const res = await handler.handle(request(`/api/accounts/invitations/${invitationId}/send`, 'POST', {}));
    assert.equal(res.status, 403);
    assert.match(await res.text(), /No email was sent/);
    assert.equal(calls.some((call) => call.url.includes('/auth/v1/invite') || call.url.includes('/auth/v1/otp')), false);
    assert.equal(calls.some((call) => call.method === 'PATCH'), false);
  }
});

test('an existing Sutram user receives a sign-in link instead of a new-account invite', async () => {
  const { fetcher, calls } = fakeSupabase((url, init) => {
    if (url.includes(`/account_invitations?id=eq.${invitationId}&select=*`)) return jsonResponse(200, [draftInvitation()]);
    if (url.includes('status=in.(draft,send_failed)')) return jsonResponse(200, [{ id: invitationId, status: 'sent' }]);
    if (url.includes('/auth/v1/invite?')) return jsonResponse(422, { error_code: 'email_exists' });
    if (url.includes('/auth/v1/otp?redirect_to=')) {
      assert.deepEqual(JSON.parse(String(init?.body)), { email: 'new@agency.test', create_user: false });
      return jsonResponse(200, {});
    }
  });
  const handler = createAccountHandler(env, fetcher);
  const res = await handler.handle(request(`/api/accounts/invitations/${invitationId}/send`, 'POST', {}));
  assert.equal(res.status, 200);
  assert.equal((await res.json() as { delivery: string }).delivery, 'sign_in_link');
  assert.ok(calls.some((call) => call.url.includes('/auth/v1/otp')));
});

test('a failed send is recorded as send_failed', async () => {
  let failedPatch = false;
  const { fetcher } = fakeSupabase((url, init) => {
    if (url.includes(`/account_invitations?id=eq.${invitationId}&select=*`)) return jsonResponse(200, [draftInvitation()]);
    if (url.includes('status=in.(draft,send_failed)')) return jsonResponse(200, [{ id: invitationId }]);
    if (url.includes('/auth/v1/invite?')) return jsonResponse(500, {});
    if (url.includes(`/account_invitations?id=eq.${invitationId}&status=eq.sent`)) {
      failedPatch = JSON.parse(String(init?.body)).status === 'send_failed';
      return new Response(null, { status: 204 });
    }
  });
  const handler = createAccountHandler(env, fetcher);
  assert.equal((await handler.handle(request(`/api/accounts/invitations/${invitationId}/send`, 'POST', {}))).status, 503);
  assert.ok(failedPatch);
});

test('demoting the last Super Admin is reported as a conflict', async () => {
  const { fetcher } = fakeSupabase((url, _init, method) => {
    if (url.includes(`/account_invitations?id=eq.${invitationId}&select=*`)) {
      return jsonResponse(200, [{ ...draftInvitation(), status: 'accepted', role: 'super_admin', auth_user_id: 'admin-id' }]);
    }
    if (method === 'PATCH' && url.includes('/agency_memberships?agency_id=eq.')) {
      return jsonResponse(400, { code: 'P0001', message: 'An agency must keep at least one active Super Admin.' });
    }
  });
  const handler = createAccountHandler(env, fetcher);
  const res = await handler.handle(request(`/api/accounts/invitations/${invitationId}`, 'POST', { role: 'seo_exec' }));
  assert.equal(res.status, 409);
});

test('only the Product Owner can review agency registrations', async () => {
  const registrationId = 'b98d87c0-7b77-4f2e-a17c-2298098fce64';
  const agencyAdmin = createAccountHandler(env, fakeSupabase(() => undefined).fetcher);
  assert.equal((await agencyAdmin.handle(request('/api/accounts/agencies'))).status, 403);
  assert.equal((await agencyAdmin.handle(request(`/api/accounts/registrations/${registrationId}/reject`, 'POST', { reason: 'x' }))).status, 403);
  assert.equal((await agencyAdmin.handle(request('/api/accounts/activate-registration', 'POST', { registrationId }))).status, 403);

  let rejected: Record<string, unknown> | null = null;
  const { fetcher } = fakeSupabase((url, init, method) => {
    if (method === 'PATCH' && url.includes(`/agency_registration_requests?id=eq.${registrationId}`)) {
      rejected = JSON.parse(String(init?.body));
      return jsonResponse(200, [{ id: registrationId }]);
    }
  }, { owner: true });
  const owner = createAccountHandler(env, fetcher);
  assert.equal((await owner.handle(request(`/api/accounts/registrations/${registrationId}/reject`, 'POST', { reason: '' }))).status, 400);
  assert.equal((await owner.handle(request(`/api/accounts/registrations/${registrationId}/reject`, 'POST', { reason: 'Duplicate request' }))).status, 200);
  assert.equal(rejected?.status, 'rejected');
});

test('invite allowlist matches exact addresses and domains only', () => {
  assert.equal(inviteAllowed('a@test.example', 'test.example'), true);
  assert.equal(inviteAllowed('a@test.example', '@test.example'), true);
  assert.equal(inviteAllowed('a@sub.test.example', 'test.example'), false);
  assert.equal(inviteAllowed('me@gmail.com', 'me@gmail.com, test.example'), true);
  assert.equal(inviteAllowed('other@gmail.com', 'me@gmail.com'), false);
  assert.equal(inviteAllowed('anyone@x.com', undefined), false);
  assert.equal(inviteAllowed('anyone@x.com', '*'), true);
});

test('PostgREST in-filters quote values that contain reserved characters', () => {
  assert.equal(inList(['a.b@c.com']), 'in.(%22a.b%40c.com%22)');
  assert.equal(inList(['x"y']), 'in.(%22xy%22)');
});

test('new-format secret keys are sent only in the apikey header; user tokens still use Authorization', async () => {
  const { fetcher, calls } = fakeSupabase((url) => {
    if (url.endsWith('/rpc/accept_invitation')) return jsonResponse(200, 'accepted');
  });
  const handler = createAccountHandler({ ...env, SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_testvalue', SUPABASE_ANON_KEY: 'sb_publishable_test' }, fetcher);
  await handler.handle(request('/api/accounts/invitations/c8c0f0b2-7b6f-4e51-95bd-8191b2c0397a/accept', 'POST', {}));
  await handler.handle(request(`/api/accounts/invitations?agencyId=${AGENCY}`));
  const serviceCalls = calls.filter((call) => (call.init?.headers as Record<string, string>).apikey === 'sb_secret_testvalue');
  assert.ok(serviceCalls.length > 0);
  assert.ok(serviceCalls.every((call) => !('Authorization' in (call.init?.headers as Record<string, string>))));
  const userCalls = calls.filter((call) => call.url.endsWith('/auth/v1/user') || call.url.includes('/rpc/'));
  assert.ok(userCalls.every((call) => (call.init?.headers as Record<string, string>).Authorization === 'Bearer user-token'));
});

// ---------------------------------------------------------------------------
// Cross-agency authorization. The server key bypasses database RLS, so these tests prove
// the server itself refuses work outside the caller's own agency, before any write.
// ---------------------------------------------------------------------------
const AGENCY_A = '123e4567-e89b-12d3-a456-42661417000a';
const AGENCY_B = '123e4567-e89b-12d3-a456-42661417000b';
const INVITE_B = 'd8c0f0b2-7b6f-4e51-95bd-8191b2c0397b';

/** Two agencies. `admin-a` is Super Admin of agency A only; `client-a` is a client user of agency A. */
function twoAgencies(options: { user?: 'admin-a' | 'client-a'; agencyAStatus?: string } = {}) {
  const user = options.user || 'admin-a';
  const calls: Call[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = decodeURIComponent(String(input));
    const method = init?.method || 'GET';
    calls.push({ method, url, init });
    if (url.endsWith('/auth/v1/user')) return jsonResponse(200, { id: user, email: `${user}@agency.test` });
    if (url.includes('/platform_owners?')) return jsonResponse(200, []);
    if (url.includes('/account_profiles?user_id=')) return jsonResponse(200, [{ active: true }]);
    if (url.includes('/agencies?id=eq.')) {
      if (url.includes(`id=eq.${AGENCY_A}`)) return jsonResponse(200, (options.agencyAStatus || 'Active') === 'Active' ? [{ id: AGENCY_A }] : []);
      if (url.includes(`id=eq.${AGENCY_B}`)) return jsonResponse(200, [{ id: AGENCY_B }]);
    }
    if (url.includes('/agency_memberships?user_id=')) {
      return jsonResponse(200, user === 'admin-a' && url.includes(`agency_id=eq.${AGENCY_A}`) ? [{ role: 'super_admin' }] : []);
    }
    if (url.includes('/client_memberships?user_id=')) {
      return jsonResponse(200, user === 'client-a' && url.includes(`agency_id=eq.${AGENCY_A}`) ? [{ role: 'client_admin' }] : []);
    }
    if (url.includes(`/account_invitations?id=eq.${INVITE_B}&select=*`)) {
      return jsonResponse(200, [{
        id: INVITE_B, agency_id: AGENCY_B, invite_type: 'employee', email: 'b@agency.test', name: 'B',
        role: 'seo_exec', department: 'SEO', status: 'draft', auth_user_id: 'user-b',
      }]);
    }
    throw new Error(`Unexpected request (possible cross-agency access): ${method} ${url}`);
  }) as typeof fetch;
  const writes = () => calls.filter((call) => call.method !== 'GET' || call.url.includes('/auth/v1/invite') || call.url.includes('/auth/v1/otp'));
  const agencyBData = () => calls.filter((call) => call.url.includes(AGENCY_B) && !call.url.includes('/agencies?id=eq.') && !call.url.includes('_memberships?user_id='));
  return { fetcher, calls, writes, agencyBData };
}

test('an agency A Super Admin cannot read agency B invitations, employees or clients', async () => {
  const fake = twoAgencies();
  const handler = createAccountHandler(env, fake.fetcher);
  for (const path of ['invitations', 'employees', 'clients']) {
    const res = await handler.handle(request(`/api/accounts/${path}?agencyId=${AGENCY_B}`));
    assert.equal(res.status, 403, path);
  }
  assert.deepEqual(fake.agencyBData(), [], 'no agency B record was queried');
});

test('an agency A Super Admin cannot write into agency B', async () => {
  const fake = twoAgencies();
  const handler = createAccountHandler(env, fake.fetcher);
  const attempts = [
    request(`/api/accounts/invitations?agencyId=${AGENCY_B}`, 'POST', { inviteType: 'employee', email: 'x@agency.test', name: 'X', role: 'super_admin' }),
    request(`/api/accounts/clients?agencyId=${AGENCY_B}`, 'POST', { name: 'Injected client' }),
    request('/api/accounts/employees/import', 'POST', { agencyId: AGENCY_B, employees: [{ name: 'X', department: 'SEO', designation: 'Exec', workEmail: 'x@agency.test' }] }),
    request(`/api/accounts/invitations/${INVITE_B}/send`, 'POST', {}),
    request(`/api/accounts/invitations/${INVITE_B}/revoke`, 'POST', {}),
    request(`/api/accounts/invitations/${INVITE_B}`, 'POST', { active: false }),
  ];
  for (const attempt of attempts) {
    const res = await handler.handle(attempt);
    assert.equal(res.status, 403, `${attempt.method} ${new URL(attempt.url).pathname}`);
  }
  assert.deepEqual(fake.writes().map((call) => `${call.method} ${call.url}`), [], 'no write and no email was attempted');
});

test('agency admin rights end when the agency is suspended', async () => {
  const fake = twoAgencies({ agencyAStatus: 'Suspended' });
  const handler = createAccountHandler(env, fake.fetcher);
  assert.equal((await handler.handle(request(`/api/accounts/invitations?agencyId=${AGENCY_A}`))).status, 403);
  assert.equal((await handler.handle(request(`/api/accounts/employees?agencyId=${AGENCY_A}`))).status, 403);
});

test('a client user cannot use agency administration endpoints', async () => {
  const fake = twoAgencies({ user: 'client-a' });
  const handler = createAccountHandler(env, fake.fetcher);
  assert.equal((await handler.handle(request(`/api/accounts/invitations?agencyId=${AGENCY_A}`))).status, 403);
  assert.equal((await handler.handle(request(`/api/accounts/employees?agencyId=${AGENCY_A}`))).status, 403);
  assert.equal((await handler.handle(request(`/api/accounts/clients?agencyId=${AGENCY_A}`, 'POST', { name: 'Client-made' }))).status, 403);
  assert.equal((await handler.handle(request('/api/accounts/agencies'))).status, 403);
  assert.deepEqual(fake.writes(), []);
});

test('the server and public keys are refused as user sessions', async () => {
  for (const token of [env.SUPABASE_SERVICE_ROLE_KEY, env.SUPABASE_ANON_KEY]) {
    const { fetcher, calls } = fakeSupabase(() => undefined);
    const handler = createAccountHandler(env, fetcher);
    assert.equal((await handler.handle(request('/api/accounts/me', 'GET', undefined, token))).status, 401);
    assert.equal((await handler.handle(request(`/api/accounts/employees?agencyId=${AGENCY}`, 'GET', undefined, token))).status, 401);
    assert.equal(calls.length, 0, 'a key used as a session never reaches Supabase');
  }
});

test('database permission errors never expose the secret key or database details', async () => {
  const secret = 'sb_secret_must_never_leak';
  const { fetcher } = fakeSupabase((url) => {
    if (url.includes('/employee_directory?')) {
      return jsonResponse(403, { code: '42501', message: 'permission denied for table employee_directory', hint: `GRANT SELECT ... key ${secret}` });
    }
  });
  const errors: unknown[] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => { errors.push(args); };
  try {
    const handler = createAccountHandler({ ...env, SUPABASE_SERVICE_ROLE_KEY: secret }, fetcher);
    const res = await handler.handle(request(`/api/accounts/employees?agencyId=${AGENCY}`));
    assert.equal(res.status, 503);
    const body = await res.text();
    assert.doesNotMatch(body, /sb_secret|permission denied|employee_directory|GRANT|42501/);
    const config = await (await handler.handle(request('/api/accounts/config'))).text();
    assert.doesNotMatch(config, /sb_secret/);
  } finally {
    console.error = originalError;
  }
  assert.doesNotMatch(JSON.stringify(errors), /sb_secret/);
});

test('membership changes are limited to the invitation agency', async () => {
  const { fetcher, calls } = fakeSupabase((url, _init, method) => {
    if (url.includes(`/account_invitations?id=eq.${invitationId}&select=*`)) {
      return jsonResponse(200, [{ ...draftInvitation(), status: 'accepted', auth_user_id: 'member-id' }]);
    }
    if (method === 'PATCH' && url.includes('/agency_memberships?')) return jsonResponse(200, [{ id: 'm1' }]);
  });
  const handler = createAccountHandler(env, fetcher);
  assert.equal((await handler.handle(request(`/api/accounts/invitations/${invitationId}`, 'POST', { active: false }))).status, 200);
  const patch = calls.find((call) => call.method === 'PATCH' && call.url.includes('/agency_memberships?'));
  assert.ok(patch?.url.includes(`agency_id=eq.${AGENCY}`) && patch.url.includes('user_id=eq.member-id'));
});

// ---------------------------------------------------------------------------
// Bulk Employee Master import safety: explicit confirmation, and test records only in staging.
// ---------------------------------------------------------------------------
function importFake() {
  let writes = 0;
  const fake = fakeSupabase((url, init) => {
    if (url.includes('/employee_directory?on_conflict=')) {
      writes += 1;
      const rows = JSON.parse(String(init?.body)) as Array<Record<string, unknown>>;
      return jsonResponse(200, rows.map((row, index) => ({ id: `employee-${index}`, ...row })));
    }
  });
  return { ...fake, writes: () => writes };
}
const realLooking = [
  { name: 'Real Person', department: 'SEO', designation: 'Executive', workEmail: 'real.person@company-domain.com' },
  { name: 'No Email Person', department: 'SEO', designation: 'Executive', workEmail: '', employeeCode: 'EMP-7' },
];
const testRows = [
  { name: 'Test Employee One', department: 'SEO', designation: 'SEO Executive', workEmail: 'one@example.com', employeeCode: 'TEST-001' },
  { name: 'Test Employee Two', department: 'Content', designation: 'Writer', workEmail: 'my.inbox@gmail.com', employeeCode: 'TEST-002' },
  { name: 'Test Employee Three', department: 'Technical', designation: 'Executive', workEmail: '', employeeCode: 'TEST-003' },
];

test('bulk import is refused without a confirmation that matches the agency, count and environment', async () => {
  const fake = importFake();
  const handler = createAccountHandler(env, fake.fetcher);
  const attempts = [
    undefined,
    { agencyId: AGENCY_B, totalRows: 3, environment: 'staging' },
    { agencyId: AGENCY, totalRows: 1, environment: 'staging' },
    { agencyId: AGENCY, totalRows: 3, environment: 'production' },
  ];
  for (const confirmation of attempts) {
    const res = await handler.handle(request('/api/accounts/employees/import', 'POST', { agencyId: AGENCY, confirmation, employees: testRows }));
    assert.equal(res.status, 428, JSON.stringify(confirmation));
  }
  assert.equal(fake.writes(), 0);
});

test('staging refuses a file containing real-looking employees and saves nothing', async () => {
  const fake = importFake();
  const handler = createAccountHandler({ ...env, SUTRAM_INVITE_ALLOWLIST: 'gmail.com' }, fake.fetcher);
  const res = await handler.handle(request('/api/accounts/employees/import', 'POST', {
    agencyId: AGENCY,
    confirmation: { agencyId: AGENCY, totalRows: 3, environment: 'staging' },
    employees: [testRows[0], ...realLooking],
  }));
  assert.equal(res.status, 422);
  const body = await res.json() as { error: string };
  assert.match(body.error, /2 row\(s\) look like real employee records/);
  assert.doesNotMatch(body.error, /Real Person|company-domain/);
  assert.equal(fake.writes(), 0, 'nothing is written when any row is refused');
});

test('staging accepts test-domain rows, exactly allowlisted inboxes and TEST- rows without email', async () => {
  const fake = importFake();
  const handler = createAccountHandler({ ...env, SUTRAM_INVITE_ALLOWLIST: 'my.inbox@gmail.com' }, fake.fetcher);
  const res = await handler.handle(request('/api/accounts/employees/import', 'POST', {
    agencyId: AGENCY,
    confirmation: { agencyId: AGENCY, totalRows: 3, environment: 'staging' },
    employees: testRows,
  }));
  assert.equal(res.status, 200);
  assert.equal(fake.writes(), 1);
});

test('production accepts real records once the import is explicitly confirmed', async () => {
  const fake = importFake();
  const handler = createAccountHandler({ ...env, SUTRAM_ENVIRONMENT: 'production' }, fake.fetcher);
  const config = await (await handler.handle(request('/api/accounts/config'))).json() as { environment: string };
  assert.equal(config.environment, 'production');
  const res = await handler.handle(request('/api/accounts/employees/import', 'POST', {
    agencyId: AGENCY,
    confirmation: { agencyId: AGENCY, totalRows: 2, environment: 'production' },
    employees: realLooking,
  }));
  assert.equal(res.status, 200);
  assert.equal(fake.writes(), 1);
});

test('staging test-record rule: reserved test domains, exact allowlisted addresses, TEST- codes only', () => {
  assert.equal(stagingTestRecord('a@example.com', '', ''), true);
  assert.equal(stagingTestRecord('a@team.example', '', ''), true);
  assert.equal(stagingTestRecord('a@agency.test', '', ''), true);
  assert.equal(stagingTestRecord('me@gmail.com', '', 'me@gmail.com, other@x.com'), true);
  assert.equal(stagingTestRecord('someone@gmail.com', '', 'gmail.com'), false, 'a whole domain on the allowlist does not qualify');
  assert.equal(stagingTestRecord('someone@gmail.com', '', '*'), false);
  assert.equal(stagingTestRecord('a@example.com.evil.io', '', ''), false);
  assert.equal(stagingTestRecord('', 'TEST-004', ''), true);
  assert.equal(stagingTestRecord('', 'EMP-004', ''), false);
});

test('Gmail plus addresses are distinct people and are encoded safely in database filters', () => {
  const allow = 'tester+employee@gmail.com, tester+client@gmail.com';
  assert.equal(inviteAllowed('tester+employee@gmail.com', allow), true);
  assert.equal(inviteAllowed('tester+client@gmail.com', allow), true);
  assert.equal(inviteAllowed('tester@gmail.com', allow), false, 'the base inbox is not implied');
  assert.equal(inviteAllowed('tester+other@gmail.com', allow), false, 'other plus variants are not implied');
  assert.equal(stagingTestRecord('tester+employee@gmail.com', 'TEST-001', allow), true);
  assert.equal(stagingTestRecord('tester@gmail.com', 'TEST-001', allow), false);
  // "+" must be percent-encoded, or PostgREST would read it as a space and match nobody.
  assert.equal(inList(['tester+client@gmail.com']), 'in.(%22tester%2Bclient%40gmail.com%22)');
});
