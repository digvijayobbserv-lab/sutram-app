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
import {CLIENT_NAV_GROUPS,clientWorkspacePage} from './clientWorkspace.ts';
import {AM_NAV_GROUPS,accountWorkspacePage} from './accountWorkspace.ts';
import {EXEC_NAV_GROUPS,executionWorkspacePage} from './executionWorkspace.ts';
import {FINANCE_NAV_GROUPS,financeWorkspacePage,exportFinanceTable} from './financeWorkspace.ts';
import {CONTENT_NAV_GROUPS,contentWorkspacePage} from './contentWorkspace.ts';
import {OPS_NAV_GROUPS,operationsWorkspacePage,exportOperationsReport} from './operationsWorkspace.ts';
import {foundersReportPage,buildFounderClientCsv} from './foundersReport.ts';
import {downloadFounderPdf} from '../core/founderPdf.ts';
import type {FounderReportFormat} from '../core/founderReportEngine.ts';
import {DOCUMENT_TEMPLATES,generateDocument,triggerDocumentDownload,getAgencyBranding,setAgencyBranding,listGeneratedDocuments,type DocFormat} from '../core/documentEngine.ts';
import {WORKSPACE_ROLES,resolveWorkspaceRoleSpec,type WorkspaceRoleKey} from '../core/roleRegistry.ts';
import {getOrganizationBillingProfile,setOrganizationBillingProfile,buildProfessionalInvoicePdf,type OrgType,type GstRegStatus} from '../core/invoiceEngine.ts';
import {
  PREVIEW_WORKSPACES,getWorkspacePreview,startWorkspacePreview,stopWorkspacePreview,
  emitNotification,listNotifications,markNotificationRead,recordAudit,searchWorkspaceRecords,
  type PreviewWorkspaceKey,
} from '../core/integrationBus.ts';
import { renderWorkspaceAskSutram, sutramActions, sutramSubmits } from '../components/askSutramHelper.ts';
import { dashHeaderActions, getResolvedWorkspaceRange } from '../components/DashboardHeader.ts';
import { renderGrowthIntelligencePage } from '../components/GrowthIntelligenceView.ts';
import { growthActions, growthSubmits } from '../components/growthActions.ts';
import { renderTeamsSmartDigestSettings, teamsUiActions, teamsUiSubmits } from '../components/TeamsSettingsPanel.ts';
import { clientReportActions, clientReportSubmits } from '../components/ClientReportPublisher.ts';
import { clientDocActions, clientDocSubmits } from '../components/ClientDocumentCentre.ts';
import { clientDirActions } from '../components/ClientOverviewCards.ts';
import { invalidateClientBundle, cancelWorkspaceBundleRequests } from '../data/workspaceBundle.ts';
import {sutramVoice} from '../voice/sutramVoiceController.ts';
import { adminSections as commonSections } from '../core/trial.ts';
import {
  APPLICABLE_TAX_DISCLOSURE,
  PRIMARY_PRICING_PLANS,
  TRIAL_DURATION_DAYS,
  formatInrAmount,
  formatPlanLimitLabel,
  getPlanConfig,
} from '../core/pricingPlans.ts';
const adminSections=[
  ['Command Centre','dashboard','','overview'],
  ['Clients','building','','clients'],
  ['People','users','','employees'],
  ['Founder\'s Report','chart','','reports'],
  ['Projects','folder','','projects'],
  ['Task Centre','checkSquare','','my-tasks'],
  ['Calendar','calendar','','calendar'],
  ['Workflows','folder','','workflows'],
  ['Quality Centre','checkSquare','','qa-centre'],
  ['Finance','receipt','','finance'],
  ['Meetings','calendar','','meetings'],
  ['Ask Sutram','search','','ask'],
  ['Growth Intelligence','trending','','growth'],
  ['Integrations','link','','integrations'],
  ['Settings','settings','','settings'],
] as const;
const navGroups=[
  {heading:'OVERVIEW',tabs:['overview','clients','employees','reports']},
  {heading:'OPERATIONS',tabs:['projects','my-tasks','calendar','workflows','qa-centre','finance','meetings']},
  {heading:'AI INTELLIGENCE',tabs:['ask','growth']},
];
import {clientIntake,clearClients} from './clientIntake.ts';
import {panel,clearPilot,reviewButton,reviewing} from './pilot.ts';
import { html, raw, cx } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon, logoMark, logoFull } from '../ui/icons.ts';
import { actions, viewState, rerender, navigate, toast, openModal, closeModal, modalShell, formValues, confirmDialog, ui } from '../app/core.ts';
import type { Route } from '../app/core.ts';
import { AppError } from '../data/store.ts';
import { ROLE_LABELS } from '../core/permissions.ts';
import { field, textarea, select, formError, alertBox, pageHeader, card, badge, empty, tabs, kpi } from '../ui/components.ts';
import {
  accountApi, accountConfig, appUrl, currentSession, requestPasswordRecovery, signIn, signOut,
  signUpForRegistration, updatePassword,
} from '../data/authClient.ts';
import type { AuthRedirect } from '../data/authClient.ts';
import {previewTeam} from '../core/teamImport.ts';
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
  user: { id: string; email: string; trialAdmin?:string; selectedPlan?:string };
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
  'super_admin', 'cod', 'ops_head', 'ops_manager', 'ops_exec', 'finance_lead', 'account_manager', 'project_manager', 'seo_tl', 'content_tl', 'tech_tl', 'outreach_tl',
  'seo_exec', 'content_exec', 'tech_exec', 'outreach_exec', 'qa_exec', 'finance_exec', 'reddit_exec',
  'scrub_exec', 'people_exec',
] as const;
const CLIENT_ROLES = ['client_admin'] as const;
const PENDING_REGISTRATION_KEY = 'sutram.pending.registration';
import { operationalRepository } from '../data/operations.ts';
import { taskAccess, taskRows, taskPanel, taskAction } from './liveTasks.ts';
import { projectLimit } from '../core/trial.ts';

const roleLabel = (role: string) => role==='client_admin'||role==='client_viewer'?'Client': role==='cod'?'COD':role==='finance_lead'?'Finance Lead':role==='ops_head'?'Operations Head':role==='ops_manager'?'Operations Manager':role==='ops_exec'?'Operations Executive':(ROLE_LABELS as Record<string, string>)[role] || role;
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

function invalidateAgencyResources(agencyId: string): void {
  if (!agencyId) return;
  invalidateClientBundle(agencyId);
  for (const prefix of [`agency:${agencyId}`, `ops:${agencyId}`, `content:${agencyId}`, `fin:${agencyId}`, `am:${agencyId}`, `exec:${agencyId}`, `client:${agencyId}`]) {
    invalidate(prefix);
  }
}

