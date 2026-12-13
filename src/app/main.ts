// Application entry: store bootstrapping, routing with permission guards, rendering.
import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { configureStore, LocalStorageAdapter, MemoryAdapter, subscribe, getDB, activeStorageKey } from '../data/store.ts';
import { detectAccountMode, configureAuth, resumeRemembered, consumeAuthRedirect } from '../data/authClient.ts';
import { accountView, setAuthRedirect } from '../pages/account.ts';
import { createEmptyPlatformDB } from '../data/workspace.ts';
import { runAutomation } from '../data/services.ts';
import { ui, actions, loadSession, me, currentRoute, setRenderer, rerender, installDelegation, renderToasts, toast } from './core.ts';
import type { Route } from './core.ts';
import { shell, navAllowed, setResetHandler } from './shell.ts';
import { clearFiles } from './files.ts';
import { isClient, can, ROLE_GROUP } from '../core/permissions.ts';
import type { Ctx } from '../pages/common.ts';
import { forbidden, notFound } from '../pages/common.ts';
import { trialPage, loginPage, productOwnerLoginPage, presentationPage } from '../pages/login.ts';
import { dashboardPage, managementPage } from '../pages/dashboard.ts';
import { projectsPage, projectWorkspace } from '../pages/projects.ts';
import { onboardingPage } from '../pages/onboarding.ts';
import { aiOnboardPage } from '../pages/aiOnboard.ts';
import { sowPage } from '../pages/sow.ts';
import { deploymentPage } from '../pages/deployment.ts';
import { tasksPage, taskPage, calendarPage } from '../pages/tasks.ts';
import { qaPage } from '../pages/qa.ts';
import { dependenciesPage } from '../pages/dependencies.ts';
import { backlogPage } from '../pages/backlog.ts';
import { closurePage } from '../pages/closure.ts';
import { reportsPage, projectPerformancePage, teamPerformancePage } from '../pages/reports.ts';
import { invoicesPage, paymentsPage, outstandingPage } from '../pages/finance.ts';
import { employeesPage, teamsPage, usersPage, rolesPage, activityPage, settingsPage, notificationsPage } from '../pages/admin.ts';
import { clientsPage } from '../pages/clients.ts';
import { clientOverview, clientDeliverables, clientCompleted, clientDependencies, clientApprovals, clientReports, clientDocuments, clientInvoices, clientSettings } from '../pages/clientPortal.ts';
import { agencyMasterPage } from '../pages/platform.ts';
import { hrPage } from '../pages/hr.ts';

// ---------- Account mode ----------
// SUTRAM_AUTH_MODE=production on the server switches to Supabase accounts. Otherwise (local
// development or a static host without the account API) the local rehearsal runs unchanged.
const accountConfig = await detectAccountMode();
configureAuth(accountConfig);
const productionAccounts = accountConfig.mode !== 'local';
if (productionAccounts) {
  const redirect=consumeAuthRedirect();
  if(!redirect)await resumeRemembered();
  setAuthRedirect(redirect);
}

// ---------- Store ----------
let bootstrapError: Error | null = null;
try {
  // Production account mode never reads or writes the browser rehearsal workspace.
  if (productionAccounts) configureStore(new MemoryAdapter(), createEmptyPlatformDB);
  else configureStore(new LocalStorageAdapter(activeStorageKey()), createEmptyPlatformDB);
} catch (error) {
  bootstrapError = error instanceof Error ? error : new Error('Workspace storage could not be initialized.');
}

setResetHandler(() => {
  ui.view = {};
  ui.tables = {};
  toast('Reset is disabled for this workspace.', 'info');
});

