import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon, logoMark, logoFull } from '../ui/icons.ts';
import { cx } from '../ui/html.ts';
import { actions, viewState, rerender, startSession, navigate, toast, openModal, modalShell, formValues, attempt, db } from '../app/core.ts';
import { login, requestPasswordReset } from '../data/services.ts';
import { isClient } from '../core/permissions.ts';
import { projectLimit } from '../core/trial.ts';
import { initializeLocalPlatformOwner, registerLocalTrial } from '../data/workspace.ts';
import { alertBox, field, formError } from '../ui/components.ts';
import { createLocalDemoDB } from '../data/demoWorkspace.ts';
import { createShowcaseDB } from '../data/showcase.ts';
import {
  isDemoModeActive, DEMO_STORAGE_KEY, LocalStorageAdapter, isLocalDemoHost, localDemoExists,
  hasLocalDemoStore, selectLocalDemoMode,
} from '../data/store.ts';

type Portal = 'agency' | 'client';
const st = () => viewState('login', { portal: 'agency' as Portal, show: false, email: '', password: '' });
const ownerState = () => viewState('product-owner-login', { show: false, email: '', password: '' });

function showcasePanel(): Raw {
  return html`<section class="login-card showcase-card">
    <h3>Opositive showcase (anonymized)</h3>
    <p class="muted small">One click, no files. 88 anonymized staff profiles across 18 departments, five reference clients with illustrative workload, linked test logins and live AI onboarding. No real employee records are used.</p>
    <button class="btn btn-primary btn-block" type="button" data-act="demo.showcase">${localDemoExists() ? 'Rebuild showcase workspace' : 'Create & open showcase workspace'}</button>
    ${localDemoExists() ? html`<p class="muted small">The current presentation workspace is backed up in this browser before it is replaced.</p>` : ''}
  </section>`;
}

function presentationPanel(): Raw {
  if (!isLocalDemoHost()) return html``;
  if (hasLocalDemoStore() && !localDemoExists()) return html`<section class="login-card">
    <h3>Presentation data needs attention</h3>
    <p class="muted small">A separate presentation store exists but cannot be loaded. It will not be overwritten. Back it up before initializing again.</p>
  </section>`;
  if (localDemoExists()) return html`<section class="login-card">
    <h3>Saved Opositive presentation workspace</h3>
    <p class="muted small">This separately stored presentation environment does not replace your regular workspace.</p>
    <button class="btn btn-primary btn-block" type="button" data-act="demo.launch">Launch Opositive workspace</button>
  </section>`;
  return html`<form class="login-card" data-submit="demo.initialize">
    <h3>Initialize Opositive presentation workspace</h3>
    <p class="muted small">Select authorized local files once. Data stays in a separate, local simulation store and is not included in public site or build assets.</p>
    <label class="field"><span>Private pilot JSON</span><input name="pilotFile" type="file" accept=".json,application/json" required></label>
    <label class="field"><span>Private employee roster JSON</span><input name="rosterFile" type="file" accept=".json,application/json" required></label>
    <label class="check"><input type="checkbox" name="authorized" required><span>I am authorized to use these files in a local presentation.</span></label>
    ${formError()}<button class="btn btn-block" type="submit">Initialize presentation workspace</button>
    <p class="muted small">Fictional test accounts and simulated records stay separate from regular workspace data.</p>
  </form>`;
}

function readJsonFile(form: HTMLFormElement, name: string): Promise<unknown> {
  const input = form.elements.namedItem(name) as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) return Promise.reject(new Error('Choose both required local JSON files.'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        resolve(JSON.parse(String(reader.result)));
      } catch {
        reject(new Error(`The selected ${name === 'pilotFile' ? 'pilot' : 'roster'} file is not valid JSON.`));
      }
    };
    reader.onerror = () => reject(new Error(`Could not read the selected ${name === 'pilotFile' ? 'pilot' : 'roster'} file.`));
    reader.readAsText(file);
  });
}

export function trialPage(): Raw {
  if (!isLocalDemoHost() || isDemoModeActive()) return loginPage();
  return html`<div class="login"><section class="login-brand"><div class="login-brand-inner">
    <div class="login-logo">${logoFull()}</div><h1>Free Trial</h1>
    <p>Start with an empty workspace and up to ${projectLimit('Trial')} active projects.</p>
    </div></section><section class="login-panel">
    <form class="login-card" data-submit="login.trial">
      <a href="#/login" class="link">Back to sign in</a><h2>Create your agency</h2>
      ${alertBox('warning', 'Local preview only. Use fictional details and a disposable password. This browser stores them in plain text.')}
      ${field({ label: 'Agency name', name: 'name', required: true })}
      ${field({ label: 'Agency website', name: 'website', type: 'url', required: true, placeholder: 'https://agency.example' })}
      ${field({ label: 'Administrator name', name: 'administratorName', required: true })}
      ${field({ label: 'Work email', name: 'workEmail', type: 'email', required: true })}
      ${field({ label: 'Phone', name: 'phone', required: true })}
      ${field({ label: 'Test password (8+ characters)', name: 'localPassword', type: 'password', required: true })}
      ${formError()}<button class="btn btn-primary btn-block" type="submit">Start Free Trial</button>
    </form></section></div>`;
}