/** Clears cached account data (used on sign-out and by tests). */
export function resetAccountResources(): void {
  delete ui.view['acct-register'];
  stopWorkspacePreview('signout');
  clearPilot();clearClients();
  invalidateClientBundle();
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

function readRegistrationParam(key: string): string {
  const top = new URLSearchParams(location.search).get(key);
  if (top) return top;
  const hIdx = location.hash.indexOf('?');
  return hIdx >= 0 ? (new URLSearchParams(location.hash.slice(hIdx)).get(key) || '') : '';
}

function registerPage(me?:AccountMe):Raw{
  const s=registrationState();
  if(me&&(!s.admin||s.email!==me.user.email||['account','verify'].includes(s.step))){
    s.admin=me.user.trialAdmin||'';s.email=me.user.email;s.step='website';
  }
  const requested=readRegistrationParam('plan')||'Trial';
  const billing=readRegistrationParam('billing')==='annually'?'annually':'monthly';
  const plan=me?.user.selectedPlan||(!me&&['Starter','Growth','Scale','Enterprise'].includes(requested)?requested:'Trial');
  const planCfg=getPlanConfig(plan);
  const planSummary=planCfg&&planCfg.monthlyPriceInr!=null
    ? `${planCfg.name} · ${billing==='annually'&&planCfg.annualPriceInr!=null?`${formatInrAmount(planCfg.annualPriceInr)}/year (20% off, billed annually)`:`${formatInrAmount(planCfg.monthlyPriceInr)}/month`} · ${planCfg.clientLimitLabel}`
    : `${TRIAL_DURATION_DAYS}-day free trial`;
  const v=s.values,profile=s.research?.business;
  const step=['account','verify','website','profile','services','review'].indexOf(s.step);
  const change=html`<button class="link" type="button" data-act="acct.registerRestart">Change website</button>`;
  const content=()=>{
    if(s.step==='account')return html`<h1>Create your account</h1>
      <p>${plan==='Trial'?`Start your agency’s ${TRIAL_DURATION_DAYS}-day free trial.`:`${planSummary}. Checkout is unavailable — registration saves your plan selection without charging or granting paid access until payment verification.`}</p>
      <form data-submit="acct.newTrial">
      ${select({label:'Plan Selection',name:'plan',value:plan,options:[['Trial',`14-Day Free Trial (1 active client)`],...PRIMARY_PRICING_PLANS.map(p=>[p.dbPlan||p.name,`${p.name} — ${billing==='annually'&&p.annualPriceInr?`${formatInrAmount(p.annualPriceInr)}/yr`:`${formatInrAmount(p.monthlyPriceInr||0)}/mo`} (${p.clientLimitLabel})`])]})}
      ${field({label:'Administrator name',name:'administratorName',required:true})}
      ${field({label:'Work email',name:'administratorEmail',type:'email',required:true})}
      ${field({label:'Password (10+ characters)',type:'password',minLength:10,name:'password',required:true})}
      <small class="muted block" style="margin:6px 0 10px">${APPLICABLE_TAX_DISCLOSURE}</small>
      ${formError()}<button type="submit" class="btn btn-primary btn-block">Create account →</button></form>`;
    if(s.step==='verify')return html`<h1>Check your email</h1><p>Open the verification link sent to ${s.email}. Then sign in to continue.</p><a class="btn btn-primary" href="#/login">Sign in</a>`;
    if(plan!=='Trial')return html`<h1>${plan} selected</h1><p>Your email is verified (${planSummary}). Checkout is unavailable, so no charges are initiated and paid access requires payment verification.</p><p class="muted small">${APPLICABLE_TAX_DISCLOSURE}</p><div style="margin-top:12px"><a class="btn btn-primary" href="/contact/?interest=book-demo&plan=${encodeURIComponent(plan)}&billing=${billing}">Complete Setup with Sales</a></div>`;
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
    <progress max="6" value="${step+1}"></progress>${content()}</section>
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
  if(typeof document!=='undefined'&&typeof localStorage!=='undefined'){
    const t=localStorage.getItem('sutram.theme');
    if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;
  }
  const dark=typeof document!=='undefined'&&document.documentElement.dataset.theme==='dark';
  const preview=getWorkspacePreview();
  const previewAdmin=preview?me.agencies.find(a=>a.agencyId===preview.agencyId&&a.role==='super_admin'&&a.status==='active'&&a.agencyStatus==='Active'):undefined;
  const portalClient=route.parts[0]==='portal'?(me.clients.find(c=>c.agencyId===route.parts[1]&&c.clientId===route.parts[2]&&c.status==='active')||(previewAdmin&&preview?.targetWorkspace==='portal'&&preview.agencyId===route.parts[1]?{agencyId:previewAdmin.agencyId,agencyName:previewAdmin.agencyName,clientId:route.parts[2],clientName:preview.clientName||'Client Preview',role:'client_admin',status:'active',clientStatus:'Active',agencyStatus:'Active'}:undefined)):undefined;
  const portalCommercial=portalClient&&(portalClient.role==='client_admin'||portalClient.role==='finance');
  const portalTab=route.parts[3]||'dashboard';
  const amAgency=route.parts[0]==='agency'&&route.parts[2]==='client-management'?(me.agencies.find(a=>a.agencyId===route.parts[1]&&a.status==='active'&&a.role==='account_manager')||(previewAdmin&&preview?.targetWorkspace==='client-management'&&preview.agencyId===route.parts[1]?previewAdmin:undefined)):undefined;
  const amTab=route.parts[3]||'dashboard';
  const execAgency=route.parts[0]==='agency'&&route.parts[2]==='department'?(me.agencies.find(a=>a.agencyId===route.parts[1]&&a.status==='active'&&agencyPath(a.role)==='department')||(previewAdmin&&preview?.targetWorkspace==='department'&&preview.agencyId===route.parts[1]?previewAdmin:undefined)):undefined;
  const execTab=route.parts[3]||'dashboard';
  const isExecLead=execAgency&&['cod','project_manager','seo_tl','content_tl','tech_tl','outreach_tl'].includes(execAgency.role);
  const finAgency=route.parts[0]==='agency'&&route.parts[2]==='finance'?(me.agencies.find(a=>a.agencyId===route.parts[1]&&a.status==='active'&&['finance_exec','finance_lead'].includes(a.role))||(previewAdmin&&preview?.targetWorkspace==='finance'&&preview.agencyId===route.parts[1]?{...previewAdmin,role:'finance_lead'}:undefined)):undefined;
  const finTab=route.parts[3]||'dashboard';
  const contentAgency=route.parts[0]==='agency'&&route.parts[2]==='content'?(me.agencies.find(a=>a.agencyId===route.parts[1]&&a.status==='active'&&agencyPath(a.role)==='content')||(previewAdmin&&preview?.targetWorkspace==='content'&&preview.agencyId===route.parts[1]?{...previewAdmin,role:'content_tl'}:undefined)):undefined;
  const contentTab=route.parts[3]||'dashboard';
  const isContentLead=contentAgency&&['content_tl','content_lead'].includes(contentAgency.role);
  const opsAgency=route.parts[0]==='agency'&&route.parts[2]==='operations'?(me.agencies.find(a=>a.agencyId===route.parts[1]&&a.status==='active'&&agencyPath(a.role)==='operations')||(previewAdmin&&preview?.targetWorkspace==='operations'&&preview.agencyId===route.parts[1]?{...previewAdmin,role:'ops_head'}:undefined)):undefined;
  const opsTab=route.parts[3]||'dashboard';
  const shellState=viewState('acct:shell:ui',{switcherOpen:false,notifOpen:false,notifCat:'all',searchQ:''});
  const activeAgencyId=portalClient?.agencyId||amAgency?.agencyId||execAgency?.agencyId||finAgency?.agencyId||contentAgency?.agencyId||opsAgency?.agencyId||adminAgencies[0]?.agencyId||'';
  const agencyNotifs=listNotifications(activeAgencyId);
  const unreadNotifs=agencyNotifs.filter(n=>!n.read).length;
  const filteredNotifs=listNotifications(activeAgencyId,shellState.notifCat);
  const cachedOps=activeAgencyId?(resources.get(`ops:${activeAgencyId}:workspace`)?.data as Record<string,any>|undefined):undefined;
  const clientsRes=activeAgencyId&&adminAgencies.length?resource(`agency:${activeAgencyId}:clients`,()=>accountApi<{clients:ClientRow[]}>(`/clients?agencyId=${activeAgencyId}`)):undefined;
  const rawClients=(clientsRes?.data?.clients)||(resources.get(`agency:${activeAgencyId}:clients`)?.data as {clients?:ClientRow[]}|undefined)?.clients||cachedOps?.clients||[];
  const cachedClients=Array.isArray(rawClients)?rawClients.filter((c:any)=>!c.status||c.status==='Active'||c.status==='active'):[];
  const searchHits=shellState.searchQ?searchWorkspaceRecords({
    query:shellState.searchQ,
    agencyId:activeAgencyId,
    isClientRole:Boolean(portalClient),
    clientId:portalClient?.clientId,
    clients:cachedClients,
    tasks:cachedOps?.tasks||[],
    invoices:cachedOps?.invoices||[],
    employees:cachedOps?.employees||[],
    baseHref:activeAgencyId?`#/agency/${activeAgencyId}`:'#/account',
  }):[];
  return html`<div class="app account-app">
    <aside class="${cx('sidebar', ui.sidebarCollapsed && 'collapsed', ui.mobileNav && 'open')}" aria-label="Main navigation">
      <div class="brand"><a href="#/account" class="brand-link">${logoMark(30)}<span class="brand-text"><span class="brand-name">Sutram</span><span class="brand-tag">${portalClient?'Client Workspace':amAgency?'Account Workspace':execAgency?'Execution Workspace':finAgency?'Finance Workspace':contentAgency?'Content Workspace':opsAgency?'Operations Workspace':'Agency Workspace'}</span></span></a></div>
      <nav class="nav">
        ${portalClient?html`
          <div class="nav-section"><div class="nav-heading">${portalClient.clientName} · ${portalClient.agencyName}</div></div>
          ${CLIENT_NAV_GROUPS.map(g=>html`<div class="nav-section"><div class="nav-heading">${g.heading}</div>
            ${g.items.filter(it=>it.id!=='billing'||portalCommercial).map(it=>link(it.label,`#/portal/${portalClient.agencyId}/${portalClient.clientId}/${it.id}`,it.icon,portalTab===it.id))}
          </div>`)}
        `:amAgency?html`
          <div class="nav-section"><div class="nav-heading">${amAgency.agencyName} · Account Manager</div></div>
          ${AM_NAV_GROUPS.map(g=>html`<div class="nav-section"><div class="nav-heading">${g.heading}</div>
            ${g.items.map(it=>link(it.label,`#/agency/${amAgency.agencyId}/client-management/${it.id}`,it.icon,amTab===it.id))}
          </div>`)}
        `:execAgency?html`
          <div class="nav-section"><div class="nav-heading">${execAgency.agencyName} · ${execAgency.department||roleLabel(execAgency.role)}</div></div>
          ${EXEC_NAV_GROUPS.map(g=>html`<div class="nav-section"><div class="nav-heading">${g.heading}</div>
            ${g.items.map(it=>link(it.id==='performance'&&isExecLead?'Team Performance':it.label,`#/agency/${execAgency.agencyId}/department/${it.id}`,it.icon,execTab===it.id))}
          </div>`)}
        `:finAgency?html`
          <div class="nav-section"><div class="nav-heading">${finAgency.agencyName} · ${roleLabel(finAgency.role)}</div></div>
          ${FINANCE_NAV_GROUPS.map(g=>html`<div class="nav-section"><div class="nav-heading">${g.heading}</div>
            ${g.items.filter(it=>it.id!=='profitability'||finAgency.role==='finance_lead').map(it=>link(it.label,`#/agency/${finAgency.agencyId}/finance/${it.id}`,it.icon,finTab===it.id))}
          </div>`)}
        `:contentAgency?html`
          <div class="nav-section"><div class="nav-heading">${contentAgency.agencyName} · ${contentAgency.department||'Content'}</div></div>
          ${CONTENT_NAV_GROUPS.map(g=>html`<div class="nav-section"><div class="nav-heading">${g.heading}</div>
            ${g.items.map(it=>link(it.id==='assignments'&&isContentLead?'Content Management':it.id==='performance'&&isContentLead?'Team Performance':it.label,`#/agency/${contentAgency.agencyId}/content/${it.id}`,it.icon,contentTab===it.id))}
          </div>`)}
        `:opsAgency?html`
          <div class="nav-section"><div class="nav-heading">${opsAgency.agencyName} · ${roleLabel(opsAgency.role)}</div></div>
          ${OPS_NAV_GROUPS.map(g=>html`<div class="nav-section"><div class="nav-heading">${g.heading}</div>
            ${g.items.map(it=>link(it.label,`#/agency/${opsAgency.agencyId}/operations/${it.id}`,it.icon,opsTab===it.id))}
          </div>`)}
        `:html`
        ${personal.map(w=>html`<div class="nav-section"><div class="nav-heading">${w.label}</div>
          ${link(w.path.startsWith('portal/')?'Client portal':w.path.endsWith('finance')?'Finance':w.path.endsWith('department')?'Department dashboard':w.path.endsWith('client-management')?'Client management':w.path.endsWith('content')?'Content workspace':w.path.endsWith('operations')?'Operations workspace':'My Tasks','#/'+w.path,'folder',path===w.path)}
          ${w.path.startsWith('agency/')&&!w.path.endsWith('/my-tasks')?link('My Tasks','#/'+w.path.split('/').slice(0,2).join('/')+'/my-tasks','checkSquare',path===w.path.replace(/[^/]+$/,'my-tasks')):''}
          </div>`)}
        ${!adminAgencies.length||destinations(me).length>1 ? html`<div class="nav-section">${link('My access', '#/account', 'user', path === 'account')}</div>` : ''}
        ${me.platformOwner ? html`<div class="nav-section"><div class="nav-heading">Platform</div>${link('Agency Master', '#/platform/agencies', 'building', path.startsWith('platform'))}</div>` : ''}
        ${adminAgencies.map((a) => {
          const allowed=(tab:string)=>!me.rights||['overview','settings','employees','integrations','meetings'].includes(tab)||
            me.rights[a.agencyId]?.modules.includes(['clients','my-tasks','ask','calendar','workflows','qa-centre'].includes(tab)?'projects':tab==='growth'?'research':tab);
          const item=(tab:string)=>{
            const sec=adminSections.find(s=>s[3]===tab);
            if(!sec||!allowed(tab))return '';
            const lbl=tab==='my-tasks'?(a.role==='super_admin'?'Task Centre':a.role==='cod'?'Team Tasks':'My Tasks'):sec[0];
            return link(lbl,`#/agency/${a.agencyId}/${tab}`,sec[1],route.parts[1]===a.agencyId&&(route.parts[2]===tab||(tab==='employees'&&route.parts[2]==='invitations')));
          };
          return html`<div class="nav-section"><div class="nav-heading">${a.agencyName} · ${roleLabel(a.role)}</div></div>
            ${navGroups.map(g=>html`<div class="nav-section"><div class="nav-heading">${g.heading}</div>${g.tabs.map(item)}</div>`)}`;
        })}`}
      </nav>
      ${portalClient?html`<div class="sidebar-foot">${link('Settings',`#/portal/${portalClient.agencyId}/${portalClient.clientId}/settings`,'settings',portalTab==='settings')}</div>`
      :amAgency?html`<div class="sidebar-foot">${link('Settings',`#/agency/${amAgency.agencyId}/client-management/settings`,'settings',amTab==='settings')}</div>`
      :execAgency?html`<div class="sidebar-foot">${link('Settings',`#/agency/${execAgency.agencyId}/department/settings`,'settings',execTab==='settings')}</div>`
      :finAgency?html`<div class="sidebar-foot">${link('Settings',`#/agency/${finAgency.agencyId}/finance/settings`,'settings',finTab==='settings')}</div>`
      :contentAgency?html`<div class="sidebar-foot">${link('Settings',`#/agency/${contentAgency.agencyId}/content/settings`,'settings',contentTab==='settings')}</div>`
      :opsAgency?html`<div class="sidebar-foot">${link('Settings',`#/agency/${opsAgency.agencyId}/operations/settings`,'settings',opsTab==='settings')}</div>`
      :adminAgencies.length?html`<div class="sidebar-foot">${adminAgencies.map(a=>html`${['integrations','settings'].map(tab=>{
        const sec=adminSections.find(s=>s[3]===tab)!;
        return link(sec[0],`#/agency/${a.agencyId}/${tab}`,sec[1],route.parts[1]===a.agencyId&&route.parts[2]===tab);
      })}`)}</div>`:''}
    </aside>${ui.mobileNav ? html`<div class="scrim" data-act="shell.mobile"></div>` : ''}
    <div class="main">
      <header class="topbar">
        <div style="display:flex;align-items:center;gap:10px">
          <button class="icon-btn mobile-only" data-act="shell.mobile" aria-label="Open navigation">${icon('menu', 20)}</button>
          <button class="icon-btn hide-sm" data-act="shell.sidebar" aria-label="Toggle sidebar" title="Collapse / expand sidebar">${icon('menu', 18)}</button>
          ${portalClient?html`<span class="muted small hide-sm">${portalClient.clientName} / <strong>${CLIENT_NAV_GROUPS.flatMap(g=>g.items).find(i=>i.id===portalTab)?.label||(portalTab==='settings'?'Settings':'Dashboard')}</strong></span>`
          :amAgency?html`<span class="muted small hide-sm">${amAgency.agencyName} / <strong>${AM_NAV_GROUPS.flatMap(g=>g.items).find(i=>i.id===amTab)?.label||(amTab==='settings'?'Settings':'Dashboard')}</strong></span>`
          :execAgency?html`<span class="muted small hide-sm">${execAgency.agencyName} / <strong>${EXEC_NAV_GROUPS.flatMap(g=>g.items).find(i=>i.id===execTab)?.label||(execTab==='settings'?'Settings':'Dashboard')}</strong></span>`
          :finAgency?html`<span class="muted small hide-sm">${finAgency.agencyName} / <strong>${FINANCE_NAV_GROUPS.flatMap(g=>g.items).find(i=>i.id===finTab)?.label||(finTab==='settings'?'Settings':'Dashboard')}</strong></span>`
          :contentAgency?html`<span class="muted small hide-sm">${contentAgency.agencyName} / <strong>${CONTENT_NAV_GROUPS.flatMap(g=>g.items).find(i=>i.id===contentTab)?.label||(contentTab==='settings'?'Settings':'Dashboard')}</strong></span>`
          :opsAgency?html`<span class="muted small hide-sm">${opsAgency.agencyName} / <strong>${OPS_NAV_GROUPS.flatMap(g=>g.items).find(i=>i.id===opsTab)?.label||(opsTab==='settings'?'Settings':'Command Centre')}</strong></span>`
          :adminAgencies[0]?html`<span class="muted small hide-sm">${adminAgencies[0].agencyName} / <strong>${adminSections.find(s=>s[3]===route.parts[2])?.[0]||'Workspace'}</strong></span>`:''}
        </div>
        <div class="topbar-right" style="position:relative">
          ${activeAgencyId?html`<div style="position:relative">
            <input type="search" value="${shellState.searchQ}" placeholder="Search clients, tasks, invoices…" aria-label="Global search" data-input="acct.globalSearch" style="height:32px;min-width:190px;font-size:12px" />
            ${shellState.searchQ?html`<div class="popover" style="position:absolute;right:0;top:38px;width:320px;z-index:50;background:var(--surface,#fff);border:1px solid var(--border);border-radius:8px;padding:10px;box-shadow:0 10px 30px rgba(0,0,0,.15)">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><strong class="small">Search Results (${searchHits.length})</strong><button class="btn btn-sm" data-act="acct.clearSearch">Close</button></div>
              ${searchHits.length?searchHits.map(h=>html`<a href="${h.href}" data-act="acct.clearSearch" style="display:block;padding:6px 4px;border-bottom:1px solid var(--border);text-decoration:none;color:inherit"><div class="strong small">${h.title}</div><div class="muted" style="font-size:11px">${h.category} · ${h.subtitle}</div></a>`):html`<p class="muted small">No matching records found.</p>`}
            </div>`:''}
          </div>`:''}
          ${activeAgencyId?html`<div style="position:relative">
            <button class="btn btn-sm" data-act="acct.toggleNotif" aria-label="Notifications">${icon('bell',14)} ${unreadNotifs?badge(String(unreadNotifs),'red'):''}</button>
            ${shellState.notifOpen?html`<div class="popover" style="position:absolute;right:0;top:38px;width:340px;z-index:50;background:var(--surface,#fff);border:1px solid var(--border);border-radius:8px;padding:10px;box-shadow:0 10px 30px rgba(0,0,0,.15)">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong>Notifications</strong><button class="btn btn-sm" data-act="acct.markNotifRead" data-agency="${activeAgencyId}" data-id="all">Mark all read</button></div>
              <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:8px">
                ${[['all','All'],['action_required','Action'],['approvals','Approvals'],['deadlines','Deadlines']].map(([c,l])=>html`<button class="btn btn-sm ${shellState.notifCat===c?'btn-primary':''}" data-act="acct.notifCat" data-cat="${c}">${l}</button>`)}
              </div>
              ${filteredNotifs.length?filteredNotifs.slice(0,8).map(n=>html`<a href="${n.href}" data-act="acct.markNotifRead" data-agency="${activeAgencyId}" data-id="${n.id}" style="display:block;padding:6px 4px;border-bottom:1px solid var(--border);text-decoration:none;color:inherit;opacity:${n.read?'0.65':'1'}"><div class="strong small">${n.title}</div><div class="muted" style="font-size:11px">${n.detail}</div></a>`):html`<p class="muted small">No notifications in this category.</p>`}
            </div>`:''}
          </div>`:''}
          ${adminAgencies[0]?html`<div style="position:relative">
            <button class="btn btn-sm" data-act="acct.toggleSwitcher">${icon('layers',14)} Switch Workspace</button>
            ${shellState.switcherOpen?html`<div class="popover" style="position:absolute;right:0;top:38px;width:330px;z-index:50;background:var(--surface,#fff);border:1px solid var(--border);border-radius:8px;padding:12px;box-shadow:0 10px 30px rgba(0,0,0,.15)">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong class="small">Switch Workspace</strong><button class="btn btn-sm" data-act="acct.toggleSwitcher">×</button></div>
              ${PREVIEW_WORKSPACES.filter(w=>w.key!=='portal').map(w=>html`<button class="btn btn-sm" style="width:100%;justify-content:flex-start;text-align:left;margin-bottom:4px" data-act="acct.openPreview" data-agency="${adminAgencies[0].agencyId}" data-name="${adminAgencies[0].agencyName}" data-ws="${w.key}"><div><div class="strong">${w.label}</div><div class="muted" style="font-size:11px">${w.desc}</div></div></button>`)}
              <div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border)">
                <div class="strong small" style="margin-bottom:4px">Client Workspace</div>
                ${cachedClients.length?cachedClients.map((c:any)=>html`<button class="btn btn-sm" style="width:100%;justify-content:flex-start;text-align:left;margin-bottom:4px" data-act="acct.openPreview" data-agency="${adminAgencies[0].agencyId}" data-name="${adminAgencies[0].agencyName}" data-ws="portal" data-client="${c.id}" data-cname="${c.name}">${c.name} <span class="muted" style="font-size:11px;margin-left:auto">${c.industry||''}</span></button>`):html`<p class="muted" style="font-size:11px;margin:4px 0">No active clients found. Onboard a client or run the database seed.</p>`}
              </div>
            </div>`:''}
          </div>`:''}
          ${portalClient?html`<a class="btn btn-sm" href="#/portal/${portalClient.agencyId}/${portalClient.clientId}/ask">${icon('sparkles',14)} Ask Sutram</a>`
          :amAgency?html`<a class="btn btn-sm" href="#/agency/${amAgency.agencyId}/client-management/ask">${icon('sparkles',14)} Ask Sutram</a>`
          :execAgency?html`<a class="btn btn-sm" href="#/agency/${execAgency.agencyId}/department/ask">${icon('sparkles',14)} Ask Sutram</a>`
          :finAgency?html`<a class="btn btn-sm" href="#/agency/${finAgency.agencyId}/finance/ask">${icon('sparkles',14)} Ask Sutram</a>`
          :contentAgency?html`<a class="btn btn-sm" href="#/agency/${contentAgency.agencyId}/content/ask">${icon('sparkles',14)} Ask Sutram</a>`
          :opsAgency?html`<a class="btn btn-sm" href="#/agency/${opsAgency.agencyId}/operations/ask">${icon('sparkles',14)} Ask Sutram</a>`
          :adminAgencies[0]?html`<a class="btn btn-sm" href="#/agency/${adminAgencies[0].agencyId}/ask">${icon('sparkles',14)} Ask Sutram</a>`:''}
          <button class="btn btn-sm" data-act="acct.theme" title="Toggle light/dark mode">${dark?'Light mode':'Dark mode'}</button>
          <a class="muted small hide-sm" href="#/account">${me.profile?.name || me.user.email}</a>
          <button class="btn btn-sm" data-act="acct.signout">${icon('logout', 15)} Sign out</button></div>
      </header>
      ${previewAdmin&&preview?.active?html`<div style="background:#101010;color:#fff;padding:8px 24px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;border-bottom:2px solid #E60000;font-size:13px">
        <span><strong>Viewing as:</strong> ${preview.targetLabel} <span class="muted" style="color:#A1A1AA">· You are accessing this workspace as an Agency Admin.</span></span>
        <div style="display:flex;gap:8px;align-items:center">
          ${preview.targetWorkspace==='portal'&&cachedClients.length?html`<select aria-label="Switch Client" data-change="acct.switchClient" data-agency="${previewAdmin.agencyId}" data-name="${previewAdmin.agencyName}" style="height:28px;font-size:12px;background:#1C1C1C;color:#fff;border:1px solid #333;border-radius:6px;padding:0 8px">
            ${cachedClients.map((c:any)=>html`<option value="${c.id}" ${preview.clientId===c.id?'selected':''}>${c.name}</option>`)}
          </select>`:''}
          <button class="btn btn-primary btn-sm" data-act="acct.exitPreview" data-agency="${previewAdmin.agencyId}">Return to Admin</button>
        </div>
      </div>`:''}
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