// ---------- Routing ----------
function agencyRoute(ctx: Ctx): Raw {
  const { parts } = ctx.route;
  const [a, b, c] = parts;
  switch (a) {
    case undefined: case 'dashboard': return ctx.me.role === 'finance_exec' ? outstandingPage(ctx) : dashboardPage(ctx);
    case 'integrations': return ctx.me.role === 'super_admin'
      ? html`<div class="page"><h1>Integrations</h1><div class="card card-body">GA4 and Google Search Console are planned after the core pilot. No analytics accounts are connected here.</div></div>`
      : forbidden();
    case 'management': return managementPage(ctx);
    case 'projects':
      if (b === 'new') return onboardingPage(ctx, null);
      if (b === 'ai-onboard') return aiOnboardPage(ctx);
      if (!b) return projectsPage(ctx);
      if (c === 'onboarding') return onboardingPage(ctx, b);
      return projectWorkspace(ctx, b, c || 'overview');
    case 'clients': return clientsPage(ctx);
    case 'deployment': return deploymentPage(ctx);
    case 'my-tasks': return tasksPage(ctx, true);
    case 'tasks': return b ? taskPage(ctx, b) : tasksPage(ctx, false);
    case 'calendar': return calendarPage(ctx);
    case 'sow': return sowPage(ctx);
    case 'dependencies': return dependenciesPage(ctx);
    case 'qa': return qaPage(ctx);
    case 'backlog': return backlogPage(ctx);
    case 'closure': return closurePage(ctx);
    case 'reports':
      if (b === 'weekly') return reportsPage(ctx, 'Weekly');
      if (b === 'monthly') return reportsPage(ctx, 'Monthly');
      if (b === 'projects') return projectPerformancePage(ctx);
      if (b === 'team') return teamPerformancePage(ctx);
      return notFound();
    case 'finance':
      if (b === 'invoices') return invoicesPage(ctx);
      if (b === 'payments') return paymentsPage(ctx);
      if (b === 'outstanding') return outstandingPage(ctx);
      return notFound();
    case 'admin':
      if (b === 'employees') return employeesPage(ctx);
      if (b === 'teams') return teamsPage(ctx);
      if (b === 'users') return usersPage(ctx);
      if (b === 'roles') return rolesPage(ctx);
      if (b === 'activity') return activityPage(ctx);
      if (b === 'settings') return settingsPage(ctx);
      return notFound();
    case 'notifications': return notificationsPage(ctx);
    case 'hr': return hrPage(ctx);
    default: return notFound();
  }
}

function clientRoute(ctx: Ctx): Raw {
  const [a, b] = ctx.route.parts;
  if (a === 'notifications') return notificationsPage(ctx);
  if (a !== 'client') return forbidden();
  switch (b) {
    case undefined: return clientOverview(ctx);
    case 'deliverables': return clientDeliverables(ctx);
    case 'completed': return clientCompleted(ctx);
    case 'dependencies': return clientDependencies(ctx);
    case 'approvals': return clientApprovals(ctx);
    case 'weekly-reports': return clientReports(ctx, 'Weekly');
    case 'monthly-reports': return clientReports(ctx, 'Monthly');
    case 'documents': return clientDocuments(ctx);
    case 'invoices': return clientInvoices(ctx);
    case 'settings': return clientSettings(ctx);
    default: return notFound();
  }
}

/** Extra guards for routes not covered by the sidebar permission map. */
function guard(route: Route): boolean {
  const u = me()!;
  const [a, b] = route.parts;
  if (u.role === 'finance_exec' && ![undefined, 'dashboard', 'finance', 'notifications'].includes(a)) return false;
  // Task detail: visibility of the individual task is enforced by taskPage (executives see only their own).
  if (a === 'tasks' && b) return can(u, 'view', 'tasks');
  if (!navAllowed(u, route.path)) return false;
  if (a === 'projects' && (b === 'new' || b === 'ai-onboard')) return can(u, 'create', 'projects');
  if (a === 'tasks' && !b) return ROLE_GROUP[u.role] !== 'executive' && can(u, 'view', 'tasks');
  if (a === 'admin' && b === 'teams') return can(u, 'view', 'users') || can(u, 'view', 'employees');
  return true;
}

// ---------- Rendering ----------
const app = document.getElementById('app')!;
const modalRoot = document.getElementById('modal-root')!;
let lastPath = '';
let lastModalId = '';

function capture() {
  const el = document.activeElement as HTMLInputElement | null;
  if (!el || !el.id || !(el.matches('input, textarea, select'))) return null;
  let start: number | null = null;
  let end: number | null = null;
  try {
    start = el.selectionStart;
    end = el.selectionEnd;
  } catch { /* not a text input */ }
  return { id: el.id, start, end };
}

function restore(f: ReturnType<typeof capture>) {
  if (!f) return;
  const el = document.getElementById(f.id) as HTMLInputElement | null;
  if (!el) return;
  el.focus();
  try {
    if (f.start !== null) el.setSelectionRange(f.start, f.end);
  } catch { /* ignore */ }
}

