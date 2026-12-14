import {operationDesk,deskAction,suggestOpening} from './operationDesk.ts';
import {managedProjects} from './managedProjects.ts';
import {agencyPath,destinations,landing,legacySignIn} from '../core/workspaces.ts';
// Production account mode (Supabase Auth + /api/accounts). Active only when the server reports
// SUTRAM_AUTH_MODE=production. The local rehearsal app is untouched and used otherwise.
//
// The staging pilot uses authenticated repositories.
import {liveReport} from './liveInsights.ts';
import {liveFinance} from './liveFinance.ts';
import {portfolio} from './portfolio.ts';
import {adminSections as commonSections} from '../core/trial.ts';
const adminSections=[commonSections[0],['Clients','building','','clients'],...commonSections.slice(1,6),['Growth','chart','','growth'],['Ask Sutram','search','','ask'],...commonSections.slice(6)] as const;
import {panel,openScope,seedScope,clearPilot,reviewButton,reviewing} from './pilot.ts';
import { html, raw, cx } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon, logoMark, logoFull } from '../ui/icons.ts';
import { actions, viewState, rerender, navigate, toast, openModal, closeModal, modalShell, formValues, confirmDialog, ui } from '../app/core.ts';
import type { Route } from '../app/core.ts';
import { AppError } from '../data/store.ts';
import { ROLE_LABELS } from '../core/permissions.ts';
import { field, textarea, select, formError, alertBox, pageHeader, card, badge, empty, tabs } from '../ui/components.ts';
import {
  accountApi, accountConfig, appUrl, currentSession, requestPasswordRecovery, signIn, signOut,
  signUpForRegistration, updatePassword,
} from '../data/authClient.ts';
import type { AuthRedirect } from '../data/authClient.ts';
import { readRosterFile } from '../data/rosterFile.ts';
import { registrationResearch } from '../data/websiteResearch.ts';
import {businessWebsite,stages,factLabels} from '../core/businessWebsite.ts';
import { businessSummary } from '../ui/research.ts';
import type { WebsiteResearch } from '../core/research.ts';

// ---------------------------------------------------------------- types

interface AgencyAccess { agencyId: string; agencyName: string; agencyStatus: string; logoUrl: string; role: string; department: string; status: string }
interface ClientAccess { agencyId: string; agencyName: string; agencyStatus: string; clientId: string; clientName: string; clientStatus: string; role: string; status: string }
interface PendingInvitation { id: string; agencyId: string; agencyName: string; inviteType: string; clientName: string; role: string; expiresAt: string }
export interface AccountMe {
  pilot?:boolean;
  taskAssignment?:boolean;
  user: { id: string; email: string; trialAdmin?:string };
  profile: { name: string; phone: string; active: boolean } | null;
  rights?:Record<string,{modules:string[],designation:string|null}>;
  subscriptionControls?:boolean;
  platformOwner: boolean;
  agencies: AgencyAccess[];
  clients: ClientAccess[];
  pendingInvitations: PendingInvitation[];
}
interface Registration { manual_review?:boolean; id: string; name: string; legal_name: string; website: string; industry: string; country: string; time_zone: string; currency: string; administrator_name: string; administrator_email: string; status: string; rejection_reason: string; expires_at: string; created_at: string }
interface AgencyRow { id: string; name: string; legal_name: string; website: string; country: string; currency: string; plan: string; status: string; created_at: string }
interface EmployeeRow { id: string; name: string; department: string; designation: string; work_email: string | null; employee_code: string | null; user_id: string | null; source_key: string }
interface InvitationRow { id: string; client_id: string | null; employee_id: string | null; invite_type: string; email: string; name: string; role: string; department: string; status: string; sent_at: string | null; expires_at: string | null; accepted_at: string | null; created_at: string }
interface ClientRow { id: string; name: string; legal_name: string; website: string; industry: string; country: string; status: string }
type Portal = 'public' | 'owner';

const EMPLOYEE_ROLES = [
  'super_admin', 'cod', 'finance_lead', 'account_manager', 'project_manager', 'seo_tl', 'content_tl', 'tech_tl', 'outreach_tl',
  'seo_exec', 'content_exec', 'tech_exec', 'outreach_exec', 'qa_exec', 'finance_exec', 'reddit_exec',
  'scrub_exec', 'people_exec',
] as const;
const CLIENT_ROLES = ['client_admin', 'client_viewer'] as const;
const PENDING_REGISTRATION_KEY = 'sutram.pending.registration';
import { operationalRepository } from '../data/operations.ts';
import { taskAccess, taskRows, taskPanel, taskAction } from './liveTasks.ts';
import { projectLimit } from '../core/trial.ts';

const roleLabel = (role: string) => role==='cod'?'COD':role==='finance_lead'?'Finance Lead':(ROLE_LABELS as Record<string, string>)[role] || role;
const roleOptions = (roles: readonly string[]): [string, string][] => roles.map((role) => [role, roleLabel(role)]);
const dateText = (value: string | null | undefined) => value ? new Date(value).toLocaleString() : '—';

const STATUS_TONES: Record<string, string> = {
  active: 'green', Active: 'green', accepted: 'green', activated: 'green', email_verified: 'sky',
  sent: 'sky', draft: 'gray', awaiting_email: 'amber', send_failed: 'red', revoked: 'gray',
  expired: 'gray', rejected: 'red', suspended: 'red', Suspended: 'red', Inactive: 'gray',
};
const STATUS_LABELS: Record<string, string> = {
  awaiting_email: 'Awaiting email verification', email_verified: 'Verified, awaiting review', send_failed: 'Send failed',
};
const statusBadge = (status: string) => badge(STATUS_LABELS[status] || status.charAt(0).toUpperCase() + status.slice(1), STATUS_TONES[status] || 'gray');

// ---------------------------------------------------------------- async resources

type Resource<T> = { status: 'loading' | 'ready' | 'error'; data?: T; error?: string };
const resources = new Map<string, Resource<unknown>>();

function resource<T>(key: string, load: () => Promise<T>): Resource<T> {
  let entry = resources.get(key) as Resource<T> | undefined;
  if (!entry) {
    entry = { status: 'loading' };
    resources.set(key, entry);
    load().then(
      (data) => { if (resources.get(key) !== entry) return; resources.set(key, { status: 'ready', data }); rerender(); },
      (error) => {
        if (resources.get(key) !== entry) return;
        resources.set(key, { status: 'error', error: error instanceof Error ? error.message : 'Could not load this information.' });
        if (error instanceof AppError && error.code === 'auth' && !currentSession()) navigate('#/login');
        rerender();
      },
    );
  }
  return entry;
}

function invalidate(prefix = ''): void {
  for (const key of [...resources.keys()]) if (key.startsWith(prefix)) resources.delete(key);
}

/** Clears cached account data (used on sign-out and by tests). */
export function resetAccountResources(): void {
  delete ui.view['acct-register'];
  clearPilot();
  invalidate();
}

function loading(label = 'Loading…'): Raw {
  return html`<div class="page"><p class="muted" role="status">${label}</p></div>`;
}

// ---------------------------------------------------------------- redirect state

let pendingRedirect: AuthRedirect | null = null;
let redirectHandled = false;
const continueState = { message: '', error: '' };

export function setAuthRedirect(redirect: AuthRedirect | null): void {
  pendingRedirect = redirect;
  redirectHandled = false;
}

async function processRedirect(): Promise<void> {
  const redirect = pendingRedirect;
  if (!redirect) { navigate(currentSession() ? '#/account' : '#/login'); return; }
  if (redirect.error) { continueState.error = `${redirect.error}. Ask for a new link if this one has expired or was already used.`; rerender(); return; }
  if (!currentSession()) {
    if (redirect.registrationId) sessionStorage.setItem(PENDING_REGISTRATION_KEY, redirect.registrationId);
    continueState.message = 'Sign in to continue.';
    navigate('#/login');
    return;
  }
  if (redirect.type === 'invite' || redirect.type === 'recovery') { navigate('#/auth/set-password'); return; }
  try {
    if (redirect.registrationId) {
      await accountApi(`/registrations/${redirect.registrationId}/claim`, { method: 'POST', body: {} });
      sessionStorage.removeItem(PENDING_REGISTRATION_KEY);
      toast('Email verified. Sutram will review your agency registration and notify you when it is activated.', 'success');
    }
    if (redirect.invitationId) {
      await acceptInvitation(redirect.invitationId);
    }
  } catch (error) {
    toast(error instanceof Error ? error.message : 'The link could not be completed.', 'error');
  }
  pendingRedirect = null;
  invalidate();
  navigate('#/account');
}

async function acceptInvitation(invitationId: string): Promise<void> {
  const result = await accountApi<{ result: string }>(`/invitations/${invitationId}/accept`, { method: 'POST', body: {} });
  if (result.result === 'expired') throw new AppError('This invitation has expired. Ask your administrator to send a new one.');
  toast('Invitation accepted. Your access is now active.', 'success');
}

// ---------------------------------------------------------------- public pages

function brandPanel(title: string, body: string): Raw {
  return html`<section class="login-brand"><div class="login-brand-inner">
    <div class="login-logo">${logoFull()}</div>
    <h1>${title}</h1><p>${body}</p>
    <ul class="login-points">
      <li>${icon('check', 16)} Separate workspaces for every agency</li>
      <li>${icon('check', 16)} Verified access for teams and clients</li>
      <li>${icon('check', 16)} Private client approvals and reporting</li>
    </ul>
  </div></section>`;
}

