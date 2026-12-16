// App runtime: session, UI state, routing, action delegation, modals, toasts.
import type { DB, User } from '../core/types.ts';
import { getDB, AppError } from '../data/store.ts';
import { isDemoModeActive } from '../data/store.ts';
import { html, raw } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { uid } from '../core/util.ts';

// ---------- Session (demo) ----------
const SESSION_KEY = 'sutram.local.session.v2';
const DEMO_SESSION_KEY = 'sutram.local.demo.session.v1';
export const session = { userId: null as string | null };

function sessionKey(): string {
  return isDemoModeActive() ? DEMO_SESSION_KEY : SESSION_KEY;
}

export function loadSession() {
  const key = sessionKey();
  const raw0 = localStorage.getItem(key) || sessionStorage.getItem(key);
  session.userId = raw0 ? JSON.parse(raw0).userId : null;
}
export function startSession(userId: string, remember: boolean) {
  session.userId = userId;
  const v = JSON.stringify({ userId, at: Date.now() });
  const key = sessionKey();
  localStorage.removeItem(key);
  sessionStorage.removeItem(key);
  (remember ? localStorage : sessionStorage).setItem(key, v);
}
export function endSession() {
  session.userId = null;
  const key = sessionKey();
  localStorage.removeItem(key);
  sessionStorage.removeItem(key);
}
export function me(): User | null {
  if (!session.userId) return null;
  const u = getDB().users.find((x) => x.id === session.userId);
  return u && u.active ? u : null;
}
export function requireMe(): User {
  const u = me();
  if (!u) throw new AppError('Please sign in.', 'auth');
  return u;
}

// ---------- UI state ----------
export interface TableState {
  q: string;
  sort: string;
  dir: 1 | -1;
  filters: Record<string, string>;
  page: number;
}
export const ui = {
  tables: {} as Record<string, TableState>,
  view: {} as Record<string, unknown>,
  modal: null as null | { render: () => Raw; size: 'sm' | 'md' | 'lg' | 'xl'; id: string },
  toasts: [] as { id: string; msg: string; tone: 'success' | 'error' | 'info' | 'warning' }[],
  sidebarCollapsed: localStorage.getItem('sutram.sidebar') === '1',
  mobileNav: false,
  popover: '' as '' | 'notifications' | 'profile' | 'search',
  searchQ: '',
};

export function viewState<T>(key: string, init: T): T {
  if (!(key in ui.view)) ui.view[key] = init;
  return ui.view[key] as T;
}
export function setView(key: string, value: unknown) {
  ui.view[key] = value;
  rerender();
}

// ---------- Routing ----------
export interface Route {
  path: string;
  parts: string[];
  query: Record<string, string>;
}
export function currentRoute(): Route {
  const h = location.hash.replace(/^#\/?/, '');
  const [p, q] = h.split('?');
  const query: Record<string, string> = {};
  new URLSearchParams(q || '').forEach((v, k) => (query[k] = v));
  const parts = (p || '').split('/').filter(Boolean).map(decodeURIComponent);
  return { path: parts.join('/'), parts, query };
}
export function navigate(hash: string) {
  const target = hash.startsWith('#') ? hash : '#/' + hash.replace(/^\//, '');
  if (location.hash === target) rerender();
  else location.hash = target;
}
export function setQuery(patch: Record<string, string | null>) {
  const r = currentRoute();
  const q = { ...r.query };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === '') delete q[k];
    else q[k] = v;
  }
  const qs = new URLSearchParams(q).toString();
  history.replaceState(null, '', `#/${r.parts.map(encodeURIComponent).join('/')}${qs ? '?' + qs : ''}`);
  rerender();
}

// ---------- Render hook ----------
let renderFn: () => void = () => {};
export function setRenderer(fn: () => void) {
  renderFn = fn;
}
let scheduled = false;
export function rerender() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    renderFn();
  });
}

// ---------- Actions (event delegation) ----------
export type Handler = (el: HTMLElement, ev: Event) => void | Promise<void>;
const handlers: Record<string, Handler> = {};
export function actions(map: Record<string, Handler>) {
  Object.assign(handlers, map);
}

export function showError(e: unknown, scope?: Element | null) {
  if (e instanceof AppError) {
    if (e.code === 'auth' && !me()) {
      navigate('#/login');
    }
    markField(scope, e.field, e.message);
    toast(e.message, 'error');
  } else {
    console.error(e);
    toast('Something went wrong. Please try again.', 'error');
  }
}