function render() {
  const focus = capture();
  if (productionAccounts) {
    const view = accountView(currentRoute());
    document.title = `${view.title} · Sutram`;
    app.innerHTML = view.page.s;
    modalRoot.innerHTML = ui.modal ? modalHtml() : '';
    const path = currentRoute().path;
    if (path !== lastPath) {
      lastPath = path;
      window.scrollTo(0, 0);
    }
    restore(focus);
    return;
  }
  if (bootstrapError) {
    document.title = 'Workspace data needs attention · Sutram';
    app.innerHTML = html`<main class="page"><div class="alert alert-error" role="alert"><strong>Workspace data was not loaded.</strong><p>${bootstrapError.message}</p><p>Your existing browser data was not replaced. Do not initialize a blank workspace over it; recover or export the stored data before continuing.</p></div><a class="btn" href="/">Back to Sutram</a></main>`.s;
    modalRoot.innerHTML = '';
    return;
  }
  const route = currentRoute();
  const u = me();
  if (!u) {
    if (route.path === 'product-owner/login') {
      document.title = 'Sutram Product Owner · Sign in';
      app.innerHTML = productOwnerLoginPage().s;
      modalRoot.innerHTML = ui.modal ? modalHtml() : '';
      restore(focus);
      return;
    }
    if (route.path === 'presentation') {
      document.title = 'Presentation environment · Sutram';
      app.innerHTML = presentationPage().s;
      modalRoot.innerHTML = ui.modal ? modalHtml() : '';
      restore(focus);
      return;
    }
    if (route.path === 'register') {
      document.title = 'Free Trial | Sutram';
      app.innerHTML = trialPage().s;
      modalRoot.innerHTML = '';
      restore(focus);
      return;
    }
    if (route.path !== 'login') {
      history.replaceState(null, '', '#/login');
    }
    document.title = 'Sign in · Sutram';
    app.innerHTML = loginPage().s;
    modalRoot.innerHTML = ui.modal ? modalHtml() : '';
    restore(focus);
    return;
  }
  if (route.path === 'login' || route.path === 'register') {
    history.replaceState(null, '', u.role === 'platform_owner' ? '#/platform/agencies' : isClient(u) ? '#/client' : '#/');
    return render();
  }
  if (route.path === 'product-owner/login' || route.path === 'presentation') {
    history.replaceState(null, '', u.role === 'platform_owner' ? '#/platform/agencies' : isClient(u) ? '#/client' : '#/');
    return render();
  }
  const ctx: Ctx = { db: getDB(), me: u, route };
  let page: Raw;
  try {
    if (u.role === 'platform_owner' && !u.agencyId) {
      if (route.parts[0] !== 'platform') {
        history.replaceState(null, '', '#/platform/agencies');
        return render();
      }
      page = route.parts[1] === 'agencies' || route.parts.length === 1 ? agencyMasterPage(ctx) : notFound();
    } else if (route.parts[0] === 'platform') {
      page = forbidden();
    } else if (isClient(u)) page = route.parts[0] === 'client' || route.parts[0] === 'notifications' ? clientRoute(ctx) : (history.replaceState(null, '', '#/client'), clientRoute({ ...ctx, route: currentRoute() }));
    else page = route.parts[0] === 'client' ? forbidden() : guard(route) ? agencyRoute(ctx) : forbidden();
  } catch (e) {
    console.error(e);
    page = html`<div class="page"><div class="alert alert-error" role="alert">This page failed to load. Try again or contact the workspace administrator.</div></div>`;
  }
  app.innerHTML = shell(page).s;
  const heading = app.querySelector('.page-title')?.textContent;
  document.title = `${heading ? heading + ' · ' : ''}Sutram`;
  modalRoot.innerHTML = ui.modal ? modalHtml() : '';
  if (route.path !== lastPath) {
    lastPath = route.path;
    window.scrollTo(0, 0);
    if (!focus) (document.getElementById('content') as HTMLElement | null)?.focus({ preventScroll: true });
  }
  if (ui.modal && ui.modal.id !== lastModalId) {
    lastModalId = ui.modal.id;
  } else {
    restore(focus);
  }
  if (!ui.modal) lastModalId = '';
}

function modalHtml(): string {
  const m = ui.modal!;
  let body: Raw;
  try {
    body = m.render();
  } catch (e) {
    console.error(e);
    body = html`<div class="modal-body"><div class="alert alert-error">This dialog failed to load.</div></div>`;
  }
  return html`<div class="modal-backdrop" data-act="modal.backdrop"></div><div class="modal modal-${m.size}" role="dialog" aria-modal="true" aria-labelledby="modal-title">${body}</div>`.s;
}

setRenderer(render);
installDelegation(document);
subscribe(() => rerender());
window.addEventListener('hashchange', () => {
  ui.popover = '';
  ui.mobileNav = false;
  ui.modal = null;
  rerender();
});

actions({
  'modal.backdrop': (el, ev) => {
    if (ev.target === el) {
      ui.modal = null;
      rerender();
    }
  },
});

loadSession();
try {
  if (bootstrapError) throw bootstrapError;
  if (!productionAccounts) runAutomation();
} catch (e) {
  if (!bootstrapError) console.error('Automation failed', e);
}
render();
renderToasts();
