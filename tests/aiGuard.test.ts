import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAiGuard } from '../server/aiGuard.ts';

const local = (extra: Record<string, string> = {}, remoteAddress = '127.0.0.1') => ({
  remoteAddress,
  headers: { host: 'localhost:5174', origin: 'http://localhost:5174', 'x-sutram-agency': 'agn_test1', 'x-sutram-user': 'usr_1', 'x-sutram-role': 'super_admin', ...extra },
});

test('AI guard: same-origin, agency, loopback and role checks in local rehearsal', async () => {
  const g = createAiGuard({ mode: 'local' });
  const ok = await g.authorize(local(), 'onboard');
  assert.ok(ok.ok);
  if (ok.ok) { assert.equal(ok.caller.tenant, 'agn_test1'); ok.release(); }
  const cross = await g.authorize(local({ origin: 'https://evil.example' }), 'onboard');
  assert.deepEqual([cross.ok, !cross.ok && cross.status], [false, 403]);
  const fetchSite = await g.authorize(local({ origin: '', 'sec-fetch-site': 'cross-site' }), 'onboard');
  assert.equal(fetchSite.ok, false);
  const noOrigin = await g.authorize(local({ origin: '' }), 'onboard');
  assert.equal(noOrigin.ok, false, 'scripts without an Origin are refused');
  const noAgency = await g.authorize(local({ 'x-sutram-agency': '' }), 'onboard');
  assert.deepEqual([noAgency.ok, !noAgency.ok && noAgency.status], [false, 400]);
  const remote = await g.authorize(local({}, '192.168.1.20'), 'onboard');
  assert.deepEqual([remote.ok, !remote.ok && remote.status], [false, 403]);
  const writer = await g.authorize(local({ 'x-sutram-role': 'content_exec' }), 'onboard');
  assert.deepEqual([writer.ok, !writer.ok && writer.status], [false, 403]);
  const noRole = await g.authorize(local({ 'x-sutram-role': '' }), 'onboard');
  assert.equal(noRole.ok, false);
  const qa = await g.authorize(local({ 'x-sutram-role': 'qa_exec' }), 'qa');
  assert.ok(qa.ok);
});

test('AI guard: per-minute, daily and concurrency limits are per agency', async () => {
  let t = Date.parse('2026-12-11T10:00:00Z');
  const g = createAiGuard({ mode: 'local', perMinute: 2, perDay: 3, maxConcurrent: 5, now: () => t });
  const a = await g.authorize(local(), 'onboard');
  const b = await g.authorize(local(), 'onboard');
  const c = await g.authorize(local(), 'onboard');
  assert.ok(a.ok && b.ok);
  assert.deepEqual([c.ok, !c.ok && c.status], [false, 429], 'third call in a minute is refused');
  const other = await g.authorize(local({ 'x-sutram-agency': 'agn_other' }), 'onboard');
  assert.ok(other.ok, 'another agency has its own allowance');
  t += 61_000;
  assert.ok((await g.authorize(local(), 'onboard')).ok);
  t += 61_000;
  const day = await g.authorize(local(), 'onboard');
  assert.equal(day.ok, false, 'daily allowance of 3 used');
  assert.match(!day.ok ? day.error : '', /allowance/);
  t += 24 * 3600_000;
  assert.ok((await g.authorize(local(), 'onboard')).ok, 'resets the next day');

  const busy = createAiGuard({ mode: 'local', maxConcurrent: 1 });
  const first = await busy.authorize(local(), 'onboard');
  assert.ok(first.ok);
  const second = await busy.authorize(local({ 'x-sutram-user': 'usr_2' }), 'onboard');
  assert.equal(second.ok, false);
  if (first.ok) first.release();
  assert.ok((await busy.authorize(local({ 'x-sutram-user': 'usr_2' }), 'onboard')).ok);
});

test('AI guard: production needs a verified session and membership in that agency', async () => {
  const agency = '11111111-2222-3333-4444-555555555555';
  const seen: string[] = [];
  const g = createAiGuard({
    mode: 'production',
    verify: async (auth, agencyId) => {
      seen.push(agencyId);
      if (auth !== 'Bearer good') return { status: 401, error: 'Sign in with a verified Sutram account.' };
      return agencyId === agency ? { id: 'u1', role: 'account_manager' } : { status: 403, error: 'You do not have access to this agency.' };
    },
  });
  const req = (auth: string, agencyId = agency) => ({ remoteAddress: '203.0.113.5', headers: { host: 'app.example', origin: 'https://app.example', 'x-sutram-agency': agencyId, 'x-sutram-role': 'super_admin', ...(auth ? { authorization: auth } : {}) } });
  const none = await g.authorize(req(''), 'onboard');
  assert.deepEqual([none.ok, !none.ok && none.status], [false, 401]);
  const bad = await g.authorize(req('Bearer bad'), 'onboard');
  assert.deepEqual([bad.ok, !bad.ok && bad.status], [false, 401]);
  const otherAgency = await g.authorize(req('Bearer good', '99999999-2222-3333-4444-555555555555'), 'onboard');
  assert.deepEqual([otherAgency.ok, !otherAgency.ok && otherAgency.status], [false, 403]);
  const ok = await g.authorize(req('Bearer good'), 'onboard');
  assert.ok(ok.ok);
  if (ok.ok) assert.equal(ok.caller.role, 'account_manager', 'the role comes from the server, not the browser header');
  assert.ok(seen.length >= 3);
});
