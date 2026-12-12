// Application chrome: sidebar navigation, top bar, global search, notification centre, profile menu.
import { html, raw, cx } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon, logoMark } from '../ui/icons.ts';
import { avatar, demoBanner } from '../ui/components.ts';
import { ui, actions, rerender, me, navigate, endSession, startSession, confirmDialog, toast, db, currentRoute, openModal, closeModal, modalShell } from './core.ts';
import { can, ROLE_LABELS, ROLE_GROUP, isClient } from '../core/permissions.ts';
import type { Module } from '../core/permissions.ts';
import { globalSearch, projectsFor } from '../data/queries.ts';
import { markNotificationsRead } from '../data/services.ts';
import { timeAgo } from '../core/util.ts';
import type { User } from '../core/types.ts';
import { isDemoModeActive, isLocalDemoHost, resetLocalDemoStorage, selectLocalDemoMode } from '../data/store.ts';

import { adminSections } from '../core/trial.ts';

interface NavItem {
  label: string;
  href: string;
  icon: string;
  module: Module;
  match: string;
  show?: (u: User) => boolean;
}

export const AGENCY_NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Workspace',
    items: [
      { label: 'Dashboard', href: '#/', icon: 'dashboard', module: 'dashboard', match: '' },
      { label: 'Management', href: '#/management', icon: 'target', module: 'management', match: 'management' },
      { label: 'Projects', href: '#/projects', icon: 'folder', module: 'projects', match: 'projects' },
      { label: 'Clients', href: '#/clients', icon: 'building', module: 'clients', match: 'clients' },
      { label: 'Monthly Deployment', href: '#/deployment', icon: 'rocket', module: 'deployment', match: 'deployment' },
      { label: 'My Tasks', href: '#/my-tasks', icon: 'checkSquare', module: 'tasks', match: 'my-tasks' },
      { label: 'All Tasks', href: '#/tasks', icon: 'list', module: 'tasks', match: 'tasks', show: (u) => ROLE_GROUP[u.role] !== 'executive' },
      { label: 'Calendar', href: '#/calendar', icon: 'calendar', module: 'tasks', match: 'calendar' },
    ],
  },
  {
    section: 'Operations',
    items: [
      { label: 'Scope of Work', href: '#/sow', icon: 'fileText', module: 'sow', match: 'sow' },
      { label: 'Dependencies', href: '#/dependencies', icon: 'link', module: 'dependencies', match: 'dependencies' },
      { label: 'Quality Assurance', href: '#/qa', icon: 'shield', module: 'qa', match: 'qa' },
      { label: 'Backlog Management', href: '#/backlog', icon: 'archive', module: 'backlog', match: 'backlog' },
      { label: 'Month-End Closure', href: '#/closure', icon: 'lock', module: 'closure', match: 'closure' },
    ],
  },
  {
    section: 'Reports',
    items: [
      { label: 'Weekly Reports', href: '#/reports/weekly', icon: 'fileText', module: 'reports', match: 'reports/weekly' },
      { label: 'Monthly Reports', href: '#/reports/monthly', icon: 'chart', module: 'reports', match: 'reports/monthly' },
      { label: 'Project Performance', href: '#/reports/projects', icon: 'trending', module: 'performance', match: 'reports/projects' },
      { label: 'Team Performance', href: '#/reports/team', icon: 'users', module: 'performance', match: 'reports/team' },
    ],
  },
  {
    section: 'Finance',
    items: [
      { label: 'Invoices', href: '#/finance/invoices', icon: 'receipt', module: 'finance', match: 'finance/invoices' },
      { label: 'Payments', href: '#/finance/payments', icon: 'card', module: 'finance', match: 'finance/payments' },
      { label: 'Outstanding Amounts', href: '#/finance/outstanding', icon: 'wallet', module: 'finance', match: 'finance/outstanding' },
    ],
  },
  {
    section: 'People & Culture',
    items: [{ label: 'People & Culture Preview', href: '#/hr', icon: 'users', module: 'hr', match: 'hr' }],
  },
  {
    section: 'Administration',
    items: [
      { label: 'Employees', href: '#/admin/employees', icon: 'user', module: 'employees', match: 'admin/employees' },
      { label: 'Teams', href: '#/admin/teams', icon: 'users', module: 'users', match: 'admin/teams' },
      { label: 'User Management', href: '#/admin/users', icon: 'key', module: 'users', match: 'admin/users' },
      { label: 'Roles & Permissions', href: '#/admin/roles', icon: 'shield', module: 'roles', match: 'admin/roles' },
      { label: 'Activity Logs', href: '#/admin/activity', icon: 'activity', module: 'activity', match: 'admin/activity' },
      { label: 'Settings', href: '#/admin/settings', icon: 'settings', module: 'settings', match: 'admin/settings' },
    ],
  },
];

