// Agency dashboard (role-aware) and Management dashboard. Every number is computed from stored data.
import { html } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { aiOnboardEntry } from './aiOnboard.ts';
import type { Raw } from '../ui/html.ts';
import { kpi, card, pageHeader, badge, progress, empty, dataTable, select, alertBox } from '../ui/components.ts';
import { barChart, lineChart, donut, hbars, C } from '../ui/charts.ts';
import { actions, setQuery, downloadFile, toast } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { taskStatus, who, projectChip, linkTo, monthOptions } from './common.ts';
import { projectsFor, tasksFor, dependenciesFor, invoicesFor, invoiceView, totalBacklog, projectName } from '../data/queries.ts';
import { reconcile, projectHealth, isTaskOverdue, isOpenTask, isCounted, depIsOverdue, depDelayDays, isClientSideDep, userWorkload, qaStats, companyName, completionPct } from '../core/calc.ts';
import type { DB, Project, ID, Month } from '../core/types.ts';
import { today, currentMonth, addMonths, fmtMonth, fmtMoney, fmtDate, timeAgo, addDays, sum, monthOf, toCSV, pct } from '../core/util.ts';
import { can, ROLE_GROUP, ROLE_LABELS } from '../core/permissions.ts';

/** The month a project is currently operating in: its oldest unclosed deployed month, else the current month. */
export function operatingMonth(db: DB, projectId: ID): Month {
  const open = db.deployments.filter((d) => d.projectId === projectId && d.status === 'Deployed').map((d) => d.month).sort();
  return open[0] || currentMonth();
}

function scopeTotals(db: DB, projects: Project[], month: string) {
  const t = { planned: 0, previousBacklog: 0, totalWorkload: 0, qaApproved: 0, pendingQA: 0, remaining: 0 };
  const perProject: { p: Project; month: Month; totals: ReturnType<typeof reconcile>['totals'] }[] = [];
  for (const p of projects.filter((x) => x.status === 'Active')) {
    const m = month === 'open' ? operatingMonth(db, p.id) : month;
    const r = reconcile(db, p.id, m).totals;
    perProject.push({ p, month: m, totals: r });
    t.planned += r.planned;
    t.previousBacklog += r.previousBacklog;
    t.totalWorkload += r.totalWorkload;
    t.qaApproved += r.qaApproved;
    t.pendingQA += r.pendingQA;
    t.remaining += r.remaining;
  }
  return { ...t, pct: completionPct(t.qaApproved, t.totalWorkload), perProject };
}

function trend(db: DB, projects: Project[], months: Month[]) {
  return months.map((m) => {
    let w = 0, a = 0, rem = 0;
    for (const p of projects.filter((x) => x.status === 'Active' || x.status === 'On Hold')) {
      if (!db.deployments.some((d) => d.projectId === p.id && d.month === m && d.status !== 'Draft')) continue;
      const r = reconcile(db, p.id, m).totals;
      w += r.totalWorkload;
      a += r.qaApproved;
      rem += r.remaining;
    }
    return { month: m, workload: w, approved: a, remaining: rem, pct: completionPct(a, w) };
  });
}

