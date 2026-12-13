// Renders the production account screens in Node (no browser) with a fake account API.
import test from 'node:test';
import assert from 'node:assert/strict';

class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) { return this.data.has(key) ? this.data.get(key)! : null; }
  setItem(key: string, value: string) { this.data.set(key, String(value)); }
  removeItem(key: string) { this.data.delete(key); }
}
const g = globalThis as Record<string, unknown>;
g.localStorage = new MemoryStorage();
g.sessionStorage = new MemoryStorage();
g.location = { hash: '#/login', search: '', pathname: '/tool.html', origin: 'https://app.sutram.test' };
g.history = { replaceState: () => undefined };

const AGENCY = '123e4567-e89b-12d3-a456-426614174000';
let apiCalls: { url: string; auth: string }[] = [];
let mePayload: unknown = null;
g.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const headers = (init?.headers || {}) as Record<string, string>;
  apiCalls.push({ url, auth: headers.Authorization || '' });
  if (url === '/api/accounts/me') return Response.json(mePayload);
  if (url.startsWith('/api/accounts/operations?')) {
    return Response.json({ result: [{ id: AGENCY, name: '<Synthetic>', status: 'draft' }] });
  }
  if (url.startsWith('/api/accounts/clients?')) return Response.json({ clients: [{ id: AGENCY, name: 'Test', status: 'Active' }] });
  if (url.startsWith('/api/accounts/employees?agencyId=')) {
    return Response.json({ employees: [
      { id: 'e1', name: '<script>alert(1)</script>', department: 'SEO', designation: 'Executive', work_email: 'person@agency.test', employee_code: 'E-1', user_id: null, source_key: 'e-1' },
      { id: 'e2', name: 'Linked Person', department: 'Content', designation: 'Writer', work_email: 'linked@agency.test', employee_code: null, user_id: 'u2', source_key: 'linked' },
    ] });
  }
  return Response.json({ error: 'not found' }, { status: 404 });
}) as typeof fetch;

const auth = await import('../src/data/authClient.ts');
const { accountView, resetAccountResources } = await import('../src/pages/account.ts');

const route = (path: string) => ({ path, parts: path.split('/').filter(Boolean), query: {} });
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const render = (path: string) => accountView(route(path)).page.s;

function signInAs(me: unknown) {
  mePayload = me;
  resetAccountResources();
  (g.sessionStorage as MemoryStorage).setItem('sutram.auth.session.v1', JSON.stringify({
    accessToken: 'user-access-token', refreshToken: 'r', expiresAt: Math.floor(Date.now() / 1000) + 3600, userId: 'u1', email: 'admin@agency.test',
  }));
  auth.configureAuth({ mode: 'production', supabaseUrl: 'https://ref.supabase.co', anonKey: 'anon' });
}

const adminMe = {
  user: { id: 'u1', email: 'admin@agency.test' },
  profile: { name: 'Asha Admin', phone: '', active: true },
  platformOwner: false,
  agencies: [{ agencyId: AGENCY, agencyName: 'Test Agency', agencyStatus: 'Active', logoUrl: '', role: 'super_admin', department: 'Management', status: 'active' }],
  clients: [],
  pendingInvitations: [{ id: 'c8c0f0b2-7b6f-4e51-95bd-8191b2c0397a', agencyId: 'other', agencyName: 'Second Agency', inviteType: 'employee', clientName: '', role: 'seo_exec', expiresAt: new Date(Date.now() + 3600_000).toISOString() }],
};

test('public screens: unified sign-in, a separate Product Owner sign-in, and agency registration', () => {
  auth.configureAuth({ mode: 'production', supabaseUrl: 'https://ref.supabase.co', anonKey: 'anon' });
  const login = render('login');
  assert.doesNotMatch(login,/Agency Login|Client Login|acct.portal/);
  assert.match(login,/Start Free Trial/);
  assert.match(login,/autocomplete="current-password"/);
  assert.match(login,/acct.reveal/);
  assert.doesNotMatch(login, /Product Owner/);
  assert.doesNotMatch(login, /demo1234|Demo@123|local rehearsal/i);
  const owner = render('product-owner/login');
  assert.match(owner, /Product Owner sign-in/);
  assert.doesNotMatch(owner, /Client Login/);
  assert.match(render('register'), /Create your account/);
  assert.doesNotMatch(render('register'), /Research my website/);
});

test('a misconfigured production server shows sign-in as unavailable', () => {
  auth.configureAuth({ mode: 'unavailable', error: 'Production Supabase account services are not completely configured.' });
  assert.match(render('login'), /Sign-in is temporarily unavailable/);
});

