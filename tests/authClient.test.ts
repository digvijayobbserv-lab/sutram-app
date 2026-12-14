import test from 'node:test';
import assert from 'node:assert/strict';

class MemoryStorage {
  data = new Map<string, string>();
  getItem(key: string) { return this.data.has(key) ? this.data.get(key)! : null; }
  setItem(key: string, value: string) { this.data.set(key, String(value)); }
  removeItem(key: string) { this.data.delete(key); }
  clear() { this.data.clear(); }
}

const g = globalThis as Record<string, unknown>;
const session = new MemoryStorage();
const local = new MemoryStorage();
let replacedUrl = '';
g.sessionStorage = session;
g.localStorage = local;
g.history = { replaceState: (_s: unknown, _t: string, url: string) => { replacedUrl = url; } };
function setLocation(hash: string, search = '') {
  g.location = { hash, search, pathname: '/tool.html', origin: 'https://app.sutram.test' };
}
setLocation('');

const auth = await import('../src/data/authClient.ts');

function jwt(claims: Record<string, unknown>): string {
  const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${b64({ alg: 'HS256' })}.${b64(claims)}.signature`;
}

test('account mode: no account API keeps the local rehearsal', async () => {
  assert.deepEqual(await auth.detectAccountMode((async () => { throw new TypeError('offline'); }) as typeof fetch), { mode: 'local' });
  assert.deepEqual(await auth.detectAccountMode((async () => new Response('<html>Not found</html>', { status: 404 })) as typeof fetch), { mode: 'local' });
  assert.deepEqual(await auth.detectAccountMode((async () => Response.json({ mode: 'local' })) as typeof fetch), { mode: 'local' });
});

test('account mode: production uses only the public URL and anon key', async () => {
  const cfg = await auth.detectAccountMode((async () => Response.json({ mode: 'production', supabaseUrl: 'https://ref.supabase.co/', anonKey: 'anon' })) as typeof fetch);
  assert.deepEqual(cfg, { mode: 'production', supabaseUrl: 'https://ref.supabase.co', anonKey: 'anon', environment: 'staging' });
  const prod = await auth.detectAccountMode((async () => Response.json({ mode: 'production', supabaseUrl: 'https://ref.supabase.co', anonKey: 'anon', environment: 'production' })) as typeof fetch);
  assert.equal(prod.environment, 'production', 'only an explicit production answer leaves staging');
});

test('account mode: a misconfigured production server fails closed', async () => {
  const cfg = await auth.detectAccountMode((async () => Response.json({ error: 'Production Supabase account services are not completely configured.' }, { status: 503 })) as typeof fetch);
  assert.equal(cfg.mode, 'unavailable');
});

test('invite redirect stores a tab-only session and removes tokens from the address bar', () => {
  const invitationId = 'c8c0f0b2-7b6f-4e51-95bd-8191b2c0397a';
  const access = jwt({ sub: 'user-1', email: 'New@Agency.test' });
  setLocation(`#access_token=${access}&refresh_token=refresh-1&expires_in=3600&token_type=bearer&type=invite`, `?invitation=${invitationId}`);
  const redirect = auth.consumeAuthRedirect();
  assert.equal(redirect?.type, 'invite');
  assert.equal(redirect?.invitationId, invitationId);
  assert.equal(auth.currentSession()?.userId, 'user-1');
  assert.equal(auth.currentSession()?.email, 'new@agency.test');
  assert.ok(session.getItem('sutram.auth.session.v1'));
  assert.equal(local.getItem('sutram.auth.session.v1'), null);
  assert.equal(replacedUrl, '/tool.html#/auth/continue');
  assert.doesNotMatch(replacedUrl, /access_token|refresh|invitation/);
});

test('an expired email link reports its error and creates no session', async () => {
  await auth.signOut();
  setLocation('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  const redirect = auth.consumeAuthRedirect();
  assert.match(redirect?.error || '', /expired/);
  assert.equal(auth.currentSession(), null);
});

test('verification errors and incomplete callbacks are scrubbed without accepting a session', () => {
  setLocation('#access_token=unused&refresh_token=unused', '?error=access_denied&error_code=otp_expired');
  assert.match(auth.consumeAuthRedirect()?.error || '', /expired/);
  assert.equal(auth.currentSession(), null);
  assert.equal(replacedUrl, '/tool.html#/auth/continue');
  setLocation('#access_token=partial');
  assert.match(auth.consumeAuthRedirect()?.error || '', /incomplete/);
  assert.equal(auth.currentSession(), null);
});

test('malformed invitation or registration IDs are ignored', () => {
  setLocation('#/login', '?invitation=../../etc&registration=not-a-uuid');
  const redirect = auth.consumeAuthRedirect();
  assert.equal(redirect?.invitationId, '');
  assert.equal(redirect?.registrationId, '');
});

test('ordinary app routes are not treated as auth redirects', () => {
  setLocation('#/projects/abc');
  assert.equal(auth.consumeAuthRedirect(), null);
});