function loginPage(portal: Portal): Raw {
  const s = viewState('acct-login', {email:''});
  return html`<div class="login account-login">
    ${brandPanel(portal === 'owner' ? 'Sutram Product Owner' : 'Your work, in one place', 'Sign in to open your authorized workspace.')}
    <section class="login-panel">
      <form class="login-card" data-submit="acct.login" novalidate>
        <a class="link small" href="/">← Back to website</a>
        <h2>${portal === 'owner' ? 'Product Owner sign-in' : 'Sign in to Sutram'}</h2>
        ${continueState.message ? alertBox('info', continueState.message) : ''}
        <div class="field"><label for="signin-email">Email address</label><input id="signin-email" name="email" type="email" autocomplete="username" value="${s.email}" required autofocus></div>
        <div class="field"><label for="signin-password">Password</label><div class="password-control">
          <input id="signin-password" name="password" type="password" autocomplete="current-password" required>
          <button class="btn btn-sm" type="button" data-act="acct.reveal" aria-controls="signin-password" aria-pressed="false">Show</button>
        </div></div>
        <div class="row-between"><label class="check"><input type="checkbox" name="remember"><span>Remember me</span></label><a class="link small" role="button" tabindex="0" data-act="acct.forgot">Forgot password?</a></div>
        ${formError()}<button class="btn btn-primary btn-block" type="submit">Sign in</button>
        ${portal === 'public' ? html`<p class="muted small">New to Sutram? <a class="link" href="#/register">Start Free Trial</a></p>` : ''}
        ${portal === 'owner' ? html`<p class="muted small"><a class="link" href="#/login">← Sign in</a></p>` : ''}
      </form>
    </section>
  </div>`;
}

interface RegistrationState { step:'account'|'verify'|'website'|'profile'|'services'|'review'; website:string; research:WebsiteResearch|null; researching:boolean; stage:number; researchError:string; email:string; admin:string; values:Record<string,string> }
const registrationState=()=>viewState<RegistrationState>('acct-register',{step:'account',website:'',research:null,researching:false,stage:0,researchError:'',email:'',admin:'',values:{}});

function registerPage(me?:AccountMe):Raw{
  const s=registrationState();
  if(me&&(!s.admin||s.email!==me.user.email||['account','verify'].includes(s.step))){
    s.admin=me.user.trialAdmin||'';s.email=me.user.email;s.step='website';
  }
  const v=s.values,profile=s.research?.business;
  const step=['account','verify','website','profile','services','review'].indexOf(s.step);
  const change=html`<button class="link" type="button" data-act="acct.registerRestart">Change website</button>`;
  const content=()=>{
    if(s.step==='account')return html`<h1>Create your account</h1><p>Start your agency’s free trial.</p>
      <form data-submit="acct.newTrial">
      ${field({label:'Administrator name',name:'administratorName',required:true})}
      ${field({label:'Work email',name:'administratorEmail',type:'email',required:true})}
      ${field({label:'Password (10+ characters)',type:'password',minLength:10,name:'password',required:true})}
      ${formError()}<button type="submit" class="btn btn-primary btn-block">Create account →</button></form>`;
    if(s.step==='verify')return html`<h1>Check your email</h1><p>Open the verification link sent to ${s.email}. Then sign in to continue.</p><a class="btn btn-primary" href="#/login">Sign in</a>`;
    if(s.step==='review')return html`<h1>Domain review pending</h1><p>This website restricts automated access. Sutram must review the domain before activation.</p>`;
    if(s.step==='website')return s.researching?html`<div role="status"><div class="join-spin"></div><h1>${stages[s.stage]}</h1><p>${s.website}</p><div class="join-skel"><i></i><i></i><i></i></div></div>`:
      html`<h1>Find your agency</h1><p>We’ll suggest details from your public website. Review them before continuing.</p>
        <form data-submit="acct.registerResearch" novalidate>
        ${field({label:'Agency website',name:'website',value:s.website,required:true,placeholder:'youragency.com'})}
        ${s.researchError?html`<p role="alert" class="bi-note">${s.researchError}</p>`:''}
        ${formError()}<button class="btn btn-primary btn-block" type="submit">Research my website</button>
        <button type="button" class="btn btn-block" data-act="acct.registerManual">Enter details manually</button>
        <small>Both options check your website. Access alone does not establish ownership.</small></form>`;
    if(s.step==='profile'&&profile)return html`<h1>Business profile</h1><p>${s.website} · ${change}</p>
      ${profile.limited.length?html`<small>${profile.limited[0]}</small>`:''}
      <form data-submit="acct.profileContinue">
      ${field({label:'Administrator name',name:'administratorName',value:s.admin,required:true})}
      ${['brandName','industry','country'].map(k=>field({label:factLabels[k],name:k,value:v[k],required:true}))}
      <small>Check these suggestions. Missing or conflicting fields need your input.</small>
      ${formError()}<button class="btn btn-primary btn-block" type="submit">Continue →</button>
      <details class="compact-proof"><summary>Sources</summary>${businessSummary(profile)}</details></form>`;
    const choices=[...new Set(['SEO','GEO','AEO','Reddit Marketing',...(profile?.facts.services.values||[])])];
    return html`<h1>What do you offer?</h1><p>Select your agency services. You can add more later.</p>
      <form data-submit="acct.register"><div class="service-pick">${choices.map(x=>html`<label class="check"><input type="checkbox" name="service" value="${x}" ${profile?.facts.services.values.includes(x)?'checked':''}>${x}</label>`)}</div>
      ${field({label:'Other services (comma-separated)',name:'other'})}
      ${formError()}<button class="btn btn-primary btn-block" type="submit">${profile?.limited.some(x=>x.includes('restricted'))?'Request domain review':'Activate free trial'}</button>
      <button type="button" class="link" data-act="acct.editProfile">Back to profile</button></form>`;
  };
  return html`<main class="join trial-flow"><header>${logoFull(150)}${me?html`<button class="btn btn-sm" data-act="acct.signout">Sign out</button>`:html`<a href="#/login" class="link">Sign in →</a>`}</header>
    <div class="trial-grid"><section class="join-card"><div class="join-kicker">Start Free Trial · Step ${step+1} of 6</div>
    <progress max="6" value="${step+1}"></progress>${content()}
    <p class="join-plan">One active client · Project capacity set separately (default ${projectLimit('Trial')}).</p></section>
    <aside><div class="join-kicker">Inside Sutram</div><h2>From signed scope to verified delivery</h2>
    <div class="flow-preview">${[['folder','Plan','Review purchased services and contract terms'],['users','Assign','Match work to your team’s availability'],['checkSquare','Verify','Review evidence and client approvals'],['receipt','Reconcile','Track invoices, receipts and balances']].map(([ic,label,copy])=>html`<div>${icon(ic,21)}<span><b>${label}</b><small>${copy}</small></span></div>`)}</div>
    <small>Workspace preview · Your agency starts empty.</small></aside></div></main>`;
}

async function beginResearch(el:HTMLElement,manual=false){
  const s=registrationState();
  if(s.researching)return;
  s.website=String(new FormData(el.closest('form')!).get('website')||'').trim();
  s.research=null;s.values={};s.researchError='';s.stage=0;
  try{
    s.website=businessWebsite(s.website).href;
    s.researching=true;rerender();
    const {research}=await registrationResearch(s.website,manual,n=>{
      if(s===ui.view['acct-register']&&s.stage!==n){s.stage=n;rerender();}
    });
    if(!research.business)throw Error('Incomplete profile. Retry the website check.');
    s.research=research;
    s.values=Object.fromEntries(Object.entries(research.business.facts).map(([k,f])=>[k,f.status==='Review required'&&f.values.length>1?'':f.values.join(', ')]));
    s.step='profile';
  }catch(e){s.researchError=e instanceof Error&&e.name!=='TimeoutError'?e.message:'Website check timed out. Try again or use manual entry.';}
  finally{s.researching=false;if(s===ui.view['acct-register'])rerender();}
}

function continuePage(): Raw {
  if (!redirectHandled) {
    redirectHandled = true;
    void processRedirect();
  }
  if (continueState.error) {
    return html`<div class="login">${brandPanel('Sutram', 'Secure account link')}<section class="login-panel"><div class="login-card">
      <h2>This link could not be used</h2>${alertBox('error', continueState.error)}<a class="btn btn-primary btn-block" href="#/login">Go to sign in</a></div></section></div>`;
  }
  return loading('Completing sign-in…');
}

function setPasswordPage(): Raw {
  const purpose = pendingRedirect?.type === 'recovery' ? 'Reset your password' : 'Set your password';
  return html`<div class="login">${brandPanel('Welcome to Sutram', 'Choose a password to finish setting up your account.')}
    <section class="login-panel"><form class="login-card" data-submit="acct.setPassword" novalidate>
      <h2>${purpose}</h2>
      <p class="muted small">Signed in as ${currentSession()?.email || ''}.</p>
      ${field({ label: 'New password (10+ characters)', name: 'password', type: 'password', required: true, minLength: 10, autofocus: true })}
      ${field({ label: 'Confirm new password', name: 'confirmPassword', type: 'password', required: true, minLength: 10 })}
      ${formError()}<button class="btn btn-primary btn-block" type="submit">Save password</button>
    </form></section></div>`;
}

function unavailablePage(message: string): Raw {
  return html`<div class="login">${brandPanel('Sutram', 'Account services')}<section class="login-panel"><div class="login-card">
    <h2>Sign-in is temporarily unavailable</h2>
    ${alertBox('error', message || 'Account services are not configured on this server.')}
    <p class="muted small">This server runs in production account mode but is missing its Supabase configuration, so sign-in is disabled rather than falling back to browser-only accounts.</p>
  </div></section></div>`;
}

// ---------------------------------------------------------------- signed-in shell

