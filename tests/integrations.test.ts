import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getIntegrationStatus,
  sendTeamsWebhook,
  sendResendEmail,
  buildGoogleOAuthUrl,
  exchangeGoogleOAuthCode,
} from '../server/integrations.ts';

test('getIntegrationStatus reports boolean flags without exposing secrets', () => {
  const status = getIntegrationStatus({
    TEAMS_WEBHOOK_URL: 'https://outlook.office.com/webhook/abc',
    RESEND_API_KEY: 're_test_123',
    GOOGLE_CLIENT_ID: 'client-id',
    GOOGLE_CLIENT_SECRET: 'client-secret',
  });
  assert.deepEqual(status, {
    teamsConfigured: true,
    resendConfigured: true,
    googleConfigured: true,
  });

  const empty = getIntegrationStatus({
    TEAMS_WEBHOOK_URL: 'http://insecure.local',
    RESEND_API_KEY: '',
    GOOGLE_CLIENT_ID: 'only-id',
  });
  assert.deepEqual(empty, {
    teamsConfigured: false,
    resendConfigured: false,
    googleConfigured: false,
  });
});

test('sendTeamsWebhook posts MessageCard payload to https webhook', async () => {
  let calledUrl = '';
  let calledMethod = '';
  const res = await sendTeamsWebhook({
    webhookUrl: 'https://example.webhook.office.com/webhookb2/test',
    title: 'Test Alert',
    text: 'Hello Teams',
    fetcher: async (url, init) => {
      calledUrl = String(url);
      calledMethod = String(init?.method || '');
      return new Response('1', { status: 200 });
    },
  });
  assert.equal(res.ok, true);
  assert.equal(calledUrl, 'https://example.webhook.office.com/webhookb2/test');
  assert.equal(calledMethod, 'POST');
});

test('sendResendEmail posts to Resend API with bearer key', async () => {
  let authHeader = '';
  const res = await sendResendEmail({
    apiKey: 're_test_key',
    to: 'user@example.com',
    fetcher: async (_url, init) => {
      const headers = init?.headers as Record<string, string>;
      authHeader = headers.Authorization;
      return new Response(JSON.stringify({ id: 'email_123' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  assert.equal(res.ok, true);
  assert.equal(res.id, 'email_123');
  assert.equal(authHeader, 'Bearer re_test_key');
});

test('buildGoogleOAuthUrl and exchangeGoogleOAuthCode work with valid config', async () => {
  const authUrl = buildGoogleOAuthUrl({
    clientId: '123.apps.googleusercontent.com',
    redirectUri: 'https://sutram-app.vercel.app/api/integrations/google/callback',
    state: 'agency-1',
  });
  assert.ok(authUrl.startsWith('https://accounts.google.com/o/oauth2/v2/auth?'));
  assert.ok(authUrl.includes('123.apps.googleusercontent.com'));

  const token = await exchangeGoogleOAuthCode({
    clientId: 'cid',
    clientSecret: 'csec',
    code: 'auth-code',
    redirectUri: 'https://sutram-app.vercel.app/api/integrations/google/callback',
    fetcher: async () =>
      new Response(JSON.stringify({ scope: 'openid email', token_type: 'Bearer' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
  });
  assert.equal(token.ok, true);
  assert.equal(token.tokenType, 'Bearer');
});
