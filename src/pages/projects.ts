// Projects: listing (table / cards / grouped) and the per-project workspace.
import { html, raw, cx } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { aiOnboardEntry } from './aiOnboard.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, badge, progress, dataTable, applyTable, tableState, tabs, empty, segmented, kpi, stat, field, select, textarea, checkbox, formError, alertBox, person } from '../ui/components.ts';
import { actions, viewState, setView, rerender, navigate, openModal, closeModal, modalShell, confirmDialog, formValues, attempt, toast, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { who, projectLogo, projectChip, linkTo, notFound, forbidden, monthOptions } from './common.ts';
import { projectsFor, projectName } from '../data/queries.ts';
import { projectHealth, reconcile, companyName, deliverableStats, depIsOverdue, userName } from '../core/calc.ts';
import { today, fmtDate, fmtMonth, fmtMoney, fmtDateTime, timeAgo, uid, sum } from '../core/util.ts';
import { can, canManageProject, ROLE_LABELS } from '../core/permissions.ts';
import * as S from '../data/services.ts';
import type { Project, DB, DocumentRec } from '../core/types.ts';
import { operatingMonth } from './dashboard.ts';
import { sowSection } from './sow.ts';
import { deploymentSection } from './deployment.ts';
import { tasksSection } from './tasks.ts';
import { dependenciesSection } from './dependencies.ts';
import { qaHistorySection } from './qa.ts';
import { backlogSection } from './backlog.ts';
import { reportsSection } from './reports.ts';
import { billingSection } from './finance.ts';
import { putFile, openStoredFile, fmtSize } from '../app/files.ts';

import { projectLimit } from '../core/trial.ts';

const vs = () => viewState('projects', { view: 'table' as 'table' | 'cards', group: false, scope: 'active' as 'active' | 'onboarding' | 'inactive' | 'all' });

function rowData(db: DB, p: Project) {
  const t = today();
  const m = operatingMonth(db, p.id);
  const tot = reconcile(db, p.id, m).totals;
  const h = projectHealth(db, p, t);
  const deps = db.dependencies.filter((d) => d.projectId === p.id && d.status !== 'Resolved');
  return { p, m, tot, h, deps, company: companyName(db, p), overdueDeps: deps.filter((d) => depIsOverdue(d, t)).length };
}

export function projectsPage(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const s = vs();
  s.scope = (ctx.route.query.scope as typeof s.scope) || 'active';
  const all = projectsFor(db, me);
  const agency = db.agencies.find((a) => a.id === me.agencyId);
  const limit = agency ? projectLimit(agency.plan) : Infinity;
  const scoped = all.filter((p) =>
    s.scope === 'all' ? true : s.scope === 'active' ? p.status === 'Active' || p.status === 'On Hold' : s.scope === 'onboarding' ? p.status === 'Draft' || p.status === 'Pending Approval' : p.status === 'Inactive' || p.status === 'Archived',
  );
  const rows = scoped.map((p) => rowData(db, p));
  const count = (f: (p: Project) => boolean) => all.filter(f).length;
  const industries = Array.from(new Set(all.map((p) => p.industry))).sort();
  const ams = db.users.filter((u) => u.role === 'account_manager');
  const opts = {
    id: 'projects', rows, rowKey: (r: (typeof rows)[0]) => r.p.id, rowHref: (r: (typeof rows)[0]) => r.p.status === 'Draft' ? `#/projects/${r.p.id}/onboarding` : `#/projects/${r.p.id}`,
    search: (r: (typeof rows)[0]) => `${r.p.productName} ${r.company} ${r.p.industry} ${r.p.website}`, searchPlaceholder: 'Search projects, companies, websites…',
    filters: [
      { key: 'industry', label: 'Industry', options: industries, get: (r: (typeof rows)[0]) => r.p.industry },
      { key: 'am', label: 'Account Manager', options: ams.map((u) => [u.id, u.name] as [string, string]), get: (r: (typeof rows)[0]) => r.p.team.accountManagerId || '' },
      { key: 'health', label: 'Health', options: ['On Track', 'At Risk', 'Critical', 'Not Active'], get: (r: (typeof rows)[0]) => r.h.health },
    ],
    defaultSort: 'name', exportName: 'projects',
    toolbarExtra: html`${segmented('View', 'projects.view', [['table', 'Table', 'table'], ['cards', 'Cards', 'grid']], s.view)}<label class="check small"><input type="checkbox" data-change="projects.group" ${s.group ? 'checked' : ''}><span>Group by industry</span></label>`,
    cols: [
      { key: 'name', label: 'Project', render: (r: (typeof rows)[0]) => html`<span class="proj-cell">${projectLogo(r.p, 30)}<span><span class="strong">${r.p.productName}</span><span class="muted small block">${r.company}</span></span></span>`, sort: (r: (typeof rows)[0]) => r.p.productName.toLowerCase(), csv: (r: (typeof rows)[0]) => r.p.productName },
      { key: 'company', label: 'Company', render: (r: (typeof rows)[0]) => r.company, sort: (r: (typeof rows)[0]) => r.company, hideSm: true },
      { key: 'industry', label: 'Industry', render: (r: (typeof rows)[0]) => r.p.industry, sort: (r: (typeof rows)[0]) => r.p.industry, hideSm: true },
      { key: 'website', label: 'Website', render: (r: (typeof rows)[0]) => html`<a class="link small" href="${r.p.website}" target="_blank" rel="noopener noreferrer" data-act="noop">${r.p.website.replace(/^https?:\/\/(www\.)?/, '')}</a>`, sort: (r: (typeof rows)[0]) => r.p.website, hideSm: true },
      { key: 'am', label: 'Account Manager', render: (r: (typeof rows)[0]) => who(db, r.p.team.accountManagerId), sort: (r: (typeof rows)[0]) => userName(db, r.p.team.accountManagerId) },
      { key: 'tl', label: 'Team Leader', render: (r: (typeof rows)[0]) => who(db, r.p.team.seoTlId), sort: (r: (typeof rows)[0]) => userName(db, r.p.team.seoTlId), hideSm: true },
      { key: 'progress', label: 'Monthly progress', render: (r: (typeof rows)[0]) => r.p.status === 'Active' ? html`${progress(r.tot.completionPct)}<span class="muted small">${fmtMonth(r.m)}</span>` : html`<span class="muted">—</span>`, sort: (r: (typeof rows)[0]) => r.tot.completionPct },
      { key: 'pending', label: 'Pending', align: 'right' as const, render: (r: (typeof rows)[0]) => r.tot.remaining, sort: (r: (typeof rows)[0]) => r.tot.remaining },
      { key: 'deps', label: 'Dependencies', align: 'center' as const, render: (r: (typeof rows)[0]) => r.deps.length ? html`<span class="${cx('pill', r.overdueDeps && 'pill-red')}">${r.deps.length}${r.overdueDeps ? ` (${r.overdueDeps} late)` : ''}</span>` : html`<span class="muted">0</span>`, sort: (r: (typeof rows)[0]) => r.deps.length },
      { key: 'health', label: 'Health', render: (r: (typeof rows)[0]) => badge(r.h.health, undefined, r.h.reasons.join('; ')), sort: (r: (typeof rows)[0]) => r.h.health },
      { key: 'status', label: 'Status', render: (r: (typeof rows)[0]) => badge(r.p.status), sort: (r: (typeof rows)[0]) => r.p.status },
      { key: 'actions', label: '', render: (r: (typeof rows)[0]) => projectActions(r.p) },
    ],
  };
  let body: Raw;
  if (s.view === 'cards' || s.group) {
    const filtered = applyTable(opts);
    const groups = s.group ? Array.from(new Set(filtered.map((r) => r.p.industry))).sort() : [''];
    const tbl = dataTable(opts);
    const toolbar = tbl.s.split('<div class="table-scroll">')[0] + '</div>';
    body = html`${raw(toolbar)}${groups.map((g) => {
      const inGroup = filtered.filter((r) => !g || r.p.industry === g);
      return html`${g ? html`<h3 class="group-title">${g} <span class="muted">(${inGroup.length})</span></h3>` : ''}
        ${s.view === 'cards' ? html`<div class="proj-grid">${inGroup.map((r) => projectCard(r))}</div>` : dataTable({ ...opts, id: 'projects-' + g, rows: inGroup, search: undefined, filters: undefined, toolbarExtra: undefined, exportName: undefined })}`;
    })}${filtered.length ? '' : empty('No projects match', 'Adjust the search or filters.')}`;
    void tableState;
  } else body = dataTable(opts);

  return html`<div class="page">
    ${pageHeader('Projects', me.role === 'super_admin' && Number.isFinite(limit) ? `${all.filter((p) => p.status === 'Active').length} of ${limit} active projects` : `${all.length} projects you can access`, can(me, 'create', 'projects') ? html`${aiOnboardEntry()} <a class="btn" href="#/projects/new">${icon('plus', 16)} Manual onboarding</a>` : '')}
    ${tabs([
      { id: 'active', label: 'Active', href: '#/projects', count: count((p) => p.status === 'Active' || p.status === 'On Hold') },
      { id: 'onboarding', label: 'Onboarding', href: '#/projects', count: count((p) => p.status === 'Draft' || p.status === 'Pending Approval') },
      { id: 'inactive', label: 'Inactive & archived', href: '#/projects', count: count((p) => p.status === 'Inactive' || p.status === 'Archived') },
      { id: 'all', label: 'All', href: '#/projects', count: all.length },
    ].map((t) => ({ ...t, href: `#/projects?scope=${t.id}` })), s.scope)}
    ${card('', body, { pad: false })}
  </div>`;
}

function projectCard(r: ReturnType<typeof rowData>): Raw {
  return html`<a class="proj-card" href="${r.p.status === 'Draft' ? `#/projects/${r.p.id}/onboarding` : `#/projects/${r.p.id}`}">
    <div class="proj-card-head">${projectLogo(r.p, 40)}<div><div class="strong">${r.p.productName}</div><div class="muted small">${r.company} · ${r.p.industry}</div></div></div>
    <div class="proj-card-badges">${badge(r.p.status)} ${badge(r.h.health)}</div>
    ${r.p.status === 'Active' ? html`<div class="small muted">${fmtMonth(r.m)} progress</div>${progress(r.tot.completionPct, { size: 'md' })}` : html`<div class="small muted">Onboarding step ${Math.min(9, r.p.onboardingStep)} of 9</div>${progress((Math.min(9, r.p.onboardingStep) / 9) * 100, { tone: 'blue', size: 'md' })}`}
    <div class="proj-card-stats"><span><strong>${r.tot.remaining}</strong> pending</span><span><strong>${r.deps.length}</strong> dependencies</span><span><strong>${r.p.services.length}</strong> services</span></div>
  </a>`;
}

function projectActions(p: Project): Raw {
  const u = currentUser()!;
  const items: Raw[] = [html`<a class="icon-btn" href="#/projects/${p.id}" title="Open workspace" aria-label="Open ${p.productName}">${icon('arrowRight', 15)}</a>`];
  if (canManageProject(u, p) || u.role === 'super_admin') items.push(html`<a class="icon-btn" href="#/projects/${p.id}/onboarding" title="Edit project details" aria-label="Edit ${p.productName}">${icon('edit', 15)}</a>`);
  if (can(u, 'archive', 'projects') && p.status !== 'Archived') items.push(html`<button class="icon-btn" data-act="project.archive" data-id="${p.id}" title="Archive project" aria-label="Archive ${p.productName}">${icon('archive', 15)}</button>`);
  return html`<span class="row-actions">${items}</span>`;
}

// ---------------- Workspace ----------------
const TABS: [string, string][] = [
  ['overview', 'Overview'], ['info', 'Project Information'], ['sow', 'Scope of Work'], ['deployment', 'Monthly Deployment'], ['tasks', 'Tasks'], ['dependencies', 'Dependencies'],
  ['qa', 'QA'], ['backlog', 'Backlogs'], ['reports', 'Reports'], ['competitors', 'Competitors'], ['documents', 'Documents'], ['billing', 'Billing'], ['activity', 'Activity History'],
];

export function projectWorkspace(ctx: Ctx, id: string, tab: string): Raw {
  const { db, me } = ctx;
  const p = db.projects.find((x) => x.id === id);
  if (!p || !projectsFor(db, me).some((x) => x.id === id)) return notFound('Project');
  const showBilling = can(me, 'view', 'commercial') || can(me, 'view', 'finance');
  const tabList = TABS.filter(([k]) => k !== 'billing' || showBilling);
  const active = tabList.some(([k]) => k === tab) ? tab : 'overview';
  const h = projectHealth(db, p, today());
  const manage = canManageProject(me, p);
  const headerActions = html`
    ${p.status === 'Draft' && manage ? html`<a class="btn btn-primary" href="#/projects/${p.id}/onboarding">Continue onboarding</a>` : ''}
    ${p.status === 'Pending Approval' && can(me, 'approve', 'projects') ? html`<button class="btn" data-act="project.return" data-id="${p.id}">Return to draft</button><button class="btn btn-primary" data-act="project.approve" data-id="${p.id}">${icon('check', 15)} Approve & activate</button>` : ''}
    ${p.status === 'Active' && manage ? html`<a class="btn btn-primary" href="#/deployment?project=${p.id}">${icon('rocket', 15)} Monthly deployment</a>` : ''}
    ${manage || me.role === 'super_admin' ? html`<div class="pop-anchor" data-popover><button class="btn" data-act="project.menu" aria-label="More actions">${icon('more', 16)}</button>${viewState('projMenu', '') === p.id ? html`<div class="popover menu-pop">
      <a class="menu-item" href="#/projects/${p.id}/onboarding">${icon('edit', 15)} Edit onboarding details</a>
      ${p.status === 'Active' ? html`<button class="menu-item" data-act="project.status" data-id="${p.id}" data-status="On Hold">${icon('clock', 15)} Put on hold</button><button class="menu-item" data-act="project.status" data-id="${p.id}" data-status="Inactive">${icon('ban', 15)} Mark inactive</button>` : ''}
      ${p.status === 'On Hold' || (p.status === 'Inactive' && p.approvedAt) ? html`<button class="menu-item" data-act="project.status" data-id="${p.id}" data-status="Active">${icon('play', 15)} Reactivate</button>` : ''}
      ${can(me, 'archive', 'projects') && p.status !== 'Archived' ? html`<button class="menu-item danger" data-act="project.archive" data-id="${p.id}">${icon('archive', 15)} Archive</button>` : ''}
    </div>` : ''}</div>` : ''}`;
  let body: Raw;
  switch (active) {
    case 'info': body = infoTab(ctx, p); break;
    case 'sow': body = sowSection(ctx, p); break;
    case 'deployment': body = deploymentSection(ctx, p, ctx.route.query.month || operatingMonth(db, p.id)); break;
    case 'tasks': body = tasksSection(ctx, { projectId: p.id, id: 'ptasks-' + p.id }); break;
    case 'dependencies': body = dependenciesSection(ctx, { projectId: p.id }); break;
    case 'qa': body = qaHistorySection(ctx, p.id); break;
    case 'backlog': body = backlogSection(ctx, { projectId: p.id }); break;
    case 'reports': body = reportsSection(ctx, { projectId: p.id }); break;
    case 'competitors': body = competitorsTab(ctx, p); break;
    case 'documents': body = documentsTab(ctx, p); break;
    case 'billing': body = billingSection(ctx, p); break;
    case 'activity': body = activityTab(ctx, p); break;
    default: body = overviewTab(ctx, p);
  }
  return html`<div class="page">
    <div class="page-head"><nav class="crumbs"><a href="#/projects">Projects</a><span class="crumb-sep">${icon('chevronRight', 12)}</span><span>${p.productName}</span></nav>
      <div class="page-head-row"><div class="proj-title">${projectLogo(p, 46)}<div><h1 class="page-title">${p.productName}</h1><p class="page-sub">${companyName(db, p)} · ${p.industry} · <a class="link" href="${p.website}" target="_blank" rel="noopener noreferrer">${p.website.replace(/^https?:\/\//, '')}</a></p><div class="badges">${badge(p.status)} ${p.status === 'Active' ? badge(h.health, undefined, h.reasons.join('; ')) : ''} ${p.demo ? html`<span class="demo-chip">SIMULATED</span>` : ''}</div></div></div>
      <div class="page-actions">${headerActions}</div></div></div>
    <div class="tabs-scroll">${tabs(tabList.map(([k, l]) => ({ id: k, label: l, href: `#/projects/${p.id}/${k}` })), active)}</div>
    ${p.status === 'Pending Approval' ? alertBox('info', 'Onboarding is complete and waiting for Super Admin approval. The project stays inactive until approved.') : ''}
    ${p.status === 'Draft' ? alertBox('warning', html`This project is a draft (step ${Math.min(9, p.onboardingStep)} of 9). It cannot be deployed until onboarding is completed and approved. ${manage ? linkTo(`#/projects/${p.id}/onboarding`, 'Continue onboarding') : ''}`) : ''}
    ${body}
  </div>`;
}

function overviewTab(ctx: Ctx, p: Project): Raw {
  const { db, me } = ctx;
  const m = operatingMonth(db, p.id);
  const rec = reconcile(db, p.id, m);
  const dep = db.deployments.find((d) => d.projectId === p.id && d.month === m);
  const ds = dep ? db.deliverables.filter((d) => d.deploymentId === dep.id) : [];
  const h = projectHealth(db, p, today());
  const openDeps = db.dependencies.filter((d) => d.projectId === p.id && d.status !== 'Resolved');
  const approvals = db.approvals.filter((a) => a.projectId === p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return html`
    <div class="kpi-grid kpi-6">
      ${kpi('Operating month', fmtMonth(m), { icon: 'calendar', sub: dep ? dep.status : 'Not deployed' })}
      ${kpi('Total workload', rec.totals.totalWorkload, { icon: 'layers', sub: `${rec.totals.planned} planned + ${rec.totals.previousBacklog} backlog` })}
      ${kpi('QA-approved', rec.totals.qaApproved, { icon: 'check', tone: 'green', sub: `${rec.totals.completionPct}% complete` })}
      ${kpi('Pending QA', rec.totals.pendingQA, { icon: 'shield', tone: 'violet' })}
      ${kpi('Remaining', rec.totals.remaining, { icon: 'clock', tone: 'amber' })}
      ${kpi('Open dependencies', openDeps.length, { icon: 'link', tone: openDeps.some((d) => depIsOverdue(d, today())) ? 'red' : 'navy', href: `#/projects/${p.id}/dependencies` })}
    </div>
    ${h.reasons.length && p.status === 'Active' ? alertBox(h.health === 'Critical' ? 'error' : 'warning', h.reasons.join(' · '), `${h.health}:`) : ''}
    <div class="grid-2-1">
      ${card(`Deliverables – ${fmtMonth(m)}`, ds.length ? html`<div class="table-scroll"><table class="table table-compact"><thead><tr><th>Deliverable</th><th>Team</th><th class="ta-right">Planned</th><th class="ta-right">Allocated</th><th class="ta-right">Approved</th><th>Progress</th></tr></thead><tbody>
        ${ds.map((d) => {
          const s = deliverableStats(db, d);
          return html`<tr><td>${d.name} ${d.kind === 'AdHoc' ? badge('Ad hoc', 'violet') : ''}</td><td>${d.team}</td><td class="ta-right">${d.plannedQty}</td><td class="ta-right">${s.allocated}</td><td class="ta-right">${s.approved}</td><td>${progress(s.pct)}</td></tr>`;
        })}</tbody></table></div>` : empty(p.status === 'Active' ? 'Not deployed yet' : 'Project not active', p.status === 'Active' ? 'Create this month’s deployment from the approved SOW.' : '', p.status === 'Active' && canManageProject(me, p) ? html`<a class="btn btn-primary" href="#/deployment?project=${p.id}&month=${m}">Open deployment</a>` : ''), { pad: false, actions: linkTo(`#/projects/${p.id}/deployment`, 'Deployment') })}
      <div class="stack">
        ${card('Team', html`<div class="team-list">${[['Account Manager', p.team.accountManagerId], ['Project Manager', p.team.projectManagerId], ['SEO Team Leader', p.team.seoTlId], ['Content Team Leader', p.team.contentTlId], ['Technical Team Leader', p.team.techTlId], ['Outreach Team Leader', p.team.outreachTlId]].filter(([, id]) => id).map(([r, id]) => html`<div class="team-row">${who(db, id as string, r as string)}</div>`)}
          ${p.team.memberIds.length ? html`<div class="muted small" style="margin-top:6px">Members: ${p.team.memberIds.map((id) => userName(db, id)).join(', ')}</div>` : ''}</div>`)}
        ${card('Client approvals', html`${approvals.length ? html`<div class="list">${approvals.slice(0, 5).map((a) => html`<div class="list-row"><span class="list-main">${a.title}${a.clientComment ? html`<span class="muted small"> — “${a.clientComment}”</span>` : ''}</span>${badge(a.status)}</div>`)}</div>` : html`<p class="muted pad">No approval requests yet.</p>`}`, { pad: false, actions: can(me, 'create', 'approvals') && p.status === 'Active' ? html`<button class="btn btn-sm" data-act="approval.request" data-project="${p.id}">${icon('send', 14)} Request</button>` : '' })}
      </div>
    </div>
    ${card('Services', html`<div class="chips">${p.services.map((s) => html`<span class="chip">${s}</span>`)}</div>`)}`;
}

function infoTab(ctx: Ctx, p: Project): Raw {
  const { db, me } = ctx;
  const row = (l: string, v: Raw | string) => html`<div class="dl-row"><dt>${l}</dt><dd>${v || html`<span class="muted">—</span>`}</dd></div>`;
  const comm = can(me, 'view', 'commercial') || can(me, 'view', 'finance');
  return html`<div class="grid-2">
    ${card('Basic information', html`<dl class="dl">${row('Product / brand', p.productName)}${row('Company', companyName(db, p))}${row('Founder', p.founderName)}${row('Website', html`<a class="link" href="${p.website}" target="_blank" rel="noopener noreferrer">${p.website}</a>`)}${row('Industry', p.industry)}${row('Business model', p.businessModel)}${row('Start date', fmtDate(p.startDate))}${row('Location', [p.city, p.state, p.country].filter(Boolean).join(', '))}${row('Target audience', p.targetAudience)}${row('Target location', p.targetLocation)}${row('Objectives', p.objectives)}${row('Description', p.description)}</dl>`, { actions: canManageProject(me, p) || me.role === 'super_admin' ? html`<a class="btn btn-sm" href="#/projects/${p.id}/onboarding?step=1">${icon('edit', 14)} Edit</a>` : '' })}
    <div class="stack">
      ${card('Client points of contact', p.contacts.length ? html`<div class="list">${p.contacts.map((c) => html`<div class="list-row"><span class="list-main"><strong>${c.name}</strong> ${c.primary ? badge('Primary', 'blue') : ''}<span class="muted small block">${c.designation} · ${c.email}${c.phone ? ' · ' + c.phone : ''}</span></span></div>`)}</div>` : html`<p class="pad muted">No contacts.</p>`, { pad: false, actions: canManageProject(me, p) ? html`<a class="btn btn-sm" href="#/projects/${p.id}/onboarding?step=2">${icon('edit', 14)} Edit</a>` : '' })}
      ${comm ? card('Commercial details', html`<dl class="dl">${row('Monthly retainer', fmtMoney(p.commercial.retainer))}${row('Billing model', p.commercial.billingModel)}${row('Billing frequency', p.commercial.billingFrequency)}${row('Agreement', `${fmtDate(p.commercial.agreementStart)} → ${fmtDate(p.commercial.agreementEnd)}`)}${row('Additional budget', fmtMoney(p.commercial.additionalBudget))}${row('Tax rate', `${p.commercial.taxRate}%`)}${row('Notes', p.commercial.notes)}</dl>`, { sub: 'Restricted: visible to management, account managers and finance only' }) : card('Commercial details', html`<p class="muted">${icon('lock', 14)} Commercial information is restricted for your role.</p>`)}
      ${card('Onboarding & approval', html`<dl class="dl">${row('Status', badge(p.status))}${row('Created', `${fmtDateTime(p.createdAt)} by ${userName(db, p.createdBy)}`)}${row('Submitted by', userName(db, p.submittedBy))}${row('Approved', p.approvedAt ? `${fmtDateTime(p.approvedAt)} by ${userName(db, p.approvedBy)}` : '—')}</dl>`)}
    </div>
  </div>`;
}

function competitorsTab(ctx: Ctx, p: Project): Raw {
  const edit = canManageProject(ctx.me, p);
  return card('Competitors', p.competitors.length ? html`<div class="table-scroll"><table class="table"><thead><tr><th>Competitor</th><th>Website</th><th>Category</th><th>Notes</th>${edit ? html`<th></th>` : ''}</tr></thead><tbody>${p.competitors.map((c) => html`<tr><td class="strong">${c.name}</td><td>${c.url ? html`<a class="link" href="${c.url}" target="_blank" rel="noopener noreferrer">${c.url}</a>` : '—'}</td><td>${badge(c.category, 'gray')}</td><td class="muted">${c.notes}</td>${edit ? html`<td><button class="icon-btn" data-act="competitor.remove" data-project="${p.id}" data-id="${c.id}" aria-label="Remove ${c.name}">${icon('trash', 15)}</button></td>` : ''}</tr>`)}</tbody></table></div>` : empty('No competitors recorded'), {
    pad: false, actions: edit ? html`<button class="btn btn-sm btn-primary" data-act="competitor.add" data-project="${p.id}">${icon('plus', 14)} Add competitor</button>` : '',
  });
}

function documentsTab(ctx: Ctx, p: Project): Raw {
  const { db, me } = ctx;
  const comm = can(me, 'view', 'commercial');
  const docs = db.documents.filter((d) => d.projectId === p.id && (comm || !['Client Agreement', 'Commercial Proposal'].includes(d.category)));
  const canEdit = can(me, 'edit', 'documents');
  return card('Documents', dataTable({
    id: 'docs-' + p.id, rows: docs, rowKey: (d) => d.id, search: (d) => `${d.name} ${d.category} ${d.fileName}`, exportName: 'documents',
    filters: [{ key: 'cat', label: 'Category', options: ['Client Agreement', 'Approved SOW', 'Commercial Proposal', 'Report', 'Supporting', 'Deliverable'], get: (d) => d.category }],
    cols: [
      { key: 'name', label: 'Document', render: (d) => html`<button class="link-btn" data-act="doc.open" data-id="${d.id}">${icon(d.url ? 'external' : 'paperclip', 14)} ${d.name}</button><span class="muted small block">${d.fileName ? `${d.fileName} · ${fmtSize(d.fileSize)}` : d.url}</span>`, sort: (d) => d.name },
      { key: 'cat', label: 'Category', render: (d) => badge(d.category, 'gray'), sort: (d) => d.category },
      { key: 'by', label: 'Uploaded', render: (d) => html`${userName(db, d.createdBy)}<span class="muted small block">${fmtDate(d.createdAt)}</span>`, sort: (d) => d.createdAt },
      { key: 'appr', label: 'Approved', render: (d) => (d.approved ? badge('Approved') : badge('Pending')), sort: (d) => String(d.approved) },
      { key: 'vis', label: 'Client visibility', render: (d) => canEdit ? html`<label class="switch"><input type="checkbox" data-change="doc.visible" data-id="${d.id}" ${d.clientVisible ? 'checked' : ''} aria-label="Visible to client"><span>${d.clientVisible ? 'Visible' : 'Internal'}</span></label>` : d.clientVisible ? 'Visible' : 'Internal', sort: (d) => String(d.clientVisible) },
      { key: 'a', label: '', render: (d) => canEdit && !d.approved ? html`<button class="btn btn-sm" data-act="doc.approve" data-id="${d.id}">Approve</button>` : '' },
    ],
  }), { pad: false, actions: can(me, 'create', 'documents') ? html`<button class="btn btn-sm btn-primary" data-act="doc.upload" data-project="${p.id}">${icon('upload', 14)} Upload / link</button>` : '' });
}

function activityTab(ctx: Ctx, p: Project): Raw {
  const { db } = ctx;
  const logs = db.activity.filter((a) => a.projectId === p.id);
  return card('Activity history', dataTable({
    id: 'act-' + p.id, rows: logs, rowKey: (a) => a.id, search: (a) => `${a.action} ${a.details} ${userName(db, a.userId)}`, exportName: 'project-activity', pageSize: 30,
    cols: [
      { key: 'at', label: 'When', render: (a) => html`${fmtDateTime(a.at)}<span class="muted small block">${timeAgo(a.at)}</span>`, sort: (a) => a.at },
      { key: 'who', label: 'User', render: (a) => who(db, a.userId), sort: (a) => userName(db, a.userId) },
      { key: 'action', label: 'Action', render: (a) => a.action, sort: (a) => a.action },
      { key: 'details', label: 'Details', render: (a) => html`<span class="muted">${a.details}</span>`, sort: (a) => a.details },
    ],
  }), { pad: false, sub: 'Audit trail of critical actions (append-only)' });
}

// ---------------- Actions ----------------
actions({
  noop: () => {},
  'projects.view': (el) => {
    vs().view = el.dataset.value as 'table' | 'cards';
    rerender();
  },
  'projects.group': (el) => {
    vs().group = (el as HTMLInputElement).checked;
    rerender();
  },
  'project.menu': () => {
    const pid = location.hash.split('/')[2].split('?')[0];
    setMenu(viewState('projMenu', '') === pid ? '' : pid);
  },
  'project.approve': (el) => {
    const u = currentUser()!;
    confirmDialog({
      title: 'Approve and activate project?', body: 'The project and its onboarding SOW will become active. Monthly deployments can then be created.', confirmLabel: 'Approve & activate', tone: 'primary',
      onConfirm: () => {
        S.approveProject(u.id, el.dataset.id!, true, 'Approved from workspace');
        toast('Project activated.', 'success');
      },
    });
  },
  'project.return': (el) => {
    const u = currentUser()!;
    confirmDialog({ title: 'Return project to draft?', body: 'The Account Manager will be notified with your reason.', confirmLabel: 'Return to draft', reason: 'Reason', onConfirm: (reason) => { S.approveProject(u.id, el.dataset.id!, false, reason); toast('Project returned to draft.', 'info'); } });
  },
  'project.status': (el) => {
    const u = currentUser()!;
    const status = el.dataset.status as 'On Hold' | 'Inactive' | 'Active';
    setMenu('');
    confirmDialog({ title: `${status === 'Active' ? 'Reactivate' : 'Change status to ' + status}?`, body: 'This is recorded in the project audit trail.', confirmLabel: 'Confirm', reason: 'Reason for the change', onConfirm: (reason) => { S.setProjectStatus(u.id, el.dataset.id!, status, reason); toast(`Project ${status === 'Active' ? 'reactivated' : 'set to ' + status}.`, 'success'); } });
  },
  'project.archive': (el) => {
    const u = currentUser()!;
    setMenu('');
    confirmDialog({ title: 'Archive project?', body: 'Archived projects are hidden from active lists. All history (tasks, closures, invoices) is preserved.', confirmLabel: 'Archive', tone: 'danger', reason: 'Reason for archiving', onConfirm: (reason) => { S.setProjectStatus(u.id, el.dataset.id!, 'Archived', reason); toast('Project archived.', 'success'); } });
  },
  'competitor.add': (el) => {
    const pid = el.dataset.project!;
    openModal(() => modalShell('Add competitor', html`<form id="comp-form" data-submit="competitor.save" data-project="${pid}">
      ${field({ label: 'Competitor name', name: 'name', required: true })}${field({ label: 'Website URL', name: 'url', type: 'url', placeholder: 'https://' })}
      ${select({ label: 'Category', name: 'category', options: ['Direct', 'Indirect', 'SERP', 'Aspirational'], value: 'Direct' })}${textarea({ label: 'Notes', name: 'notes', rows: 2 })}${formError()}</form>`,
      html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="comp-form">Add</button>`), 'sm');
  },
  'competitor.save': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    const p = getDb().projects.find((x) => x.id === f.dataset.project)!;
    attempt(() => {
      S.saveOnboardingStep(currentUser()!.id, p.id, { step: 6, data: { competitors: [...p.competitors, { id: uid('cmp'), name: v.name, url: v.url, category: v.category as 'Direct', notes: v.notes }] } });
      closeModal();
    }, f, 'Competitor added.');
  },
  'competitor.remove': (el) => {
    const p = getDb().projects.find((x) => x.id === el.dataset.project)!;
    confirmDialog({ title: 'Remove competitor?', body: 'The competitor will be removed from this project.', confirmLabel: 'Remove', tone: 'danger', onConfirm: () => { S.saveOnboardingStep(currentUser()!.id, p.id, { step: 6, data: { competitors: p.competitors.filter((c) => c.id !== el.dataset.id) } }); } });
  },
  'doc.open': (el) => {
    const d = getDb().documents.find((x) => x.id === el.dataset.id)!;
    if (d.url) window.open(d.url, '_blank', 'noopener');
    else void openStoredFile(d.id, d.fileName, toast);
  },
  'doc.visible': (el) => {
    const on = (el as HTMLInputElement).checked;
    if (!attempt(() => S.setDocumentFlags(currentUser()!.id, el.dataset.id!, { clientVisible: on }), el, on ? 'Shared with client.' : 'Hidden from client.')) rerender();
  },
  'doc.approve': (el) => attempt(() => S.setDocumentFlags(currentUser()!.id, el.dataset.id!, { approved: true }), el, 'Document approved.'),
  'doc.upload': (el) => {
    const pid = el.dataset.project!;
    const comm = can(currentUser()!, 'view', 'commercial');
    openModal(() => modalShell('Upload document', html`<form id="doc-form" data-submit="doc.save" data-project="${pid}">
      ${field({ label: 'Document name', name: 'name', required: true })}
      ${select({ label: 'Category', name: 'category', options: (comm ? ['Client Agreement', 'Approved SOW', 'Commercial Proposal'] : []).concat(['Report', 'Supporting', 'Deliverable']), value: 'Supporting' })}
      <div class="field" data-field="file"><label>File</label><input type="file" name="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.gif"><div class="hint">PDF, Word, Excel, PowerPoint or images up to ${getDb().settings.maxUploadMB} MB</div></div>
      ${field({ label: '…or external link', name: 'url', type: 'url', placeholder: 'https://docs.google.com/…' })}
      ${checkbox('approved', 'Approved (final version)', false)} ${checkbox('clientVisible', 'Visible to client (requires approval)', false)}
      ${formError()}</form>`, html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="doc-form">${icon('upload', 14)} Save</button>`), 'md');
  },
  'doc.save': async (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    const file = (f.querySelector('[name=file]') as HTMLInputElement).files?.[0];
    const id = uid('doc');
    let ok = attempt(() => {
      S.addDocument(currentUser()!.id, { id, projectId: f.dataset.project!, name: v.name, category: v.category as DocumentRec['category'], url: file ? '' : v.url, fileName: file?.name || '', fileSize: file?.size || 0, mime: file?.type || '', clientVisible: !!v.clientVisible, approved: !!v.approved } as DocumentRec);
    }, f);
    if (ok && file) {
      try { await putFile(id, file); } catch { ok = false; toast('Saved metadata, but the browser could not store the file bytes.', 'error'); }
    }
    if (ok) { closeModal(); toast('Document saved.', 'success'); }
  },
  'approval.request': (el) => {
    const pid = el.dataset.project!;
    openModal(() => modalShell('Request client approval', html`<form id="apr-form" data-submit="approval.save" data-project="${pid}">
      ${field({ label: 'Title', name: 'title', required: true, placeholder: 'e.g. Blog draft: EV buying guide' })}
      ${select({ label: 'Type', name: 'type', options: ['Content', 'Recommendation', 'Technical', 'Report'], value: 'Content' })}
      ${field({ label: 'Link to review', name: 'link', type: 'url', placeholder: 'https://' })}${textarea({ label: 'Message to client', name: 'description' })}${formError()}</form>`,
      html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="apr-form">${icon('send', 14)} Send to client</button>`), 'md');
  },
  'approval.save': (el) => {
    const f = el as HTMLFormElement;
    const v = formValues(f);
    attempt(() => { S.requestClientApproval(currentUser()!.id, { projectId: f.dataset.project!, title: v.title, type: v.type as 'Content', link: v.link, description: v.description, taskId: null }); closeModal(); }, f, 'Approval request sent to the client portal.');
  },
});

function setMenu(id: string) {
  setView('projMenu', id);
}
void forbidden; void stat; void person; void navigate; void ROLE_LABELS; void projectChip; void projectName; void monthOptions; void sum;