function accountShell(me: AccountMe, route: Route, content: Raw): Raw {
  const personal=destinations(me).filter(w=>{
    const allowed=me.rights?.[w.path.split('/')[1]]?.modules;
    return w.role!=='super_admin'&&(!me.rights||allowed?.includes(w.path.endsWith('/finance')?'finance':'projects'));
  });
  const adminAgencies = me.agencies.filter((a) => a.role === 'super_admin' && a.status === 'active' && a.agencyStatus === 'Active');
  const link = (label: string, href: string, ic: string, active: boolean) =>
    html`<a class="${cx('nav-link', active && 'active')}" href="${href}" ${active ? raw('aria-current="page"') : ''}>${icon(ic, 18)}<span class="nav-label">${label}</span></a>`;
  const path = route.path;
  return html`<div class="app account-app">
    <aside class="${cx('sidebar', ui.mobileNav && 'open')}" aria-label="Main navigation">
      <div class="brand"><a href="#/account" class="brand-link">${logoMark(30)}<span class="brand-text"><span class="brand-name">Sutram</span><span class="brand-tag">Secure accounts</span></span></a></div>
      <nav class="nav">
        ${personal.map(w=>html`<div class="nav-section"><div class="nav-heading">${w.label}</div>
          ${link(w.path.startsWith('portal/')?'Client portal':w.path.endsWith('finance')?'Finance':w.path.endsWith('department')?'Department dashboard':w.path.endsWith('client-management')?'Client management':'My Tasks','#/'+w.path,'folder',path===w.path)}
          ${w.path.startsWith('agency/')&&!w.path.endsWith('/my-tasks')?link('My Tasks','#/'+w.path.split('/').slice(0,2).join('/')+'/my-tasks','checkSquare',path===w.path.replace(/[^/]+$/,'my-tasks')):''}
          </div>`)}
        ${!adminAgencies.length||destinations(me).length>1 ? html`<div class="nav-section">${link('My access', '#/account', 'user', path === 'account')}</div>` : ''}
        ${me.platformOwner ? html`<div class="nav-section"><div class="nav-heading">Platform</div>${link('Agency Master', '#/platform/agencies', 'building', path.startsWith('platform'))}</div>` : ''}
        ${adminAgencies.map((a) => html`<div class="nav-section"><div class="nav-heading">${a.agencyName}</div>
          ${adminSections.filter(([, , ,tab])=>!me.rights||['overview','settings','employees','integrations'].includes(tab)||
            me.rights[a.agencyId]?.modules.includes(['clients','my-tasks','ask'].includes(tab)?'projects':tab==='growth'?'research':tab)).map(([label, ic, , tab]) => link(label, `#/agency/${a.agencyId}/${tab}`, ic,
            route.parts[1] === a.agencyId && (route.parts[2] === tab || (tab === 'employees' && route.parts[2]==='invitations'))))}</div>`)}
      </nav>
    </aside>${ui.mobileNav ? html`<div class="scrim" data-act="shell.mobile"></div>` : ''}
    <div class="main">
      <header class="topbar">
        <button class="icon-btn mobile-only" data-act="shell.mobile" aria-label="Open navigation">${icon('menu', 20)}</button>
        <div class="topbar-right"><span class="muted small hide-sm">${me.profile?.name || me.user.email}</span>
          <button class="btn btn-sm" data-act="acct.signout">${icon('logout', 15)} Sign out</button></div>
      </header>
      <main class="content" id="content" tabindex="-1">${content}</main>
    </div>
  </div>`;
}

