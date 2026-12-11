// Every AI request goes through here, so the server's AI guard (server/aiGuard.ts) can identify
// the agency and, in production account mode, verify the signed-in user. The server never trusts
// these headers alone: with Supabase accounts it checks the bearer token and the membership.
import { me } from './core.ts';
import { validAccessToken } from '../data/authClient.ts';

export async function aiFetch(path: string, body: unknown): Promise<Response> {
  const user = me();
  const token = await validAccessToken().catch(() => null);
  return fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      'X-Sutram-Agency': user?.agencyId || 'platform',
      'X-Sutram-User': user?.id || '',
      'X-Sutram-Role': user?.role || '',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}
