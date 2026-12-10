import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountHandler } from '../server/accounts.ts';

const env = {
  SUPABASE_URL: 'https://sutram-test.supabase.co',
  SUPABASE_ANON_KEY: 'public-test-key',
  SUPABASE_SERVICE_ROLE_KEY: 'server-only-test-key',
  APP_BASE_URL: 'https://sutram.example',
  SUTRAM_AUTH_MODE: 'production',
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

test('account config exposes only public Supabase credentials', async () => {
  const handler = createAccountHandler(env, fetch);
  const res = await handler.handle(request('/api/accounts/config'));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), {
    mode: 'production',
    supabaseUrl: env.SUPABASE_URL,
    anonKey: env.SUPABASE_ANON_KEY,
  });
  assert.doesNotMatch(await (await handler.handle(request('/api/accounts/config'))).text(), /server-only-test-key/);
});

test('agency registration rejects invalid or non-HTTPS websites before database access', async () => {
  let fetchCalls = 0;
  const handler = createAccountHandler(env, async () => {
    fetchCalls++;
    return jsonResponse(201, [{ id: 'registration-id' }]);
  });
  const res = await handler.handle(request('/api/accounts/registrations', 'POST', {
    name: 'Acme', legalName: 'Acme Ltd', website: 'http://example.test',
    country: 'IN', timeZone: 'Asia/Kolkata', currency: 'INR',
    administratorName: 'Admin', administratorEmail: 'admin@example.test',
  }, ''));
  assert.equal(res.status, 400);
  assert.equal(fetchCalls, 0);
});