function homePage(me: AccountMe): Raw {
  const activeAgencies = me.agencies.filter((a) => a.status === 'active' && a.agencyStatus==='Active');
  const activeClients = me.clients.filter((c) => c.status === 'active' && c.agencyStatus==='Active'&&c.clientStatus==='Active');
  const nothing = !me.platformOwner && !activeAgencies.length && !activeClients.length && !me.pendingInvitations.length;
  return html`<div class="page">
    ${pageHeader(`Welcome${me.profile?.name ? `, ${me.profile.name.split(' ')[0]}` : ''}`, me.user.email)}
    ${destinations(me).length>1?card('Choose a workspace',html`<div class="list">${destinations(me).map(w=>html`<a class="list-row" href="#/${w.path}">${w.label} - ${roleLabel(w.role)}</a>`)} </div>`):''}
    ${me.pendingInvitations.length ? card('Invitations waiting for you', html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Agency</th><th>Access</th><th>Expires</th><th></th></tr></thead><tbody>
      ${me.pendingInvitations.map((i) => html`<tr><td class="strong">${i.agencyName}</td><td>${roleLabel(i.role)}${i.clientName ? html`<span class="muted small block">${i.clientName}</span>` : ''}</td><td>${dateText(i.expiresAt)}</td>
        <td><button class="btn btn-primary btn-sm" data-act="acct.accept" data-id="${i.id}">Accept</button></td></tr>`)}
    </tbody></table></div>`) : ''}
    ${me.platformOwner ? card('Sutram platform', html`<p>You are a Sutram Product Owner.</p><a class="btn btn-primary" href="#/platform/agencies">Open Agency Master</a>`) : ''}
    ${activeAgencies.length ? card('Agency access', html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Agency</th><th>Role</th><th>Department</th><th>Status</th><th></th></tr></thead><tbody>
      ${activeAgencies.map((a) => html`<tr><td class="strong">${a.agencyName}</td><td>${roleLabel(a.role)}</td><td>${a.department || '—'}</td><td>${statusBadge(a.agencyStatus)}</td>
        <td>${a.role === 'super_admin' && a.agencyStatus === 'Active' ? html`<a class="btn btn-sm" href="#/agency/${a.agencyId}/overview">Open workspace</a> <a class="btn btn-sm" href="#/agency/${a.agencyId}/employees">Manage team</a>` : ''}
        ${['finance_exec','finance_lead'].includes(taskAccess(me,a.agencyId)?.role||'')?html`<a class="btn" href="#/agency/${a.agencyId}/finance">Finance</a>`:''}
        ${taskAccess(me,a.agencyId)?html`<a class="btn btn-sm" href="#/agency/${a.agencyId}/my-tasks">My Tasks</a>`:''}</td></tr>`)}
    </tbody></table></div>`) : ''}
    ${activeClients.length ? card('Client portal access', html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Company</th><th>Agency</th><th>Role</th><th>Status</th></tr></thead><tbody>
      ${activeClients.map((c) => html`<tr><td class="strong">${c.clientName}</td><td>${c.agencyName}</td><td>${roleLabel(c.role)}</td><td>${statusBadge(c.clientStatus || c.status)}${me.pilot?html`<a class="btn" href="#/portal/${c.agencyId}/${c.clientId}">Client records</a>`:''}</td></tr>`)}
    </tbody></table></div>`) : ''}
    ${nothing ? empty('No workspace access yet', 'If you registered an agency, Sutram activates it after review. Employees and clients receive access when their agency sends an invitation.', '', 'user') : ''}
  </div>`;
}

// ---------------------------------------------------------------- Product Owner

function agencyMasterPage(pilot=false,subscriptions=false): Raw {
  const res = resource('owner:agencies', () => accountApi<{ agencies: AgencyRow[]; registrations: Registration[] }>('/agencies'));
  if (res.status === 'loading') return loading();
  if (res.status === 'error') return html`<div class="page">${alertBox('error', res.error || '')}</div>`;
  const { agencies, registrations } = res.data!;
  const policy=subscriptions?resource('owner:trial-policy',()=>accountApi<{result:number}>('/trial-policy')):null;
  const pending = registrations.filter((r) => r.status === 'awaiting_email' || r.status === 'email_verified');
  const history = registrations.filter((r) => !pending.includes(r));
  return html`<div class="page">
    ${pageHeader('Agency Master', `${agencies.length} ${agencies.length === 1 ? 'agency' : 'agencies'} · ${pending.length} pending registration${pending.length === 1 ? '' : 's'}`, html`<button class="btn" data-act="acct.refresh" data-prefix="owner:">${icon('refresh', 15)} Refresh</button>`)}
    ${policy?.data?html`<details class="card"><summary class="card-body">Standard trial · ${policy.data.result} full days</summary>
      <form class="card-body" data-submit="acct.trialPolicy">
       ${field({label:'Duration for future trials (24-hour days)',name:'days',type:'number',min:1,max:365,required:true,value:String(policy.data.result)})}
       <p>Only new activations use this default. Existing subscriptions keep their expiry.</p>
       ${formError()}<button class="btn btn-primary">Save trial duration</button>
      </form></details>`:policy?.error?alertBox('warning','Trial duration settings unavailable.') :''}
    ${card('Registration requests', pending.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Agency</th><th>Administrator</th><th>Location</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      ${pending.map((r) => html`<tr><td><span class="strong">${r.name}</span><span class="muted small block">${r.legal_name} · ${r.website}</span></td>
        <td>${r.administrator_name}<span class="muted small block">${r.administrator_email}</span></td>
        <td>${r.country}<span class="muted small block">${r.time_zone} · ${r.currency}</span></td>
        <td>${statusBadge(r.status)}<span class="muted small block">${r.status === 'awaiting_email' ? `Expires ${dateText(r.expires_at)}` : `Requested ${dateText(r.created_at)}`}</span></td>
        <td><div class="page-actions">${r.status === 'email_verified' ? html`<button class="btn btn-primary btn-sm" data-act="acct.activate" data-review="${!!r.manual_review}" data-id="${r.id}" data-name="${r.name}">${r.manual_review?'Review domain & activate':'Activate'}</button>` : ''}
          <button class="btn btn-sm" data-act="acct.reject" data-id="${r.id}" data-name="${r.name}">Reject</button></div></td></tr>`)}
    </tbody></table></div>` : empty('No pending registrations', 'Agencies register at /tool.html#/register and verify their administrator email.', '', 'building'))}
    ${card('Agencies', agencies.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Agency</th><th>Country</th><th>Plan</th><th>Status</th><th>Created</th></tr></thead><tbody>
      ${agencies.map((a) => html`<tr><td><span class="strong">${a.name}</span><span class="muted small block">${a.legal_name} · ${a.website}</span></td><td>${a.country}</td><td>${a.plan}</td><td>${statusBadge(a.status)}</td><td>${dateText(a.created_at)}${pilot?panel(a.id,'owner',resource,invalidate,subscriptions):''}</td></tr>`)}
    </tbody></table></div>` : empty('No agencies yet', 'Activated registrations appear here.', '', 'building'))}
    ${history.length ? card('Closed registrations', html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Agency</th><th>Administrator</th><th>Status</th><th>Note</th></tr></thead><tbody>
      ${history.map((r) => html`<tr><td>${r.name}<span class="muted small block">${r.website}</span></td><td>${r.administrator_email}</td><td>${statusBadge(r.status)}</td><td class="muted small">${r.rejection_reason || '—'}</td></tr>`)}
    </tbody></table></div>`) : ''}
  </div>`;
}

// ---------------------------------------------------------------- Agency administration

interface ImportPreview { fileName: string; rows: { name: string; department: string; designation: string; workEmail: string; employeeCode: string; sourceKey: string }[]; problems: string[] }

function operationsTab(agencyId: string, tab: string,pilot=false): Raw {
  const repo = operationalRepository(agencyId);
  const prefix = `agency:${agencyId}:operations:`;
  const res = resource(prefix + tab, () => {
    if (tab === 'finance') return repo.list('invoices');
    if (tab === 'my-tasks') return repo.list('work', { kind: 'task', mine: true });
    if (tab === 'reports') return repo.list('work', { kind: 'report' });
    return repo.list('projects');
  });
  const reload = html`<button class="btn" data-act="acct.refresh" data-prefix="${prefix}">Refresh</button>`;
  if (res.status === 'loading') return loading();
  if (res.status === 'error') return html`${alertBox('error', res.error || '')}${reload}`;
  const rows = res.data!;
  const projects = tab === 'projects';
  let create: Raw | string = '';
  if (projects) {
    const clients = resource(`agency:${agencyId}:clients`, () =>
      accountApi<{ clients: ClientRow[] }>(`/clients?agencyId=${agencyId}`));
    const options = clients.data?.clients.filter(c => c.status === 'Active').map((c): [string,string] => [c.id,c.name]) || [];
    if (clients.status === 'error') create = alertBox('error',clients.error || '');
    else if (options.length) create = card('New project',html`<form data-submit="acct.project" data-agency="${agencyId}">
      ${select({ label: 'Client', name: 'client', options, required: true, empty: 'Select client' })}
      ${field({ label: 'Project name', name: 'name', required: true })}${formError()}
      <button class="btn btn-primary" type="submit">Save draft</button></form>`);
  }
  const label = tab === 'finance' ? 'Invoices' : tab === 'reports' ? 'Reports' : tab === 'my-tasks' ? 'My Tasks' : 'Projects';
  return html`${create}${card(label,html`
    ${rows.length === 100 ? html`<p>Showing the latest 100 records.</p>` : ''}
    ${rows.length ? html`<div class="list">${rows.map(row => html`<div class="list-row">
      <span class="list-main">${row.name || row.title || row.phase}
        <span class="muted small block">${row.period_start || row.service_on || ''}
        ${row.gross_minor != null ? (row.currency + ' ' + (row.gross_minor / 100).toFixed(2)) : ''}</span></span>
      ${statusBadge(row.state || row.status || 'draft')}
      ${projects&&pilot?reviewButton(agencyId,row.id):''}
      ${projects && !(pilot&&row.status==='draft') && row.status !== 'archived' ? html`<button class="btn btn-sm" data-act="acct.projectStatus"
        data-agency="${agencyId}" data-id="${row.id}" data-active="${row.status === 'active' ? 'yes' : 'no'}">
        ${row.status === 'active' ? 'Put on hold' : 'Activate'}</button>` : ''}
    </div>`)}</div>` : empty('No records yet.',projects?'Projects will appear here after you add a client and define the scope.':'Records will appear here as your team starts work.')}`, {actions: reload})}`;
}

function agencyAdminPage(me: AccountMe, agency: AgencyAccess, tab: string, clientId='',part='Overview'): Raw {
  const base = `#/agency/${agency.agencyId}`;
  const section = adminSections.find((item) => item[3] === tab);
  const a=agency.agencyId;
  const enabled=!!me.rights?.[a];
  if(enabled&&['overview','clients','growth'].includes(tab)){
    return html`<div class="page">${pageHeader(section![0],agency.agencyName,html`<a class="btn" href="${base}/employees">Team</a><a class="btn btn-primary" href="${base}/clients">Clients</a>`)}
      ${tab==='clients'&&!clientId?html`${panel(a,tab,resource,invalidate)}${newClient(a)}`:''}
      ${portfolio(a,resource,tab,clientId,part)}</div>`;
  }
  if(tab==='ask'&&enabled)return html`<div class="page">${pageHeader('Ask Sutram',agency.agencyName)}${liveReport(a,resource)}</div>`;
  if(tab==='settings'&&enabled){
    const settings=resource('agency:'+a+':profile',()=>accountApi<any>('/agency-profile?agencyId='+a));
    const record=settings.data;
    return html`<div class="page">${pageHeader('Settings',agency.agencyName)}
      ${card('Agency Profile',record?html`<p>${record.profile.website} · ${record.profile.industry}</p><p>${record.profile.services?.join(', ')}</p>
      ${record.business?html`<details><summary>Optional business research</summary>${businessSummary(record.business)}</details>`:''}`:html`<p>${settings.error?'Profile unavailable':'Loading…'}</p>`)}
      ${card('Account access',html`<p>${me.user.email}</p><a class="link" href="#/account">My access</a>`)}</div>`;
  }
  if(tab==='integrations')return html`<div class="page">${pageHeader('Integrations',agency.agencyName)}<div class="cx-portfolio">${['Google Search Console','Google Analytics 4'].map(name=>card(name,html`<strong>Not available</strong><p>Connection is unavailable in this workspace.</p>`))}</div></div>`;
  if (section && !['employees','clients'].includes(tab)) {
    const title = section[0];
    return html`<div class="page">${pageHeader(title, agency.agencyName)}
      ${tab === 'overview' ? card('Agency workspace', html`<p>Invite your team and manage access for each client.</p>
        <a class="btn btn-primary" href="${base}/employees">Team</a> <a class="btn" href="${base}/clients">Clients</a>`) : ''}
      ${me.pilot&&(!me.rights||me.rights[agency.agencyId])&&tab==='overview'?liveReport(agency.agencyId,resource):''}
      ${tab === 'settings' ? card('Account access', html`<p>${me.user.email}</p><a class="btn" href="#/account">My access</a>`)
        : tab === 'integrations' ? alertBox('info', 'GA4 and Google Search Console are planned after the core pilot.')
        : me.pilot && tab==='finance' ? liveFinance(agency.agencyId,resource)
        : me.pilot && tab==='projects' ? html`${panel(agency.agencyId,tab,resource,invalidate)}${reviewing(agency.agencyId)?'':operationsTab(agency.agencyId,tab,true)}`
        : me.rights&&!me.rights[agency.agencyId] ? alertBox('info','Operational access needs activation or a trial extension.')
        : accountConfig().operations ? operationsTab(agency.agencyId, tab)
        : alertBox('info', 'Operational access is disabled for this workspace. Contact the administrator to enable access.')}
      ${tab === 'projects' ? html`<a class="btn" href="${base}/clients">Manage client access</a>` : ''}
    </div>`;
  }
  const nav = tabs([
    { id: 'employees', label: 'Employee Master', href: `${base}/employees` },
    { id: 'invitations', label: 'Invitations', href: `${base}/invitations` },
    { id: 'clients', label: 'Clients', href: `${base}/clients` },
  ], tab);
  const body = tab === 'invitations' ? invitationsTab(agency) : tab === 'clients' ? html`${me.pilot?panel(agency.agencyId,tab,resource,invalidate):''}${clientsTab(agency)}` : employeesTab(agency);
  return html`<div class="page">
    ${pageHeader(agency.agencyName, 'Agency Super Admin · team and client access', html`<button class="btn" data-act="acct.refresh" data-prefix="agency:${agency.agencyId}">${icon('refresh', 15)} Refresh</button>`)}
    ${nav}${body}
  </div>`;
}

/** The server decides the environment; anything not explicitly production is staging (testing only). */
function importEnvironment(): 'staging' | 'production' {
  return accountConfig().environment === 'production' ? 'production' : 'staging';
}

/** Shown before every bulk Employee Master import: where the rows go, how many, and what the workspace is for. */
function importSafetyPanel(agency: AgencyAccess, count: number): Raw {
  const staging = importEnvironment() === 'staging';
  return alertBox(staging ? 'warning' : 'info', html`<strong>Confirm this import</strong>
    <ul>
      <li><strong>Target agency:</strong> ${agency.agencyName} <span class="muted small">(ID ${agency.agencyId})</span></li>
      <li><strong>Employee records:</strong> ${count}</li>
      <li><strong>Workspace:</strong> ${staging
        ? 'STAGING, for testing only. Import fictional test records only; files with real employees are refused by the server.'
        : 'PRODUCTION. These rows are stored as real Employee Master records for this agency.'}</li>
    </ul>`);
}

function employeesTab(agency: AgencyAccess): Raw {
  const key = `agency:${agency.agencyId}:employees`;
  const res = resource(key, () => accountApi<{ employees: EmployeeRow[] }>(`/employees?agencyId=${agency.agencyId}`));
  const preview = viewState<ImportPreview | null>(`acct-import-${agency.agencyId}`, null);
  const employeeForm=card('Add an employee',html`<details><summary>Create individual profile</summary>
    <form data-submit="acct.employee" data-agency="${agency.agencyId}">
    <div class="form-grid">
    ${field({label:'Full name',name:'name',required:true})}${field({label:'Work email',name:'workEmail',type:'email',required:true})}
    ${field({label:'Department',name:'department',required:true})}${select({label:'Position',name:'designation',options:roleOptions(EMPLOYEE_ROLES),required:true})}
    ${field({label:'Employee ID',name:'employeeCode',required:true})}</div>
    <p>Creates a directory profile only. Assign reporting lines, skills and hours under Team and workload after project enrollment.</p>
    ${formError()}<button class="btn btn-primary">Save profile</button></form></details>`);
  const importCard = card('Import Employee Master', html`
    ${importEnvironment() === 'staging'
      ? alertBox('warning', 'Staging · Import only fictional test records. Personal records are blocked. Saving profiles does not send invitations.')
      : alertBox('info', 'Importing never creates logins; each person gets access only after you send an invitation and they verify their email.')}
    ${preview ? html`<p><strong>${preview.rows.length}</strong> row(s) ready from ${preview.fileName}.</p>
      ${preview.problems.length ? alertBox('error', html`${preview.problems.length} row(s) need fixing before import:<ul>${preview.problems.slice(0, 8).map((p) => html`<li>${p}</li>`)}</ul>`) : ''}
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Name</th><th>Department</th><th>Designation</th><th>Work email</th><th>Employee ID</th></tr></thead><tbody>
        ${preview.rows.slice(0, 10).map((row) => html`<tr><td>${row.name}</td><td>${row.department}</td><td>${row.designation}</td><td>${row.workEmail || '—'}</td><td>${row.employeeCode || '—'}</td></tr>`)}
      </tbody></table></div>${preview.rows.length > 10 ? html`<p class="muted small">Showing 10 of ${preview.rows.length}.</p>` : ''}
      ${importSafetyPanel(agency, preview.rows.length)}
      <form data-submit="acct.importEmployees" data-agency="${agency.agencyId}" data-agency-name="${agency.agencyName}" class="stack">
        ${field({ label: `Type the agency name (${agency.agencyName}) to confirm`, name: 'confirmAgency', required: true })}
        <label class="check"><input type="checkbox" name="confirm" required><span>I have reviewed these ${preview.rows.length} rows and they belong to ${agency.agencyName}${importEnvironment() === 'staging' ? ' and are test records only' : ''}.</span></label>
        ${formError()}<div class="page-actions"><button class="btn" type="button" data-act="acct.importCancel" data-agency="${agency.agencyId}">Cancel</button><button class="btn btn-primary" type="submit" ${preview.problems.length ? raw('disabled') : ''}>Import ${preview.rows.length} row(s)</button></div></form>`
    : html`<form data-submit="acct.previewEmployees" data-agency="${agency.agencyId}" class="stack">
      <div class="field"><label for="f-employeeFile">CSV, XLSX or JSON file</label><input id="f-employeeFile" name="employeeFile" type="file" accept=".csv,.xlsx,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required>
      <div class="hint">Columns: name, department, designation, work email (needed for an invitation), employee ID. The file is read in this browser; only the mapped columns are sent.</div></div>
      ${formError()}<div class="page-actions"><button class="btn btn-primary" type="submit">Preview import</button></div></form>`}`);
  if (res.status === 'loading') return html`${importCard}${loading()}`;
  if (res.status === 'error') return html`${importCard}${alertBox('error', res.error || '')}`;
  const employees = res.data!.employees;
  return html`${employeeForm}${importCard}${card(`Employee Master · ${employees.length}`, employees.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Name</th><th>Department</th><th>Designation</th><th>Work email</th><th>Login</th><th></th></tr></thead><tbody>
    ${employees.map((e) => html`<tr><td class="strong">${e.name}<span class="muted small block">${e.employee_code || ''}</span></td><td>${e.department}</td><td>${e.designation}</td><td>${e.work_email || html`<span class="muted">Not provided</span>`}</td>
      <td>${e.user_id ? statusBadge('active') : badge('No login', 'gray')}</td>
      <td>${!e.user_id && e.work_email ? html`<button class="btn btn-sm" data-act="acct.inviteEmployee" data-agency="${agency.agencyId}" data-id="${e.id}">Invite</button>` : ''}</td></tr>`)}
  </tbody></table></div>` : empty('No employees yet', 'Import your Employee Master to prepare invitations.', '', 'users'))}`;
}

function invitationsTab(agency: AgencyAccess): Raw {
  const res = resource(`agency:${agency.agencyId}:invitations`, () => accountApi<{ invitations: InvitationRow[] }>(`/invitations?agencyId=${agency.agencyId}`));
  const actionsBar = html`<div class="page-actions"><button class="btn btn-primary" data-act="acct.inviteEmployee" data-agency="${agency.agencyId}">${icon('plus', 15)} Invite employee</button><a class="btn" href="#/agency/${agency.agencyId}/clients">Invite client user</a></div>`;
  if (res.status === 'loading') return loading();
  if (res.status === 'error') return alertBox('error', res.error || '');
  const invitations = res.data!.invitations;
  return card('Invitations', html`
    ${alertBox('info', 'Creating an invitation saves a draft. Email is sent only when you choose Send, and only to addresses allowed by the server’s staging allowlist. Links expire after 24 hours.')}
    ${invitations.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Person</th><th>Access</th><th>Status</th><th>Sent / expires</th><th>Actions</th></tr></thead><tbody>
      ${invitations.map((i) => html`<tr><td class="strong">${i.name}<span class="muted small block">${i.email}</span></td>
        <td>${roleLabel(i.role)}<span class="muted small block">${i.invite_type === 'client' ? 'Client user' : i.department || 'Employee'}</span></td>
        <td>${statusBadge(i.status)}</td><td class="small">${dateText(i.sent_at)}<span class="muted block">${i.status === 'sent' ? `Expires ${dateText(i.expires_at)}` : ''}</span></td>
        <td><div class="page-actions">
          ${['draft', 'send_failed'].includes(i.status) ? html`<button class="btn btn-primary btn-sm" data-act="acct.send" data-agency="${agency.agencyId}" data-id="${i.id}" data-email="${i.email}">Send</button>` : ''}
          ${['draft', 'sent', 'send_failed'].includes(i.status) ? html`<button class="btn btn-sm" data-act="acct.revoke" data-agency="${agency.agencyId}" data-id="${i.id}" data-email="${i.email}">Revoke</button>` : ''}
          ${i.status === 'accepted' ? html`<button class="btn btn-sm" data-act="acct.changeAccess" data-agency="${agency.agencyId}" data-id="${i.id}" data-type="${i.invite_type}" data-role="${i.role}" data-name="${i.name}">Change access</button>` : ''}
        </div></td></tr>`)}
    </tbody></table></div>` : empty('No invitations yet', 'Invite employees from Employee Master, or client users from Clients.', '', 'send')}`, { actions: actionsBar });
}