export function loginPage(): Raw {
  const s = st();
  const portals: [Portal, string, string][] = [
    ['agency', 'Agency Login', 'building'],
    ['client', 'Client Login', 'user'],
  ];
  return html`<div class="login">
    <section class="login-brand">
      <div class="login-brand-inner">
        <div class="login-logo">${logoFull()}</div>
        <h1>The operating system for SEO &amp; digital growth agencies</h1>
        <p>Scope, monthly deployment, tasks, evidence, QA, dependencies, backlog and month-end reconciliation — connected in one place.</p>
        <ul class="login-points">
          <li>${icon('check', 16)} QA-approved quantities are the single source of truth for SOW progress</li>
          <li>${icon('check', 16)} Backlogs keep their original month until they are cleared</li>
          <li>${icon('check', 16)} Clients see their approved project information</li>
        </ul>
      </div>
    </section>
    <section class="login-panel">
      <form class="login-card" data-submit="login.submit" novalidate>
        <a class="link small" href="/">← Back to website</a><h2>Sign in to Sutram</h2>
        <p class="muted">Choose an agency or client account.</p>
        <div class="login-entry-points" role="group" aria-label="Authentication entry points">
          ${portals.map(([id, label, ic]) => html`<button type="button" class="${cx('login-entry', s.portal === id && 'active')}" aria-pressed="${s.portal === id}" data-act="login.portal" data-value="${id}">${icon(ic, 16)}<span>${label}</span></button>`)}
        </div>
        ${field({ label: 'Official work email', name: 'email', type: 'email', value: s.email, required: true, placeholder: 'you@company.com', autofocus: true })}
        <div class="field" data-field="password"><label for="f-password">Password<span class="req">*</span></label>
          <div class="input-group"><input id="f-password" name="password" type="${s.show ? 'text' : 'password'}" value="${s.password}" required autocomplete="current-password">
          <button type="button" class="icon-btn" data-act="login.toggle" aria-label="${s.show ? 'Hide password' : 'Show password'}">${icon(s.show ? 'eyeOff' : 'eye', 16)}</button></div></div>
        <div class="row-between"><label class="check"><input type="checkbox" name="remember" checked><span>Remember me</span></label><a href="#/login" class="link small" data-act="login.forgot">Forgot password?</a></div>
        ${formError()}<button class="btn btn-primary btn-block" type="submit">Sign in</button>
        ${s.portal === 'agency' && isLocalDemoHost() && !isDemoModeActive() ? html`<a href="#/register" class="btn btn-block">Start Free Trial</a>` : ''}
        <p class="muted small">Local rehearsal authentication only. Account data and workspace selection are stored in this browser; this is not secure tenant isolation. Production authentication and database-enforced access control are a separate, unverified backend phase.</p>
      </form>
    </section>
  </div>`;
}

export function productOwnerLoginPage(): Raw {
  const state = ownerState();
  if (!isLocalDemoHost()) return html`<div class="login"><section class="login-brand"><div class="login-brand-inner"><div class="login-logo">${logoFull()}</div><h1>Sutram Product Owner</h1><p>This local rehearsal route is unavailable outside a local development host.</p></div></section><section class="login-panel">${alertBox('warning', 'Production authentication and server-side authorization are not implemented.')}</section></div>`;
  const hasOwner = db().users.some((user) => user.role === 'platform_owner' && !user.agencyId);
  return html`<div class="login">
    <section class="login-brand"><div class="login-brand-inner"><div class="login-logo">${logoFull()}</div><h1>Sutram Product Owner</h1><p>Separate local access to Agency Master. This route is not linked from public login.</p></div></section>
    <section class="login-panel">
      <form class="login-card" data-submit="${hasOwner ? 'product-owner.submit' : 'workspace.setup'}">
        <a class="link small" href="#/login">← Back to agency and client login</a>
        <h2>${hasOwner ? 'Product Owner Login' : 'First-time Product Owner setup'}</h2>
        <p class="muted">Local rehearsal authentication only. This browser route is not production access control.</p>
        ${hasOwner ? '' : field({ label: 'Administrator name', name: 'name', required: true })}
        ${field({ label: 'Work email', name: 'email', type: 'email', required: true })}
        ${field({ label: 'Local password (8+ characters)', name: 'password', type: 'password', required: true, minLength: 8 })}
        ${formError()}<button class="btn btn-primary btn-block" type="submit">${hasOwner ? 'Sign in as Product Owner' : 'Create Product Owner account'}</button>
      </form>
    </section>
  </div>`;
}

export function presentationPage(): Raw {
  if (!isLocalDemoHost()) return html`<div class="page">${alertBox('warning', 'The presentation environment is available only on a local development host.')}</div>`;
  return html`<div class="login">
    <section class="login-brand"><div class="login-brand-inner"><div class="login-logo">${logoFull()}</div><h1>Presentation environment</h1><p>Opositive and its simulated operating records live here, separate from regular agency data.</p></div></section>
    <section class="login-panel"><div class="stack">${alertBox('warning', 'Local simulation only. Browser storage is not secure tenant isolation. Never load these records into a production environment.')}${showcasePanel()}${presentationPanel()}</div></section>
  </div>`;
}