function markField(scope: Element | null | undefined, field: string | undefined, message: string) {
  const root = scope?.closest('form, .modal, .page') || document;
  root.querySelectorAll('.field.has-error').forEach((f) => {
    f.classList.remove('has-error');
    f.querySelector('.field-error')?.remove();
  });
  const banner = root.querySelector('.form-error');
  if (banner) {
    banner.textContent = message;
    (banner as HTMLElement).hidden = false;
  }
  if (!field) return;
  const target = root.querySelector(`[data-field="${CSS.escape(field)}"]`) || root.querySelector(`[name="${CSS.escape(field)}"]`)?.closest('.field');
  if (target) {
    target.classList.add('has-error');
    const msg = document.createElement('div');
    msg.className = 'field-error';
    msg.textContent = message;
    target.appendChild(msg);
    (target.querySelector('input, select, textarea') as HTMLElement | null)?.focus();
  }
}

/** Run a mutation with uniform error handling. Returns true when it succeeded. */
export function attempt(fn: () => void, scope?: Element | null, success?: string): boolean {
  try {
    fn();
    if (success) toast(success, 'success');
    return true;
  } catch (e) {
    showError(e, scope);
    return false;
  }
}

function dispatch(name: string | undefined, el: HTMLElement, ev: Event) {
  if (!name) return;
  const h = handlers[name];
  if (!h) {
    console.warn('No handler for action', name);
    return;
  }
  try {
    const r = h(el, ev);
    if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch((e) => showError(e, el));
  } catch (e) {
    showError(e, el);
  }
}