function newClient(a:string){
  return card('Onboard a client',html`<div class="cx-portfolio">
    ${['website','contract','manual'].map(mode=>html`<details><summary>${mode==='manual'?'Enter manually':'Start with '+mode}</summary>
      <form data-submit="acct.startClient" data-agency="${a}" data-mode="${mode}">
      <label class="field">Website<input name="website" placeholder="client.com" ${mode==='website'?'required':''}></label>
      <label class="field">Business name<input name="name" ${mode!=='website'?'required':''}></label>
      <label class="field">Signed contract · PDF<input name="pdf" type="file" accept="application/pdf" ${mode==='contract'?'required':''}></label>
      <p class="small">Creates a client and a draft project. Approval is separate.</p>
      ${formError()}<button class="btn btn-primary">Save and review draft</button></form></details>`)}
  </div>`);
}

function clientsTab(agency: AgencyAccess): Raw {
  const res = resource(`agency:${agency.agencyId}:clients`, () => accountApi<{ clients: ClientRow[] }>(`/clients?agencyId=${agency.agencyId}`));
  const addForm = card('Add client company', html`<form data-submit="acct.addClient" data-agency="${agency.agencyId}" novalidate><div class="form-grid">
      ${field({ label: 'Client name', name: 'name', required: true })}
      ${field({ label: 'Legal company name', name: 'legalName' })}
      ${field({ label: 'Website (HTTPS)', name: 'website', type: 'url', placeholder: 'https://client.com' })}
      ${field({ label: 'Industry', name: 'industry' })}
    </div>${formError()}<div class="page-actions"><button class="btn btn-primary" type="submit">Add client</button></div></form>`);
  if (res.status === 'loading') return html`${addForm}${loading()}`;
  if (res.status === 'error') return html`${addForm}${alertBox('error', res.error || '')}`;
  const clients = res.data!.clients;
  return html`${card(`Clients · ${clients.length}`, clients.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Website</th><th>Status</th><th></th></tr></thead><tbody>
    ${clients.map((c) => html`<tr><td class="strong">${c.name}<span class="muted small block">${c.legal_name || ''}</span></td><td>${c.website || '—'}</td><td>${statusBadge(c.status)}</td>
      <td><button class="btn btn-sm" data-act="acct.inviteClient" data-agency="${agency.agencyId}" data-id="${c.id}" data-name="${c.name}">Invite client user</button></td></tr>`)}
  </tbody></table></div>` : empty('No clients yet', 'Add a client company, then invite its users to the client portal.', '', 'building'))}${addForm}`;
}

// ---------------------------------------------------------------- view entry point

export function accountView(route: Route): { page: Raw; title: string } {
  const cfg = accountConfig();
  if (cfg.mode === 'unavailable') return { page: unavailablePage(cfg.error || ''), title: 'Sign-in unavailable' };
  const path = route.path;
  if (path === 'auth/continue') return { page: continuePage(), title: 'Signing in' };
  if (!currentSession()) {
    if (path === 'register') return { page: registerPage(), title: 'Register your agency' };
    if (path === 'product-owner/login') return { page: loginPage('owner'), title: 'Product Owner sign-in' };
    if (path !== 'login') history.replaceState(null, '', '#/login');
    return { page: loginPage('public'), title: 'Sign in' };
  }
  if (path === 'auth/set-password') return { page: setPasswordPage(), title: 'Set password' };
  const meRes = resource('me', () => accountApi<AccountMe>('/me'));
  if (meRes.status === 'loading') return { page: loading('Loading your access…'), title: 'Loading' };
  if (meRes.status === 'error') {
    return { page: html`<div class="page">${alertBox('error', meRes.error || 'Your account could not be loaded.')}<div class="page-actions"><button class="btn" data-act="acct.refresh" data-prefix="me">Try again</button><button class="btn" data-act="acct.signout">Sign out</button></div></div>`, title: 'Account' };
  }
  const me = meRes.data!;
  if (me.profile && !me.profile.active) {
    return { page: html`<div class="page">${alertBox('error', 'This account has been deactivated. Contact your agency administrator.')}<button class="btn" data-act="acct.signout">Sign out</button></div>`, title: 'Account deactivated' };
  }
  if(me.user.trialAdmin&&!me.agencies.length&&!me.clients.length&&!me.pendingInvitations.length&&!me.platformOwner&&['','login','register','account'].includes(path))return {page:registerPage(me),title:'Complete your trial'};
  if (['','login','register','product-owner/login',...legacySignIn].includes(path)) {
    const target=path==='product-owner/login'&&me.platformOwner?'platform/agencies':landing(me);
    history.replaceState(null,'','#/'+target);
    return accountView({...route,path:target,parts:target.split('/')});
  }
  const [section, id, tab] = route.parts;
  let page: Raw;
  let title = 'My access';
  const modules=me.rights?.[id]?.modules;
  const deniedModule=me.rights&&section==='agency'&&['finance','reports','projects','department','client-management','my-tasks','ask','growth'].includes(tab)
    &&!modules?.includes(['finance','reports'].includes(tab)?tab:tab==='growth'?'research':'projects');
  if(deniedModule||(me.rights&&section==='portal'&&!modules)){
    page=html`<div class="page">${alertBox('info','This workspace or module is inactive. Contact your administrator.')} <a href="#/account">My access</a></div>`;
  } else if (section === 'platform' && me.platformOwner) {
    page = agencyMasterPage(me.pilot,me.subscriptionControls);
    title = 'Agency Master';
  } else if(destinations(me).some(w=>w.path===path&&w.role!=='super_admin')&&(!cfg.operations||!me.pilot)){
    title='Workspace access';
    page=html`<div class="page">${pageHeader(title,'Your membership is verified. Operational access is pending activation.')}<a href="#/account">My access</a></div>`;
  } else if(section==='agency'&&id&&['department','client-management'].includes(tab)&&cfg.operations&&
    taskAccess(me,id)&&agencyPath(taskAccess(me,id)!.role)===tab){
    const access=taskAccess(me,id)!;
    title=tab==='department'?'Department dashboard':'Client management';
    page=html`<div class="page">${pageHeader(title,access.agencyName)}
      ${managedProjects(id,access.department||title,resource)}</div>`;
  } else if(section==='portal'&&cfg.operations&&me.pilot&&id&&tab&&me.clients.some(c=>c.agencyId===id&&c.clientId===tab&&c.status==='active'&&c.clientStatus==='Active'&&c.agencyStatus==='Active')){
    title='Client portal';
    page=html`<div class="page">${liveReport(id,resource,tab)}</div>`;
  } else if(section==='agency'&&id&&tab==='finance'&&cfg.operations&&['finance_exec','finance_lead'].includes(taskAccess(me,id)?.role||'')){
    title=taskAccess(me,id)?.role==='finance_exec'?'Billing and reconciliation':'Finance dashboard';
    page=html`<div class="page">${pageHeader(title,taskAccess(me,id)!.agencyName)}${liveFinance(id,resource)}</div>`;
  } else if (section==='agency' && id && tab==='my-tasks' && cfg.operations && taskAccess(me,id)) {
    const prefix='agency:'+id+':operations:live:';
    const result=resource(prefix+me.user.id,()=>taskRows(me,id,async()=>
      (await accountApi<{employees:EmployeeRow[]}>('/employees?agencyId='+id)).employees));
    title='My Tasks';
    page=html`<div class="page">${pageHeader(title,taskAccess(me,id)!.agencyName,html`<button class="btn" data-act="acct.refresh" data-prefix="${prefix}">Refresh</button>`)}
      ${result.data?taskPanel(result.data):result.error?alertBox('error',result.error):loading()}</div>`;
  } else if (section === 'agency' && id) {
    const agency = me.agencies.find((a) => a.agencyId === id && a.role === 'super_admin' && a.status === 'active' && a.agencyStatus === 'Active');
    if (agency) {
      page = agencyAdminPage(me, agency, ['invitations', 'clients'].includes(tab) || adminSections.some((item) => item[3] === tab) ? tab : 'overview',route.parts[3]||'',(route.parts[4]||'Overview').replaceAll('-',' '));
      title = agency.agencyName;
    } else {
      page = html`<div class="page">${alertBox('error', 'You do not have Super Admin access to this agency.')}</div>`;
    }
  } else {
    page = homePage(me);
  }
  if(cfg.operations&&me.pilot&&me.rights?.[id]&&!deniedModule&&
    ((section==='agency'&&taskAccess(me,id)&&['ask','growth','reports','department','client-management','finance','my-tasks','employees'].includes(tab))||
    (section==='portal'&&me.clients.some(c=>c.agencyId===id&&c.clientId===tab&&c.status==='active'&&c.clientStatus==='Active')))){
    page=html`${page}<div class="page">${operationDesk(id,me.user.id,resource,section==='portal'?tab:'')}</div>`;
  }
  return { page: accountShell(me, route, page), title };
}

// ---------------------------------------------------------------- actions

function requireText(value: string | undefined, message: string, fieldName?: string): string {
  const text = (value || '').trim();
  if (!text) throw new AppError(message, 'validation', fieldName);
  return text;
}

function checkPasswords(password: string, confirm: string): void {
  if (password.length < 10) throw new AppError('Use a password of at least 10 characters.', 'validation', 'password');
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) throw new AppError('Use letters and at least one number in the password.', 'validation', 'password');
  if (password !== confirm) throw new AppError('The passwords do not match.', 'validation', 'confirmPassword');
}

function busy(form: HTMLElement, on: boolean): void {
  form.querySelectorAll('button[type=submit]').forEach((b) => { (b as HTMLButtonElement).disabled = on; });
}

async function submitting(form: HTMLElement, work: () => Promise<void>): Promise<void> {
  busy(form, true);
  try { await work(); } finally { busy(form, false); }
}

function employeeInviteModal(agencyId: string, employee: EmployeeRow | null): void {
  openModal(() => modalShell(employee ? `Invite ${employee.name}` : 'Invite employee', html`<form id="acct-invite-form" data-submit="acct.createEmployeeInvite" data-agency="${agencyId}" data-employee="${employee?.id || ''}" novalidate>
      ${employee ? html`<p class="muted small">${employee.designation} · ${employee.department} · ${employee.work_email}</p><input type="hidden" name="name" value="${employee.name}"><input type="hidden" name="email" value="${employee.work_email || ''}">`
        : html`${field({ label: 'Full name', name: 'name', required: true })}${field({ label: 'Official work email', name: 'email', type: 'email', required: true })}`}
      ${select({ label: 'Sutram role', name: 'role', options: roleOptions(EMPLOYEE_ROLES), value: 'seo_exec', required: true })}
      ${field({ label: 'Department', name: 'department', value: employee?.department || '' })}
      <p class="muted small">This saves a draft. Nothing is emailed until you choose Send on the Invitations tab.</p>${formError()}</form>`,
    html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="acct-invite-form">Save draft invitation</button>`), 'md');
}