export function dashboardPage(ctx: Ctx): Raw {
  const { db, me, route } = ctx;
  if (ROLE_GROUP[me.role] === 'executive') return executiveDashboard(ctx);
  const month = route.query.month || 'open';
  const projects = projectsFor(db, me);
  if (me.role === 'super_admin' && !projects.length) {
    return html`<div class="page">${pageHeader('Overview', 'Your agency has no projects yet.')}
      ${card('Get started', html`<p>Add your team and create your first project. Use fictional data only in this local preview.</p>
        <a class="btn btn-primary" href="#/projects">Open Projects</a> <a class="btn" href="#/admin/employees">Manage Team</a>`)}
    </div>`;
  }
  const pids = new Set(projects.map((p) => p.id));
  const tasks = tasksFor(db, me);
  const t = today();
  const tot = scopeTotals(db, projects, month);
  const deps = dependenciesFor(db, me).filter((d) => d.status !== 'Resolved');
  const health = projects.filter((p) => p.status === 'Active').map((p) => ({ p, h: projectHealth(db, p, t) }));
  const attention = health.filter((x) => x.h.health !== 'On Track');
  const pendingQA = tasks.filter((x) => x.status === 'Submitted for QA');
  const overdue = tasks.filter((x) => isTaskOverdue(x, t));
  const dueToday = tasks.filter((x) => isOpenTask(x) && x.dueDate === t);
  const showMoney = can(me, 'view', 'finance') || can(me, 'view', 'commercial');
  const invs = can(me, 'view', 'finance') ? invoicesFor(db, me) : db.invoices.filter((i) => pids.has(i.projectId));
  const outstanding = sum(invs, (i) => invoiceView(db, i).outstanding);
  const months = [3, 2, 1, 0].map((k) => addMonths(currentMonth(), -k));
  const tr = trend(db, projects, months);
  const companies = new Set(projects.filter((p) => p.status !== 'Archived').map((p) => p.companyId));
  const statusCounts = ['Assigned', 'In Progress', 'Submitted for QA', 'Rework Required', 'Blocked', 'On Hold', 'QA Approved', 'Completed'].map((s) => ({ s, n: tasks.filter((x) => x.status === s && (isOpenTask(x) || monthOf(x.approvedAt) >= addMonths(currentMonth(), -1))).length }));
  const taskTeams = [...new Set(tasks.map((task) => task.team))].sort();
  const teamLoad = taskTeams.map((team) => ({ team, open: sum(tasks.filter((x) => x.team === team && isOpenTask(x)), (x) => x.quantity), done: sum(tasks.filter((x) => x.team === team && isCounted(x) && monthOf(x.approvedAt) === currentMonth()), (x) => x.quantity) }));
  const internalDeps = deps.filter((d) => !isClientSideDep(d) && d.responsibleParty === 'Agency').length;
  const clientDeps = deps.filter(isClientSideDep).length;
  const thirdDeps = deps.length - internalDeps - clientDeps;
  const pendingApprovals = [
    ...(can(me, 'approve', 'projects') ? db.projects.filter((p) => pids.has(p.id) && p.status === 'Pending Approval').map((p) => ({ what: 'Project activation', item: p.productName, href: `#/projects/${p.id}`, since: p.updatedAt })) : []),
    ...(can(me, 'approve', 'sow') ? db.sowVersions.filter((s) => pids.has(s.projectId) && s.status === 'Draft' && db.projects.find((p) => p.id === s.projectId)?.status === 'Active').map((s) => ({ what: `SOW v${s.version}`, item: projectName(db, s.projectId), href: `#/projects/${s.projectId}/sow`, since: s.updatedAt })) : []),
    ...(can(me, 'approve', 'qa') || ROLE_GROUP[me.role] !== 'finance' ? pendingQA.slice(0, 6).map((x) => ({ what: 'QA review', item: `${x.code} · ${x.title}`, href: can(me, 'approve', 'qa') ? `#/qa?task=${x.id}` : `#/tasks/${x.id}`, since: x.submittedAt || x.updatedAt })) : []),
    ...db.approvals.filter((a) => pids.has(a.projectId) && a.status === 'Pending').map((a) => ({ what: 'Client approval', item: `${a.title}`, href: `#/projects/${a.projectId}/overview`, since: a.createdAt })),
  ];
  const label = month === 'open' ? 'Open operating months' : fmtMonth(month);

  return html`<div class="page">
    ${pageHeader(`Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${me.name.split(' ')[0]}`, `${ROLE_LABELS[me.role]} · ${projects.length} project${projects.length === 1 ? '' : 's'} in your view · ${fmtDate(t)}`,
      html`<label class="inline-select">Period <select data-change="dash.month" aria-label="Dashboard period"><option value="open" ${month === 'open' ? 'selected' : ''}>Open operating months</option>${monthOptions(6, 0).map(([v, l]) => html`<option value="${v}" ${v === month ? 'selected' : ''}>${l}</option>`)}</select></label>`)}
    ${can(me, 'create', 'projects') ? html`<div class="aion-cta"><div><strong>${icon('sparkles', 16)} AI client onboarding</strong><span>Website URL + signed contract → research, SOW, monthly plan and assigned team, ready for your approval.</span></div>${aiOnboardEntry()}</div>` : ''}
    ${card('Current Clients', html`<div class="pdf-client-grid">${projects.filter(p => p.status === 'Active').map(p => html`<a href="#/projects/${p.id}"><strong>${p.productName}</strong><div class="muted small">${companyName(db,p)} · ${p.industry}</div></a>`)}</div>${projects.some(p => p.status === 'Active') ? '' : html`<p class="muted">No active clients in your view.</p>`}`, {actions: can(me,'create','projects') ? html`${aiOnboardEntry()} <a class="btn" href="#/projects/new">Manual onboarding</a>` : ''})}
    <div class="kpi-grid">
      ${kpi('Active Projects', projects.filter((p) => p.status === 'Active').length, { icon: 'folder', href: '#/projects', sub: `${projects.filter((p) => p.status === 'Draft' || p.status === 'Pending Approval').length} in onboarding` })}
      ${kpi('Total Clients', companies.size, { icon: 'building', href: '#/clients' })}
      ${kpi('Monthly Deliverables', tot.totalWorkload, { icon: 'layers', sub: `${tot.planned} planned + ${tot.previousBacklog} backlog · ${label}`, href: '#/deployment' })}
      ${kpi('Completed (QA-approved)', tot.qaApproved, { icon: 'check', tone: 'green', sub: `${tot.pct}% of workload` })}
      ${kpi('Pending Deliverables', tot.remaining, { icon: 'clock', tone: 'amber', sub: `${tot.pendingQA} awaiting QA` })}
      ${kpi('Tasks Due Today', dueToday.length, { icon: 'calendar', href: '#/tasks?due=today' })}
      ${kpi('Overdue Tasks', overdue.length, { icon: 'warning', tone: overdue.length ? 'red' : 'green', href: '#/tasks?due=overdue' })}
      ${kpi('Pending QA', pendingQA.length, { icon: 'shield', tone: 'violet', href: can(me, 'view', 'qa') ? '#/qa' : '#/tasks?status=Submitted for QA' })}
      ${kpi('Open Dependencies', deps.length, { icon: 'link', tone: deps.some((d) => depIsOverdue(d, t)) ? 'red' : 'navy', sub: `${deps.filter((d) => depIsOverdue(d, t)).length} overdue`, href: '#/dependencies' })}
      ${kpi('Total Backlog', totalBacklog(db, pids), { icon: 'archive', tone: 'amber', sub: 'units carried forward', href: '#/backlog' })}
      ${kpi('Projects Needing Attention', attention.length, { icon: 'flag', tone: attention.length ? 'red' : 'green' })}
      ${showMoney ? kpi('Outstanding Invoices', fmtMoney(outstanding), { icon: 'receipt', tone: 'amber', sub: `${invs.filter((i) => invoiceView(db, i).displayStatus === 'Overdue').length} overdue`, href: can(me, 'view', 'finance') ? '#/finance/outstanding' : undefined }) : kpi('Rework Required', tasks.filter((x) => x.status === 'Rework Required').length, { icon: 'refresh', tone: 'orange', href: '#/tasks?status=Rework Required' })}
    </div>

    <div class="grid-2">
      ${card('Monthly deliverable completion', barChart({ labels: tr.map((x) => fmtMonth(x.month)), series: [{ name: 'Total workload', color: C.navy, values: tr.map((x) => x.workload) }, { name: 'QA-approved', color: C.red, values: tr.map((x) => x.approved) }], ariaLabel: 'Workload versus QA-approved deliverables by month' }), { sub: 'Planned + carried-forward backlog vs QA-approved units' })}
      ${card('Project-wise progress', tot.perProject.length ? hbars(tot.perProject.sort((a, b) => a.totals.completionPct - b.totals.completionPct).map((x) => ({ label: html`<a href="#/projects/${x.p.id}" class="link">${x.p.productName}</a>`, sub: fmtMonth(x.month), value: x.totals.completionPct, max: 100, suffix: '%', color: x.totals.completionPct >= 75 ? C.green : x.totals.completionPct >= 40 ? C.blue : C.amber }))) : empty('No active projects'), { sub: `QA-approved ÷ total workload · ${label}` })}
    </div>
    <div class="grid-3">
      ${card('Task status distribution', donut({ segments: statusCounts.filter((x) => x.n).map((x, i) => ({ label: x.s, value: x.n, color: [C.sky, C.blue, C.violet, C.orange, C.red, C.amber, C.green, C.teal][i] })), center: String(sum(statusCounts, (x) => x.n)), sub: 'tasks', ariaLabel: 'Task status distribution' }), { sub: 'Open tasks + approvals since last month' })}
      ${card('Internal vs client dependencies', donut({ segments: [{ label: 'Internal (agency)', value: internalDeps, color: C.navy }, { label: 'Client-side', value: clientDeps, color: C.red }, { label: 'Third-party / other', value: thirdDeps, color: C.amber }], center: String(deps.length), sub: 'open', ariaLabel: 'Open dependencies by responsible party' }))}
      ${card('Team workload', barChart({ labels: teamLoad.map((x) => x.team === 'Account Management' ? 'Acct Mgmt' : x.team), series: [{ name: 'Open units', color: C.navy, values: teamLoad.map((x) => x.open) }, { name: `Approved in ${fmtMonth(currentMonth())}`, color: C.green, values: teamLoad.map((x) => x.done) }], height: 200, ariaLabel: 'Open and approved units by team' }))}
    </div>
    <div class="grid-2">
      ${card('Backlog trend', lineChart({ labels: tr.map((x) => fmtMonth(x.month)), series: [{ name: 'Remaining at month end / now', color: C.amber, values: tr.map((x) => x.remaining) }], ariaLabel: 'Backlog trend' }), { sub: 'Units not QA-approved within each month' })}
      ${card('Monthly completion trend', lineChart({ labels: tr.map((x) => fmtMonth(x.month)), series: [{ name: 'Completion %', color: C.red, values: tr.map((x) => x.pct) }], max: 100, suffix: '%', ariaLabel: 'Monthly completion percentage trend' }))}
    </div>

    <div class="grid-2">
      ${card('Projects requiring attention', attention.length ? html`<div class="list">${attention.sort((a, b) => (a.h.health === 'Critical' ? -1 : 1) - (b.h.health === 'Critical' ? -1 : 1)).map((x) => html`<a class="list-row" href="#/projects/${x.p.id}">${projectChip(x.p)}<span class="list-main muted small">${x.h.reasons.join(' · ')}</span>${badge(x.h.health)}</a>`)}</div>` : empty('All projects on track', 'No overdue work, dependencies or pending closures.', '', 'check'), { pad: false })}
      ${card('Pending approvals', pendingApprovals.length ? html`<div class="list">${pendingApprovals.slice(0, 8).map((a) => html`<a class="list-row" href="${a.href}"><span class="badge badge-violet">${a.what}</span><span class="list-main">${a.item}</span><span class="muted small">${timeAgo(a.since)}</span></a>`)}</div>` : empty('Nothing waiting for approval', '', '', 'check'), { pad: false, sub: 'Project activations, SOW changes, QA reviews and client sign-offs' })}
    </div>
    <div class="grid-2">
      ${card('Upcoming deadlines (7 days)', listTasks(ctx, tasks.filter((x) => isOpenTask(x) && x.dueDate >= t && x.dueDate <= addDays(t, 7)).sort((a, b) => a.dueDate.localeCompare(b.dueDate)), 'No deadlines in the next 7 days'), { pad: false, actions: linkTo('#/calendar', 'Calendar') })}
      ${card('Recently completed tasks', listTasks(ctx, tasks.filter(isCounted).sort((a, b) => (b.approvedAt || '').localeCompare(a.approvedAt || '')).slice(0, 7), 'No completed tasks yet', true), { pad: false })}
    </div>
    <div class="grid-2">
      ${card('Overdue dependencies', (() => {
        const od = deps.filter((d) => depIsOverdue(d, t)).sort((a, b) => depDelayDays(b, t) - depDelayDays(a, t));
        return od.length ? html`<div class="list">${od.slice(0, 7).map((d) => html`<a class="list-row" href="#/dependencies?id=${d.id}"><span class="mono small">${d.code}</span><span class="list-main">${d.description}<span class="muted small"> · ${projectName(db, d.projectId)} · ${d.responsibleParty}</span></span>${badge(`${depDelayDays(d, t)}d late`, 'red')}</a>`)}</div>` : empty('No overdue dependencies', '', '', 'check');
      })(), { pad: false })}
      ${card('Recent activity', html`<div class="list">${db.activity.filter((a) => a.projectId ? pids.has(a.projectId) : db.users.some((u) => u.id === a.userId && u.agencyId === me.agencyId)).slice(0, 8).map((a) => html`<div class="list-row"><span class="list-main"><strong>${db.users.find((u) => u.id === a.userId)?.name || 'System'}</strong> ${a.action.toLowerCase()}<span class="muted small"> ${a.details ? '· ' + a.details : ''}</span></span><span class="muted small nowrap">${timeAgo(a.at)}</span></div>`)}</div>`, { pad: false, actions: can(me, 'view', 'activity') ? linkTo('#/admin/activity', 'All activity') : '' })}
    </div>
  </div>`;
}