export const CLIENT_NAV: { label: string; href: string; icon: string; match: string; adminOnly?: boolean }[] = [
  { label: 'Overview', href: '#/client', icon: 'dashboard', match: 'client' },
  { label: 'Monthly Deliverables', href: '#/client/deliverables', icon: 'layers', match: 'client/deliverables' },
  { label: 'Completed Work', href: '#/client/completed', icon: 'check', match: 'client/completed' },
  { label: 'Dependencies', href: '#/client/dependencies', icon: 'link', match: 'client/dependencies' },
  { label: 'Approvals', href: '#/client/approvals', icon: 'thumbsUp', match: 'client/approvals' },
  { label: 'Weekly Reports', href: '#/client/weekly-reports', icon: 'fileText', match: 'client/weekly-reports' },
  { label: 'Monthly Reports', href: '#/client/monthly-reports', icon: 'chart', match: 'client/monthly-reports' },
  { label: 'Documents', href: '#/client/documents', icon: 'paperclip', match: 'client/documents' },
  { label: 'Invoices', href: '#/client/invoices', icon: 'receipt', match: 'client/invoices', adminOnly: true },
  { label: 'Account Settings', href: '#/client/settings', icon: 'settings', match: 'client/settings' },
];

export function navAllowed(u: User, path: string): boolean {
  for (const s of AGENCY_NAV) for (const i of s.items) if (path === i.match || (i.match && path.startsWith(i.match + '/'))) return can(u, 'view', i.module) && (!i.show || i.show(u));
  return true;
}

function activeMatch(path: string, match: string): boolean {
  if (match === '') return path === '' || path === 'dashboard';
  if (match === 'tasks') return path === 'tasks' || (path.startsWith('tasks/') && !path.startsWith('tasks/new'));
  if (match === 'client') return path === 'client';
  return path === match || path.startsWith(match + '/');
}

function sidebar(u: User, path: string): Raw {
  const client = isClient(u);
  const platform = u.role === 'platform_owner' && !u.agencyId;
  const agencyName = u.agencyId ? db().agencies.find((agency) => agency.id === u.agencyId)?.name : '';
  const counts = navCounts(u);
  const body = platform
    ? html`<div class="nav-section"><div class="nav-heading">Platform</div>${navLink('Agency Master', '#/platform/agencies', 'building', path.startsWith('platform/agencies'))}</div>`
    : client
    ? html`<div class="nav-section">${CLIENT_NAV.filter((i) => !i.adminOnly || u.role === 'client_admin').map((i) => navLink(i.label, i.href, i.icon, activeMatch(path, i.match), counts[i.match]))}</div>`
    : u.role === 'super_admin' && !isDemoModeActive()
    ? html`<div class="nav-section">${adminSections.map(([label, ic, target]) =>
        navLink(label, '#/' + target, ic, activeMatch(path, target.split('/')[0] === 'admin' ? target : target.split('/')[0]), counts[target]))}</div>`
    : AGENCY_NAV.map((s) => {
        const items = s.items.filter((i) => can(u, 'view', i.module) && (!i.show || i.show(u)));
        if (!items.length) return '';
        return html`<div class="nav-section"><div class="nav-heading">${s.section}</div>${items.map((i) => navLink(i.label, i.href, i.icon, activeMatch(path, i.match), counts[i.match]))}</div>`;
      });
  const home = platform ? '#/platform/agencies' : client ? '#/client' : '#/';
  const workspaceLabel = platform ? 'Product Owner' : agencyName || (client ? 'Client Portal' : 'Agency Workspace');
  return html`<aside class="${cx('sidebar', ui.sidebarCollapsed && 'collapsed', ui.mobileNav && 'open')}" aria-label="Main navigation">
    <div class="brand"><a href="${home}" class="brand-link">${logoMark(30)}<span class="brand-text"><span class="brand-name">Sutram</span><span class="brand-tag">${workspaceLabel}</span></span></a></div>
    <nav class="nav">${body}</nav>
    <div class="sidebar-foot"><button class="nav-link" data-act="shell.collapse" aria-label="${ui.sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}">${icon(ui.sidebarCollapsed ? 'chevronRight' : 'chevronLeft', 18)}<span class="nav-label">Collapse</span></button></div>
  </aside>${ui.mobileNav ? html`<div class="scrim" data-act="shell.mobile"></div>` : ''}`;
}