export function installDelegation(root: Document) {
  root.addEventListener('click', (ev) => {
    const el = (ev.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (el && !(el as HTMLButtonElement).disabled) {
      if (el.tagName === 'A' && !el.getAttribute('href')?.startsWith('#/')) ev.preventDefault();
      if (el.tagName !== 'A') ev.preventDefault();
      dispatch(el.dataset.act, el, ev);
      return;
    }
    // Close popovers when clicking elsewhere
    if (ui.popover && !(ev.target as HTMLElement).closest('.popover, [data-popover]')) {
      ui.popover = '';
      rerender();
    }
  });
  root.addEventListener('submit', (ev) => {
    const form = ev.target as HTMLFormElement;
    if (form.dataset.submit) {
      ev.preventDefault();
      const sub = (ev as SubmitEvent).submitter as HTMLButtonElement | null;
      if (sub?.name === 'action' && sub.value) form.dataset.action = sub.value;
      form.querySelectorAll('.field.has-error').forEach((f) => {
        f.classList.remove('has-error');
        f.querySelector('.field-error')?.remove();
      });
      const banner = form.querySelector('.form-error') as HTMLElement | null;
      if (banner) banner.hidden = true;
      dispatch(form.dataset.submit, form, ev);
    }
  });
  root.addEventListener('change', (ev) => {
    const el = (ev.target as HTMLElement).closest('[data-change]') as HTMLElement | null;
    if (el) dispatch(el.dataset.change, el, ev);
  });
  root.addEventListener('input', (ev) => {
    const el = (ev.target as HTMLElement).closest('[data-input]') as HTMLElement | null;
    if (el) dispatch(el.dataset.input, el, ev);
  });
  root.addEventListener('keydown', (ev) => {
    const ke = ev as KeyboardEvent;
    if (ke.key === 'Escape') {
      if (ui.modal) closeModal();
      else if (ui.popover) {
        ui.popover = '';
        rerender();
      }
    }
    if ((ke.ctrlKey || ke.metaKey) && ke.key.toLowerCase() === 'k') {
      ev.preventDefault();
      ui.popover = 'search';
      rerender();
      setTimeout(() => (document.getElementById('global-search') as HTMLInputElement | null)?.focus(), 30);
    }
    // Keyboard activation for clickable non-button elements
    if ((ke.key === 'Enter' || ke.key === ' ') && (ev.target as HTMLElement).matches('[data-act][role="button"], tr[data-act]')) {
      ev.preventDefault();
      dispatch((ev.target as HTMLElement).dataset.act, ev.target as HTMLElement, ev);
    }
  });
}

// ---------- Forms ----------
export type FormValues = Record<string, string> & { _all: Record<string, string[]> };
export function formValues(form: HTMLFormElement): FormValues {
  const fd = new FormData(form);
  const out = { _all: {} } as FormValues;
  fd.forEach((v, k) => {
    if (typeof v !== 'string') return;
    (out._all[k] ||= []).push(v);
    out[k] = v;
  });
  form.querySelectorAll('input[type=checkbox][name]').forEach((c) => {
    const cb = c as HTMLInputElement;
    if (!(cb.name in out) && !cb.value.length) out[cb.name] = '';
  });
  return out;
}
export const checked = (form: HTMLFormElement, name: string) => !!(form.querySelector(`[name="${name}"]`) as HTMLInputElement | null)?.checked;

// ---------- Modals ----------
export function openModal(render: () => Raw, size: 'sm' | 'md' | 'lg' | 'xl' = 'md') {
  ui.modal = { render, size, id: uid('m') };
  rerender();
  setTimeout(() => {
    const m = document.querySelector('.modal');
    (m?.querySelector('[autofocus], input:not([type=hidden]), select, textarea, button.btn-primary') as HTMLElement | null)?.focus();
  }, 40);
}
export function closeModal() {
  ui.modal = null;
  rerender();
}

export function modalShell(title: string, body: Raw, footer?: Raw, subtitle = ''): Raw {
  return html`<div class="modal-head"><div><h2 class="modal-title" id="modal-title">${title}</h2>${subtitle ? html`<p class="muted small">${subtitle}</p>` : ''}</div>
    <button class="icon-btn" data-act="modal.close" aria-label="Close dialog">${icon('x', 18)}</button></div>
    <div class="modal-body">${body}</div>${footer ? html`<div class="modal-foot">${footer}</div>` : ''}`;
}

/** Confirmation dialog for destructive or critical actions. */
export function confirmDialog(opts: { title: string; body: string; confirmLabel: string; tone?: 'danger' | 'primary'; reason?: string; onConfirm: (reason: string) => boolean | void }) {
  pendingConfirm = opts.onConfirm;
  openModal(
    () =>
      modalShell(
        opts.title,
        html`<form data-submit="confirm.ok" id="confirm-form"><p>${opts.body}</p>
          ${opts.reason ? html`<div class="field" data-field="reason"><label>${opts.reason}</label><textarea name="reason" rows="3" required></textarea></div>` : ''}
          <div class="form-error" hidden></div></form>`,
        html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn ${opts.tone === 'danger' ? 'btn-danger' : 'btn-primary'}" type="submit" form="confirm-form">${opts.confirmLabel}</button>`,
      ),
    'sm',
  );
}
let pendingConfirm: ((reason: string) => boolean | void) | null = null;

actions({
  'modal.close': () => closeModal(),
  'confirm.ok': (el) => {
    const f = el as HTMLFormElement;
    const reason = (f.querySelector('[name=reason]') as HTMLTextAreaElement | null)?.value || '';
    const fn = pendingConfirm;
    if (!fn) return closeModal();
    let ok = true;
    try {
      ok = fn(reason) !== false;
    } catch (e) {
      showError(e, f);
      return;
    }
    if (ok) {
      pendingConfirm = null;
      if (ui.modal) closeModal();
    }
  },
  'toast.close': (el) => {
    ui.toasts = ui.toasts.filter((t) => t.id !== el.dataset.id);
    rerender();
  },
});

// ---------- Toasts ----------
export function toast(msg: string, tone: 'success' | 'error' | 'info' | 'warning' = 'info') {
  const id = uid('t');
  ui.toasts.push({ id, msg, tone });
  if (ui.toasts.length > 4) ui.toasts.shift();
  renderToasts();
  setTimeout(() => {
    ui.toasts = ui.toasts.filter((t) => t.id !== id);
    renderToasts();
  }, tone === 'error' ? 6500 : 3500);
}
export function renderToasts() {
  const root = document.getElementById('toast-root');
  if (!root) return;
  root.innerHTML = ui.toasts
    .map(
      (t) => html`<div class="toast toast-${t.tone}" role="${t.tone === 'error' ? 'alert' : 'status'}">${icon(t.tone === 'success' ? 'check' : t.tone === 'error' ? 'alert' : t.tone === 'warning' ? 'warning' : 'info', 16)}<span>${t.msg}</span><button class="icon-btn" data-act="toast.close" data-id="${t.id}" aria-label="Dismiss">${icon('x', 14)}</button></div>`.s,
    )
    .join('');
}

export function downloadFile(name: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 100);
}

export function db(): DB {
  return getDB();
}
export { raw };