async function workAction(el:HTMLElement,download=false){
  const form=el.closest('form')!;
  const a=form.dataset.agency!;
  const me=resources.get('me')?.data as AccountMe|undefined;
  const prefix='agency:'+a+':operations:live:';
  const rows=resources.get(prefix+me?.user.id)?.data as Awaited<ReturnType<typeof taskRows>>|undefined;
  if(!me||me.user.id!==currentSession()?.userId||!taskAccess(me,a)||!rows||!accountConfig().operations)
    throw new AppError('Refresh your access before continuing.');
  await submitting(form,async()=>{
    const result=await taskAction(rows,download?'download':form.dataset.command!,form.dataset.id||form.dataset.project!,new FormData(form));
    if(result instanceof Blob){
      const link=document.createElement('a');
      link.href=URL.createObjectURL(result);
      link.download='evidence.'+({'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png'}[result.type]||'bin');
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    }else{
      invalidate('agency:'+a+':operations:');
      rerender();
    }
  });
}

actions({
  'acct.pitch':el=>suggestOpening(el),
  'acct.desk':async el=>{
    const form=el.closest('form')!;
    const user=currentSession()?.userId;
    if(!user)throw new AppError('Sign in again.');
    await submitting(form,()=>deskAction(form,user,invalidate));
  },
  'acct.live':el=>workAction(el),
  'acct.evidence':el=>workAction(el,true),
  'acct.reveal':el=>{
    const input=document.getElementById('signin-password') as HTMLInputElement;
    const reveal=input.type==='password';
    input.type=reveal?'text':'password';
    el.textContent=reveal?'Hide':'Show';
    el.setAttribute('aria-pressed',String(reveal));
  },
  'acct.login': async (el) => {
    const form = el as HTMLFormElement;
    const v = formValues(form);
    const ownerRoute=location.hash.split('?')[0]==='#/product-owner/login';
    const s=viewState('acct-login',{email:''});
    s.email = v.email || '';
    const email = requireText(v.email, 'Enter your work email.', 'email');
    const password=v.password;
    if(!password)throw new AppError('Enter your password.','validation','password');
    await submitting(form, async () => {
      await signIn(email, password, !!v.remember);
      invalidate();
      let me:AccountMe;
      try{me=await accountApi<AccountMe>('/me');}
      catch(error){await signOut();resetAccountResources();throw error;}
      const pendingRegistration=sessionStorage.getItem(PENDING_REGISTRATION_KEY);
      let refusal='';
      if(me.profile?.active===false)refusal='This account is suspended. Contact your administrator.';
      else if(ownerRoute&&!me.platformOwner)refusal='This account does not have platform access.';
      else if(!ownerRoute&&!destinations(me).length&&!me.pendingInvitations.length&&!pendingRegistration&&!me.user.trialAdmin)
        refusal='No active workspace is available. Check email verification and agency approval.';
      if (refusal) {
        await signOut();
        resetAccountResources();
        throw new AppError(refusal, 'validation', 'email');
      }
      if (pendingRegistration) {
        try {
          await accountApi(`/registrations/${pendingRegistration}/claim`, { method: 'POST', body: {} });
          toast('Your agency registration is verified and waiting for Sutram review.', 'success');
        } catch (error) {
          toast(error instanceof Error ? error.message : 'The registration could not be linked.', 'warning');
        }
        sessionStorage.removeItem(PENDING_REGISTRATION_KEY);
      }
      resources.set('me', { status: 'ready', data: me });
      continueState.message = '';
      navigate(me.user.trialAdmin&&!me.pendingInvitations.length?'#/register':ownerRoute?'#/platform/agencies':'#/'+landing(me));
    });
  },
  'acct.forgot': () => {
    openModal(() => modalShell('Reset your password', html`<form id="acct-forgot" data-submit="acct.recover"><p class="muted">If an account exists for this email, Sutram sends a link to choose a new password.</p>
      ${field({ label: 'Official work email', name: 'email', type: 'email', required: true })}${formError()}</form>`,
      html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="acct-forgot">Send reset link</button>`), 'sm');
  },
  'acct.recover': async (el) => {
    const email = requireText(formValues(el as HTMLFormElement).email, 'Enter your work email.', 'email');
    await submitting(el, async () => {
      await requestPasswordRecovery(email, appUrl());
      closeModal();
      toast('If an account exists for that email, a reset link is on its way.', 'info');
    });
  },
  'acct.signout': async () => {
    await signOut();
    resetAccountResources();
    ui.view = {};
    navigate('#/login');
  },
  'acct.refresh': (el) => {
    invalidate(el.dataset.prefix || '');
    rerender();
  },
  'acct.setPassword': async (el) => {
    const v = formValues(el as HTMLFormElement);
    checkPasswords(v.password || '', v.confirmPassword || '');
    await submitting(el, async () => {
      await updatePassword(v.password || '');
      const invitationId = pendingRedirect?.invitationId;
      pendingRedirect = null;
      if (invitationId) {
        try { await acceptInvitation(invitationId); } catch (error) { toast(error instanceof Error ? error.message : 'Invitation could not be accepted.', 'warning'); }
      } else {
        toast('Password saved.', 'success');
      }
      invalidate();
      navigate('#/account');
    });
  },
  'acct.accept': async (el) => {
    await acceptInvitation(el.dataset.id || '');
    invalidate();
    rerender();
  },
  'acct.registerResearch': el=>beginResearch(el),
  'acct.registerManual': el=>beginResearch(el,true),
  'acct.trialPolicy':async el=>{
    const form=el as HTMLFormElement;
    await submitting(form,async()=>{
      await accountApi('/trial-policy',{method:'POST',body:{days:Number(formValues(form).days)}});
      invalidate('owner:trial-policy');toast('Trial duration saved for new activations.','success');rerender();
    });
  },
  'acct.newTrial':async el=>{
    const form=el as HTMLFormElement,v=formValues(form),s=registrationState();
    const admin=requireText(v.administratorName,'Enter your name.','administratorName');
    await submitting(form,async()=>{
      const result=await signUpForRegistration(v.administratorEmail,v.password,'',appUrl(),admin);
      s.email=v.administratorEmail;s.admin=admin;
      if(result.existingAccount){continueState.message='Sign in with your existing email.';navigate('#/login');return;}
      s.step='verify';rerender();
    });
  },
  'acct.profileContinue':el=>{
    const s=registrationState(),v=formValues(el as HTMLFormElement);
    s.admin=requireText(v.administratorName,'Enter your name.','administratorName');
    for(const k of ['brandName','industry','country'])s.values[k]=requireText(v[k],'Complete your profile.',k);
    s.step='services';rerender();
  },
  'acct.editProfile':()=>{registrationState().step='profile';rerender();},
  'acct.registerRestart':()=>{const s=registrationState();s.step='website';s.research=null;s.values={};rerender();},
  'acct.register':async el=>{
    const s=registrationState(),form=el as HTMLFormElement,v=formValues(form);
    const services=[...(v._all.service||[]),...v.other.split(',')].map(x=>x.trim()).filter(Boolean);
    if(!services.length||!s.research)throw new AppError('Choose at least one service.','validation','other');
    await submitting(form,async()=>{
      const r=await accountApi<{agencyId?:string;review?:boolean}>('/trial',{method:'POST',body:{
        website:s.website,reviewedWebsite:s.website,manual:s.research?.business?.manual,
        administratorName:s.admin,name:s.values.brandName,industry:s.values.industry,country:s.values.country,
        services,profile:s.values,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',currency:'INR'
      }});
      if(r.review){s.step='review';rerender();return;}
      if(!r.agencyId)throw new AppError('Activation was not confirmed.');
      delete ui.view['acct-register'];invalidate();navigate('#/agency/'+r.agencyId+'/overview');
    });
  },
  'acct.activate': (el) => {
    confirmDialog({
      title: `Activate ${el.dataset.name}?`,
      body: (el.dataset.review==='true'?'Confirm you have manually checked this restricted domain and agency ownership. ':'')+'This creates the agency, its trial subscription record and the administrator’s Super Admin membership. The workspace starts empty.',
      confirmLabel: 'Activate agency',
      onConfirm: () => {
        accountApi('/activate-registration', { method: 'POST', body: { registrationId: el.dataset.id,domainReviewed:el.dataset.review==='true' } })
          .then(() => { toast('Agency activated.', 'success'); invalidate('owner:'); rerender(); })
          .catch((error) => toast(error instanceof Error ? error.message : 'Activation failed.', 'error'));
      },
    });
  },
  'acct.reject': (el) => {
    confirmDialog({
      title: `Reject ${el.dataset.name}?`,
      body: 'The registration is closed and the website can be registered again later.',
      confirmLabel: 'Reject registration',
      tone: 'danger',
      reason: 'Reason (kept in the audit record)',
      onConfirm: (reason) => {
        accountApi(`/registrations/${el.dataset.id}/reject`, { method: 'POST', body: { reason } })
          .then(() => { toast('Registration rejected.', 'info'); invalidate('owner:'); rerender(); })
          .catch((error) => toast(error instanceof Error ? error.message : 'The registration could not be rejected.', 'error'));
      },
    });
  },
  'acct.previewEmployees': async (el) => {
    const form = el as HTMLFormElement;
    const agencyId = form.dataset.agency || '';
    const file = (form.elements.namedItem('employeeFile') as HTMLInputElement | null)?.files?.[0];
    if (!file) throw new AppError('Choose an employee file to preview.', 'validation', 'employeeFile');
    const table = await readRosterFile(file);
    const at = (row: string[], key: keyof typeof table.mapping) => {
      const index = table.mapping[key];
      return index === undefined ? '' : String(row[index] ?? '').trim();
    };
    const problems: string[] = [];
    const seen = new Set<string>();
    const rows = table.rows.map((row, index) => {
      const item = {
        name: at(row, 'name'), department: at(row, 'team'), designation: at(row, 'jobTitle'),
        workEmail: at(row, 'officialEmail').toLowerCase(), employeeCode: at(row, 'employeeCode'), sourceKey: '',
      };
      item.sourceKey = (item.employeeCode || item.workEmail || `${item.name}|${item.department}|${item.designation}`).toLowerCase();
      const line = `Row ${index + table.headerRow + 2}`;
      if (!item.name || !item.department || !item.designation) problems.push(`${line}: name, department and designation are required.`);
      if (item.workEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.workEmail)) problems.push(`${line}: work email is not valid.`);
      if (seen.has(item.sourceKey)) problems.push(`${line}: duplicate of an earlier row.`);
      seen.add(item.sourceKey);
      return item;
    });
    if (!rows.length) throw new AppError('The file has no employee rows.');
    if (rows.length > 2000) throw new AppError('Import at most 2,000 employees at a time.');
    ui.view[`acct-import-${agencyId}`] = { fileName: file.name, rows, problems } satisfies ImportPreview;
    rerender();
  },
  'acct.importCancel': (el) => {
    ui.view[`acct-import-${el.dataset.agency}`] = null;
    rerender();
  },
  'acct.employee':async el=>{
    const form=el as HTMLFormElement,a=form.dataset.agency!,v=formValues(form);
    const employee={name:v.name,department:v.department,designation:v.designation,employeeCode:v.employeeCode,workEmail:v.workEmail};
    await submitting(form,async()=>{
      await accountApi('/employees/import',{method:'POST',body:{agencyId:a,individual:true,employees:[employee],confirmation:{agencyId:a,totalRows:1,environment:importEnvironment()}}});
      invalidate('agency:'+a+':');toast('Employee profile saved.','success');rerender();
    });
  },
  'acct.importEmployees': async (el) => {
    const form = el as HTMLFormElement;
    const agencyId = form.dataset.agency || '';
    const preview = ui.view[`acct-import-${agencyId}`] as ImportPreview | null;
    if (!preview || preview.problems.length) throw new AppError('Fix the listed rows before importing.');
    const values = formValues(form);
    const agencyName = form.dataset.agencyName || '';
    if (String(values.confirmAgency || '').trim().toLowerCase() !== agencyName.trim().toLowerCase()) {
      throw new AppError(`Type the agency name exactly (${agencyName}) to confirm the target agency.`, 'validation', 'confirmAgency');
    }
    if (!values.confirm) throw new AppError('Confirm that you reviewed the rows.', 'validation', 'confirm');
    const confirmation = { agencyId, totalRows: preview.rows.length, environment: importEnvironment() };
    await submitting(form, async () => {
      let imported = 0;
      for (let start = 0; start < preview.rows.length; start += 500) {
        const result = await accountApi<{ imported: number }>('/employees/import', {
          method: 'POST', body: { agencyId, confirmation, employees: preview.rows.slice(start, start + 500) },
        });
        imported += result.imported;
      }
      ui.view[`acct-import-${agencyId}`] = null;
      invalidate(`agency:${agencyId}:employees`);
      toast(`${imported} employee record(s) saved. No logins were created.`, 'success');
      rerender();
    });
  },
  'acct.inviteEmployee': (el) => {
    const agencyId = el.dataset.agency || '';
    const employees = (resources.get(`agency:${agencyId}:employees`)?.data as { employees: EmployeeRow[] } | undefined)?.employees || [];
    employeeInviteModal(agencyId, employees.find((e) => e.id === el.dataset.id) || null);
  },
  'acct.createEmployeeInvite': async (el) => {
    const form = el as HTMLFormElement;
    const v = formValues(form);
    const agencyId = form.dataset.agency || '';
    await submitting(form, async () => {
      await accountApi(`/invitations?agencyId=${agencyId}`, {
        method: 'POST',
        body: {
          inviteType: 'employee', name: requireText(v.name, 'Enter a name.', 'name'), email: requireText(v.email, 'Enter a work email.', 'email'),
          role: v.role, department: v.department || '', employeeId: form.dataset.employee || undefined,
        },
      });
      closeModal();
      invalidate(`agency:${agencyId}:invitations`);
      toast('Draft invitation saved. Send it from the Invitations tab.', 'success');
    });
  },
  'acct.inviteClient': (el) => {
    const agencyId = el.dataset.agency || '';
    openModal(() => modalShell(`Invite a user for ${el.dataset.name}`, html`<form id="acct-client-invite" data-submit="acct.createClientInvite" data-agency="${agencyId}" data-client="${el.dataset.id}" novalidate>
        ${field({ label: 'Full name', name: 'name', required: true })}${field({ label: 'Work email', name: 'email', type: 'email', required: true })}
        ${select({ label: 'Client role', name: 'role', options: roleOptions(CLIENT_ROLES), value: 'client_viewer', hint: 'Client Admin can see invoices and respond to approvals; Client Viewer is read-only.' })}
        <p class="muted small">This saves a draft. Nothing is emailed until you choose Send.</p>${formError()}</form>`,
      html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="acct-client-invite">Save draft invitation</button>`), 'md');
  },
  'acct.createClientInvite': async (el) => {
    const form = el as HTMLFormElement;
    const v = formValues(form);
    const agencyId = form.dataset.agency || '';
    await submitting(form, async () => {
      await accountApi(`/invitations?agencyId=${agencyId}`, {
        method: 'POST',
        body: { inviteType: 'client', clientId: form.dataset.client, name: requireText(v.name, 'Enter a name.', 'name'), email: requireText(v.email, 'Enter a work email.', 'email'), role: v.role },
      });
      closeModal();
      invalidate(`agency:${agencyId}:invitations`);
      toast('Draft client invitation saved. Send it from the Invitations tab.', 'success');
    });
  },
  'acct.send': (el) => {
    const agencyId = el.dataset.agency || '';
    confirmDialog({
      title: 'Send invitation email?',
      body: `Sutram will email a one-time sign-up link to ${el.dataset.email}. In staging, send only to test addresses you control.`,
      confirmLabel: 'Send invitation',
      onConfirm: () => {
        accountApi<{ delivery: string }>(`/invitations/${el.dataset.id}/send`, { method: 'POST', body: {} })
          .then((result) => { toast(result.delivery === 'sign_in_link' ? 'This person already has a Sutram login; a sign-in link was sent.' : 'Invitation sent.', 'success'); invalidate(`agency:${agencyId}:invitations`); rerender(); })
          .catch((error) => { toast(error instanceof Error ? error.message : 'The invitation was not sent.', 'error'); invalidate(`agency:${agencyId}:invitations`); rerender(); });
      },
    });
  },
  'acct.revoke': (el) => {
    const agencyId = el.dataset.agency || '';
    confirmDialog({
      title: 'Revoke invitation?',
      body: `The link sent to ${el.dataset.email} stops working. You can create a new invitation later.`,
      confirmLabel: 'Revoke',
      tone: 'danger',
      onConfirm: () => {
        accountApi(`/invitations/${el.dataset.id}/revoke`, { method: 'POST', body: {} })
          .then(() => { toast('Invitation revoked.', 'info'); invalidate(`agency:${agencyId}:invitations`); rerender(); })
          .catch((error) => toast(error instanceof Error ? error.message : 'The invitation could not be revoked.', 'error'));
      },
    });
  },
  'acct.changeAccess': (el) => {
    const roles = el.dataset.type === 'client' ? CLIENT_ROLES : EMPLOYEE_ROLES;
    openModal(() => modalShell(`Change access for ${el.dataset.name}`, html`<form id="acct-access" data-submit="acct.saveAccess" data-agency="${el.dataset.agency}" data-id="${el.dataset.id}">
        ${select({ label: 'Role', name: 'role', options: roleOptions(roles), value: el.dataset.role || '' })}
        ${select({ label: 'Access', name: 'active', options: [['true', 'Active'], ['false', 'Suspended']], value: 'true', hint: 'Suspending removes access immediately. An agency always keeps at least one active Super Admin.' })}
        ${formError()}</form>`,
      html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="acct-access">Save</button>`), 'sm');
  },
  'acct.saveAccess': async (el) => {
    const form = el as HTMLFormElement;
    const v = formValues(form);
    await submitting(form, async () => {
      await accountApi(`/invitations/${form.dataset.id}`, { method: 'POST', body: { role: v.role, active: v.active === 'true' } });
      closeModal();
      invalidate(`agency:${form.dataset.agency}`);
      invalidate('me');
      toast('Access updated.', 'success');
    });
  },
  'acct.project': async (el) => {
    const form = el as HTMLFormElement;
    const v = formValues(form);
    const agency = form.dataset.agency!;
    await submitting(form, async () => {
      await operationalRepository(agency).createProject(v.client, requireText(v.name,'Enter the project name.','name'));
      invalidate(`agency:${agency}:operations:`);
      rerender();
    });
  },
  'acct.projectStatus': async (el) => {
    const agency = el.dataset.agency!;
    await submitting(el, async () => {
      await operationalRepository(agency).setStatus(el.dataset.id!,el.dataset.active === 'yes' ? 'hold' : 'active');
      invalidate(`agency:${agency}:operations:`);
      rerender();
    });
  },
  'acct.startClient':async el=>{
    const form=el as HTMLFormElement,a=form.dataset.agency!,v=formValues(form);
    const file=new FormData(form).get('pdf') as File;
    await submitting(form,async()=>{
      const url=v.website?.trim()?businessWebsite(v.website).href:'';
      if(file?.size&&(file.type!=='application/pdf'||file.size>26214400))throw new AppError('Choose a PDF up to 25 MB.');
      const research=url?(await accountApi<any>('/pilot',{method:'POST',body:{a,cmd:'research',d:{url}}})).result:null;
      const name=requireText(v.name.trim()||research?.profile.companyName.value||'','Enter the business name.','name');
      const {client}=await accountApi<any>('/clients?agencyId='+a,{method:'POST',body:{name,website:url,industry:research?.profile.industry.value||''}});
      invalidate('agency:'+a+':');
      let project='';
      try{
        project=await operationalRepository(a).createProject(client.id,name+' · Initial scope');
        await seedScope(a,project,url,research,file);
      }catch{
        if(project)openScope(a,project);
        toast(project?'Draft created. Review the saved sources and retry any missing input.':'Client saved. Create its draft in Projects.','warning');
        rerender();return;
      }
      openScope(a,project);
    });
  },
  'acct.addClient': async (el) => {
    const form = el as HTMLFormElement;
    const v = formValues(form);
    const agencyId = form.dataset.agency || '';
    await submitting(form, async () => {
      await accountApi(`/clients?agencyId=${agencyId}`, {
        method: 'POST',
        body: { name: requireText(v.name, 'Enter the client name.', 'name'), legalName: v.legalName, website: v.website, industry: v.industry },
      });
      form.reset();
      invalidate(`agency:${agencyId}:clients`);
      invalidate(`agency:${agencyId}:pilot:`);
      toast('Client added.', 'success');
      rerender();
    });
  },
});