test('signed-in agency Super Admin sees access, pending invitations and team management', async () => {
  signInAs(adminMe);
  assert.match(render('account'), /Loading your access/);
  await settle();
  const home = render('account');
  assert.match(home, /Welcome, Asha/);
  assert.match(home, /Test Agency/);
  assert.match(home, /Manage team/);
  assert.match(home, /Second Agency/);
  assert.match(home, /data-act="acct.accept"/);
  assert.ok(apiCalls.every((call) => call.auth === 'Bearer user-access-token'));
});

test('Employee Master escapes imported names and offers invitations only for unlinked rows with an email', async () => {
  signInAs(adminMe);
  render(`agency/${AGENCY}/employees`);
  await settle();
  render(`agency/${AGENCY}/employees`);
  await settle();
  const page = render(`agency/${AGENCY}/employees`);
  assert.match(page, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(page, /<script>alert/);
  assert.equal((page.match(/data-act="acct.inviteEmployee" data-agency="[^"]+" data-id="e1"/g) || []).length, 1);
  assert.doesNotMatch(page, /data-id="e2"/);
  assert.match(page, /Import only fictional test records/);
});

test('a non-admin employee cannot open agency administration, and nobody but the owner sees Agency Master', async () => {
  signInAs({ ...adminMe, pendingInvitations: [], agencies: [{ ...adminMe.agencies[0], role: 'seo_exec' }] });
  render('account');
  await settle();
  assert.match(render(`agency/${AGENCY}/employees`), /do not have Super Admin access/);
  const platform = render('platform/agencies');
  assert.doesNotMatch(platform, /Registration requests/);
  assert.doesNotMatch(platform, /Agency Master/);
});

test('a deactivated profile is refused', async () => {
  signInAs({ ...adminMe, profile: { name: 'Gone', phone: '', active: false } });
  render('account');
  await settle();
  assert.match(render('account'), /has been deactivated/);
});

test('"Forgot password?" opens the reset form in place and never navigates to another sign-in page', async () => {
  await auth.signOut();
  resetAccountResources();
  for (const path of ['login', 'product-owner/login']) {
    const page = render(path);
    const link = page.match(/<a[^>]*data-act="acct\.forgot"[^>]*>/)?.[0] || '';
    assert.ok(link, `${path} has a Forgot password link`);
    assert.doesNotMatch(link, /href=/, `${path}: the link must not change the page`);
    assert.match(link, /role="button"/);
  }
});

test('bulk import shows the target agency, record count and staging status, and needs the agency name typed', async () => {
  auth.configureAuth({ mode: 'production', supabaseUrl: 'https://ref.supabase.co', anonKey: 'anon', environment: 'staging' });
  signInAs(adminMe);
  render('account');
  await settle();
  const ui = (await import('../src/app/core.ts')).ui;
  ui.view[`acct-import-${AGENCY}`] = {
    fileName: 'sample-test-employees.csv', problems: [],
    rows: [1, 2, 3].map((n) => ({ name: `Test Employee ${n}`, department: 'SEO', designation: 'Executive', workEmail: `t${n}@example.com`, employeeCode: `TEST-00${n}`, sourceKey: `test-00${n}` })),
  };
  const page = render(`agency/${AGENCY}/employees`);
  assert.match(page, /Confirm this import/);
  assert.match(page, new RegExp(`Target agency:</strong> ${adminMe.agencies[0].agencyName}`));
  assert.match(page, new RegExp(AGENCY));
  assert.match(page, /Employee records:<\/strong> 3/);
  assert.match(page, /STAGING, for testing only/);
  assert.match(page, /name="confirmAgency"/);
  assert.match(page, /are test records only/);
  ui.view[`acct-import-${AGENCY}`] = null;
});

test('enabled secure project page uses agency repository, escapes titles and preserves navigation', async () => {
  signInAs(adminMe);
  auth.configureAuth({ ...auth.accountConfig(), operations: true });
  const page = 'agency/' + AGENCY + '/projects';
  render(page);
  await settle();
  render(page);
  await settle();
  render(page);
  await settle();
  const result = render(page);
  assert.match(result, /&lt;Synthetic&gt;/);
  assert.match(result, /Save draft/);
  assert.match(result, /Manage client access/);
  assert.match(result, /Activate/);
  assert.ok(apiCalls.some(call => call.url.includes('operations?agency=' + AGENCY + '&collection=projects')));
});