function navLink(label: string, href: string, ic: string, active: boolean, count?: number): Raw {
  return html`<a class="${cx('nav-link', active && 'active')}" href="${href}" title="${label}" ${active ? raw('aria-current="page"') : ''}>${icon(ic, 18)}<span class="nav-label">${label}</span>${count ? html`<span class="nav-count">${count}</span>` : ''}</a>`;
}

function navCounts(u: User): Record<string, number> {
  const d = db();
  const out: Record<string, number> = {};
  if (isClient(u)) {
    const pids = new Set(projectsFor(d, u).map((p) => p.id));
    out['client/approvals'] = d.approvals.filter((a) => pids.has(a.projectId) && a.status === 'Pending').length;
    return out;
  }
  out['my-tasks'] = d.tasks.filter((t) => t.assigneeId === u.id && ['Assigned', 'In Progress', 'Rework Required', 'Blocked'].includes(t.status)).length;
  if (can(u, 'approve', 'qa')) out.qa = d.tasks.filter((t) => t.status === 'Submitted for QA').length;
  return out;
}

function topbar(u: User): Raw {
  const d = db();
  const unread = d.notifications.filter((n) => n.userId === u.id && !n.read).length;
  return html`<header class="topbar">
    <button class="icon-btn mobile-only" data-act="shell.mobile" aria-label="Open navigation">${icon('menu', 20)}</button>
    <div class="global-search" data-popover>
      ${icon('search', 16)}
      <input id="global-search" type="search" placeholder="${isClient(u) ? 'Search reports, invoices…' : 'Search projects, tasks, people, invoices…'}" value="${ui.searchQ}" data-input="shell.search" autocomplete="off" aria-label="Global search">
      <kbd class="hide-sm">Ctrl K</kbd>
      ${ui.popover === 'search' && ui.searchQ.trim().length >= 2 ? searchResults(u) : ''}
    </div>
    <div class="topbar-right">
      ${demoBanner(isDemoModeActive() ? 'LOCAL SIMULATION' : 'LOCAL WORKSPACE')}
      <div class="pop-anchor" data-popover>
        <button class="icon-btn bell" data-act="shell.pop" data-pop="notifications" aria-label="Notifications (${unread} unread)" aria-expanded="${ui.popover === 'notifications'}">${icon('bell', 19)}${unread ? html`<span class="bell-count">${unread > 99 ? '99+' : unread}</span>` : ''}</button>
        ${ui.popover === 'notifications' ? notifPanel(u) : ''}
      </div>
      <div class="pop-anchor" data-popover>
        <button class="profile-btn" data-act="shell.pop" data-pop="profile" aria-expanded="${ui.popover === 'profile'}" aria-label="Account menu">${avatar(u, 30)}<span class="profile-meta hide-sm"><span class="profile-name">${u.name}</span><span class="profile-role">${ROLE_LABELS[u.role]}</span></span>${icon('chevronDown', 14, 'hide-sm')}</button>
        ${ui.popover === 'profile' ? profileMenu(u) : ''}
      </div>
    </div>
  </header>`;
}

