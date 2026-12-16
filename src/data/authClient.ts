// Supabase Auth for the production account mode (no SDK; calls the Auth REST API directly).
// The browser only ever holds the public project URL, the public anon key and the signed-in
// user's own tokens. All account writes go through /api/accounts, which re-verifies the token.
import { AppError } from './store.ts';

export type AccountMode = 'local' | 'production' | 'unavailable';
export type AccountEnvironment = 'staging' | 'production';
export interface AccountConfig { mode: AccountMode; supabaseUrl?: string; anonKey?: string; error?: string; operations?: boolean; environment?: AccountEnvironment }
export interface AuthSession { accessToken: string; refreshToken: string; expiresAt: number; userId: string; email: string }
export interface AuthRedirect { type: string; invitationId: string; registrationId: string; error: string }

const SESSION_KEY = 'sutram.auth.session.v1';
let config: AccountConfig = { mode: 'local' };
let session: AuthSession | null = null;
let refreshing: Promise<AuthSession | null> | null = null;

// Only an explicit local server may enable the isolated rehearsal.
export async function detectAccountMode(fetcher: typeof fetch = fetch): Promise<AccountConfig> {
  const unavailable:AccountConfig={mode:'unavailable',error:'Account services are unavailable. Check your connection and reload.'};
  let res: Response;
  try {
    res = await fetcher('/api/accounts/config', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
  } catch {
    return unavailable;
  }
  let body: { mode?: string; supabaseUrl?: string; anonKey?: string; error?: string; operations?: boolean; environment?: string } | null = null;
  try { body = await res.json(); } catch { body = null; }
  if (res.ok && body?.mode === 'production' && body.supabaseUrl && body.anonKey) {
    return {
      mode: 'production', supabaseUrl: body.supabaseUrl.replace(/\/+$/, ''), anonKey: body.anonKey,
      ...(body.operations === true ? { operations: true } : {}),
      // Anything other than an explicit production answer is treated as staging (test records only).
      environment: body.environment === 'production' ? 'production' : 'staging',
    };
  }
  if (res.status === 503 && body?.error) return { mode: 'unavailable', error: body.error };
  if(res.ok&&body?.mode==='local'&&['localhost','127.0.0.1'].includes(location.hostname))return {mode:'local'};
  return unavailable;
}

export function configureAuth(next: AccountConfig): void {
  config = next;
  session = readStoredSession();
}

export function accountConfig(): AccountConfig {
  return config;
}

export function currentSession(): AuthSession | null {
  return session;
}

const rememberedKey='sutram.remember.v2';
const cookieSession='http-only';
async function device(action:string,token?:string):Promise<AuthSession|null>{
  const result=await fetch('/api/accounts/remember?action='+action,{method:'POST',credentials:'same-origin',
    cache:'no-store',redirect:'error',headers:{'X-Sutram-Session':'1',...(token?{'X-Session-Refresh':token}:{})}});
  if(!result.ok||action==='clear')return null;
  const body=await result.json();
  return sessionFrom({...body,refresh_token:cookieSession});
}

function remembered(){
  try{return localStorage.getItem(rememberedKey)==='yes';}catch{return false;}
}
export async function resumeRemembered(){
  if(session||config.mode!=='production'||!remembered())return;
  const next=await device('renew').catch(()=>null);
  if(next)storeSession(next);
}
function readStoredSession(): AuthSession | null {
  try {localStorage.removeItem(SESSION_KEY);} catch { /* blocked persistent storage */ }
  try {
    const parsed=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null') as AuthSession;
    if(parsed?.accessToken&&parsed.refreshToken&&parsed.userId)return parsed;
  } catch { /* unavailable tab storage */ }
  return null;
}
function storeSession(next:AuthSession|null,_remember?:boolean) {
  session=next;
  try {
    sessionStorage.removeItem(SESSION_KEY);
    if(next)sessionStorage.setItem(SESSION_KEY,JSON.stringify(next));
  }catch { /* memory-only when storage is blocked */ }
}

function authUrl(path: string): string {
  if (config.mode !== 'production' || !config.supabaseUrl) throw new AppError('Account services are not available.', 'auth');
  return `${config.supabaseUrl}/auth/v1${path}`;
}

async function authRequest(path: string, init: RequestInit & { token?: string } = {}): Promise<any> {
  const { token, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(authUrl(path), {
      ...rest,
      headers: {
        apikey: config.anonKey || '',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(rest.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
  } catch {
    throw new AppError('Could not reach Sutram account services. Check your connection and try again.', 'network');
  }
  let body: any = null;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok) throw new AppError(authMessage(res.status, body), res.status === 401 || res.status === 400 ? 'auth' : 'validation');
  return body;
}

function authMessage(status: number, body: any): string {
  const code = String(body?.error_code || body?.code || body?.error || '');
  if (code === 'invalid_credentials' || code === 'invalid_grant') return 'Incorrect email or password.';
  if (code === 'email_not_confirmed') return 'Verify your email address first. Open the link in the email Sutram sent you.';
  if (code === 'weak_password') return String(body?.msg || 'Choose a stronger password.');
  if (code === 'over_email_send_rate_limit' || status === 429) return 'Too many attempts. Wait a minute and try again.';
  if (code === 'same_password') return 'Choose a password that is different from your current one.';
  return String(body?.msg || body?.error_description || 'The account request was not accepted.');
}

function sessionFrom(body: any): AuthSession {
  const expiresIn = Number(body?.expires_in || 3600);
  const expiresAt = Number(body?.expires_at) || Math.floor(Date.now() / 1000) + expiresIn;
  if (!body?.access_token || !body?.refresh_token || !body?.user?.id) throw new AppError('Sign-in returned an incomplete session.', 'auth');
  return {
    accessToken: String(body.access_token),
    refreshToken: String(body.refresh_token),
    expiresAt,
    userId: String(body.user.id),
    email: String(body.user.email || '').toLowerCase(),
  };
}

export async function signIn(email: string, password: string, remember: boolean): Promise<AuthSession> {
  const body = await authRequest('/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
  let next=sessionFrom(body);
  if(remember){
    const rotated=await device('start',next.refreshToken).catch(()=>null);
    if(!rotated||rotated.userId!==next.userId)throw new AppError('Could not remember this device. Sign in without Remember me.');
    next=rotated;
    localStorage.setItem(rememberedKey,'yes');
  }else if(remembered()){
    localStorage.removeItem(rememberedKey);
    await device('clear').catch(()=>null);
  }
  storeSession(next);
  return next;
}

export async function refreshSession(): Promise<AuthSession | null> {
  if (!session) return null;
  const initial=session;
  refreshing ||= (async () => {
    try {
      const next=initial.refreshToken===cookieSession?await device('renew'):
        sessionFrom(await authRequest('/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:initial.refreshToken})}));
      if(initial!==session)return null;
      if(!next||next.userId!==initial.userId)throw Error();
      storeSession(next);
      return next;
    }catch{
      if(session===initial)storeSession(null);
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function validAccessToken(): Promise<string | null> {
  if (!session) return null;
  if (session.expiresAt - 60 > Date.now() / 1000) return session.accessToken;
  return (await refreshSession())?.accessToken || null;
}

export async function signOut(): Promise<void> {
  const token = session?.accessToken;
  storeSession(null);
  if(remembered()){
    localStorage.removeItem(rememberedKey);
    await device('clear').catch(()=>null);
  }
  if (token) {
    try { await authRequest('/logout?scope=local', { method: 'POST', token }); } catch { /* local sign-out already done */ }
  }
}

/** Creates the administrator login for an agency registration and sends Supabase's verification email. */
export async function signUpForRegistration(email: string, password: string, registrationId: string, redirectTo: string, administrator='', selectedPlan='Trial'): Promise<{ existingAccount: boolean }> {
  const body = await authRequest(`/signup?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase(), password, data: administrator?{trial_admin:administrator,selected_plan:selectedPlan}:{ registration_id: registrationId } }),
  });
  // With email confirmation enabled, an already-registered address returns a user with no identities.
  const identities = body?.identities ?? body?.user?.identities;
  return { existingAccount: Array.isArray(identities) && identities.length === 0 };
}

export async function requestPasswordRecovery(email: string, redirectTo: string): Promise<void> {
  await authRequest(`/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: 'POST',
    body: JSON.stringify({ email: email.trim().toLowerCase() }),
  });
}

export async function updatePassword(password: string): Promise<void> {
  const token = await validAccessToken();
  if (!token) throw new AppError('Your session has expired. Open the email link again or sign in.', 'auth');
  await authRequest('/user', { method: 'PUT', token, body: JSON.stringify({ password }) });
}

export function appUrl(params: Record<string, string> = {}): string {
  const url = new URL('/tool.html', location.origin);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

/**
 * Reads a Supabase email-link redirect (`#access_token=…&type=invite`, or `#error=…`) and the
 * Sutram query parameters, stores the session, and removes every token from the address bar.
 */
export function consumeAuthRedirect(): AuthRedirect | null {
  const hash = location.hash.replace(/^#/, '');
  const query = new URLSearchParams(location.search);
  const invitationId = query.get('invitation') || '';
  const registrationId = query.get('registration') || '';
  const isAuthFragment = /(^|&)(access_token|refresh_token|error|error_code)=/.test(hash);
  const queryError = query.has('error') || query.has('error_code');
  if (!isAuthFragment && !queryError && !invitationId && !registrationId) return null;
  const params = new URLSearchParams(isAuthFragment ? hash : '');
  const redirect: AuthRedirect = {
    type: params.get('type') || '',
    invitationId: /^[0-9a-f-]{36}$/i.test(invitationId) ? invitationId : '',
    registrationId: /^[0-9a-f-]{36}$/i.test(registrationId) ? registrationId : '',
    error: '',
  };
  const problem = queryError ? query : params;
  if (problem.has('error') || problem.has('error_code')) {
    redirect.error = problem.get('error_code') === 'otp_expired'
      ? 'This email link is invalid or expired'
      : 'The email link could not be verified';
  } else if (isAuthFragment && (!params.get('access_token') || !params.get('refresh_token'))) {
    redirect.error = 'The sign-in link is incomplete. Open the original link in your email';
  } else if (params.get('access_token') && params.get('refresh_token')) {
    const expiresIn = Number(params.get('expires_in') || 3600);
    const claims = decodeClaims(params.get('access_token')!);
    storeSession({
      accessToken: params.get('access_token')!,
      refreshToken: params.get('refresh_token')!,
      expiresAt: Number(params.get('expires_at')) || Math.floor(Date.now() / 1000) + expiresIn,
      userId: String(claims.sub || ''),
      email: String(claims.email || '').toLowerCase(),
    }, false);
  }
  history.replaceState(null, '', `${location.pathname}#/auth/continue`);
  return redirect;
}

function decodeClaims(token: string): Record<string, unknown> {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '=')));
  } catch {
    return {};
  }
}

/** Calls the Sutram account API with the user's access token, refreshing it once if needed. */
export async function accountApi<T>(path: string, init: { method?: string; body?: unknown; pdf?: File; signal?: AbortSignal } = {}): Promise<T> {
  const send = async (token: string | null) => {
    try {
      return await fetch(`/api/accounts${path}`, {
        method: init.method || 'GET',
        signal: init.signal ?? AbortSignal.timeout(15000),
        headers: {
          Accept: 'application/json',
          ...(init.pdf ? {'Content-Type':'application/pdf'} : init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(init.pdf ? {body:init.pdf} : init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      });
    } catch {
      throw new AppError('Could not reach Sutram account services. Check your connection and try again.', 'network');
    }
  };
  let token = await validAccessToken();
  let res = await send(token);
  if (res.status === 401 && token) {
    token = (await refreshSession())?.accessToken || null;
    if (token) res = await send(token);
  }
  let body: any = null;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok) throw new AppError(body?.error || `Account request failed (HTTP ${res.status}).`, res.status === 401 ? 'auth' : 'validation');
  return body as T;
}