function listTasks(ctx: Ctx, tasks: ReturnType<typeof tasksFor>, emptyMsg: string, done = false): Raw {
  if (!tasks.length) return empty(emptyMsg, '', '', done ? 'check' : 'calendar');
  return html`<div class="list">${tasks.slice(0, 7).map((x) => html`<a class="list-row" href="#/tasks/${x.id}"><span class="mono small">${x.code}</span><span class="list-main">${x.title}<span class="muted small"> · ${projectName(ctx.db, x.projectId)} · ${ctx.db.users.find((u) => u.id === x.assigneeId)?.name || 'Unassigned'}</span></span>${done ? html`<span class="muted small nowrap">${timeAgo(x.approvedAt!)}</span>` : html`<span class="small nowrap">${fmtDate(x.dueDate)}</span>`}</a>`)}</div>`;
}

function executiveDashboard(ctx: Ctx): Raw {
  const { db, me } = ctx;
  const t = today();
  const mine = db.tasks.filter((x) => x.assigneeId === me.id);
  const open = mine.filter(isOpenTask);
  const w = userWorkload(db, me.id, t);
  const rework = mine.filter((x) => x.status === 'Rework Required');
  const lastReviews = db.qaReviews.filter((r) => mine.some((x) => x.id === r.taskId)).sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt)).slice(0, 6);
  const approvedThisMonth = mine.filter((x) => isCounted(x) && monthOf(x.approvedAt) === currentMonth());
  return html`<div class="page">
    ${pageHeader(`Hi ${me.name.split(' ')[0]} — here's your work`, `${ROLE_LABELS[me.role]} · ${fmtDate(t)}`, html`<a class="btn btn-primary" href="#/my-tasks">Open My Tasks</a>`)}
    ${rework.length ? alertBox('warning', html`${rework.length} task${rework.length > 1 ? 's' : ''} returned by QA need corrections. ${linkTo('#/my-tasks?status=Rework Required', 'Review feedback')}`) : ''}
    <div class="kpi-grid kpi-6">
      ${kpi('Active tasks', w.activeTasks, { icon: 'checkSquare', sub: `${w.activeQty} units`, href: '#/my-tasks' })}
      ${kpi('Due today', open.filter((x) => x.dueDate === t).length, { icon: 'calendar' })}
      ${kpi('Overdue', w.overdue, { icon: 'warning', tone: w.overdue ? 'red' : 'green' })}
      ${kpi('Rework required', w.rework, { icon: 'refresh', tone: 'orange' })}
      ${kpi('Awaiting QA', w.pendingQA, { icon: 'shield', tone: 'violet' })}
      ${kpi(`Approved in ${fmtMonth(currentMonth())}`, sum(approvedThisMonth, (x) => x.quantity), { icon: 'check', tone: 'green', sub: 'units' })}
    </div>
    <div class="grid-2">
      ${card('My open tasks by due date', listTasks(ctx, open.sort((a, b) => a.dueDate.localeCompare(b.dueDate)), 'No open tasks — nice work.'), { pad: false })}
      ${card('Latest QA feedback', lastReviews.length ? html`<div class="list">${lastReviews.map((r) => {
        const task = db.tasks.find((x) => x.id === r.taskId)!;
        return html`<a class="list-row" href="#/tasks/${task.id}">${badge(r.decision)}<span class="list-main">${task.code} · ${task.title}${r.comments ? html`<span class="muted small"> — ${r.comments}</span>` : ''}</span><span class="muted small nowrap">${timeAgo(r.reviewedAt)}</span></a>`;
      })}</div>` : empty('No QA reviews yet'), { pad: false })}
    </div>
    ${card('My status mix', donut({ segments: ['Assigned', 'In Progress', 'Blocked', 'Rework Required', 'Submitted for QA'].map((s, i) => ({ label: s, value: open.filter((x) => x.status === s).length, color: [C.sky, C.blue, C.red, C.orange, C.violet][i] })), center: String(open.length), sub: 'open', ariaLabel: 'My tasks by status' }))}
  </div>`;
}

// ---------------- Management dashboard ----------------
export function managementPage(ctx: Ctx): Raw {
  const { db, me, route } = ctx;
  const q = route.query;
  const month = q.month || currentMonth();
  const t = today();
  let projects = projectsFor(db, me).filter((p) => p.status === 'Active' || p.status === 'On Hold');
  if (q.company) projects = projects.filter((p) => p.companyId === q.company);
  if (q.project) projects = projects.filter((p) => p.id === q.project);
  if (q.industry) projects = projects.filter((p) => p.industry === q.industry);
  if (q.am) projects = projects.filter((p) => p.team.accountManagerId === q.am);
  if (q.tl) projects = projects.filter((p) => [p.team.seoTlId, p.team.contentTlId, p.team.techTlId, p.team.outreachTlId].includes(q.tl));
  if (q.service) projects = projects.filter((p) => p.services.includes(q.service));
  const pids = new Set(projects.map((p) => p.id));
  const rows = projects.map((p) => {
    const r = reconcile(db, p.id, month).totals;
    const h = projectHealth(db, p, t);
    const deps = db.dependencies.filter((d) => d.projectId === p.id && d.status !== 'Resolved');
    const invs = db.invoices.filter((i) => i.projectId === p.id && i.status !== 'Cancelled');
    return {
      p, r, h, company: companyName(db, p),
      clientDelay: sum(deps.filter(isClientSideDep), (d) => depDelayDays(d, t)), internalDelay: sum(deps.filter((d) => !isClientSideDep(d)), (d) => depDelayDays(d, t)),
      revenue: sum(invs.filter((i) => i.billingMonth === month), (i) => invoiceView(db, i).total),
      outstanding: sum(invs, (i) => invoiceView(db, i).outstanding),
    };
  });
  const totW = sum(rows, (x) => x.r.totalWorkload);
  const totA = sum(rows, (x) => x.r.qaApproved);
  const qa = qaStats({ ...db, qaReviews: db.qaReviews.filter((r) => pids.has(r.projectId) && monthOf(r.reviewedAt) === month) });
  const healthCount = (h: string) => rows.filter((x) => x.h.health === h).length;
  const people = db.users.filter((u) => u.active && ['seo_exec', 'content_exec', 'tech_exec', 'outreach_exec', 'seo_tl', 'content_tl', 'tech_tl', 'outreach_tl'].includes(u.role)).map((u) => ({ u, w: userWorkload(db, u.id, t) })).sort((a, b) => b.w.activeQty - a.w.activeQty);
  const sel = (name: string, label: string, options: [string, string][]) => html`<label class="inline-select">${label}<select data-change="mgmt.filter" data-key="${name}"><option value="">All</option>${options.map(([v, l]) => html`<option value="${v}" ${q[name] === v ? 'selected' : ''}>${l}</option>`)}</select></label>`;
  const all = projectsFor(db, me);
  return html`<div class="page">
    ${pageHeader('Management Dashboard', 'Agency-wide health, delivery, delays, workload and revenue', html`<button class="btn" data-act="mgmt.export">Export summary (CSV)</button>`)}
    <div class="filters-bar">
      <label class="inline-select">Month<select data-change="mgmt.filter" data-key="month">${monthOptions(6, 0).map(([v, l]) => html`<option value="${v}" ${v === month ? 'selected' : ''}>${l}</option>`)}</select></label>
      ${sel('company', 'Client', db.companies.map((c) => [c.id, c.name]))}
      ${sel('project', 'Project', all.map((p) => [p.id, p.productName]))}
      ${sel('industry', 'Industry', Array.from(new Set(all.map((p) => p.industry))).map((i) => [i, i]))}
      ${sel('am', 'Account Manager', db.users.filter((u) => u.role === 'account_manager').map((u) => [u.id, u.name]))}
      ${sel('tl', 'Team Leader', db.users.filter((u) => ROLE_GROUP[u.role] === 'lead').map((u) => [u.id, u.name]))}
      ${sel('service', 'Service', Array.from(new Set(all.flatMap((p) => p.services))).sort().map((s) => [s, s]))}
    </div>
    <div class="kpi-grid">
      ${kpi('Total clients', new Set(projects.map((p) => p.companyId)).size, { icon: 'building' })}
      ${kpi('Active projects', projects.filter((p) => p.status === 'Active').length, { icon: 'folder', sub: `${healthCount('On Track')} on track · ${healthCount('At Risk')} at risk · ${healthCount('Critical')} critical` })}
      ${kpi('SOW completion', `${completionPct(totA, totW)}%`, { icon: 'target', tone: 'green', sub: `${totA}/${totW} units QA-approved` })}
      ${kpi('Agency-wide backlog', totalBacklog(db, pids), { icon: 'archive', tone: 'amber', sub: 'units outstanding' })}
      ${kpi('Client-side delays', `${sum(rows, (x) => x.clientDelay)} days`, { icon: 'user', tone: 'red', sub: 'across open client dependencies' })}
      ${kpi('Internal delays', `${sum(rows, (x) => x.internalDelay)} days`, { icon: 'users', tone: 'amber', sub: 'agency & third-party' })}
      ${kpi('QA approval rate', `${qa.approvalRate}%`, { icon: 'shield', tone: 'violet', sub: `${qa.total} reviews in ${fmtMonth(month)}` })}
      ${kpi(`Revenue billed – ${fmtMonth(month)}`, fmtMoney(sum(rows, (x) => x.revenue)), { icon: 'receipt', tone: 'green' })}
      ${kpi('Outstanding payments', fmtMoney(sum(rows, (x) => x.outstanding)), { icon: 'wallet', tone: 'red' })}
    </div>
    <div class="grid-2">
      ${card('Project health', donut({ segments: [{ label: 'On Track', value: healthCount('On Track'), color: C.green }, { label: 'At Risk', value: healthCount('At Risk'), color: C.amber }, { label: 'Critical', value: healthCount('Critical'), color: C.red }], center: String(rows.length), sub: 'projects', ariaLabel: 'Project health distribution' }))}
      ${card('Team workload (open units)', hbars(people.slice(0, 10).map((x) => ({ label: x.u.name, sub: ROLE_LABELS[x.u.role], value: x.w.activeQty, color: x.w.overdue ? C.red : C.navy, suffix: x.w.overdue ? ` · ${x.w.overdue} overdue` : '' }))), { sub: 'Workload is context, not a performance score' })}
    </div>
    ${card(`Client-wise performance – ${fmtMonth(month)}`, dataTable({
      id: 'mgmt-clients', rows, rowKey: (x) => x.p.id, rowHref: (x) => `#/projects/${x.p.id}`, exportName: 'client-performance',
      cols: [
        { key: 'project', label: 'Project', render: (x) => projectChip(x.p), sort: (x) => x.p.productName },
        { key: 'company', label: 'Company', render: (x) => x.company, sort: (x) => x.company, hideSm: true },
        { key: 'am', label: 'Account Manager', render: (x) => who(db, x.p.team.accountManagerId), sort: (x) => db.users.find((u) => u.id === x.p.team.accountManagerId)?.name || '', hideSm: true },
        { key: 'work', label: 'Workload', align: 'right', render: (x) => x.r.totalWorkload, sort: (x) => x.r.totalWorkload },
        { key: 'appr', label: 'Approved', align: 'right', render: (x) => x.r.qaApproved, sort: (x) => x.r.qaApproved },
        { key: 'pct', label: 'Completion', render: (x) => progress(x.r.completionPct), sort: (x) => x.r.completionPct },
        { key: 'cd', label: 'Client delay (d)', align: 'right', render: (x) => x.clientDelay, sort: (x) => x.clientDelay },
        { key: 'id', label: 'Internal delay (d)', align: 'right', render: (x) => x.internalDelay, sort: (x) => x.internalDelay },
        { key: 'rev', label: 'Billed', align: 'right', render: (x) => fmtMoney(x.revenue), sort: (x) => x.revenue },
        { key: 'out', label: 'Outstanding', align: 'right', render: (x) => fmtMoney(x.outstanding), sort: (x) => x.outstanding },
        { key: 'health', label: 'Health', render: (x) => badge(x.h.health), sort: (x) => x.h.health },
      ],
    }), { pad: false })}
  </div>`;
}

actions({
  'dash.month': (el) => setQuery({ month: (el as HTMLSelectElement).value === 'open' ? null : (el as HTMLSelectElement).value }),
  'mgmt.filter': (el) => setQuery({ [el.dataset.key!]: (el as HTMLSelectElement).value }),
  'mgmt.export': () => {
    document.querySelector<HTMLElement>('[data-act="tbl.export"][data-tbl="mgmt-clients"]')?.click();
  },
});
void select; void pct; void toCSV; void downloadFile; void toast; void taskStatus;