function searchResults(u: User): Raw {
  const hits = globalSearch(db(), u, ui.searchQ);
  return html`<div class="popover search-pop" role="listbox">${hits.length ? hits.map((h) => html`<a class="search-hit" href="${h.href}" data-act="shell.closepop"><span class="hit-kind">${h.kind}</span><span class="hit-main"><span class="hit-label">${h.label}</span><span class="hit-sub">${h.sub}</span></span></a>`) : html`<div class="pad muted">No results for “${ui.searchQ}”.</div>`}</div>`;
}

function notifPanel(u: User): Raw {
  const list = db().notifications.filter((n) => n.userId === u.id).slice(0, 12);
  return html`<div class="popover notif-pop"><div class="pop-head"><strong>Notifications</strong><button class="btn btn-ghost btn-sm" data-act="notif.readall">Mark all read</button></div>
    <div class="notif-list">${list.length ? list.map((n) => html`<a class="${cx('notif', !n.read && 'unread')}" href="${n.link}" data-act="notif.open" data-id="${n.id}" data-href="${n.link}"><span class="notif-dot"></span><span><span class="notif-title">${n.title}</span><span class="notif-body">${n.body}</span><span class="notif-time">${timeAgo(n.createdAt)}</span></span></a>`) : html`<div class="pad muted">You're all caught up.</div>`}</div>
    <a class="pop-foot" href="${isClient(u) ? '#/client/settings' : '#/notifications'}" data-act="shell.closepop">View all & preferences</a></div>`;
}

function profileMenu(u: User): Raw {
  return html`<div class="popover profile-pop" role="menu">
    <div class="pad"><div class="strong">${u.name}</div><div class="muted small">${u.email}</div><div class="muted small">${ROLE_LABELS[u.role]}</div></div>
    <div class="pop-sep"></div>
    ${isClient(u) ? html`<a class="menu-item" href="#/client/settings" data-act="shell.closepop">${icon('settings', 15)} Account settings</a>` : html`<a class="menu-item" href="#/notifications" data-act="shell.closepop">${icon('bell', 15)} Notification preferences</a>`}
    <button class="menu-item" data-act="shell.switch">${icon('users', 15)} Switch account</button>
    ${isDemoModeActive() ? html`<button class="menu-item" data-act="shell.demoRole">${icon('users', 15)} Switch simulation role</button><button class="menu-item" data-act="shell.exitDemo">${icon('logout', 15)} Exit simulation</button><button class="menu-item danger" data-act="shell.resetDemo">${icon('warning', 15)} Reset local simulation</button>` : ''}

    <div class="pop-sep"></div>
    <button class="menu-item danger" data-act="shell.logout">${icon('logout', 15)} Sign out</button>
  </div>`;
}

export function shell(content: Raw): Raw {
  const u = me()!;
  const path = currentRoute().path;
  return html`<div class="${cx('app', ui.sidebarCollapsed && 'sb-collapsed', isClient(u) && 'client-app')}">${sidebar(u, path)}<div class="main">${topbar(u)}<main class="content" id="content" tabindex="-1">${content}</main></div></div>`;
}

let resetHandler: () => void = () => {};
export function setResetHandler(fn: () => void) {
  resetHandler = fn;
}

actions({
  'shell.collapse': () => {
    ui.sidebarCollapsed = !ui.sidebarCollapsed;
    localStorage.setItem('sutram.sidebar', ui.sidebarCollapsed ? '1' : '0');
    rerender();
  },
  'shell.mobile': () => {
    ui.mobileNav = !ui.mobileNav;
    rerender();
  },
  'shell.pop': (el) => {
    const p = el.dataset.pop as typeof ui.popover;
    ui.popover = ui.popover === p ? '' : p;
    rerender();
  },
  'shell.closepop': () => {
    ui.popover = '';
    ui.searchQ = '';
    ui.mobileNav = false;
    rerender();
  },
  'shell.search': (el) => {
    ui.searchQ = (el as HTMLInputElement).value;
    ui.popover = 'search';
    rerender();
  },
  'notif.open': (el, ev) => {
    ev.preventDefault();
    const u = me();
    if (u) markNotificationsRead(u.id, [el.dataset.id!]);
    ui.popover = '';
    navigate(el.dataset.href!);
  },
  'notif.readall': () => {
    const u = me();
    if (u) markNotificationsRead(u.id, 'all');
  },
  'shell.logout': () => {
    const user = me();
    endSession();
    ui.popover = '';
    navigate(user?.role === 'platform_owner' ? '#/product-owner/login' : '#/login');
    toast('Signed out.', 'info');
  },
  'shell.switch': () => {
    const user = me();
    endSession();
    ui.popover = '';
    navigate(user?.role === 'platform_owner' ? '#/product-owner/login' : '#/login');
  },
  'shell.demoRole': () => {
    if (!isLocalDemoHost() || !isDemoModeActive()) throw new Error('The simulation role switcher is available only in the local simulation workspace.');
    const all = db();
    const open = (id: string) => all.tasks.filter((t) => t.assigneeId === id && !['QA Approved', 'Completed', 'Cancelled'].includes(t.status)).length;
    // People with open work first, so a presenter can jump straight to someone who was just assigned tasks.
    const users = all.users.filter((user) => user.role !== 'platform_owner' && user.agencyId).map((user) => ({ user, n: open(user.id) })).sort((a, b) => b.n - a.n);
    openModal(() => modalShell('Local simulation role switcher', html`<p class="muted small">Fictional local accounts only. Switching roles is not production authentication.</p><div class="list">${users.map(({ user, n }) => html`<button class="list-row" type="button" data-act="shell.demoRole.select" data-id="${user.id}"><span class="list-main">${user.name}<span class="muted small">${ROLE_LABELS[user.role]} · ${user.email}${n ? ` · ${n} open task${n === 1 ? '' : 's'}` : ''}</span></span>${icon('chevronRight', 14)}</button>`)}</div>`, html`<button class="btn" data-act="modal.close">Close</button>`), 'md');
  },
  'shell.demoRole.select': (el) => {
    if (!isLocalDemoHost() || !isDemoModeActive()) throw new Error('The simulation role switcher is available only in the local simulation workspace.');
    const user = db().users.find((candidate) => candidate.id === el.dataset.id && candidate.active);
    if (!user) throw new Error('That local simulation account is unavailable.');
    startSession(user.id, true);
    closeModal();
    ui.popover = '';
    navigate(user.role === 'platform_owner' ? '#/platform/agencies' : user.role === 'client_admin' || user.role === 'client_viewer' ? '#/client' : '#/');
  },
  'shell.exitDemo': () => {
    if (!isLocalDemoHost() || !isDemoModeActive()) throw new Error('Simulation mode is not active on this host.');
    endSession();
    selectLocalDemoMode(false);
    location.hash = '#/login';
    location.reload();
  },
  'shell.resetDemo': () => {
    if (!isLocalDemoHost() || !isDemoModeActive()) throw new Error('Simulation reset is available only in the local simulation workspace.');
    confirmDialog({
      title: 'Reset local simulation?',
      body: 'This removes only the separate local simulation store, including its private directory snapshot and all simulated changes. Your regular workspace and production data are not touched.',
      confirmLabel: 'Reset local simulation',
      tone: 'danger',
      onConfirm: () => {
        resetLocalDemoStorage();
        location.hash = '#/login';
        location.reload();
      },
    });
  },
  'shell.reset': () => {
    ui.popover = '';
    confirmDialog({
      title: 'Reset local simulation data?',
      body: 'This permanently replaces the local simulation store with fresh fictional sample data. Projects, tasks and changes you made there will be lost.',
      confirmLabel: 'Reset local simulation data',
      tone: 'danger',
      onConfirm: () => {
        resetHandler();
      },
    });
  },
});