test('agency registration stores reviewed details without credentials', async () => {
  let saved: Record<string, unknown> | null = null;
  const handler = createAccountHandler(env, async (input, init) => {
    const url = String(input);
    if (url.endsWith('/rest/v1/agency_registration_requests')) {
      saved = JSON.parse(String(init?.body));
      return jsonResponse(201, [{ id: 'b98d87c0-7b77-4f2e-a17c-2298098fce64' }]);
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  const res = await handler.handle(request('/api/accounts/registrations', 'POST', {
    name: 'Acme', legalName: 'Acme Ltd', website: 'https://example.test',
    country: 'IN', timeZone: 'Asia/Kolkata', currency: 'inr',
    administratorName: 'Admin', administratorEmail: 'ADMIN@example.test',
    services: ['SEO', 2], researchEvidence: { source: 'reviewed' },
  }, ''));
  assert.equal(res.status, 201);
  assert.equal((await res.json() as { registrationId: string }).registrationId, 'b98d87c0-7b77-4f2e-a17c-2298098fce64');
  assert.equal(saved?.administrator_email, 'admin@example.test');
  assert.deepEqual(saved?.services, ['SEO']);
  assert.equal(saved?.status, 'awaiting_email');
  assert.equal('password' in (saved || {}), false);
});

test('creating an invitation only saves a draft; sending is a separate explicit request', async () => {
  const calls: string[] = [];
  const handler = createAccountHandler(env, async (input, init) => {
    const url = String(input);
    calls.push(`${init?.method || 'GET'} ${url}`);
    if (url.endsWith('/auth/v1/user')) return jsonResponse(200, { id: 'admin-id', email: 'admin@agency.test' });
    if (url.includes('/platform_owners?')) return jsonResponse(200, []);
    if (url.includes('/agency_memberships?')) return jsonResponse(200, [{ role: 'super_admin' }]);
    if (url.includes('/agencies?')) return jsonResponse(200, [{ id: 'agency-id' }]);
    if (url.endsWith('/rest/v1/account_invitations')) {
      assert.equal((JSON.parse(String(init?.body)) as Array<{ status: string }>)[0].status, 'draft');
      return jsonResponse(201, [{ id: 'invite-id', status: 'draft' }]);
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  const res = await handler.handle(request('/api/accounts/invitations?agencyId=123e4567-e89b-12d3-a456-426614174000', 'POST', {
    inviteType: 'employee',
    email: 'new@agency.test',
    name: 'New Employee',
    role: 'seo_exec',
    department: 'SEO',
  }));
  assert.equal(res.status, 201);
  assert.equal(calls.some((call) => call.includes('/auth/v1/invite')), false);
});

test('bulk invitation creation validates all rows and leaves them as drafts', async () => {
  const handler = createAccountHandler(env, async (input, init) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return jsonResponse(200, { id: 'admin-id', email: 'admin@agency.test' });
    if (url.includes('/platform_owners?')) return jsonResponse(200, []);
    if (url.includes('/agency_memberships?')) return jsonResponse(200, [{ role: 'super_admin' }]);
    if (url.includes('/agencies?')) return jsonResponse(200, [{ id: 'agency-id' }]);
    if (url.endsWith('/rest/v1/account_invitations')) {
      const body = JSON.parse(String(init?.body)) as Array<{ status: string }>;
      assert.equal(body.length, 2);
      assert.ok(body.every((row) => row.status === 'draft'));
      return jsonResponse(201, [{ id: 'one' }, { id: 'two' }]);
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  const res = await handler.handle(request('/api/accounts/invitations?agencyId=123e4567-e89b-12d3-a456-426614174000', 'POST', {
    invitations: [
      { inviteType: 'employee', email: 'one@agency.test', name: 'One', role: 'seo_exec', department: 'SEO' },
      { inviteType: 'employee', email: 'two@agency.test', name: 'Two', role: 'content_exec', department: 'Content' },
    ],
  }));
  assert.equal(res.status, 201);
  assert.equal((await res.json() as { invitations: unknown[] }).invitations.length, 2);
});

test('employee directory import is idempotent by stable source key and never provisions logins', async () => {
  let inserted: Array<Record<string, unknown>> = [];
  let importUrl = '';
  const handler = createAccountHandler(env, async (input, init) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return jsonResponse(200, { id: 'admin-id', email: 'admin@agency.test' });
    if (url.includes('/platform_owners?')) return jsonResponse(200, []);
    if (url.includes('/agency_memberships?')) return jsonResponse(200, [{ role: 'super_admin' }]);
    if (url.includes('/agencies?')) return jsonResponse(200, [{ id: 'agency-id' }]);
    if (url.includes('/employee_directory?on_conflict=')) {
      importUrl = url;
      inserted = JSON.parse(String(init?.body));
      return jsonResponse(200, inserted.map((row, index) => ({ id: `employee-${index}`, ...row })));
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  const res = await handler.handle(request('/api/accounts/employees/import', 'POST', {
    agencyId: '123e4567-e89b-12d3-a456-426614174000',
    employees: [{ name: 'Employee', department: 'SEO', designation: 'Analyst', workEmail: 'person@agency.test', employeeCode: 'E-1' }],
  }));
  assert.equal(res.status, 200);
  assert.match(importUrl, /on_conflict=agency_id%2Csource_key/);
  assert.equal(inserted[0].source_key, 'e-1');
  assert.equal('user_id' in inserted[0], false);
  assert.equal('password' in inserted[0], false);
});

test('unauthorized callers cannot access agency invitations', async () => {
  const handler = createAccountHandler(env, async (input) => {
    if (String(input).endsWith('/auth/v1/user')) return jsonResponse(200, { id: 'employee-id', email: 'employee@agency.test' });
    if (String(input).includes('/platform_owners?')) return jsonResponse(200, []);
    if (String(input).includes('/agency_memberships?')) return jsonResponse(200, [{ role: 'seo_exec' }]);
    throw new Error(`Unexpected request: ${String(input)}`);
  });
  const res = await handler.handle(request('/api/accounts/invitations?agencyId=123e4567-e89b-12d3-a456-426614174000'));
  assert.equal(res.status, 403);
});

test('sending a draft invitation calls Supabase Auth only after explicit send action', async () => {
  const invitationId = 'c8c0f0b2-7b6f-4e51-95bd-8191b2c0397a';
  const calls: string[] = [];
  const handler = createAccountHandler(env, async (input, init) => {
    const url = String(input);
    const method = init?.method || 'GET';
    calls.push(`${method} ${url}`);
    if (url.endsWith('/auth/v1/user')) return jsonResponse(200, { id: 'admin-id', email: 'admin@agency.test' });
    if (url.includes('/platform_owners?')) return jsonResponse(200, []);
    if (url.includes('/agency_memberships?')) return jsonResponse(200, [{ role: 'super_admin' }]);
    if (url.includes('/agencies?')) return jsonResponse(200, [{ id: 'agency-id' }]);
    if (url.includes(`/account_invitations?id=eq.${invitationId}&select=*`)) {
      return jsonResponse(200, [{
        id: invitationId, agency_id: '123e4567-e89b-12d3-a456-426614174000', invite_type: 'employee',
        email: 'new@agency.test', name: 'New Employee', role: 'seo_exec', department: 'SEO', status: 'draft',
      }]);
    }
    if (url.includes(`/account_invitations?id=eq.${invitationId}&status=in.(draft,send_failed)`)) {
      return jsonResponse(200, [{ id: invitationId, status: 'sent' }]);
    }
    if (url.includes('/auth/v1/invite?redirect_to=')) {
      assert.equal(method, 'POST');
      assert.deepEqual(JSON.parse(String(init?.body)), {
        email: 'new@agency.test',
        data: { invitation_id: invitationId },
      });
      return jsonResponse(200, { id: 'new-user-id' });
    }
    if (url.includes(`/account_invitations?id=eq.${invitationId}&status=eq.sent`)) return new Response(null, { status: 204 });
    throw new Error(`Unexpected request: ${method} ${url}`);
  });
  const res = await handler.handle(request(`/api/accounts/invitations/${invitationId}/send`, 'POST', {}));
  assert.equal(res.status, 200);
  assert.ok(calls.some((call) => call.includes('/auth/v1/invite?redirect_to=')));
  assert.ok(calls.some((call) => call.startsWith('PATCH ') && call.includes('status=in.(draft,send_failed)')));
});