actions({
  'demo.initialize': async (el) => {
    const form = el as HTMLFormElement;
    const pilot = await readJsonFile(form, 'pilotFile');
    const roster = await readJsonFile(form, 'rosterFile');
    const demo = createLocalDemoDB(pilot, roster);
    if (hasLocalDemoStore()) throw new Error('A local simulation already exists. Reset it from the account menu before reinitializing.');
    new LocalStorageAdapter(DEMO_STORAGE_KEY).save(demo);
    selectLocalDemoMode(true);
    const user = demo.users.find((candidate) => candidate.role === 'super_admin' && candidate.agencyId);
    if (!user) throw new Error('Presentation initialization did not create an agency Super Admin.');
    startSession(user.id, true);
    location.hash = '#/';
    location.reload();
  },
  'demo.showcase': () => {
    if (!isLocalDemoHost()) throw new Error('The showcase is available only on a local development host.');
    const demo = createShowcaseDB();
    const existing = localStorage.getItem(DEMO_STORAGE_KEY);
    if (existing !== null) localStorage.setItem(`${DEMO_STORAGE_KEY}.backup.${Date.now()}`, existing);
    new LocalStorageAdapter(DEMO_STORAGE_KEY).save(demo);
    selectLocalDemoMode(true);
    const user = demo.users.find((candidate) => candidate.role === 'super_admin' && candidate.agencyId);
    if (!user) throw new Error('Showcase initialization did not create an agency Super Admin.');
    startSession(user.id, true);
    location.hash = '#/';
    location.reload();
  },
  'demo.launch': () => {
    if (!isLocalDemoHost()) throw new Error('Sample workspace access is available only on a local development host.');
    const demo = new LocalStorageAdapter(DEMO_STORAGE_KEY).load();
    const user = demo?.users.find((candidate) => candidate.role === 'super_admin' && candidate.agencyId);
    if (!user) throw new Error('The saved presentation workspace is incomplete. Reset it and initialize it again.');
    selectLocalDemoMode(true);
    startSession(user.id, true);
    location.hash = '#/';
    location.reload();
  },
  'login.portal': (el) => {
    const s = st();
    s.portal = el.dataset.value as Portal;
    s.email = '';
    s.password = '';
    rerender();
  },
  'login.toggle': () => {
    const s = st();
    const f = document.querySelector('.login-card') as HTMLFormElement;
    s.email = (f.querySelector('[name=email]') as HTMLInputElement).value;
    s.password = (f.querySelector('[name=password]') as HTMLInputElement).value;
    s.show = !s.show;
    rerender();
  },
  'workspace.setup': (el) => {
    const f = el as HTMLFormElement; const v = formValues(f);
    attempt(() => {
      const user = initializeLocalPlatformOwner(v.name || '', v.email || '', v.password || '');
      startSession(user.id, true);
      navigate('#/platform/agencies');
    }, f);
  },
  'login.trial': (el) => {
    const form = el as HTMLFormElement;
    attempt(() => {
      if (!isLocalDemoHost() || isDemoModeActive()) throw new Error('Exit the simulation before registering.');
      const v = formValues(form);
      const user = registerLocalTrial({
        name: v.name, website: v.website, administratorName: v.administratorName,
        workEmail: v.workEmail, phone: v.phone, localPassword: v.localPassword,
      });
      startSession(user.id, false);
      navigate('#/');
    }, form);
  },
  'login.submit': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    const s = st();
    attempt(() => {
      const user = login(v.email || '', v.password || '', s.portal);
      startSession(user.id, !!(f.querySelector('[name=remember]') as HTMLInputElement).checked);
      s.password = '';
      toast(`Welcome, ${user.name.split(' ')[0]}`, 'success');
      navigate(user.role === 'platform_owner' ? '#/platform/agencies' : isClient(user) ? '#/client' : '#/');
    }, f);
  },
  'product-owner.submit': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => {
      const user = login(v.email || '', v.password || '', 'product_owner');
      startSession(user.id, true);
      ownerState().password = '';
      toast(`Welcome, ${user.name.split(' ')[0]}`, 'success');
      navigate('#/platform/agencies');
    }, f);
  },
  'login.forgot': () => {
    openModal(() =>
      modalShell(
        'Reset your password',
        html`<form id="forgot-form" data-submit="login.reset"><p class="muted">Password reset email is unavailable in this local build.</p>${field({ label: 'Official work email', name: 'email', type: 'email', required: true })}${formError()}</form>`,
        html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="forgot-form">Send reset link</button>`,
      ), 'sm');
  },
  'login.reset': (el) => {
    const v = formValues(el as HTMLFormElement);
    attempt(() => {
      toast(requestPasswordReset(v.email || ''), 'info');
      document.querySelector('[data-act="modal.close"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    }, el);
  },
});