type ImportPreview = ReturnType<typeof previewTeam> & {fileName:string};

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
    ${rows.length === 100 ? html`<p class="muted small">Showing the latest 100 records.</p>` : ''}
    ${rows.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Name / Title</th><th>Period / Amount</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      ${rows.map(row => html`<tr><td class="strong">${row.name || row.title || row.phase}</td>
      <td class="small muted">${row.period_start || row.service_on || '—'}${row.gross_minor != null ? ` · ${row.currency} ${(row.gross_minor / 100).toFixed(2)}` : ''}</td>
      <td>${statusBadge(row.state || row.status || 'draft')}</td>
      <td><div class="page-actions">${projects&&pilot?reviewButton(agencyId,row.id):''}
      ${projects && !(pilot&&row.status==='draft') && row.status !== 'archived' ? html`<button class="btn btn-sm" data-act="acct.projectStatus"
        data-agency="${agencyId}" data-id="${row.id}" data-active="${row.status === 'active' ? 'yes' : 'no'}">
        ${row.status === 'active' ? 'Put on hold' : 'Activate'}</button>` : ''}</div></td></tr>`)}
    </tbody></table></div>` : empty('No records yet.',projects?'Projects will appear here after you add a client and define the scope.':'Records will appear here as your team starts work.')}`, {actions: reload})}`;
}

function agencyAdminPage(me: AccountMe, agency: AgencyAccess, tab: string, clientId='',part='Overview'): Raw {
  const base = `#/agency/${agency.agencyId}`;
  const section = adminSections.find((item) => item[3] === tab);
  const a=agency.agencyId;
  const enabled=!!me.rights?.[a];
  if(enabled&&tab==='reports'){
    return foundersReportPage({agencyId:a,agencyName:agency.agencyName,userName:me.profile?.name||me.user.email,resource});
  }
  if(enabled&&tab==='growth'){
    return html`<div class="page">${renderGrowthIntelligencePage({agencyId:a,role:'agency_admin',scopedClientId:clientId})}</div>`;
  }
  if(enabled&&['overview','clients','calendar','workflows','qa-centre'].includes(tab)){
    return html`<div class="page">${pageHeader(section![0],agency.agencyName,html`<a class="btn" href="${base}/reports">Founder's Report</a><a class="btn" href="${base}/employees">Team</a><a class="btn btn-primary" href="${base}/clients">Clients</a>`)}
      ${tab==='clients'&&!clientId?html`${panel(a,tab,resource,invalidate)}${clientIntake(a)}`:''}
      ${portfolio(a,resource,tab,clientId,part)}</div>`;
  }
  if(tab==='meetings'&&enabled){
    return html`<div class="page">${pageHeader('Meetings · SutraMeet AI','Prepare smarter, capture decisions and turn conversations into action.',html`<a class="btn btn-primary" href="${base}/clients">Open client workspaces</a>`)}
      <div class="kpi-strip">
        <div class="kpi-strip-item"><small>01 · Prep Call</small><strong>Auto-Synced</strong><span>Active deliverables, blockers &amp; approvals</span></div>
        <div class="kpi-strip-item"><small>02 · Meeting History</small><strong>Consent-Based</strong><span>Transcripts, recordings &amp; MOM status</span></div>
        <div class="kpi-strip-item"><small>03 · Post-Call Actions</small><strong>Task-Linked</strong><span>Decisions &amp; confirmed action items</span></div>
      </div>
      ${card('Prep Call & Post-Call Actions',html`<p class="muted" style="margin-bottom:12px">Generate a structured client brief from authorized deliverables, dependencies and approvals, then convert confirmed Post-Call Actions into tracked project tasks.</p>
      <div class="page-actions"><a class="btn btn-primary" href="${base}/clients">Open client workspaces</a><a class="btn" href="${base}/workflows">Review active workflows</a></div>`)}</div>`;
  }
  if(tab==='ask'&&enabled)return html`<div class="page">${pageHeader('Ask Sutram','Your agency\'s knowledge. One intelligent conversation.')}
    ${renderWorkspaceAskSutram({
      workspaceKey:`admin:${a}`,
      role:'agency_admin',
      agencyId:a,
      userName:me.user.name||'Agency Admin',
      greetingSummary:'Ask about MRR, client health, overdue invoices, QC bottlenecks, or jump straight to any module.',
      suggestedPrompts:[
        'Give me today\'s agency overview.',
        'Which clients need immediate attention?',
        'What is our current MRR?',
        'Show me overdue payments.',
      ],
      context:{agencyId:a,agencyName:agency.agencyName,role:'agency_admin',reportingPeriod:getResolvedWorkspaceRange(`admin:${a}`,'this_month','Asia/Kolkata').range},
      navFn:(q)=>{
        const ql=q.toLowerCase();
        const links:{label:string;href:string}[]=[];
        if(/client|health|attention|vardaan|aranya|kaveri|nirmaan|zestora/.test(ql))links.push({label:'Open Clients',href:`${base}/clients`});
        if(/mrr|invoic|pay|overdue|financ/.test(ql))links.push({label:'Open Finance',href:`${base}/finance`});
        if(/founder|report/.test(ql))links.push({label:'Founder\'s Report',href:`${base}/reports`});
        if(/qc|quality|approv/.test(ql))links.push({label:'Quality Centre',href:`${base}/qa-centre`});
        return links;
      },
    })}
    <div style="margin-top:16px">${liveReport(a,resource)}</div></div>`;
  if(tab==='settings'&&enabled){
    const settings=resource('agency:'+a+':profile',()=>accountApi<any>('/agency-profile?agencyId='+a));
    const aiPrefs=resource('agency:'+a+':ai-prefs',()=>accountApi<any>('/ai-preferences?agencyId='+a));
    const record=settings.data;
    const ai=aiPrefs.data;
    return html`<div class="page">${pageHeader('Settings',agency.agencyName)}
      ${card('AI Preferences & Usage Telemetry',ai?html`
        <div class="kpi-grid" style="margin-bottom:14px">
          ${kpi('AI Runs (This Month)',ai.usage?.totalRuns??0,{tone:'navy'})}
          ${kpi('Tier 1 vs Tier 2',`${ai.usage?.tier1Runs??0} / ${ai.usage?.tier2Runs??0}`,{tone:'blue',sub:'Fast / High-Reasoning'})}
          ${kpi('Fallbacks Triggered',ai.usage?.fallbackCount??0,{tone:'amber'})}
          ${kpi('Active Provider',ai.usage?.activeProvider||'Gemini',{tone:'green'})}
        </div>
        <form data-submit="acct.saveAiPrefs" data-agency="${a}" class="form-grid" style="margin-bottom:8px">
          <label style="display:flex;align-items:center;gap:8px;grid-column:1/-1"><input type="checkbox" name="enabled" ${ai.autoAdvanceEnabled!==false?'checked':''} /><span>Enable Confidence-Based Auto-Advance QC</span></label>
          <label>Minimum Auto-Advance Score (85–98)<input type="number" name="threshold" min="85" max="98" value="${ai.autoAdvanceThreshold??90}" required /></label>
          <div style="grid-column:1/-1"><button class="btn btn-primary btn-sm" type="submit">Save AI Preferences</button></div>
        </form>
      `:aiPrefs.error?alertBox('warning','AI Preferences unavailable.'):html`<p class="muted small">Loading AI preferences…</p>`)}
      ${card('Subscription & Billing',record?.subscription?(()=>{const scfg=getPlanConfig(record.subscription.plan);return html`<div class="kpi-grid" style="margin-bottom:10px">
        ${kpi('Plan',record.subscription.plan,{tone:'navy',sub:scfg?.recommended?'Recommended Tier':undefined})}
        ${kpi('Active Client Limit',formatPlanLimitLabel(record.subscription.plan),{tone:'blue'})}
        ${kpi('Status',record.subscription.status,{tone:record.subscription.status==='active'?'green':'amber'})}
        ${kpi('Period End',record.subscription.current_period_end?new Date(record.subscription.current_period_end).toLocaleDateString():'Unavailable',{tone:'blue'})}
      </div><p class="muted small">Existing subscription terms and agreed pricing are preserved. ${APPLICABLE_TAX_DISCLOSURE} <a class="link" href="/pricing/" target="_blank" rel="noopener">View public plans</a>.</p>`;})():settings.error?'Subscription unavailable':record?'No subscription found':'Loading…')}
      ${card('Agency Schedule & Defaults',html`<div class="kpi-grid kpi-3">
        ${kpi('Working Days','Mon – Fri',{tone:'navy',sub:'Weekdays 1–5'})}
        ${kpi('Daily Capacity','480 min',{tone:'blue',sub:'8 hours per day'})}
        ${kpi('Task Effort','Per Deliverable',{tone:'green',sub:'Configurable per employee'})}
      </div>`)}
      ${card('Agency Profile',record?html`<div class="table-wrap"><table class="data-table"><tbody>
        <tr><th scope="row">Website</th><td class="strong">${record.profile.website||'—'}</td></tr>
        <tr><th scope="row">Industry</th><td>${record.profile.industry||'—'}</td></tr>
        <tr><th scope="row">Services</th><td>${(record.profile.services||[]).map((s:string)=>badge(s,'blue')).reduce((x:any,y:any)=>html`${x} ${y}`,'')||'—'}</td></tr>
      </tbody></table></div>
      ${record.business?html`<details style="margin-top:10px"><summary>Optional business research</summary>${businessSummary(record.business)}</details>`:''}`:html`<p>${settings.error?'Profile unavailable':'Loading…'}</p>`)}
      ${card('Organization & Billing Profile',html`
        <p class="muted small" style="margin-bottom:10px">Single source of truth for registered legal entity, conditional GST/CIN/LLPIN, bank details, and professional A4 invoice PDFs.</p>
        <form data-submit="doc.saveOrgProfile" data-agency="${a}" class="form-grid" style="margin-bottom:14px">
          ${(()=>{const p=getOrganizationBillingProfile(a,agency.agencyName);return html`
            <label>Brand Name<input name="brandName" value="${p.brandName}" required /></label>
            <label>Registered Legal Name<input name="legalName" value="${p.legalName}" required /></label>
            <label>Organization Type<select name="orgType" data-change="doc.orgField" data-agency="${a}">${(['Private Limited','LLP','Partnership','Sole Proprietorship'] as OrgType[]).map(t=>html`<option value="${t}" ${p.orgType===t?'selected':''}>${t}</option>`)}</select></label>
            <label>GST Registration<select name="gstStatus" data-change="doc.orgField" data-agency="${a}">${(['Registered','Unregistered','Exempt','Composition'] as GstRegStatus[]).map(g=>html`<option value="${g}" ${p.gstStatus===g?'selected':''}>${g}</option>`)}</select></label>
            ${p.gstStatus==='Registered'?html`<label>GSTIN (15-char)<input name="gstin" value="${p.gstin}" placeholder="27AABCU9603R1ZM" /></label>`:''}
            ${p.orgType==='Private Limited'?html`<label>CIN<input name="cin" value="${p.cin}" /></label>`:''}
            ${p.orgType==='LLP'?html`<label>LLPIN<input name="llpin" value="${p.llpin}" /></label>`:''}
            <label>PAN<input name="pan" value="${p.pan}" /></label>
            <label>Registered Office Address<input name="address" value="${p.address}" /></label>
            <label>City / State<input name="city" value="${p.city}" /></label>
            <label>Beneficiary Name<input name="beneficiaryName" value="${p.beneficiaryName}" /></label>
            <label>Bank Name<input name="bankName" value="${p.bankName}" /></label>
            <label>Account Number<input name="accountNumber" value="${p.accountNumber}" /></label>
            <label>IFSC Code<input name="ifscCode" value="${p.ifscCode}" /></label>
            <label>Authorized Signatory<input name="signatoryName" value="${p.signatoryName}" /></label>
            <label>Invoice Prefix<input name="invoicePrefix" value="${p.invoicePrefix}" /></label>
          `;})()}
          <div style="grid-column:1/-1"><button class="btn btn-primary btn-sm" type="submit">Save Organization &amp; Billing Profile</button></div>
        </form>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Template</th><th>Category</th><th>Layout</th><th>Formats</th><th>Version</th></tr></thead><tbody>
          ${DOCUMENT_TEMPLATES.map(t=>html`<tr><td class="strong">${t.name}</td><td>${t.category}</td><td>${t.layout==='a4_portrait'?'A4 Portrait':'16:9 Landscape'}</td><td>${t.formats.join(', ').toUpperCase()}</td><td>v${t.version}</td></tr>`)}
        </tbody></table></div>
      `)}
      ${card('Account access',html`<div class="list-row"><span class="list-main"><strong>${me.user.email}</strong></span><a class="btn btn-sm" href="#/account">My access</a></div>`)}</div>`;
  }
  if(tab==='integrations'){
    const intStatusRes=resource(`integrations:status:${agency.agencyId}`,async()=>{
      const sess=currentSession();
      const res=await fetch(`/api/integrations/status?agencyId=${encodeURIComponent(agency.agencyId)}`,{
        headers:sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{},
      });
      return res.ok?await res.json():{teamsConfigured:false,resendConfigured:false,googleConfigured:false,googleOAuthConnected:false,mcpToolsCount:5};
    });
    const intStatus=intStatusRes.data||{teamsConfigured:false,resendConfigured:false,googleConfigured:false,googleOAuthConnected:false,mcpToolsCount:5};
    const mcpRes=resource(`integrations:mcp:${agency.agencyId}`,async()=>{
      const sess=currentSession();
      const res=await fetch(`/api/mcp/tools?agencyId=${encodeURIComponent(agency.agencyId)}`,{
        headers:sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{},
      });
      return res.ok?await res.json():{tools:[]};
    });
    const mcpTools=(mcpRes.data?.tools||[]) as Array<{name:string;description:string;status:string}>;
    const clientsRes=resource(`agency:${agency.agencyId}:clients`,()=>accountApi<{clients:ClientRow[]}>(`/clients?agencyId=${agency.agencyId}`));
    const rawClients=clientsRes.data?.clients||[];
    const clientList=rawClients.filter(c=>!['Archived','Inactive'].includes(String(c.status||'')));
    const gaState=viewState<Record<string,any>>(`ga4:${agency.agencyId}`,{});
    const cats=[
      ['Communication & Storage',['Microsoft Teams','Resend Email','Google Drive','Slack','Gmail','Microsoft OneDrive']],
      ['Calendar & Meetings',['Google Calendar','Microsoft Outlook','Fireflies.ai']],
      ['Analytics & Search',['Google Analytics 4','Google Search Console','Google Ads','Google Business Profile']],
      ['CRM & Finance',['Zoho CRM','HubSpot','Zoho Books','QuickBooks','Razorpay']],
    ] as const;
    const toolMeta=(name:string)=>{
      if(name==='Microsoft Teams')return {ready:Boolean(intStatus.teamsConfigured),label:intStatus.teamsConfigured?'Connected':'Available to Connect',action:'integration.teams.test',btn:'Send Test Alert',extraAction:'integration.teams.digest',extraBtn:'Push Daily Digest Now',desc:'Real-time workflow, churn, and daily ops digest via TEAMS_WEBHOOK_URL.'};
      if(name==='Resend Email')return {ready:Boolean(intStatus.resendConfigured),label:intStatus.resendConfigured?'Connected':'Available to Connect',action:'integration.email.test',btn:'Send Test Email',extraAction:'',extraBtn:'',desc:'Transactional approval links, 48h nudges, and invoice emails via RESEND_API_KEY.'};
      if(name==='Google Calendar'||name==='Google Drive')return {ready:Boolean(intStatus.googleConfigured),label:intStatus.googleConfigured?'OAuth Ready':'Available to Connect',action:'integration.google.connect',btn:'Connect Google',extraAction:'',extraBtn:'',desc:'Google Workspace OAuth 2.0 integration via GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET.'};
      if(name==='Google Analytics 4'||name==='Google Search Console')return {ready:Boolean(intStatus.googleOAuthConnected||intStatus.googleConfigured),label:intStatus.googleOAuthConnected?'Connected':intStatus.googleConfigured?'OAuth Ready':'Available to Connect',action:'integration.google.connect',btn:'Connect Google',extraAction:'',extraBtn:'',desc:'Read-only GA4 & Search Console live connector.'};
      return {ready:false,label:'Connection Required',action:'',btn:'',extraAction:'',extraBtn:'',desc:'Authorized OAuth integration required before syncing records to this workspace.'};
    };
    return html`<div class="page">${pageHeader('Integrations','Connect your existing tools and bring agency intelligence into one workspace.')}
      ${cats.map(([cat,tools])=>card(cat,html`<div class="cx-portfolio">${tools.map(name=>{
        const m=toolMeta(name);
        return html`<div style="border:1px solid var(--border);border-radius:8px;padding:14px;background:var(--surface,#fff)">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px"><strong>${name}</strong>${badge(m.label,m.ready?'green':'gray')}</div>
          <p class="muted small" style="margin-bottom:${m.action?'10px':'0'}">${m.desc}</p>
          ${m.action?html`<div class="page-actions"><button class="btn btn-sm" type="button" data-act="${m.action}" data-agency="${agency.agencyId}">${m.btn}</button>${m.extraAction?html`<button class="btn btn-sm btn-primary" type="button" data-act="${m.extraAction}" data-agency="${agency.agencyId}">${m.extraBtn}</button>`:''}</div>`:''}
        </div>`;
      })}</div>`))}
      ${renderTeamsSmartDigestSettings({ agencyId: agency.agencyId, role: 'agency_admin', userEmail: me.user.email })}
      ${card('GA4 & Google Search Console · Client Property Mapping',html`
        <form data-submit="integration.google.mapClient" data-agency="${agency.agencyId}" class="form-grid">
          <label>Client<select name="clientId" required>${clientList.length?clientList.map(c=>html`<option value="${c.id}">${c.name}</option>`):html`<option value="">${clientsRes.status==='loading'?'Loading clients...':'No active clients found'}</option>`}</select></label>
          <label>GA4 Property ID<input name="ga4PropertyId" placeholder="e.g., 384920194" /></label>
          <label>Search Console Site URL<input name="gscSiteUrl" placeholder="https://example.com/" /></label>
          <div style="grid-column:1/-1" class="page-actions">
            <button class="btn btn-sm btn-primary" type="submit" ${clientList.length?'':'disabled'}>Save Property Mapping</button>
            <button class="btn btn-sm" type="button" data-act="integration.google.syncMetrics" data-agency="${agency.agencyId}">Sync Now</button>
            ${!clientList.length?html`<button class="btn btn-sm" type="button" data-act="acct.refresh" data-prefix="agency:${agency.agencyId}:clients">Refresh Clients</button>`:''}
          </div>
        </form>
        ${gaState.snapshot?html`<div class="alert alert-info" style="margin-top:10px"><strong>${gaState.snapshot.note}</strong>${gaState.snapshot.ga4?` · Sessions: ${gaState.snapshot.ga4.sessions}, Users: ${gaState.snapshot.ga4.activeUsers}`:''}${gaState.snapshot.gsc?` · Clicks: ${gaState.snapshot.gsc.clicks}, Impressions: ${gaState.snapshot.gsc.impressions}`:''}</div>`:''}
      `)}
      ${card(`MCP-Compatible Tool Layer (${mcpTools.length} tools)`,mcpTools.length?html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Tool</th><th>Capability</th><th>Status</th></tr></thead><tbody>
        ${mcpTools.map(t=>html`<tr><td class="strong"><code>${t.name}</code></td><td class="small">${t.description}</td><td>${badge(t.status==='active'?'Active':'Needs Config',t.status==='active'?'green':'amber')}</td></tr>`)}
      </tbody></table></div>`:empty('Loading MCP tools...'))}
    </div>`;
  }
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
    ${field({label:'Employee Name',name:'name',required:true})}${field({label:'Employee ID',name:'employeeCode',required:true})}
    ${field({label:'Official Email',name:'workEmail',type:'email',required:true})}${field({label:'Department',name:'department',required:true})}
    ${field({label:'Designation',name:'designation',required:true})}
    ${select({label:'Reporting Manager',name:'managerKey',empty:'No manager assigned',options:(res.data?.employees||[]).map(e=>[e.source_key,e.name+' · '+(e.employee_code||e.department)] as [string,string])})}</div>
    <p>Saving a profile does not send an invitation or grant access.</p>
    ${formError()}<button class="btn btn-primary">Save profile</button></form></details>`);
  const importCard = card('Import Employee Master', html`
    ${preview ? html`<p><strong>${preview.rows.length}</strong> row(s) ready from ${preview.fileName}.</p>
      ${preview.problems.length ? alertBox('error', html`${preview.problems.length} row(s) need fixing before import:<ul>${preview.problems.slice(0, 8).map((p) => html`<li>${p}</li>`)}</ul>`) : ''}
      <div class="table-wrap"><table class="data-table"><thead><tr><th>Name</th><th>Department</th><th>Designation</th><th>Work email</th><th>Employee ID</th><th>Reporting Manager</th><th>Service groups</th></tr></thead><tbody>
        ${preview.rows.slice(0, 50).map((row) => html`<tr><td>${row.name || '—'}</td><td>${row.department || '—'}</td><td>${row.designation || '—'}</td><td>${row.workEmail || '—'}</td><td>${row.employeeCode || '—'}</td><td>${row.manager||'—'}</td><td>${row.serviceGroups?.join(', ')||'—'}</td></tr>`)}
      </tbody></table></div>${preview.rows.length > 50 ? html`<p class="muted small">Showing 50 of ${preview.rows.length}.</p>` : ''}
      <form data-submit="acct.importEmployees" data-agency="${agency.agencyId}" data-agency-name="${agency.agencyName}" class="stack">
        ${formError()}<div class="page-actions"><button class="btn" type="button" data-act="acct.importCancel" data-agency="${agency.agencyId}">Cancel</button><button class="btn btn-primary" type="submit" ${preview.problems.length ? raw('disabled') : ''}>Import ${preview.rows.length} row(s)</button></div></form>`
    : html`<form data-submit="acct.previewEmployees" data-agency="${agency.agencyId}" class="stack">
      <div class="field"><label for="f-employeeFile">CSV, XLSX or JSON file</label><input id="f-employeeFile" name="employeeFile" type="file" accept=".csv,.xlsx,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required>
      <div class="hint">Use Employees for the six basic fields and Project Allocation for employee IDs and service groups. Review missing fields before saving.</div></div>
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

function clientsTab(agency: AgencyAccess): Raw {
  const res = resource(`agency:${agency.agencyId}:clients`, () => accountApi<{ clients: ClientRow[] }>(`/clients?agencyId=${agency.agencyId}`));
  const addForm = clientIntake(agency.agencyId);
  const sowState = viewState<Record<string, any>>(`acct:${agency.agencyId}:sowDraft`, {});
  const sowCard = card('Zero-Touch SOW-to-Onboarding (AI Draft)', html`
    <p class="muted small" style="margin-bottom:10px">Paste signed SOW or scope text to extract services, monthly deliverables, commercial terms, and ambiguity flags before activating a client.</p>
    <form data-submit="acct.parseSow" data-agency="${agency.agencyId}" class="workspace-form">
      <div class="grid-3">
        <label>Client Name<input name="clientName" type="text" required placeholder="e.g., Kaveri Mobility" value="${sowState.clientName || ''}"></label>
        <label>Client Website (optional)<input name="websiteUrl" type="url" placeholder="https://example.com" value="${sowState.websiteUrl || ''}"></label>
        <label>Billing Cycle<select name="billingCycle"><option value="Monthly">Monthly</option><option value="Quarterly">Quarterly</option></select></label>
      </div>
      <label>SOW / Agreement Scope Text<textarea name="sowText" rows="4" required placeholder="Paste SOW scope, deliverables, monthly quantities, retainer amount, and payment terms...">${sowState.sowText || ''}</textarea></label>
      <button class="btn btn-primary btn-sm" type="submit">Auto-Populate &amp; Allocate Tasks with AI</button>
    </form>
    ${sowState.draft ? html`<div style="margin-top:14px;border-top:1px solid var(--border);padding-top:12px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong>AI-Extracted Draft &amp; Auto-Allocated Tasks</strong>${badge(sowState.modelUsed || 'AI Draft', 'green')}</div>
      <div class="small"><strong>Commercial Draft:</strong> ${sowState.draft.commercial_draft?.detected_currency || 'INR'} ${sowState.draft.commercial_draft?.retainer_amount ?? 'Needs Confirmation'} · ${sowState.draft.commercial_draft?.billing_frequency || 'Monthly'} · ${sowState.draft.commercial_draft?.payment_terms || ''}</div>
      ${(sowState.draft.services || []).map((s: any) => html`<div style="margin-top:8px;padding:8px;border:1px solid var(--border);border-radius:6px">
        <strong>${s.service_name}</strong> <span class="muted small">(${s.department_hint})</span>
        <ul class="small" style="margin:4px 0 0 18px">${(s.deliverables || []).map((d: any) => html`<li>${d.title}: <strong>${d.monthly_quantity ?? 'Needs Confirmation'}</strong> ${d.unit} ${d.requires_client_approval ? badge('Client Approval', 'amber') : ''}</li>`)}</ul>
      </div>`)}
      ${(sowState.allocatedTasks || []).length ? html`<div style="margin-top:10px"><strong class="small">Auto-Allocated Tasks (${sowState.allocatedTasks.length})</strong><ul class="small" style="margin:4px 0 0 18px">${sowState.allocatedTasks.map((t: any) => html`<li><strong>${t.title}</strong> → ${t.assigneeName} (${t.assigneeRole}) — <span class="muted">${t.assignmentReason}</span></li>`)}</ul></div>` : ''}
      ${(sowState.draft.ambiguous_items || []).length ? html`<div class="alert alert-error" style="margin-top:10px"><strong>Needs Confirmation:</strong> ${(sowState.draft.ambiguous_items || []).join(' · ')}</div>` : ''}
    </div>` : ''}
  `);
  if (res.status === 'loading') return html`${addForm}${sowCard}${loading()}`;
  if (res.status === 'error') return html`${addForm}${sowCard}${alertBox('error', res.error || '')}`;
  const clients = res.data!.clients;
  return html`${card(`Clients · ${clients.length}`, clients.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Client</th><th>Website</th><th>Status</th><th></th></tr></thead><tbody>
    ${clients.map((c) => html`<tr><td class="strong">${c.name}<span class="muted small block">${c.legal_name || ''}</span></td><td>${c.website || '—'}</td><td>${statusBadge(c.status)}</td>
      <td><button class="btn btn-sm" data-act="acct.inviteClient" data-agency="${agency.agencyId}" data-id="${c.id}" data-name="${c.name}">Invite client user</button></td></tr>`)}
  </tbody></table></div>` : empty('No clients yet', 'Add a client company, then invite its users to the client portal.', '', 'building'))}${addForm}${sowCard}`;
}

// ---------------------------------------------------------------- view entry point

export function accountView(route: Route): { page: Raw; title: string } {
  const cfg = accountConfig();
  if (cfg.mode === 'unavailable') return { page: unavailablePage(cfg.error || ''), title: 'Sign-in unavailable' };
  const path = route.path;
  if (path === 'auth/continue') return { page: continuePage(), title: 'Signing in' };
  if (path.startsWith('approve/')) {
    const token = path.slice('approve/'.length).split('/')[0] || '';
    const res = resource(`public:approval:${token}`, async () => {
      const r = await fetch(`/api/public/approval/${encodeURIComponent(token)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new AppError(d.error || 'Approval link is invalid or expired.');
      return d.item;
    });
    const done = viewState<Record<string, any>>(`public:approval:done:${token}`, {});
    return {
      title: '1-Click Client Approval · Sutram',
      page: html`<main class="join" style="max-width:640px;margin:32px auto;padding:0 16px">
        <div style="margin-bottom:16px">${logoFull(140)}</div>
        ${done.submitted
          ? card('Response Recorded', html`<div class="alert alert-info"><strong>${done.decision === 'approve' ? 'Approved!' : 'Changes Requested'}</strong> — Thank you. The Sutram team has been notified and the deliverable status has been updated.</div>`)
          : res.status === 'loading' ? loading('Loading deliverable details…')
          : res.status === 'error' ? card('Approval Link Unavailable', alertBox('error', res.error || 'This link has expired or already been used.'))
          : card(`${res.data.clientName} · Client Approval`, html`
              <p class="muted small">Deliverable: <strong>${res.data.title}</strong> · ${res.data.service} · v${res.data.version} · Due ${dateText(res.data.dueOn)}</p>
              <div style="padding:12px;border:1px solid var(--border);border-radius:8px;background:var(--bg);margin:12px 0;white-space:pre-line">${res.data.contentPreview || 'No text preview attached.'}</div>
              <form data-submit="public.approval.respond" data-token="${token}" class="stack" style="gap:10px">
                <label>Feedback (required if requesting changes)<textarea name="feedback" rows="3" placeholder="Optional approval note or requested edits..."></textarea></label>
                <div class="page-actions">
                  <button class="btn btn-primary" type="submit" name="decision" value="approve">Approve Deliverable →</button>
                  <button class="btn" type="submit" name="decision" value="request_changes">Request Changes</button>
                </div>
              </form>
            `)}
      </main>`,
    };
  }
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
  const deniedModule=me.rights&&section==='agency'&&['calendar','workflows','qa-centre','finance','reports','projects','department','client-management','my-tasks','ask','growth'].includes(tab)
    &&!modules?.includes(['finance','reports'].includes(tab)?tab:tab==='growth'?'research':'projects');
  const preview=getWorkspacePreview();
  const previewAdmin=preview?me.agencies.find(a=>a.agencyId===preview.agencyId&&a.role==='super_admin'&&a.status==='active'&&a.agencyStatus==='Active'):undefined;
  const previewWs=(ws:PreviewWorkspaceKey)=>Boolean(previewAdmin&&preview?.active&&preview.targetWorkspace===ws&&preview.agencyId===id);
  if(deniedModule||(me.rights&&section==='portal'&&!modules&&!previewWs('portal'))){
    page=html`<div class="page">${alertBox('info','This workspace or module is inactive. Contact your administrator.')} <a href="#/account">My access</a></div>`;
  } else if (section === 'platform' && me.platformOwner) {
    page = agencyMasterPage(me.pilot,me.subscriptionControls);
    title = 'Agency Master';
  } else if(destinations(me).some(w=>w.path===path&&w.role!=='super_admin')&&(!cfg.operations||!me.pilot)){
    title='Workspace access';
    page=html`<div class="page">${pageHeader(title,'Your membership is verified. Operational access is pending activation.')}<a href="#/account">My access</a></div>`;
  } else if(section==='agency'&&id&&tab==='client-management'&&cfg.operations&&((taskAccess(me,id)&&agencyPath(taskAccess(me,id)!.role)==='client-management')||previewWs('client-management'))){
    const access=taskAccess(me,id)||previewAdmin!;
    try{
      const out=accountWorkspacePage({agencyId:id,agencyName:access.agencyName,role:'account_manager',userId:me.user.id,userName:me.profile?.name||me.user.email,userEmail:me.user.email,pageTab:route.parts[3]||'dashboard',resource});
      title=out.title;
      page=out.page;
    }catch(err){
      title=`${access.agencyName} · Account Workspace`;
      page=html`<div class="page">${alertBox('error',err instanceof Error?err.message:'Account Workspace failed to render.')}</div>`;
    }
  } else if(section==='agency'&&id&&tab==='content'&&cfg.operations&&((taskAccess(me,id)&&agencyPath(taskAccess(me,id)!.role)==='content')||previewWs('content'))){
    const access=taskAccess(me,id)||previewAdmin!;
    const out=contentWorkspacePage({agencyId:id,agencyName:access.agencyName,department:access.department||'Content',role:previewWs('content')?'content_tl':access.role,userId:me.user.id,userName:me.profile?.name||me.user.email,userEmail:me.user.email,pageTab:route.parts[3]||'dashboard',resource});
    title=out.title;
    page=out.page;
  } else if(section==='agency'&&id&&tab==='operations'&&cfg.operations&&((taskAccess(me,id)&&agencyPath(taskAccess(me,id)!.role)==='operations')||previewWs('operations'))){
    const access=taskAccess(me,id)||previewAdmin!;
    const out=operationsWorkspacePage({agencyId:id,agencyName:access.agencyName,department:access.department||'Operations',role:previewWs('operations')?'ops_head':access.role,userId:me.user.id,userName:me.profile?.name||me.user.email,userEmail:me.user.email,pageTab:route.parts[3]||'dashboard',resource});
    title=out.title;
    page=out.page;
  } else if(section==='agency'&&id&&tab==='department'&&cfg.operations&&
    ((taskAccess(me,id)&&agencyPath(taskAccess(me,id)!.role)==='department')||previewWs('department'))){
    const access=taskAccess(me,id)||previewAdmin!;
    const out=executionWorkspacePage({agencyId:id,agencyName:access.agencyName,department:access.department||'',role:previewWs('department')?'cod':access.role,userId:me.user.id,userName:me.profile?.name||me.user.email,userEmail:me.user.email,basePath:`#/agency/${id}/department`,pageTab:route.parts[3]||'dashboard',resource});
    title=out.title;
    page=out.page;
  } else if(section==='portal'&&cfg.operations&&id&&tab&&((me.pilot&&me.clients.some(c=>c.agencyId===id&&c.clientId===tab&&c.status==='active'&&c.clientStatus==='Active'&&c.agencyStatus==='Active'))||previewWs('portal'))){
    const access=me.clients.find(c=>c.agencyId===id&&c.clientId===tab&&c.status==='active')||{agencyId:id,agencyName:previewAdmin!.agencyName,clientId:tab,clientName:preview?.clientName||'Client Preview',role:'client_admin'};
    const out=clientWorkspacePage({agencyId:id,agencyName:access.agencyName,clientId:tab,clientName:access.clientName,role:access.role,userId:me.user.id,userName:me.profile?.name||me.user.email,userEmail:me.user.email,pageTab:route.parts[3]||'dashboard',resource});
    title=out.title;
    page=out.page;
  } else if(section==='agency'&&id&&tab==='finance'&&cfg.operations&&(['finance_exec','finance_lead'].includes(taskAccess(me,id)?.role||'')||previewWs('finance'))){
    const access=taskAccess(me,id)||previewAdmin!;
    const out=financeWorkspacePage({agencyId:id,agencyName:access.agencyName,role:previewWs('finance')?'finance_lead':access.role,userId:me.user.id,userName:me.profile?.name||me.user.email,userEmail:me.user.email,pageTab:route.parts[3]||'dashboard',resource});
    title=out.title;
    page=out.page;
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
    (section==='agency'&&taskAccess(me,id)&&['qa-centre','workflows','ask','growth','reports','my-tasks','employees'].includes(tab))){
    page=html`${page}<div class="page">${operationDesk(id,me.user.id,resource,'')}</div>`;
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
  const s = viewState(`acct:invite:${agencyId}`, { wsRole: 'execution' as WorkspaceRoleKey, subRole: 'seo_exec' });
  const { spec, backendRole } = resolveWorkspaceRoleSpec(s.wsRole, s.subRole);
  const clientsData = (resources.get(`agency:${agencyId}:clients`)?.data as { clients?: ClientRow[] } | undefined)?.clients || [];
  openModal(() => modalShell(employee ? `Invite ${employee.name}` : 'Add New User & Assign Access', html`<form id="acct-invite-form" data-submit="acct.createEmployeeInvite" data-agency="${agencyId}" data-employee="${employee?.id || ''}" novalidate>
      ${employee ? html`<p class="muted small">${employee.designation} · ${employee.department} · ${employee.work_email}</p><input type="hidden" name="name" value="${employee.name}"><input type="hidden" name="email" value="${employee.work_email || ''}">`
        : html`${field({ label: 'Full Name *', name: 'name', required: true })}${field({ label: 'Email Address *', name: 'email', type: 'email', required: true })}`}
      <label class="field">Assign Workspace Role *
        <select name="workspaceRole" data-change="acct.inviteRoleChange" data-agency="${agencyId}">
          ${WORKSPACE_ROLES.map((r) => html`<option value="${r.key}" ${s.wsRole === r.key ? 'selected' : ''}>${r.label}</option>`)}
        </select>
      </label>
      <label class="field">${s.wsRole === 'client' ? 'Client Access Role' : 'Designation / Role Level'}
        <select name="role">
          ${spec.subRoles.map((sr) => html`<option value="${sr.value}" ${backendRole === sr.value ? 'selected' : ''}>${sr.label}</option>`)}
        </select>
      </label>
      ${s.wsRole === 'client' ? html`
        <label class="field">Client Account *
          <select name="clientId" required>
            <option value="">Select existing client…</option>
            ${clientsData.map((c) => html`<option value="${c.id}">${c.name}</option>`)}
          </select>
        </label>
      ` : html`
        ${field({ label: 'Department / Service', name: 'department', value: employee?.department || (s.wsRole === 'content' ? 'Content' : s.wsRole === 'finance' ? 'Finance' : s.wsRole === 'operations' ? 'Operations' : '') })}
        ${field({ label: 'Phone Number (Optional)', name: 'phone', value: '' })}
      `}
      <div style="margin:10px 0;padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--bg)">
        <div class="strong small" style="margin-bottom:4px">Automatically Assigned Access</div>
        <div class="small"><strong>Workspace:</strong> ${spec.workspaceName}</div>
        <div class="small"><strong>Client Scope:</strong> ${spec.clientScope}</div>
        <div class="small"><strong>Approval Authority:</strong> ${spec.approvalAuthority}</div>
        <div class="small"><strong>Financial Visibility:</strong> ${spec.financialVisibility}</div>
        <div class="small muted" style="margin-top:4px"><strong>Modules (${spec.modules.length}):</strong> ${spec.modules.join(', ')}</div>
      </div>
      <p class="muted small">Creates a secure, expiring invitation linked to the selected workspace role.</p>${formError()}</form>`,
    html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="acct-invite-form">Create User &amp; Save Invitation</button>`), 'md');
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
  'content.selectClient':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const user=currentSession()?.userId||'';
    viewState(`content:${form.dataset.agency}:${user}:workspace:ui`,{clientId:'',subTab:'',viewMode:'list',briefTemplate:'reddit',studioTaskId:'',studioTitle:'',studioBody:'',studioPanelLeft:true,studioPanelRight:true,question:'',checkMsg:''}).clientId=String(new FormData(form).get('clientId')||'');
    rerender();
  },
  'content.subTab':el=>{
    viewState(`content:${el.dataset.agency}:${el.dataset.user}:workspace:ui`,{}).subTab=el.dataset.sub||'';
    rerender();
  },
  'content.briefTpl':el=>{
    viewState(`content:${el.dataset.agency}:${el.dataset.user}:workspace:ui`,{}).briefTemplate=el.dataset.tpl||'reddit';
    rerender();
  },
  'content.openStudio':el=>{
    const s=viewState(`content:${el.dataset.agency}:${el.dataset.user}:workspace:ui`,{}) as Record<string,any>;
    s.studioTaskId=el.dataset.id||'';
    s.studioTitle=el.dataset.title||'';
    location.hash=`#/agency/${el.dataset.agency}/content/studio`;
    rerender();
  },
  'content.togglePanel':el=>{
    const s=viewState(`content:${el.dataset.agency}:${el.dataset.user}:workspace:ui`,{studioPanelLeft:true,studioPanelRight:true}) as Record<string,any>;
    if(el.dataset.side==='left')s.studioPanelLeft=!s.studioPanelLeft;
    else s.studioPanelRight=!s.studioPanelRight;
    rerender();
  },
  'content.draftInput':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const s=viewState(`content:${form.dataset.agency}:${form.dataset.user}:workspace:ui`,{}) as Record<string,any>;
    s.studioTitle=String(d.get('title')||'');
    s.studioBody=String(d.get('body')||'');
  },
  'content.saveDraft':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const s=viewState(`content:${form.dataset.agency}:${form.dataset.user}:workspace:ui`,{}) as Record<string,any>;
    s.studioTitle=String(d.get('title')||'');
    s.studioBody=String(d.get('body')||'');
    s.checkMsg='Draft saved locally in workspace.';
    rerender();
  },
  'content.validateBrief':el=>{
    const s=viewState(`content:${el.dataset.agency}:${el.dataset.user}:workspace:ui`,{}) as Record<string,any>;
    const words=String(s.studioBody||'').trim()?String(s.studioBody).trim().split(/\s+/).length:0;
    s.checkMsg=words>=50?`Requirements Met (${words} words). Ready for editorial submission.`:`Corrections Required: ${words} words written. Expand draft to meet brief requirements.`;
    rerender();
  },
  'content.ask':el=>{
    const form=el.closest('form') as HTMLFormElement;
    viewState(`content:${form.dataset.agency}:${form.dataset.user}:workspace:ui`,{}).question=String(new FormData(form).get('question')||'');
    rerender();
  },
  'content.dismissBanner':el=>{
    (viewState(`content:${el.dataset.agency}:${el.dataset.user}:workspace:ui`,{}) as Record<string,any>).aiBanner='';
    rerender();
  },
  'content.generateFirstDraft':async el=>{
    const a=el.dataset.agency||'',p=el.dataset.project||'',id=el.dataset.id||'',u=el.dataset.user||'';
    if(!a||!p||!id)return;
    if(el.dataset.hasdraft==='1'&&!confirm('Replace your current unsaved draft with an AI First Draft?'))return;
    const s=viewState(`content:${a}:${u}:workspace:ui`,{}) as Record<string,any>;
    s.aiDraftLoading=true;s.aiError='';rerender();
    try{
      const sess=currentSession();
      const res=await fetch('/api/content/generate-first-draft',{
        method:'POST',
        headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
        body:JSON.stringify({agencyId:a,projectId:p,workId:id}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new Error(data.error||'Could not generate AI First Draft.');
      s.aiDraftLoading=false;
      s.aiBanner=`AI First Draft generated from Client Brief & Brand Guidelines (${data.modelUsed||'AI'}) · Ready for writer refinement`;
      invalidate('agency:'+a);
      invalidate(`content:${a}:`);
      invalidate(`exec:${a}:`);
      invalidate(`am:${a}:`);
      invalidate(`portal:${a}:`);
      toast('AI First Draft ready in editor','success');
      rerender();
    }catch(err){
      s.aiDraftLoading=false;
      s.aiError=err instanceof Error?err.message:'AI First Draft generation failed.';
      rerender();
    }
  },
  'content.resolveRevision':async el=>{
    const a=el.dataset.agency||'',p=el.dataset.project||'',id=el.dataset.id||'',u=el.dataset.user||'';
    if(!a||!p||!id)return;
    const s=viewState(`content:${a}:${u}:workspace:ui`,{}) as Record<string,any>;
    const bodyEl=document.querySelector('textarea[name="body"]') as HTMLTextAreaElement|null;
    const titleEl=document.querySelector('input[name="title"]') as HTMLInputElement|null;
    const origDraft=bodyEl?.value||'';
    s.aiError='';
    toast('Applying reviewer feedback & checking brief compliance…','info');
    try{
      const sess=currentSession();
      const res=await fetch('/api/content/resolve-revision',{
        method:'POST',
        headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
        body:JSON.stringify({agencyId:a,projectId:p,workId:id,draftOverride:origDraft}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new Error(data.error||'AI revision resolver failed.');
      s.pendingRevision={agencyId:a,projectId:p,workId:id,title:titleEl?.value||'',revisedContent:data.revised_content||'',changesMade:data.changes_made||[],manualChecks:data.remaining_manual_checks||[],origDraft,modelUsed:data.modelUsed||'AI'};
      openModal(()=>modalShell('AI Revision Preview',html`
        <div class="stack" style="gap:12px">
          <div><strong class="small">Changes Made (${data.modelUsed||'AI'})</strong>
            <ul class="small" style="margin:6px 0 0 18px">${(data.changes_made||[]).map((c:string)=>html`<li>${c}</li>`)}</ul>
          </div>
          ${(data.remaining_manual_checks||[]).length?html`<div><strong class="small">Manual Checks Required</strong><ul class="small muted" style="margin:6px 0 0 18px">${data.remaining_manual_checks.map((m:string)=>html`<li>${m}</li>`)}</ul></div>`:''}
          <div class="grid-2">
            <div><strong class="small muted">Original Draft</strong><pre class="small" style="white-space:pre-wrap;max-height:220px;overflow:auto;padding:8px;border:1px solid var(--border);border-radius:6px">${origDraft}</pre></div>
            <div><strong class="small">AI-Fixed Draft</strong><pre class="small" style="white-space:pre-wrap;max-height:220px;overflow:auto;padding:8px;border:1px solid var(--border);border-radius:6px">${data.revised_content||''}</pre></div>
          </div>
        </div>`,
        html`<button class="btn" data-act="modal.close">Discard</button><button class="btn btn-primary" data-act="content.applyRevision" data-agency="${a}" data-user="${u}">Apply to Editor</button>`),'lg');
    }catch(err){
      s.aiError=err instanceof Error?err.message:'Could not resolve revision with AI.';
      rerender();
    }
  },
  'content.applyRevision':async el=>{
    const a=el.dataset.agency||'',u=el.dataset.user||'';
    const s=viewState(`content:${a}:${u}:workspace:ui`,{}) as Record<string,any>;
    const rev=s.pendingRevision;
    if(!rev)return;
    await accountApi('/workflow',{
      method:'POST',
      body:{a:rev.agencyId,p:rev.projectId,workId:rev.workId,action:'save_draft',payload:{title:rev.title,body:rev.revisedContent},effectiveRole:'content'},
    });
    s.pendingRevision=null;
    s.aiBanner=`AI revision fix applied (${rev.modelUsed}) · Review and click Submit for Execution QC when ready.`;
    closeModal();
    invalidate('agency:'+a);
    invalidate(`content:${a}:`);
    invalidate(`exec:${a}:`);
    invalidate(`am:${a}:`);
    invalidate(`portal:${a}:`);
    toast('Applied AI revision to editor','success');
    rerender();
  },
  'workflow.openQcReport':el=>{
    const a=el.dataset.agency||'',id=el.dataset.id||'';
    let task:any=null;
    resources.forEach((r,k)=>{
      if((k.startsWith(`agency:${a}`)||k.startsWith(`am:${a}:`)||k.startsWith(`content:${a}:`)||k.startsWith(`exec:${a}:`)||k.startsWith(`portal:${a}:`))&&r.data){
        const list=(r.data as any).tasks;
        if(Array.isArray(list))task=list.find((t:any)=>t.id===id)||task;
      }
    });
    const rep=task?.details?.qc_report;
    const det=Array.isArray(rep?.deterministic_checks)?rep.deterministic_checks:[];
    const crit=Array.isArray(rep?.ai_result?.criteria_results)?rep.ai_result.criteria_results:[];
    openModal(()=>modalShell('AI QC Evaluation Report',html`
      <div class="stack" style="gap:12px">
        <div class="kpi-grid kpi-3">
          ${kpi('QC Score',`${task?.details?.qc_score??rep?.score??'—'}%`,{tone:'green'})}
          ${kpi('Auto-Advanced',task?.details?.qc_auto_advanced?'Yes':'No',{tone:task?.details?.qc_auto_advanced?'green':'amber'})}
          ${kpi('Model',rep?.model_used||'manual',{tone:'blue'})}
        </div>
        <div><strong class="small">Deterministic Checks</strong><div class="list" style="margin-top:6px">
          ${det.map((c:any)=>html`<div class="list-row"><span class="list-main small">${c.name} · <span class="muted">${c.detail}</span></span>${badge(c.passed?'Pass':'Fail',c.passed?'green':'red')}</div>`)}
        </div></div>
        ${crit.length?html`<div><strong class="small">AI Criteria Breakdown</strong><div class="list" style="margin-top:6px">
          ${crit.map((c:any)=>html`<div class="list-row"><span class="list-main small">${c.criterion} · <span class="muted">${c.note}</span></span>${badge(`${c.score}%`,c.passed?'green':'amber')}</div>`)}
        </div></div>`:''}
        ${rep?.ai_result?.summary?html`<p class="small muted">${rep.ai_result.summary}</p>`:''}
      </div>`,html`<button class="btn btn-primary" data-act="modal.close">Close</button>`),'md');
  },
  'acct.saveAiPrefs':async el=>{
    const form=el.closest('form') as HTMLFormElement;
    const a=form.dataset.agency||'';
    const fd=new FormData(form);
    const enabled=fd.get('enabled')==='on';
    const threshold=Number(fd.get('threshold')||90);
    await submitting(form,async()=>{
      await accountApi('/ai-preferences',{method:'POST',body:{agencyId:a,enabled,threshold}});
      invalidate('agency:'+a+':ai-prefs');
      toast('AI preferences saved','success');
      rerender();
    });
  },
  'exec.verifyLiveUrl':async el=>{
    const a=el.dataset.agency||'',p=el.dataset.project||'',id=el.dataset.id||'',url=el.dataset.url||'';
    if(!a||!url)return;
    toast('Verifying live publication URL…','info');
    const sess=currentSession();
    const res=await fetch('/api/execution/verify-evidence-url',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a,projectId:p,workId:id,url}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'URL verification failed.');
    const st=data.result?.verification_status||'unable_to_verify';
    invalidate(`exec:${a}:`);invalidate(`am:${a}:`);
    toast(`URL status: ${st.replace(/_/g,' ')}`,st==='live'?'success':st==='removed'?'error':'warning');
    rerender();
  },
  'integration.teams.test':async el=>{
    const a=el.dataset.agency||'';
    const sess=currentSession();
    const res=await fetch('/api/integrations/teams/test',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Teams webhook test failed.');
    toast('Microsoft Teams alert sent successfully.','success');
  },
  'integration.email.test':async el=>{
    const a=el.dataset.agency||'';
    const sess=currentSession();
    const res=await fetch('/api/integrations/email/test',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Resend email test failed.');
    toast(`Test email sent via Resend to ${data.to||'your email'}.`,'success');
  },
  'integration.google.connect':async el=>{
    const a=el.dataset.agency||'';
    const sess=currentSession();
    const res=await fetch(`/api/integrations/google/auth-url?agencyId=${encodeURIComponent(a)}`,{
      headers:sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{},
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok||!data.authUrl)throw new AppError(data.error||'Could not start Google OAuth.');
    window.open(data.authUrl,'_blank','noopener');
  },
  'integration.teams.digest':async el=>{
    const a=el.dataset.agency||'';
    const sess=currentSession();
    const res=await fetch('/api/integrations/teams/digest',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Teams digest failed.');
    toast(data.delivered?'Daily digest pushed to Microsoft Teams.':(data.reason||'Teams webhook not configured.'),data.delivered?'success':'warning');
  },
  'integration.google.mapClient':async el=>{
    const form=el.closest('form') as HTMLFormElement;
    const a=form.dataset.agency||'';
    const fd=new FormData(form);
    const clientId=String(fd.get('clientId')||'');
    await submitting(form,async()=>{
      const sess=currentSession();
      const res=await fetch('/api/integrations/google/map-client',{
        method:'POST',
        headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
        body:JSON.stringify({agencyId:a,clientId,ga4PropertyId:String(fd.get('ga4PropertyId')||''),gscSiteUrl:String(fd.get('gscSiteUrl')||'')}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new AppError(data.error||'Could not save property mapping.');
      (viewState<Record<string,any>>(`ga4:${a}`,{})).lastClientId=clientId;
      toast('GA4 / GSC property mapping saved.','success');
    });
  },
  'integration.google.syncMetrics':async el=>{
    const a=el.dataset.agency||'';
    const form=el.closest('form') as HTMLFormElement;
    const clientId=String((form?new FormData(form).get('clientId'):'')||(viewState<Record<string,any>>(`ga4:${a}`,{})).lastClientId||'');
    if(!clientId)throw new AppError('Select a client first.');
    const sess=currentSession();
    const res=await fetch('/api/integrations/google/sync-metrics',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a,clientId}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Sync failed.');
    (viewState<Record<string,any>>(`ga4:${a}`,{})).snapshot=data.snapshot;
    toast(data.snapshot?.note||'GA4/GSC sync complete.',data.snapshot?.connected?'success':'warning');
    rerender();
  },
  'am.createApprovalLink':async el=>{
    const a=el.dataset.agency||'',w=el.dataset.id||'';
    const sess=currentSession();
    const res=await fetch('/api/approvals/create-share-link',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a,workId:w}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Could not create approval link.');
    openModal(()=>modalShell('1-Click Client Approval Link',html`
      <div class="stack" style="gap:10px">
        <p class="muted small">Share this link with the client to let them Approve or Request Changes in 1 click without logging in (valid 7 days).</p>
        <input readonly value="${data.approvalUrl||''}" />
        <div class="page-actions">
          <button class="btn btn-primary btn-sm" type="button" onclick="navigator.clipboard?.writeText('${data.approvalUrl||''}')">Copy Link</button>
          <a class="btn btn-sm" href="${data.approvalUrl||'#'}" target="_blank" rel="noopener">Open Preview</a>
          <button class="btn btn-sm" type="button" data-act="modal.close">Close</button>
        </div>
      </div>
    `));
  },
  'am.runApprovalNudges':async el=>{
    const a=el.dataset.agency||'';
    const sess=currentSession();
    const res=await fetch('/api/approvals/run-nudges',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'48h nudge check failed.');
    toast(`48h nudge check complete: ${data.nudgedCount||0} item(s) nudged.`,'success');
  },
  'public.approval.respond':async el=>{
    const form=el.closest('form') as HTMLFormElement;
    const token=form.dataset.token||'';
    const decision=(el as HTMLButtonElement).value||((document.activeElement as HTMLButtonElement)?.value)||'approve';
    const feedback=String(new FormData(form).get('feedback')||'');
    await submitting(form,async()=>{
      const res=await fetch(`/api/public/approval/${encodeURIComponent(token)}/respond`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({decision,feedback}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new AppError(data.error||'Could not submit approval.');
      const st=viewState<Record<string,any>>(`public:approval:done:${token}`,{});
      st.submitted=true;st.decision=decision;
      rerender();
    });
  },
  'am.checkScopeCreep':async el=>{
    const form=el.closest('form') as HTMLFormElement;
    const a=form.dataset.agency||'';
    const fd=new FormData(form);
    const clientId=String(fd.get('clientId')||'');
    const sourceType=String(fd.get('sourceType')||'client_request');
    const textContent=String(fd.get('textContent')||'');
    await submitting(form,async()=>{
      const sess=currentSession();
      const res=await fetch('/api/ai/check-scope-creep',{
        method:'POST',
        headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
        body:JSON.stringify({agencyId:a,clientId,sourceType,textContent}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new AppError(data.error||'Scope-creep analysis failed.');
      (viewState(`am:${a}:workspace:ui`,{}) as Record<string,any>).scopeCreep={...data.result,clientId};
      toast(data.result?.is_out_of_scope?'Out-of-scope work flagged':'Request is within signed SOW',data.result?.is_out_of_scope?'warning':'success');
      rerender();
    });
  },
  'am.reviewChangeOrder':el=>{
    const a=el.dataset.agency||'';
    const sc=(viewState(`am:${a}:workspace:ui`,{}) as Record<string,any>).scopeCreep;
    if(!sc)return;
    const co=sc.draft_change_order||{};
    openModal(()=>modalShell('Draft Add-on Quote / Change Order',html`
      <div class="stack" style="gap:10px">
        <label>Change Order Title<input value="${co.title||''}" /></label>
        <label>Client-Facing Summary<textarea rows="3">${co.client_facing_summary||''}</textarea></label>
        <label>Fee (Editable)<input value="${co.fee_note||'TBD / Configure Fee'}" /></label>
        <div><strong class="small">Out-of-Scope Items</strong><ul class="small" style="margin:4px 0 0 18px">
          ${(sc.out_of_scope_items||[]).map((x:any)=>html`<li><strong>${x.item}</strong> — ${x.reason} (${x.estimated_effort})</li>`)}
        </ul></div>
      </div>`,
      html`<button class="btn" data-act="modal.close">Close</button><button class="btn btn-primary" data-act="am.saveAmendment" data-agency="${a}">Save as Scope Amendment Request</button>`),'md');
  },
  'am.saveAmendment':el=>{
    const a=el.dataset.agency||'';
    emitNotification({agencyId:a,category:'scope',title:'Scope Amendment Request Saved',detail:'Draft Change Order recorded for AM & Admin review.',href:`#/agency/${a}/client-management/scope`,dedupeKey:`co:${a}:${Date.now()}`});
    closeModal();
    toast('Saved as Scope Amendment Request','success');
  },
  'growth.scanWhitespace':async el=>{
    const a=el.dataset.agency||'',clientId=el.dataset.client||'';
    toast('Scanning active portfolio for white-space opportunities…','info');
    const sess=currentSession();
    const res=await fetch('/api/growth/detect-whitespace',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a,clientId}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'White-space scan failed.');
    (viewState(`am:${a}:workspace:ui`,{}) as Record<string,any>).whitespaceOpps=data.opportunities||[];
    toast(`Found ${(data.opportunities||[]).length} white-space opportunity(ies)`,'success');
    rerender();
  },
  'growth.generateDeck':async el=>{
    const a=el.dataset.agency||'',idx=Number(el.dataset.idx||0);
    const opps=((viewState(`am:${a}:workspace:ui`,{}) as Record<string,any>).whitespaceOpps as any[])||[];
    const opp=opps[idx];
    if(!opp)return;
    toast('Generating 16:9 Expansion Pitch Deck…','info');
    const sess=currentSession();
    const res=await fetch('/api/growth/generate-upsell-deck',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a,...opp}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Expansion deck generation failed.');
    const bin=Uint8Array.from(atob(data.base64),c=>c.charCodeAt(0));
    const blob=new Blob([bin],{type:data.mimeType||'application/pdf'});
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download=data.filename||'Expansion_Deck.pdf';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
    toast(`Downloaded ${link.download}`,'success');
  },
  'intel.loadChurnRadar':async el=>{
    const a=el.dataset.agency||'';
    toast('Calculating Predictive Churn Radar…','info');
    const sess=currentSession();
    const res=await fetch(`/api/intelligence/churn-radar?agencyId=${encodeURIComponent(a)}`,{
      headers:{...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Churn radar failed.');
    (viewState(`am:${a}:workspace:ui`,{}) as Record<string,any>).churnRadar=data.radar||[];
    toast('Churn & Risk Radar updated','success');
    rerender();
  },
  'intel.openRecovery':async el=>{
    const a=el.dataset.agency||'',clientId=el.dataset.client||'';
    if(!a||!clientId)return;
    toast('Generating 3-point AI recovery plan…','info');
    const sess=currentSession();
    const res=await fetch('/api/intelligence/churn-radar',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a,clientId}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Could not generate recovery plan.');
    const entry=data.entry||{};
    const actionsList:string[]=data.recovery?.actions||[];
    openModal(()=>modalShell(`Recovery Plan · ${entry.clientName||'Client'}`,html`
      <div class="stack" style="gap:12px">
        <div class="kpi-grid kpi-3">
          ${kpi('Risk Score',`${entry.riskScore??0}/100`,{tone:entry.riskScore>=55?'red':'amber'})}
          ${kpi('Classification',entry.classification||'Moderate',{tone:entry.riskScore>=55?'red':'amber'})}
          ${kpi('Delivery Pace',`${entry.deliveryPacePct??100}%`,{tone:'blue'})}
        </div>
        <div><strong class="small">Triggered Risk Signals</strong><div class="page-actions" style="margin-top:6px">
          ${(entry.signals||[]).map((s:string)=>badge(s,'amber'))}
        </div></div>
        <div><strong class="small">3-Point AI Recovery Action Plan</strong><ol class="small" style="margin:6px 0 0 18px">
          ${actionsList.map((act:string)=>html`<li>${act}</li>`)}
        </ol></div>
      </div>`,
      html`<button class="btn" data-act="modal.close">Close</button><button class="btn btn-primary" data-act="intel.createEscalationTask" data-agency="${a}" data-client="${clientId}" data-cname="${entry.clientName||'Client'}">Create Escalation Task</button>`),'md');
  },
  'intel.createEscalationTask':async el=>{
    const a=el.dataset.agency||'',cname=el.dataset.cname||'Client';
    const amData=resources.get(`am:${a}:workspace`)?.data as any;
    const proj=amData?.projects?.find((p:any)=>p.client_id===el.dataset.client)||amData?.projects?.[0];
    if(proj){
      await operationalRepository(a).write('work',{kind:'task',title:`Escalation Recovery Follow-up — ${cname}`,due_on:new Date().toISOString().slice(0,10)},proj.id);
    }
    emitNotification({agencyId:a,category:'escalation',title:`Escalation Created: ${cname}`,detail:'Recovery follow-up task added to execution queue.',href:`#/agency/${a}/operations/delivery`,dedupeKey:`esc:${a}:${Date.now()}`});
    closeModal();
    toast(`Escalation task created for ${cname}`,'success');
  },
  'workflow.transition':async el=>{
    const form=el.closest('form') as HTMLFormElement|null;
    const src=form||el;
    const a=src.dataset.agency||'';
    const p=src.dataset.project||'';
    const workId=src.dataset.id||'';
    const action=(form?String(new FormData(form).get('action')||src.dataset.action||''):src.dataset.action)||'';
    if(!a||!p||!workId||!action)throw new AppError('Missing workflow requirement reference.');
    const me=resources.get('me')?.data as AccountMe|undefined;
    const preview=getWorkspacePreview();
    const effectiveRole=preview?.targetWorkspace||'super_admin';
    const actorName=me?.profile?.name||me?.user.email||'Sutram User';
    const payload:Record<string,unknown>={};
    if(form){
      const fd=new FormData(form);
      fd.forEach((val,k)=>{
        if(k==='action')return;
        if(val instanceof File){if(val.name)payload.file_name=val.name;}
        else payload[k]=String(val);
      });
    }
    if(src.dataset.comment)payload.comment=src.dataset.comment;
    const run=async()=>{
      const res=await accountApi<{result:unknown;nextStage:string;nextState:string}>('/workflow',{
        method:'POST',
        body:{a,p,workId,action,payload,effectiveRole,actorName},
      });
      const stageHref=res.nextStage==='awaiting_exec_qc'||res.nextStage==='ready_for_execution'||res.nextStage==='awaiting_final_qc'
        ?`#/agency/${a}/department/quality`
        :res.nextStage==='awaiting_am_approval'||res.nextStage==='awaiting_final_am_release'
          ?`#/agency/${a}/client-management/approvals`
          :res.nextStage==='awaiting_client_approval'
            ?`#/agency/${a}/clients`
            :res.nextStage==='revision_required'||res.nextStage==='client_changes_requested'
              ?`#/agency/${a}/content/pipeline`
              :`#/agency/${a}/operations/delivery`;
      emitNotification({
        agencyId:a,
        category:'workflow',
        title:`Workflow updated: ${res.nextStage.replace(/_/g,' ')}`,
        detail:`Action "${action.replace(/_/g,' ')}" completed by ${actorName}.`,
        href:stageHref,
        dedupeKey:`wf:${workId}:${action}:${Date.now()}`,
      });
      invalidate('agency:'+a);
      invalidate(`content:${a}:`);
      invalidate(`exec:${a}:`);
      invalidate(`am:${a}:`);
      invalidate(`portal:${a}:`);
      closeModal();
      toast(`Updated to ${res.nextStage.replace(/_/g,' ')}`,'success');
      rerender();
    };
    if(form)await submitting(form,run);
    else await run();
  },
  'acct.toggleSwitcher':()=>{
    const s=viewState('acct:shell:ui',{switcherOpen:false,notifOpen:false,notifCat:'all',searchQ:''});
    s.switcherOpen=!s.switcherOpen;
    s.notifOpen=false;
    rerender();
  },
  'acct.openPreview':el=>{
    const me=(resources.get('me') as Resource<AccountMe>|undefined)?.data;
    const agencyId=el.dataset.agency||'';
    const ws=(el.dataset.ws||'overview') as PreviewWorkspaceKey;
    const isAdmin=Boolean(me?.agencies.some(a=>a.agencyId===agencyId&&a.role==='super_admin'&&a.status==='active'&&a.agencyStatus==='Active'));
    if(!isAdmin||!me)return;
    viewState('acct:shell:ui',{switcherOpen:false,notifOpen:false,notifCat:'all',searchQ:''}).switcherOpen=false;
    sutramVoice.stopAll();
    cancelWorkspaceBundleRequests(agencyId);
    if(ws==='overview'){
      stopWorkspacePreview(me.user.id);
      navigate(`#/agency/${agencyId}/overview`);
      return;
    }
    const cid=el.dataset.client||'';
    const cname=el.dataset.cname||'';
    if(ws==='portal')invalidate(`portal:${agencyId}`);
    startWorkspacePreview({isSuperAdmin:true,initiatorUserId:me.user.id,agencyId,agencyName:el.dataset.name||'Agency',targetWorkspace:ws,clientId:cid,clientName:cname});
    if(ws==='portal'&&cid)navigate(`#/portal/${agencyId}/${cid}/dashboard`);
    else if(ws==='portal')navigate(`#/agency/${agencyId}/clients`);
    else navigate(`#/agency/${agencyId}/${ws}/dashboard`);
  },
  'acct.exitPreview':el=>{
    const me=(resources.get('me') as Resource<AccountMe>|undefined)?.data;
    const agencyId=el.dataset.agency||getWorkspacePreview()?.agencyId||'';
    sutramVoice.stopAll();
    stopWorkspacePreview(me?.user.id||'admin');
    if(agencyId){
      invalidate(`portal:${agencyId}`);
      navigate(`#/agency/${agencyId}/overview`);
    }else rerender();
  },
  'acct.switchClient':el=>{
    const me=(resources.get('me') as Resource<AccountMe>|undefined)?.data;
    const sel=el as HTMLSelectElement;
    const cid=sel.value;
    const cname=sel.options[sel.selectedIndex]?.text||'Client';
    const agencyId=el.dataset.agency||'';
    if(!me||!agencyId||!cid)return;
    const isAdmin=Boolean(me.agencies.some(a=>a.agencyId===agencyId&&a.role==='super_admin'&&a.status==='active'&&a.agencyStatus==='Active'));
    if(!isAdmin)return;
    sutramVoice.stopAll();
    invalidate(`portal:${agencyId}`);
    startWorkspacePreview({isSuperAdmin:true,initiatorUserId:me.user.id,agencyId,agencyName:el.dataset.name||'Agency',targetWorkspace:'portal',clientId:cid,clientName:cname});
    navigate(`#/portal/${agencyId}/${cid}/dashboard`);
  },
  'acct.toggleNotif':()=>{
    const s=viewState('acct:shell:ui',{switcherOpen:false,notifOpen:false,notifCat:'all',searchQ:''});
    s.notifOpen=!s.notifOpen;
    s.switcherOpen=false;
    rerender();
  },
  'acct.notifCat':el=>{
    viewState('acct:shell:ui',{switcherOpen:false,notifOpen:false,notifCat:'all',searchQ:''}).notifCat=el.dataset.cat||'all';
    rerender();
  },
  'acct.markNotifRead':el=>{
    markNotificationRead(el.dataset.id||'all',el.dataset.agency);
    rerender();
  },
  'acct.globalSearch':el=>{
    viewState('acct:shell:ui',{switcherOpen:false,notifOpen:false,notifCat:'all',searchQ:''}).searchQ=(el as HTMLInputElement).value||'';
    clearTimeout((window as any).__sutramSearchT);
    (window as any).__sutramSearchT=setTimeout(()=>rerender(),180);
  },
  'acct.clearSearch':()=>{
    viewState('acct:shell:ui',{switcherOpen:false,notifOpen:false,notifCat:'all',searchQ:''}).searchQ='';
    rerender();
  },
  'ops.selectFilter':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const s=viewState(`ops:${form.dataset.agency}:workspace:ui`,{}) as Record<string,any>;
    s.clientId=String(d.get('clientId')||'');
    s.service=String(d.get('service')||'');
    s.dept=String(d.get('dept')||'');
    s.period=String(d.get('period')||'month');
    rerender();
  },
  'ops.subTab':el=>{
    (viewState(`ops:${el.dataset.agency}:workspace:ui`,{}) as Record<string,any>).subTab=el.dataset.sub||'';
    rerender();
  },
  'ops.expandClient':el=>{
    (viewState(`ops:${el.dataset.agency}:workspace:ui`,{}) as Record<string,any>).expandedClient=el.dataset.id||'';
    rerender();
  },
  'ops.selectDept':el=>{
    (viewState(`ops:${el.dataset.agency}:workspace:ui`,{}) as Record<string,any>).selectedDept=el.dataset.dept||'';
    rerender();
  },
  'ops.inspectEv':el=>{
    (viewState(`ops:${el.dataset.agency}:workspace:ui`,{}) as Record<string,any>).selectedEvidenceId=el.dataset.id||'';
    rerender();
  },
  'ops.calView':el=>{
    (viewState(`ops:${el.dataset.agency}:workspace:ui`,{}) as Record<string,any>).calView=el.dataset.view||'month';
    rerender();
  },
  'ops.flagDiscrepancy':el=>{
    const aid=el.dataset.agency||'';
    const s=viewState(`ops:${aid}:workspace:ui`,{}) as Record<string,any>;
    s.flaggedIds=Array.isArray(s.flaggedIds)?[...s.flaggedIds,el.dataset.id||'']:[el.dataset.id||''];
    s.actionMsg=el.dataset.label||'Governance action recorded';
    emitNotification({agencyId:aid,category:'action_required',title:'Governance Discrepancy Flagged',detail:s.actionMsg,href:`#/agency/${aid}/operations/escalations`,dedupeKey:`flag:${el.dataset.id}:${s.actionMsg}`});
    recordAudit({agencyId:aid,actorUserId:'operations',effectiveRole:'ops_head',action:'flag_discrepancy',recordId:el.dataset.id||'',updatedValue:s.actionMsg});
    invalidateAgencyResources(aid);
    rerender();
  },
  'ops.toggleClosure':el=>{
    const s=viewState(`ops:${el.dataset.agency}:workspace:ui`,{}) as Record<string,any>;
    const cid=el.dataset.client||'';
    const stage=el.dataset.stage||'';
    s.closureChecks=s.closureChecks||{};
    s.closureChecks[cid]=s.closureChecks[cid]||{};
    s.closureChecks[cid][stage]=(el as HTMLInputElement).checked;
    rerender();
  },
  'ops.approveClosure':el=>{
    const aid=el.dataset.agency||'';
    const s=viewState(`ops:${aid}:workspace:ui`,{}) as Record<string,any>;
    s.closureStatus=s.closureStatus||{};
    s.closureStatus[el.dataset.client||'']=el.dataset.status||'Closed';
    s.actionMsg=`Monthly closure updated: ${el.dataset.status}`;
    emitNotification({agencyId:aid,category:'system',title:'Monthly Closure Updated',detail:s.actionMsg,href:`#/agency/${aid}/operations/closure`,dedupeKey:`closure:${el.dataset.client}:${el.dataset.status}`});
    recordAudit({agencyId:aid,actorUserId:'operations',effectiveRole:'ops_head',action:'monthly_closure',recordId:el.dataset.client||'',updatedValue:el.dataset.status});
    invalidateAgencyResources(aid);
    rerender();
  },
  'ops.createEscalation':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const aid=form.dataset.agency||'';
    const s=viewState(`ops:${aid}:workspace:ui`,{}) as Record<string,any>;
    const issue=String(d.get('issue')||'').trim();
    const client=String(d.get('client')||'Agency-wide');
    s.escalations=Array.isArray(s.escalations)?s.escalations:[];
    if(issue&&!s.escalations.some((x:Record<string,any>)=>x.issue===issue&&x.client===client&&x.status==='Open')){
      s.escalations.unshift({id:`esc-${Date.now()}`,issue,client,dept:String(d.get('category')||'Delivery Delay'),owner:'Operations Lead',priority:String(d.get('priority')||'P2'),raised:new Date().toISOString().slice(0,10),status:'Open'});
      s.actionMsg='Escalation raised';
      emitNotification({agencyId:aid,category:'action_required',title:`Escalation: ${issue}`,detail:`${client} · ${String(d.get('priority')||'P2')}`,href:`#/agency/${aid}/operations/escalations`,dedupeKey:`esc:${client}:${issue}`});
      recordAudit({agencyId:aid,actorUserId:'operations',effectiveRole:'ops_head',action:'create_escalation',recordId:client,updatedValue:issue});
    }
    rerender();
  },
  'ops.export':el=>{
    exportOperationsReport(el.dataset.agency||'',(el.dataset.fmt as 'csv'|'excel')||'csv');
  },
  'ops.ask':el=>{
    const form=el.closest('form') as HTMLFormElement;
    (viewState(`ops:${form.dataset.agency}:workspace:ui`,{}) as Record<string,any>).question=String(new FormData(form).get('question')||'');
    rerender();
  },
  'ops.quickAsk':el=>{
    (viewState(`ops:${el.dataset.agency}:workspace:ui`,{}) as Record<string,any>).question=el.dataset.q||'';
    rerender();
  },
  'founder.filter':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const s=viewState(`agency:${form.dataset.agency}:founders:bi:ui`,{}) as Record<string,any>;
    s.period=String(d.get('period')||'this_month');
    if(d.has('customFrom'))s.customFrom=String(d.get('customFrom')||'');
    if(d.has('customTo'))s.customTo=String(d.get('customTo')||'');
    s.clientFilter=String(d.get('clientFilter')||'');
    s.acctClass=String(d.get('acctClass')||'all');
    s.previewPage=1;
    rerender();
  },
  'founder.section':el=>{
    (viewState(`agency:${el.dataset.agency}:founders:bi:ui`,{}) as Record<string,any>).section=el.dataset.sec||'overview';
    rerender();
  },
  'founder.preview':el=>{
    const s=viewState(`agency:${el.dataset.agency}:founders:bi:ui`,{}) as Record<string,any>;
    s.previewFormat=(el.dataset.fmt==='4'?'4':'8') as FounderReportFormat;
    s.previewPage=1;
    rerender();
  },
  'founder.previewPage':el=>{
    const s=viewState(`agency:${el.dataset.agency}:founders:bi:ui`,{}) as Record<string,any>;
    s.previewPage=Math.max(1,Number(el.dataset.page||1));
    rerender();
  },
  'founder.closePreview':el=>{
    (viewState(`agency:${el.dataset.agency}:founders:bi:ui`,{}) as Record<string,any>).previewFormat=null;
    rerender();
  },
  'founder.refreshInsights':async el=>{
    const aid=el.dataset.agency||'';
    const s=viewState(`agency:${aid}:founders:bi:ui`,{}) as Record<string,any>;
    const payload=(viewState(`agency:${aid}:founders:bi:payload`,{}) as Record<string,any>).data;
    if(!payload)return;
    s.generatingMsg='Refreshing AI executive commentary against verified records...';
    rerender();
    try{
      const res=await accountApi<{insights:any}>('/founder-insights',{method:'POST',body:{agencyId:aid,snapshotHash:payload.snapshotHash,snapshot:{agency:payload.agencyName,period:payload.periodLabel,financials:payload.financials,healthSummary:payload.healthSummary,clients:payload.clients.slice(0,12)},fallbackInsights:payload.aiInsights}});
      if(res?.insights){s.aiInsights=res.insights;s.aiSnapshotHash=payload.snapshotHash;}
      s.msg=res?.insights?.source==='ai'?'Updated AI executive commentary using verified records.':'Computed deterministic executive commentary (AI key fallback).';
    }catch{s.msg='Using verified deterministic ledger insights.';}
    s.generatingMsg='';
    rerender();
  },
  'founder.generateReport':async el=>{
    const aid=el.dataset.agency||'';
    const fmt=(el.dataset.fmt==='4'?'4':'8') as FounderReportFormat;
    const s=viewState(`agency:${aid}:founders:bi:ui`,{}) as Record<string,any>;
    const payload=(viewState(`agency:${aid}:founders:bi:payload`,{}) as Record<string,any>).data;
    if(!payload)return;
    s.generatingMsg=`Generating ${fmt}-page ${fmt==='4'?'Executive Brief':'Leadership Intelligence'} PDF...`;
    s.previewFormat=fmt;
    s.previewPage=1;
    rerender();
    try{
      if(s.aiSnapshotHash!==payload.snapshotHash){
        const res=await accountApi<{insights:any}>('/founder-insights',{method:'POST',body:{agencyId:aid,snapshotHash:payload.snapshotHash,snapshot:{agency:payload.agencyName,period:payload.periodLabel,financials:payload.financials,healthSummary:payload.healthSummary,clients:payload.clients.slice(0,12)},fallbackInsights:payload.aiInsights}});
        if(res?.insights){s.aiInsights=res.insights;s.aiSnapshotHash=payload.snapshotHash;payload.aiInsights=res.insights;payload.insights=res.insights.executiveSummaryBullets||payload.insights;}
      }
    }catch{ /* Never block PDF download if AI insight request fails */ }
    const snapData=JSON.parse(JSON.stringify(payload));
    s.history=Array.isArray(s.history)?s.history:[];
    s.history.unshift({id:`rep-${Date.now()}`,version:s.history.length+1,title:payload.title,period:payload.periodLabel,asOfDate:payload.asOfDate,generatedBy:payload.generatedBy,createdAt:new Date().toISOString(),format:fmt,data:snapData});
    s.generatingMsg='';
    s.msg=`Generated ${fmt}-page PDF report (${payload.periodLabel}) and saved snapshot v${s.history[0].version}.`;
    downloadFounderPdf(snapData,fmt);
    rerender();
  },
  'founder.downloadPdf':el=>{
    const aid=el.dataset.agency||'';
    const fmt=(el.dataset.fmt==='4'?'4':'8') as FounderReportFormat;
    const payload=(viewState(`agency:${aid}:founders:bi:payload`,{}) as Record<string,any>).data;
    if(payload)downloadFounderPdf(payload,fmt);
  },
  'founder.downloadSaved':el=>{
    const s=viewState(`agency:${el.dataset.agency}:founders:bi:ui`,{}) as Record<string,any>;
    const snap=(s.history||[]).find((x:any)=>x.id===el.dataset.id);
    if(snap)downloadFounderPdf(snap.data,snap.format);
  },
  'founder.exportCsv':el=>{
    const aid=el.dataset.agency||'';
    const payload=(viewState(`agency:${aid}:founders:bi:payload`,{}) as Record<string,any>).data;
    if(!payload)return;
    const csv=buildFounderClientCsv(payload);
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download=`Sutram_Client_Register_${payload.periodFrom}_to_${payload.periodTo}.csv`;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1200);
  },
  'founder.convertAction':async el=>{
    const aid=el.dataset.agency||'';
    const actionId=el.dataset.id||'';
    const s=viewState(`agency:${aid}:founders:bi:ui`,{}) as Record<string,any>;
    const payload=(viewState(`agency:${aid}:founders:bi:payload`,{}) as Record<string,any>).data;
    const act=payload?.actions?.find((a:any)=>a.id===actionId);
    if(!act)return;
    s.generatingMsg=`Creating tracked task for ${act.target}...`;
    rerender();
    try{
      await accountApi('/founder-convert-action',{method:'POST',body:{agencyId:aid,clientId:act.clientId||'',title:`[${act.priority}] ${act.target}: ${act.action}`,issue:act.issue,action:act.action,priority:act.priority,impact:act.impact}});
      s.convertedIds=Array.isArray(s.convertedIds)?[...s.convertedIds,actionId]:[actionId];
      invalidateClientBundle(aid);
      s.msg=`Converted leadership recommendation into operational task for ${act.target}.`;
    }catch(e){
      s.msg=e instanceof Error?e.message:'Could not convert action into task.';
    }
    s.generatingMsg='';
    rerender();
  },
  'ops.saveSettings':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const s=viewState(`ops:${form.dataset.agency}:workspace:ui`,{}) as Record<string,any>;
    s.thresholds={onTrack:Number(d.get('onTrack')||80),attention:Number(d.get('attention')||50),reportDueDay:Number(d.get('reportDueDay')||5),billingDueDay:Number(d.get('billingDueDay')||7)};
    s.actionMsg='Governance thresholds saved';
    rerender();
  },
  'ops.obMode':el=>{
    const s=viewState(`ops:${el.dataset.agency}:onboarding:ui`,{}) as Record<string,any>;
    s.mode=el.dataset.mode||'register';
    s.msg='';s.err='';
    rerender();
  },
  'ops.obStep':el=>{
    const s=viewState(`ops:${el.dataset.agency}:onboarding:ui`,{}) as Record<string,any>;
    s.step=Number(el.dataset.step||1);
    rerender();
  },
  'ops.obSearch':el=>{
    (viewState(`ops:${el.dataset.agency}:onboarding:ui`,{}) as Record<string,any>).search=(el as HTMLInputElement).value||'';
    clearTimeout((window as any).__sutramSearchT);
    (window as any).__sutramSearchT=setTimeout(()=>rerender(),180);
  },
  'ops.obOpenAccess':el=>{
    const s=viewState(`ops:${el.dataset.agency}:onboarding:ui`,{}) as Record<string,any>;
    s.mode='access';
    s.activeClientId=el.dataset.client||'';
    rerender();
  },
  'ops.obSelectAccessClient':el=>{
    (viewState(`ops:${el.dataset.agency}:onboarding:ui`,{}) as Record<string,any>).activeClientId=(el as HTMLSelectElement).value||'';
    rerender();
  },
  'ops.obGoStep7':el=>{
    const s=viewState(`ops:${el.dataset.agency}:onboarding:ui`,{}) as Record<string,any>;
    s.mode='wizard';
    s.step=7;
    rerender();
  },
  'ops.obApplyTpl':el=>{
    const s=viewState(`ops:${el.dataset.agency}:onboarding:ui`,{}) as Record<string,any>;
    if(el.dataset.tpl==='reddit'){
      s.draft.deliverables=[
        {service:'Reddit Marketing',name:'Reddit Threads',qty:20,unit:'Threads',freq:'Monthly',clientApproval:true},
        {service:'Reddit Marketing',name:'Reddit Comments',qty:60,unit:'Comments',freq:'Monthly',clientApproval:true},
        {service:'Reddit Marketing',name:'Community Monitoring',qty:20,unit:'Items',freq:'Monthly',clientApproval:false},
        {service:'Reddit Marketing',name:'Monthly Performance Report',qty:1,unit:'Report',freq:'Monthly',clientApproval:true},
      ];
    }else{
      s.draft.deliverables=[
        {service:'SEO',name:'SEO Articles',qty:8,unit:'Articles',freq:'Monthly',clientApproval:true},
        {service:'SEO',name:'On-Page Optimizations',qty:15,unit:'Pages',freq:'Monthly',clientApproval:false},
        {service:'GEO',name:'Answer-Led Assets',qty:6,unit:'Assets',freq:'Monthly',clientApproval:true},
        {service:'GEO',name:'AI Visibility Monitoring',qty:30,unit:'Queries',freq:'Monthly',clientApproval:false},
      ];
    }
    s.msg='Service scope template applied.';
    rerender();
  },
  'ops.obSaveStep1':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const s=viewState(`ops:${form.dataset.agency}:onboarding:ui`,{}) as Record<string,any>;
    Object.assign(s.draft,{brandName:String(d.get('brandName')||''),legalEntity:String(d.get('legalEntity')||''),industry:String(d.get('industry')||''),website:String(d.get('website')||''),contactName:String(d.get('contactName')||''),contactEmail:String(d.get('contactEmail')||''),startDate:String(d.get('startDate')||''),gstNumber:String(d.get('gstNumber')||'')});
    s.step=2;s.msg='Draft saved.';rerender();
  },
  'ops.obSaveStep2':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const s=viewState(`ops:${form.dataset.agency}:onboarding:ui`,{}) as Record<string,any>;
    s.draft.services=d.getAll('svc').map(String);
    s.step=3;s.msg='Scope saved.';rerender();
  },
  'ops.obSaveStep3':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const s=viewState(`ops:${form.dataset.agency}:onboarding:ui`,{}) as Record<string,any>;
    Object.assign(s.draft,{retainer:String(d.get('retainer')||''),setupFee:String(d.get('setupFee')||''),billingModel:String(d.get('billingModel')||'Monthly Retainer'),paymentTerms:String(d.get('paymentTerms')||'Net 15'),billingStart:String(d.get('billingStart')||''),renewalDate:String(d.get('renewalDate')||'')});
    s.step=4;s.msg='Commercials saved.';rerender();
  },
  'ops.obSaveStep4':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const s=viewState(`ops:${form.dataset.agency}:onboarding:ui`,{}) as Record<string,any>;
    Object.assign(s.draft,{amId:String(d.get('amId')||''),leadId:String(d.get('leadId')||''),contentLeadId:String(d.get('contentLeadId')||''),financeId:String(d.get('financeId')||'')});
    s.step=5;s.msg='Team allocation saved.';rerender();
  },
  'ops.obSaveStep5':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const s=viewState(`ops:${form.dataset.agency}:onboarding:ui`,{}) as Record<string,any>;
    Object.assign(s.draft,{reportDay:String(d.get('reportDay')||'5'),billingDay:String(d.get('billingDay')||'7')});
    s.step=6;s.msg='Schedules saved.';rerender();
  },
  'ops.obActivate':async el=>{
    const aid=el.dataset.agency||'';
    const s=viewState(`ops:${aid}:onboarding:ui`,{}) as Record<string,any>;
    try{
      const created=await accountApi<{client:{id:string;name:string}}>(`/clients?agencyId=${aid}`,{method:'POST',body:{name:s.draft.brandName,legalName:s.draft.legalEntity,industry:s.draft.industry,website:s.draft.website,country:s.draft.country||'India'}});
      const cid=created?.client?.id;
      if(cid){
        await operationalRepository(aid).createProject(cid,`${s.draft.brandName} — ${s.draft.services.join(' + ')||'Retainer'}`).catch(()=>{});
        s.activeClientId=cid;
      }
      s.step=7;s.err='';s.msg=`Client "${s.draft.brandName}" activated and provisioned across workspaces.`;
      emitNotification({agencyId:aid,category:'system',title:`Client Activated: ${s.draft.brandName}`,detail:'Workspace provisioned across Admin, AM, Execution, Content, Finance & Operations.',href:`#/agency/${aid}/operations/onboarding`,dedupeKey:`ob-act:${s.draft.brandName}`});
      recordAudit({agencyId:aid,actorUserId:'operations',effectiveRole:'ops_manager',action:'activate_client',recordId:cid||s.draft.brandName,updatedValue:'Active'});
      invalidateAgencyResources(aid);
      rerender();
    }catch(e){
      s.err=e instanceof Error?e.message:'Unable to activate client. Check required fields or subscription capacity.';
      rerender();
    }
  },
  'ops.grantAccess':async el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const aid=form.dataset.agency||'';
    const s=viewState(`ops:${aid}:onboarding:ui`,{}) as Record<string,any>;
    try{
      await accountApi(`/invitations?agencyId=${aid}`,{method:'POST',body:{inviteType:'client',clientId:String(d.get('clientId')||''),name:String(d.get('name')||''),email:String(d.get('email')||''),role:String(d.get('role')||'client_admin')}});
      s.err='';s.msg=`Client access invitation saved for ${String(d.get('email')||'')}.`;
      emitNotification({agencyId:aid,category:'system',title:'Client Access Granted',detail:`Invitation created for ${String(d.get('email')||'')}.`,href:`#/agency/${aid}/operations/onboarding`,dedupeKey:`grant:${String(d.get('email')||'')}`});
      recordAudit({agencyId:aid,actorUserId:'operations',effectiveRole:'ops_manager',action:'grant_client_access',recordId:String(d.get('clientId')||''),updatedValue:String(d.get('email')||'')});
      invalidateAgencyResources(aid);
      rerender();
    }catch(e){
      s.err=e instanceof Error?e.message:'Unable to grant client access.';
      rerender();
    }
  },
  'ops.accessState':el=>{
    const aid=el.dataset.agency||'';
    const s=viewState(`ops:${aid}:onboarding:ui`,{}) as Record<string,any>;
    s.accessOverrides=s.accessOverrides||{};
    s.accessOverrides[el.dataset.id||'']=el.dataset.state||'Active';
    s.msg=`Client user access updated to ${el.dataset.state}.`;
    recordAudit({agencyId:aid,actorUserId:'operations',effectiveRole:'ops_manager',action:'client_access_status',recordId:el.dataset.id||'',updatedValue:el.dataset.state});
    rerender();
  },
  'fin.selectFilter':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const s=viewState(`fin:${form.dataset.agency}:workspace:ui`,{clientId:'',period:'all',subTab:'',search:'',question:''});
    s.clientId=String(d.get('clientId')||'');
    s.period=String(d.get('period')||'all');
    rerender();
  },
  'fin.subTab':el=>{
    viewState(`fin:${el.dataset.agency}:workspace:ui`,{clientId:'',period:'all',subTab:'',search:'',question:''}).subTab=el.dataset.sub||'';
    rerender();
  },
  'fin.ask':el=>{
    const form=el.closest('form') as HTMLFormElement;
    viewState(`fin:${form.dataset.agency}:workspace:ui`,{clientId:'',period:'all',subTab:'',search:'',question:''}).question=String(new FormData(form).get('question')||'');
    rerender();
  },
  'fin.exportCsv':el=>exportFinanceTable(el),
  'exec.selectClient':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const user=currentSession()?.userId||'';
    viewState(`exec:${form.dataset.agency}:${user}:workspace:ui`,{clientId:'',scopeMode:'team',subTab:'',viewMode:'list',question:'',aiStatus:''}).clientId=String(new FormData(form).get('clientId')||'');
    rerender();
  },
  'exec.scopeMode':el=>{
    viewState(`exec:${el.dataset.agency}:${el.dataset.user}:workspace:ui`,{clientId:'',scopeMode:'team',subTab:'',viewMode:'list',question:'',aiStatus:''}).scopeMode=el.dataset.mode||'mine';
    rerender();
  },
  'exec.subTab':el=>{
    viewState(`exec:${el.dataset.agency}:${el.dataset.user}:workspace:ui`,{clientId:'',scopeMode:'team',subTab:'',viewMode:'list',question:'',aiStatus:''}).subTab=el.dataset.sub||'';
    rerender();
  },
  'exec.svcFilter':el=>{
    (viewState(`exec:${el.dataset.agency}:${el.dataset.user}:workspace:ui`,{clientId:'',scopeMode:'team',subTab:'',viewMode:'list',question:'',aiStatus:''}) as Record<string,any>).serviceFilter=el.dataset.svc||'all';
    rerender();
  },
  'exec.ask':el=>{
    const form=el.closest('form') as HTMLFormElement;
    viewState(`exec:${form.dataset.agency}:${form.dataset.user}:workspace:ui`,{clientId:'',scopeMode:'team',subTab:'',viewMode:'list',question:'',aiStatus:''}).question=String(new FormData(form).get('question')||'');
    rerender();
  },
  'am.selectClient':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const data=new FormData(form);
    viewState(`am:${form.dataset.agency}:workspace:ui`,{clientId:'',subTab:'',viewMode:'list',search:'',question:''}).clientId=String(data.get('clientId')||'');
    rerender();
  },
  'am.pickClient':el=>{
    viewState(`am:${el.dataset.agency}:workspace:ui`,{clientId:'',subTab:'',viewMode:'list',search:'',question:''}).clientId=el.dataset.client||'';
    if(el.dataset.go)location.hash=el.dataset.go;
    rerender();
  },
  'am.subTab':el=>{
    viewState(`am:${el.dataset.agency}:workspace:ui`,{clientId:'',subTab:'',viewMode:'list',search:'',question:''}).subTab=el.dataset.sub||'';
    rerender();
  },
  'am.viewMode':el=>{
    viewState(`am:${el.dataset.agency}:workspace:ui`,{clientId:'',subTab:'',viewMode:'list',search:'',question:''}).viewMode=el.dataset.mode||'list';
    rerender();
  },
  'am.ask':el=>{
    const form=el.closest('form') as HTMLFormElement;
    viewState(`am:${form.dataset.agency}:workspace:ui`,{clientId:'',subTab:'',viewMode:'list',search:'',question:''}).question=String(new FormData(form).get('question')||'');
    rerender();
  },
  'portal.subTab':el=>{
    viewState(`portal:${el.dataset.agency}:${el.dataset.client}:workspace:ui`,{subTab:'',viewMode:'list',docCat:'',question:''}).subTab=el.dataset.sub||'';
    rerender();
  },
  'portal.viewMode':el=>{
    viewState(`portal:${el.dataset.agency}:${el.dataset.client}:workspace:ui`,{subTab:'',viewMode:'list',docCat:'',question:''}).viewMode=el.dataset.mode||'list';
    rerender();
  },
  'portal.ask':async el=>{
    const form=el.closest('form') as HTMLFormElement;
    const a=form.dataset.agency||'',c=form.dataset.client||'';
    const q=String(new FormData(form).get('question')||'');
    const vs=viewState(`portal:${a}:${c}:workspace:ui`,{subTab:'',viewMode:'list',docCat:'',question:''}) as Record<string,any>;
    vs.question=q;vs.aiError='';
    await submitting(form,async()=>{
      const sess=currentSession();
      const ctx=vs._copilotCtx||{isCommercial:false,context:{}};
      const res=await fetch('/api/client/copilot',{
        method:'POST',
        headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
        body:JSON.stringify({agencyId:a,clientId:c,question:q,isCommercial:Boolean(ctx.isCommercial),context:ctx.context||{}}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok){vs.aiError=data.error||'Copilot request failed.';rerender();return;}
      vs.aiAnswer=data.result?.answer||'';
      vs.aiHighlights=data.result?.highlights||[];
      vs.aiSourceNote=data.result?.sourceNote||'';
      rerender();
    });
  },
  'portal.quickAsk':async el=>{
    const a=el.dataset.agency||'',c=el.dataset.client||'',q=el.dataset.q||'';
    const vs=viewState(`portal:${a}:${c}:workspace:ui`,{subTab:'',viewMode:'list',docCat:'',question:''}) as Record<string,any>;
    vs.question=q;vs.aiError='';
    const sess=currentSession();
    const ctx=vs._copilotCtx||{isCommercial:false,context:{}};
    const res=await fetch('/api/client/copilot',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a,clientId:c,question:q,isCommercial:Boolean(ctx.isCommercial),context:ctx.context||{}}),
    });
    const data=await res.json().catch(()=>({}));
    if(res.ok&&data.result){
      vs.aiAnswer=data.result.answer||'';
      vs.aiHighlights=data.result.highlights||[];
      vs.aiSourceNote=data.result.sourceNote||'';
    }else{
      vs.aiError=data.error||'Copilot request failed.';
    }
    rerender();
  },
  'acct.parseSow':async el=>{
    const form=el.closest('form') as HTMLFormElement;
    const a=form.dataset.agency||'';
    const fd=new FormData(form);
    const clientName=String(fd.get('clientName')||'');
    const websiteUrl=String(fd.get('websiteUrl')||'');
    const sowText=String(fd.get('sowText')||'');
    await submitting(form,async()=>{
      const sess=currentSession();
      const res=await fetch('/api/onboarding/auto-onboard',{
        method:'POST',
        headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
        body:JSON.stringify({agencyId:a,clientName,websiteUrl,sowText}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new AppError(data.error||'SOW auto-onboarding failed.');
      const st=viewState<Record<string,any>>(`acct:${a}:sowDraft`,{});
      st.clientName=clientName;st.websiteUrl=websiteUrl;st.sowText=sowText;st.draft=data.sowDraft;st.allocatedTasks=data.allocatedTasks||[];st.modelUsed=data.modelUsed;
      toast(`Extracted scope & allocated ${st.allocatedTasks.length} task(s).`,'success');
      rerender();
    });
  },
  'growth.crossSellPitch':async el=>{
    const a=el.dataset.agency||'',c=el.dataset.client||'';
    if(!c)throw new AppError('Select a client to generate a cross-sell pitch.');
    const sess=currentSession();
    const res=await fetch('/api/growth/generate-cross-sell-pitch',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a,clientId:c}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Cross-sell pitch failed.');
    const p=data.pitch||{};
    openModal(()=>modalShell(`Pro Cross-Sell Playbook · ${p.client_name||''}`,html`
      <div class="stack" style="gap:10px;max-height:70vh;overflow-y:auto">
        <div><strong class="small">1. Current Scope vs. Gap</strong><p class="small" style="margin:2px 0">${p.current_scope_vs_gap||''}</p></div>
        <div><strong class="small">2. Data-Backed Trigger</strong><p class="small" style="margin:2px 0">${p.data_backed_trigger||''}</p></div>
        <div><strong class="small">3. Pitch Angle &amp; Value</strong><p class="small" style="margin:2px 0">${p.pitch_angle_and_value||''}</p></div>
        <div><strong class="small">4. How to Convince</strong><ul class="small" style="margin:4px 0 0 18px">${(p.how_to_convince||[]).map((x:string)=>html`<li>${x}</li>`)}</ul></div>
        <div><strong class="small">5. Objection Handling</strong><ul class="small" style="margin:4px 0 0 18px">${(p.objection_handling||[]).map((o:any)=>html`<li><strong>"${o.objection}"</strong> → ${o.counter}</li>`)}</ul></div>
        <div><strong class="small">6. Outreach Script</strong><pre class="small" style="white-space:pre-wrap;padding:8px;border:1px solid var(--border);border-radius:6px;font-family:inherit">${p.outreach_script||''}</pre></div>
        <div><strong class="small">7. Recommended Add-on Scope</strong><p class="small" style="margin:2px 0">${p.recommended_addon_scope?.target_service||''} · ${p.recommended_addon_scope?.monthly_units||''} · Est. ₹${Number(p.recommended_addon_scope?.estimated_monthly_inr||0).toLocaleString('en-IN')}/mo</p></div>
        <div class="page-actions"><button class="btn btn-sm" type="button" data-act="modal.close">Close</button></div>
      </div>
    `));
  },
  'am.extractMeetingActions':async el=>{
    const form=el.closest('form') as HTMLFormElement;
    const a=form.dataset.agency||'';
    const fd=new FormData(form);
    const clientId=String(fd.get('clientId')||'');
    const transcriptText=String(fd.get('transcriptText')||'');
    await submitting(form,async()=>{
      const sess=currentSession();
      const res=await fetch('/api/meetings/extract-actions',{
        method:'POST',
        headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
        body:JSON.stringify({agencyId:a,clientId,transcriptText}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new AppError(data.error||'Meeting extraction failed.');
      (viewState(`am:${a}:workspace:ui`,{}) as Record<string,any>).meetingActions={...data.result,clientId};
      toast(`Extracted ${data.result?.action_items?.length||0} action item(s) and client recap.`,'success');
      rerender();
    });
  },
  'am.confirmMeetingActions':async el=>{
    const form=el.closest('form') as HTMLFormElement;
    const a=form.dataset.agency||'',c=form.dataset.client||'';
    const ma=(viewState(`am:${a}:workspace:ui`,{}) as Record<string,any>).meetingActions;
    if(!ma)return;
    const fd=new FormData(form);
    const picked=(ma.action_items||[]).filter((_:any,idx:number)=>fd.has(`pick_${idx}`));
    if(!picked.length)throw new AppError('Select at least one action item.');
    await submitting(form,async()=>{
      const sess=currentSession();
      const res=await fetch('/api/meetings/confirm-actions',{
        method:'POST',
        headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
        body:JSON.stringify({agencyId:a,clientId:c,items:picked}),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new AppError(data.error||'Could not create tasks.');
      invalidate(`am:${a}:`);invalidate(`exec:${a}:`);invalidate(`ops:${a}:`);
      toast(`Created ${data.createdCount||picked.length} task(s) in workspace.`,'success');
      rerender();
    });
  },
  'fin.draftNudge':async el=>{
    const a=el.dataset.agency||'';
    const sess=currentSession();
    const res=await fetch('/api/finance/generate-collection-nudge',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({
        agencyId:a,
        clientName:el.dataset.client||'',
        invoiceNo:el.dataset.invoice||'',
        currency:el.dataset.currency||'INR',
        outstandingFormatted:el.dataset.amount||'',
        dueOn:el.dataset.due||'',
        daysOverdue:Number(el.dataset.days||0),
      }),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Could not draft reminder.');
    const n=data.nudge||{};
    openModal(()=>modalShell('Collection Reminder Draft',html`
      <div class="stack" style="gap:10px">
        <div class="small"><strong>Tone:</strong> ${badge(n.tone||'polite-reminder','amber')}</div>
        <label>Subject<input readonly value="${n.subject||''}" /></label>
        <label>Message<textarea rows="7">${n.body||''}</textarea></label>
        <div class="page-actions">
          <button class="btn btn-primary btn-sm" type="button" onclick="navigator.clipboard?.writeText(this.closest('.stack').querySelector('textarea').value)">Copy Reminder</button>
          <button class="btn btn-sm" type="button" data-act="modal.close">Close</button>
        </div>
      </div>
    `));
  },
  'fin.loadCashflowForecast':async el=>{
    const a=el.dataset.agency||'';
    const sess=currentSession();
    const res=await fetch(`/api/finance/collections-and-forecast?agencyId=${encodeURIComponent(a)}`,{
      headers:sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{},
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Could not load cashflow forecast.');
    (viewState(`fin:${a}:workspace:ui`,{}) as Record<string,any>).cashflowForecast=data.forecast;
    toast('60-day cashflow forecast updated.','success');
    rerender();
  },
  'fin.openRaiseModal':el=>{
    const a=el.dataset.agency||'';
    const id=el.dataset.id||'';
    const client=el.dataset.client||'Client';
    const project=el.dataset.project||'Retainer';
    const baseMinor=Number(el.dataset.base||0);
    const baseInr=Math.round(baseMinor/100);
    const org=getOrganizationBillingProfile(a,'Opositive');
    const today=new Date().toISOString().slice(0,10);
    const due=new Date(Date.now()+15*86400000).toISOString().slice(0,10);
    openModal(()=>modalShell(`Generate & Raise Tax Invoice · ${client}`,html`
      <form data-submit="fin.raiseInvoice" data-agency="${a}" data-id="${id}" class="stack" style="gap:10px">
        <div class="alert alert-info small"><strong>Supplier Entity:</strong> ${org.legalName} · GSTIN: ${org.gstin} · Bank: ${org.bankName} (A/C ${org.accountNumber})</div>
        <div class="small"><strong>Bill To:</strong> ${client} (${project}) · <strong>Taxable Retainer:</strong> ₹${baseInr.toLocaleString('en-IN')}</div>
        <div class="grid-2">
          <label>Invoice Number<input name="externalNo" required value="INV-${client.slice(0,2).toUpperCase()}-2026-12" /></label>
          <label>GST Rate (bps, 1800 = 18%)<input name="gstBps" type="number" min="0" max="2800" value="1800" required /></label>
          <label>Invoice Date<input name="invoiceOn" type="date" value="${today}" required /></label>
          <label>Due Date<input name="dueOn" type="date" value="${due}" required /></label>
        </div>
        <p class="muted small">At 18% GST: Tax ₹${Math.round(baseInr*0.18).toLocaleString('en-IN')} · Gross Payable ₹${Math.round(baseInr*1.18).toLocaleString('en-IN')} · Expected TDS (10%) ₹${Math.round(baseInr*0.10).toLocaleString('en-IN')}.</p>
        <div class="page-actions">
          <button class="btn btn-primary btn-sm" type="submit">Generate PDF &amp; Raise Invoice →</button>
          <button class="btn btn-sm" type="button" data-act="modal.close">Cancel</button>
        </div>
      </form>
    `));
  },
  'fin.raiseInvoice':async el=>{
    const form=el.closest('form') as HTMLFormElement;
    const a=form.dataset.agency||'',invoiceId=form.dataset.id||'';
    const fd=new FormData(form);
    await submitting(form,async()=>{
      const sess=currentSession();
      const res=await fetch('/api/finance/raise-invoice',{
        method:'POST',
        headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
        body:JSON.stringify({
          agencyId:a,
          invoiceId,
          externalNo:String(fd.get('externalNo')||''),
          gstBps:Number(fd.get('gstBps')||1800),
          invoiceOn:String(fd.get('invoiceOn')||''),
          dueOn:String(fd.get('dueOn')||''),
        }),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new AppError(data.error||'Could not raise invoice.');
      for(const pfx of [`fin:${a}`,`agency:${a}`,`portal:${a}`,`ops:${a}`,`am:${a}`])invalidate(pfx);
      closeModal();
      toast(`Raised invoice ${data.invoice?.external_no||''} — Client Portal & Leadership updated.`,'success');
      rerender();
    });
  },
  'fin.openPaymentModal':el=>{
    const a=el.dataset.agency||'',id=el.dataset.id||'';
    const client=el.dataset.client||'Client',invNo=el.dataset.invoice||'Invoice';
    const outMinor=Number(el.dataset.out||0),baseMinor=Number(el.dataset.base||0);
    const tdsSug=Math.round(baseMinor*0.10/100);
    const cashSug=Math.max(0,Math.round(outMinor/100)-tdsSug);
    const today=new Date().toISOString().slice(0,10);
    openModal(()=>modalShell(`Record Payment · ${invNo} (${client})`,html`
      <form data-submit="fin.recordPayment" data-agency="${a}" data-id="${id}" class="stack" style="gap:10px">
        <label>UTR / Payment Reference<input name="reference" required value="UTR-${Date.now().toString().slice(-8)}" /></label>
        <div class="grid-3">
          <label>Payment Date<input name="paidOn" type="date" value="${today}" required /></label>
          <label>Cash Received (₹)<input name="cashInr" type="number" min="0" value="${cashSug}" required /></label>
          <label>TDS Deducted (₹)<input name="tdsInr" type="number" min="0" value="${tdsSug}" required /></label>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary btn-sm" type="submit">Verify &amp; Record Payment →</button>
          <button class="btn btn-sm" type="button" data-act="modal.close">Cancel</button>
        </div>
      </form>
    `));
  },
  'fin.recordPayment':async el=>{
    const form=el.closest('form') as HTMLFormElement;
    const a=form.dataset.agency||'',invoiceId=form.dataset.id||'';
    const fd=new FormData(form);
    await submitting(form,async()=>{
      const sess=currentSession();
      const res=await fetch('/api/finance/record-payment',{
        method:'POST',
        headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
        body:JSON.stringify({
          agencyId:a,
          invoiceId,
          reference:String(fd.get('reference')||''),
          paidOn:String(fd.get('paidOn')||''),
          cashInr:Number(fd.get('cashInr')||0),
          tdsInr:Number(fd.get('tdsInr')||0),
        }),
      });
      const data=await res.json().catch(()=>({}));
      if(!res.ok)throw new AppError(data.error||'Could not record payment.');
      for(const pfx of [`fin:${a}`,`agency:${a}`,`portal:${a}`,`ops:${a}`,`am:${a}`])invalidate(pfx);
      closeModal();
      toast('Payment recorded and reconciled across Finance & Leadership.','success');
      rerender();
    });
  },
  'growth.convertToTask':async el=>{
    const a=el.dataset.agency||'',c=el.dataset.client||'',title=el.dataset.title||'',svc=el.dataset.service||'Growth';
    const sess=currentSession();
    const res=await fetch('/api/growth/convert-to-task',{
      method:'POST',
      headers:{'Content-Type':'application/json',...(sess?.accessToken?{Authorization:'Bearer '+sess.accessToken}:{})},
      body:JSON.stringify({agencyId:a,clientId:c,title,service:svc}),
    });
    const data=await res.json().catch(()=>({}));
    if(!res.ok)throw new AppError(data.error||'Could not create task.');
    for(const pfx of [`agency:${a}`,`am:${a}`,`exec:${a}`,`ops:${a}`])invalidate(pfx);
    toast(`Created actionable task: ${title}`,'success');
    rerender();
  },
  'acct.theme':()=>{
    const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
    document.documentElement.dataset.theme=next;
    localStorage.setItem('sutram.theme',next);
    rerender();
  },
  'acct.pitch':el=>suggestOpening(el),
  'doc.orgField':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const aid=el.dataset.agency||'';
    const cur=getOrganizationBillingProfile(aid);
    try{
      setOrganizationBillingProfile(aid,{...cur,orgType:(String(d.get('orgType')||cur.orgType) as OrgType),gstStatus:(String(d.get('gstStatus')||cur.gstStatus) as GstRegStatus)});
    }catch{/* ignore intermediate */}
    rerender();
  },
  'doc.saveOrgProfile':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const aid=form.dataset.agency||'';
    const cur=getOrganizationBillingProfile(aid);
    try{
      setOrganizationBillingProfile(aid,{
        ...cur,
        brandName:String(d.get('brandName')||cur.brandName),
        legalName:String(d.get('legalName')||cur.legalName),
        orgType:(String(d.get('orgType')||cur.orgType) as OrgType),
        gstStatus:(String(d.get('gstStatus')||cur.gstStatus) as GstRegStatus),
        gstin:String(d.get('gstin')||''),
        cin:String(d.get('cin')||''),
        llpin:String(d.get('llpin')||''),
        pan:String(d.get('pan')||''),
        address:String(d.get('address')||''),
        city:String(d.get('city')||''),
        beneficiaryName:String(d.get('beneficiaryName')||cur.beneficiaryName),
        bankName:String(d.get('bankName')||''),
        accountNumber:String(d.get('accountNumber')||''),
        ifscCode:String(d.get('ifscCode')||''),
        signatoryName:String(d.get('signatoryName')||cur.signatoryName),
        invoicePrefix:String(d.get('invoicePrefix')||cur.invoicePrefix),
      });
      toast('Organization & Billing Profile saved.','success');
    }catch(e){
      toast(e instanceof Error?e.message:'Invalid billing profile field.','error');
    }
    rerender();
  },
  'doc.saveBranding':el=>{
    const form=el.closest('form') as HTMLFormElement;
    const d=new FormData(form);
    const aid=form.dataset.agency||'';
    const cur=getAgencyBranding(aid);
    setAgencyBranding(aid,{...cur,legalName:String(d.get('legalName')||cur.legalName),gstin:String(d.get('gstin')||cur.gstin),address:String(d.get('address')||cur.address),signatory:String(d.get('signatory')||cur.signatory),paymentTerms:String(d.get('paymentTerms')||cur.paymentTerms),invoicePrefix:String(d.get('invoicePrefix')||cur.invoicePrefix)});
    toast('Document branding saved.','success');
    rerender();
  },
  'doc.generate':el=>{
    const aid=el.dataset.agency||'';
    const me=resources.get('me')?.data as AccountMe|undefined;
    const agencyName=me?.agencies.find(a=>a.agencyId===aid)?.agencyName||'Opositive';
    const tplId=el.dataset.tpl||'performance_report';
    const fmt=(el.dataset.fmt||'pdf') as DocFormat;
    const cid=el.dataset.client||'';
    const cname=el.dataset.cname||agencyName;
    const doc=generateDocument({
      templateId:tplId,
      agencyId:aid,
      branding:getAgencyBranding(aid,agencyName),
      clientId:cid||undefined,
      clientName:cname,
      generatedBy:me?.profile?.name||me?.user.email||'Sutram User',
      role:el.dataset.role||'super_admin',
      audience:(el.dataset.audience as any)||'internal',
      format:fmt,
      isSample:el.dataset.sample==='1',
      refNo:el.dataset.ref||undefined,
      title:el.dataset.title||`${cname} — ${tplId.replace(/_/g,' ').toUpperCase()}`,
      subtitle:`${agencyName} · Generated on ${new Date().toISOString().slice(0,10)}`,
      sections:[
        {heading:'Executive Summary',body:[el.dataset.summary||`Structured ${tplId.replace(/_/g,' ')} generated from verified ${agencyName} operational records.`]},
        {heading:'Authorized Record Details',table:{headers:['Field','Value'],rows:[['Agency',agencyName],['Client',cname],['Generated By',me?.profile?.name||me?.user.email||'User'],['Date',new Date().toISOString().slice(0,10)]]}},
      ],
    });
    triggerDocumentDownload(doc);
    toast(`Downloaded ${doc.filename}`,'success');
    rerender();
  },
  'acct.desk':async el=>{
    const form=el.closest('form')!;
    const user=currentSession()?.userId;
    if(!user)throw new AppError('Sign in again.');
    const cmd=form.dataset.command||'';
    try{
      await submitting(form,()=>deskAction(form,user,invalidate));
    }catch(err){
      if(cmd==='invoice'||cmd==='contract'){
        const aid=form.dataset.agency||'';
        const cid=form.dataset.client||'';
        const me=resources.get('me')?.data as AccountMe|undefined;
        const agencyName=me?.agencies.find(a=>a.agencyId===aid)?.agencyName||'Opositive';
        if(cmd==='invoice'){
          const org=getOrganizationBillingProfile(aid,agencyName);
          const invList=(resources.get(`invoices:${aid}`)?.data as any[])||[];
          const balList=(resources.get(`balances:${aid}`)?.data as any[])||[];
          const projList=(resources.get(`projects:${aid}`)?.data as any[])||[];
          const cliList=(resources.get(`clients:${aid}`)?.data as any[])||[];
          const fid=form.dataset.id||'';
          const inv=invList.find(x=>x.file_id===fid||x.id===fid)||invList.find(x=>x.project_id===form.dataset.project);
          const bal=inv?balList.find(b=>b.invoice_id===inv.id||b.id===inv.id):undefined;
          const proj=inv?projList.find(p=>p.id===inv.project_id):projList.find(p=>p.id===form.dataset.project);
          const cli=proj?cliList.find(c=>c.id===proj.client_id):cliList.find(c=>c.id===cid);
          const todayIso=new Date().toISOString().slice(0,10);
          const baseMinor=Number(inv?.base_minor||25000000);
          const grossMinor=Number(inv?.gross_minor||Math.round(baseMinor*1.18));
          const tdsMinor=Number(inv?.expected_tds_minor??bal?.tds_minor??Math.round(baseMinor*0.10));
          const recMinor=Number(bal?.received_minor??0);
          const outMinor=Number(bal?.outstanding_minor??grossMinor);
          const payStatus=outMinor<=0?'Paid':recMinor>0?'Partially Paid':(inv?.due_on&&inv.due_on<todayIso?'Overdue':'Pending');
          const invNo=inv?.external_no||fid||`${org.invoicePrefix}-2026-101`;
          const clientLegal=cli?.legal_name||cli?.name||el.dataset.cname||cid||'Client Account';
          const bytes=buildProfessionalInvoicePdf({
            org,
            client:{legalName:clientLegal,brandName:cli?.name||clientLegal},
            invoice:{number:invNo,issueDate:inv?.invoice_on||todayIso,dueDate:inv?.due_on||new Date(Date.now()+15*86400000).toISOString().slice(0,10),period:(inv?.service_on||todayIso).slice(0,7),currency:inv?.currency||'INR',isSample:false,supplyType:org.gstStatus==='Registered'?'intra_state':'non_gst',tdsMinor,paidMinor:recMinor,paymentStatus:payStatus},
            lines:[{description:proj?.name||'Agency Retainer Services',sacCode:'998361',qty:1,unit:'Month',rateMinor:baseMinor,taxRateBps:org.defaultTaxRateBps}],
          });
          const blob=new Blob([bytes as unknown as BlobPart],{type:'application/pdf'});
          const link=document.createElement('a');
          link.href=URL.createObjectURL(blob);
          link.download=`${org.legalName.replace(/[^a-zA-Z0-9_-]+/g,'')}_${invNo.replace(/[^a-zA-Z0-9_-]+/g,'')}.pdf`;
          link.click();
          setTimeout(()=>URL.revokeObjectURL(link.href),60000);
          toast(`Generated & downloaded ${link.download}`,'success');
          return;
        }
        const doc=generateDocument({
          templateId:'client_agreement',
          agencyId:aid,
          branding:getAgencyBranding(aid,agencyName),
          clientId:cid||undefined,
          clientName:el.dataset.cname||cid||'Client',
          generatedBy:me?.profile?.name||me?.user.email||'Sutram User',
          role:cid?'client_admin':'finance_lead',
          audience:cid?'client':'finance',
          format:'pdf',
          isSample:true,
          refNo:form.dataset.id||undefined,
          title:'Client Service Agreement & SOW',
          subtitle:`${agencyName} · Official Agreement Document`,
          sections:[
            {heading:'Document Summary',body:[`Generated from verified ${agencyName} operational records.`]},
            {heading:'Record Metadata',table:{headers:['Attribute','Details'],rows:[['Agency',agencyName],['Record ID',form.dataset.id||'—'],['Document Type','Agreement & SOW'],['Status','Issued / Sample Record']]}},
          ],
        });
        triggerDocumentDownload(doc);
        toast(`Generated & downloaded ${doc.filename}`,'success');
        return;
      }
      throw err;
    }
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
  ...sutramActions,
  ...growthActions,
  ...teamsUiActions,
  ...clientReportActions,
  ...clientDocActions,
  ...dashHeaderActions,
  ...clientDirActions,
  'acct.signout': async () => {
    sutramVoice.stopAll();
    await signOut();
    resetAccountResources();
    ui.view = {};
    navigate('#/login');
  },
  'acct.refresh': (el) => {
    invalidateClientBundle();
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
    const chosenPlan=v.plan||readRegistrationParam('plan')||'Trial';
    await submitting(form,async()=>{
      const result=await signUpForRegistration(v.administratorEmail,v.password,'',appUrl(),admin,chosenPlan);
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
    const {employees}=await accountApi<{employees:EmployeeRow[]}>('/employees?agencyId='+agencyId);
    const {rows,problems}=previewTeam(table,employees);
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
    const employee={name:v.name,managerKey:v.managerKey,department:v.department,designation:v.designation,employeeCode:v.employeeCode,workEmail:v.workEmail};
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
  'acct.inviteRoleChange':el=>{
    const aid=el.dataset.agency||'';
    const s=viewState(`acct:invite:${aid}`,{wsRole:'execution' as WorkspaceRoleKey,subRole:'seo_exec'});
    s.wsRole=((el as HTMLSelectElement).value||'execution') as WorkspaceRoleKey;
    s.subRole=resolveWorkspaceRoleSpec(s.wsRole).backendRole;
    employeeInviteModal(aid,null);
  },
  'acct.createEmployeeInvite': async (el) => {
    const form = el as HTMLFormElement;
    const v = formValues(form);
    const agencyId = form.dataset.agency || '';
    const wsRole = (v.workspaceRole || 'execution') as WorkspaceRoleKey;
    const resolved = resolveWorkspaceRoleSpec(wsRole, v.role);
    await submitting(form, async () => {
      await accountApi(`/invitations?agencyId=${agencyId}`, {
        method: 'POST',
        body: {
          inviteType: resolved.inviteType,
          clientId: resolved.inviteType === 'client' ? requireText(v.clientId, 'Select a client account.', 'clientId') : undefined,
          name: requireText(v.name, 'Enter a name.', 'name'),
          email: requireText(v.email, 'Enter a work email.', 'email'),
          role: resolved.backendRole,
          department: resolved.inviteType === 'employee' ? (v.department || '') : undefined,
          employeeId: form.dataset.employee || undefined,
        },
      });
      closeModal();
      invalidate(`agency:${agencyId}:invitations`);
      toast(`Invitation saved for ${resolved.spec.workspaceName}.`, 'success');
    });
  },
  'acct.inviteClient': (el) => {
    const agencyId = el.dataset.agency || '';
    openModal(() => modalShell(`Invite a user for ${el.dataset.name}`, html`<form id="acct-client-invite" data-submit="acct.createClientInvite" data-agency="${agencyId}" data-client="${el.dataset.id}" novalidate>
        ${field({ label: 'Full name', name: 'name', required: true })}${field({ label: 'Work email', name: 'email', type: 'email', required: true })}
        <input type="hidden" name="role" value="client_admin"><p>Client access includes approvals and issued invoices for this client only.</p>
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
  ...sutramSubmits,
  ...growthSubmits,
  ...teamsUiSubmits,
  ...clientReportSubmits,
  ...clientDocSubmits,
});
