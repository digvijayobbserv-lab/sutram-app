import type {
  Agency, DB, EmployeeRosterEntry, Invoice, Payment, Project, Report, RoleKey, Task, Team,
  TeamKey, User,
} from '../core/types.ts';
import { emptyDB } from './empty.ts';
import { importPilot, parsePilot, type PilotClient } from './pilot.ts';
import { parseRoster } from './roster.ts';
import { AppError, getDB, isDemoModeActive, MemoryAdapter, nextCode, restoreStore, swapStore, transact } from './store.ts';
import { addDays, addMonths, currentMonth, today, uid } from '../core/util.ts';

export const DEMO_PASSWORD = 'demo1234';

const demoAccounts: { name: string; email: string; role: RoleKey; department: TeamKey }[] = [
  { name: 'Client Servicing Test', email: 'servicing@sample.sutram.invalid', role: 'account_manager', department: 'Client Servicing' },
  { name: 'Operations Test', email: 'operations@sample.sutram.invalid', role: 'project_manager', department: 'Operations' },
  { name: 'SEO Test', email: 'seo@sample.sutram.invalid', role: 'seo_exec', department: 'SEO' },
  { name: 'Content Test', email: 'content@sample.sutram.invalid', role: 'content_exec', department: 'Content' },
  { name: 'Technical Test', email: 'technical@sample.sutram.invalid', role: 'tech_exec', department: 'IT & Technology' },
  { name: 'Outreach Test', email: 'outreach@sample.sutram.invalid', role: 'outreach_exec', department: 'Outreach' },
  { name: 'Reddit Test', email: 'reddit@sample.sutram.invalid', role: 'reddit_exec', department: 'Reddit' },
  { name: 'Scrub Test', email: 'scrub@sample.sutram.invalid', role: 'scrub_exec', department: 'scrub' },
  { name: 'Quality Reviewer Test', email: 'qa@sample.sutram.invalid', role: 'qa_exec', department: 'Quality Assurance' },
  { name: 'Finance Test', email: 'finance@sample.sutram.invalid', role: 'finance_exec', department: 'Finance & Administration' },
  { name: 'People Partner Test', email: 'people@sample.sutram.invalid', role: 'people_exec', department: 'People & Culture' },
];

function base(prefix: string, actorId: string | null, at: string, agencyId?: string) {
  return { id: uid(prefix), createdAt: at, updatedAt: at, createdBy: actorId, updatedBy: actorId, ...(agencyId ? { agencyId } : {}) };
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'client';
}

function recordAgency(db: DB, at: string): { agency: Agency; admin: User } {
  const platformId = uid('demo_platform_admin');
  const agencyId = uid('demo_agency');
  const agency: Agency = {
    ...base('agency', platformId, at),
    id: agencyId,
    agencyId: null,
    name: 'Opositive',
    legalName: 'Opositive Agency',
    website: 'https://opositive.example.invalid',
    industry: 'Digital Marketing',
    administratorName: 'Agency Administrator',
    workEmail: 'agency-admin@sample.sutram.invalid',
    phone: '',
    country: 'India',
    timeZone: 'Asia/Kolkata',
    currency: 'INR',
    logoDataUrl: '',
    plan: 'Enterprise',
    status: 'Active',
  };
  const platform: User = {
    ...base('user', null, at),
    id: platformId,
    agencyId: null,
    clientId: null,
    name: 'Platform Administrator',
    email: 'platform-admin@sample.sutram.invalid',
    demoPassword: DEMO_PASSWORD,
    role: 'platform_owner',
    employeeCode: null,
    designation: 'Platform Administrator',
    department: 'Management',
    teamId: null,
    managerId: null,
    companyId: null,
    phone: '',
    active: true,
    color: '#c81020',
  };
  const admin: User = {
    ...base('user', platformId, at, agencyId),
    id: uid('demo_agency_admin'),
    clientId: null,
    name: agency.administratorName,
    email: agency.workEmail,
    demoPassword: DEMO_PASSWORD,
    role: 'super_admin',
    employeeCode: null,
    designation: 'Agency Administrator',
    department: 'Management',
    teamId: null,
    managerId: null,
    companyId: null,
    phone: '',
    active: true,
    color: '#c81020',
  };
  db.agencies.push(agency);
  db.users.push(platform, admin);
  db.settings.invoicePrefix = 'OP-DEMO';
  return { agency, admin };
}

function addTeams(db: DB, roster: EmployeeRosterEntry[], agencyId: string, actorId: string, at: string): Map<string, Team> {
  const names = new Set(roster.map((row) => row.team));
  for (const name of ['Management', 'Quality Assurance', 'Finance']) names.add(name);
  const result = new Map<string, Team>();
  for (const name of [...names].sort((a, b) => a.localeCompare(b))) {
    const team: Team = {
      ...base('team', actorId, at, agencyId),
      name,
      key: name as TeamKey,
      leadId: null,
      description: `${name} · local demonstration department`,
    };
    db.teams.push(team);
    result.set(name, team);
  }
  return result;
}

function makeUser(db: DB, agencyId: string, actorId: string, spec: typeof demoAccounts[number], teams: Map<string, Team>, at: string): User {
  const user: User = {
    ...base('demo_user', actorId, at, agencyId),
    clientId: null,
    name: spec.name,
    email: spec.email,
    demoPassword: DEMO_PASSWORD,
    role: spec.role,
    employeeCode: null,
    designation: `${spec.department} test account`,
    department: spec.department,
    teamId: teams.get(spec.department)?.id || null,
    managerId: null,
    companyId: null,
    phone: '',
    active: true,
    color: '#c81020',
  };
  db.users.push(user);
  return user;
}

function addClientUser(user: User, client: PilotClient, index: number, companyId: string) {
  user.name = `Client Test Contact ${index + 1}`;
  user.email = `client-${slug(client.brand)}@sample.sutram.invalid`;
  user.designation = 'Client Test Administrator';
  user.companyId = companyId;
  user.clientId = companyId;
  user.demoPassword = DEMO_PASSWORD;
}

function fakeEvidence(taskId: string, userId: string, at: string) {
  return {
    id: uid('evidence'),
    kind: 'url' as const,
    label: 'Synthetic demonstration evidence',
    url: `https://example.invalid/demo-evidence/${taskId}`,
    fileName: '',
    fileSize: 0,
    mime: '',
    addedBy: userId,
    addedAt: at,
  };
}

function addOperationalRecords(db: DB, clients: PilotClient[], agencyId: string, admin: User, accounts: Map<RoleKey, User>, at: string) {
  const month = currentMonth();
  const qa = accounts.get('qa_exec')!;
  const servicing = accounts.get('account_manager')!;
  const operations = accounts.get('project_manager')!;
  const taskRole: Partial<Record<TeamKey, RoleKey>> = {
    SEO: 'seo_exec',
    Content: 'content_exec',
    Technical: 'tech_exec',
    Outreach: 'outreach_exec',
    Reddit: 'reddit_exec',
    scrub: 'scrub_exec',
  };
  const statuses = ['Blocked', 'In Progress', 'QA Approved', 'Submitted for QA', 'Rework Required', 'Completed', 'Assigned', 'QA Approved', 'Blocked', 'In Progress', 'Submitted for QA', 'QA Approved', 'Assigned', 'Completed', 'Blocked'] as const;
  let taskIndex = 0;

  for (let i = 0; i < clients.length; i++) {
    const company = db.companies[i];
    const project = db.projects.find((item) => item.companyId === company.id)!;
    project.description = `${project.productName} · simulated delivery workspace. Historical contract terms are unavailable and are not represented as current agreements.`;
    project.objectives = 'Demonstrate monthly delivery, QA and client collaboration; all scope is simulated.';
    project.team.accountManagerId = servicing.id;
    project.team.projectManagerId = operations.id;
    project.team.memberIds = [...accounts.values()].filter((u) => u.agencyId === agencyId).map((u) => u.id);
    project.commercial.retainer = 25000 + i * 5000;
    project.commercial.agreementStart = '';
    project.commercial.agreementEnd = '';
    project.commercial.notes = 'SIMULATED billing example only. No current commercial agreement is confirmed.';
    project.pilotRehearsal = false;
    project.demo = true;
    project.brandGuidelines = 'DEMO ONLY. Do not treat generated scope, evidence or performance as a client commitment.';
    project.team.seoTlId = accounts.get('seo_exec')!.id;
    project.team.contentTlId = accounts.get('content_exec')!.id;
    project.team.techTlId = accounts.get('tech_exec')!.id;
    project.team.outreachTlId = accounts.get('outreach_exec')!.id;

    const clientDependency = db.dependencies.find((dep) => dep.projectId === project.id)!;
    clientDependency.description = '[SIMULATION] Sample client dependency for demonstration only.';
    clientDependency.expectedDate = addDays(today(), 3 + i);
    clientDependency.taskIds = [];
    const agencyDependency = {
      ...base('dependency', admin.id, at, agencyId),
      code: `SIM-D-${String(i + 1).padStart(3, '0')}`,
      projectId: project.id,
      taskIds: [],
      type: 'Internal Agency' as const,
      description: '[SIMULATION] Sample internal review/capacity dependency.',
      responsibleParty: 'Agency' as const,
      assigneeId: operations.id,
      assigneeName: operations.name,
      raisedAt: today(),
      expectedDate: addDays(today(), 5 + i),
      resolvedAt: null,
      impact: 'Medium' as const,
      priority: 'Medium' as const,
      status: 'Open' as const,
      clientVisible: false,
      comments: [],
      documents: [],
    };
    db.dependencies.push(agencyDependency);

    for (let j = 0; j < clients[i].tasks.length; j++) {
      const source = clients[i].tasks[j];
      const deliverable = db.deliverables.find((row) => row.projectId === project.id && row.name.includes(source.name));
      if (!deliverable) continue;
      const task = db.tasks.find((row) => row.source.id === deliverable.id && row.projectId === project.id);
      if (!task) continue;
      const role = taskRole[source.team];
      const assignee = role ? accounts.get(role) : null;
      if (assignee) task.assigneeId = assignee.id;
      task.assignedById = servicing.id;
      task.team = source.team;
      task.quantity = source.quantity;
      task.startDate = today();
      task.dueDate = taskIndex === 0 ? addDays(today(), -2) : addDays(today(), 4 + taskIndex);
      task.priority = taskIndex % 5 === 0 ? 'High' : taskIndex % 7 === 0 ? 'Urgent' : 'Medium';
      task.estimatedHours = Math.max(2, source.quantity * 3);
      task.status = statuses[taskIndex] || 'Assigned';
      task.description = `SIMULATION ONLY. ${source.name} · estimated effort ${Math.max(2, source.quantity * 3)} hours. Not evidence of real employee performance or current contracted work.`;
      task.evidence = [];
      task.submittedAt = null;
      task.approvedAt = null;
      task.approvedById = null;
      task.reworkCount = 0;
      task.dependencyIds = [];
      task.dependencyNA = true;
      const dependency = task.status === 'Blocked' ? clientDependency : task.status === 'In Progress' && taskIndex % 2 === 1 ? agencyDependency : null;
      if (dependency) {
        task.dependencyIds = [dependency.id];
        task.dependencyNA = false;
        dependency.taskIds.push(task.id);
      }
      task.history = [{ at, userId: servicing.id, text: `Created as a simulated ${source.team} assignment.` }];
      if (['Submitted for QA', 'QA Approved', 'Completed', 'Rework Required'].includes(task.status)) {
        task.evidence = [fakeEvidence(task.id, task.assigneeId || servicing.id, at)];
      }
      if (['Submitted for QA', 'QA Approved', 'Completed', 'Rework Required'].includes(task.status)) task.submittedAt = at;
      if (task.status === 'QA Approved' || task.status === 'Completed') {
        task.approvedAt = at;
        task.approvedById = qa.id;
      }
      if (task.status === 'Rework Required') task.reworkCount = 1;
      if (['QA Approved', 'Completed', 'Rework Required'].includes(task.status)) {
        db.qaReviews.push({
          ...base('qa_review', qa.id, at, agencyId),
          taskId: task.id,
          projectId: project.id,
          reviewerId: qa.id,
          decision: task.status === 'Rework Required' ? 'Rework Required' : 'Approved',
          comments: 'Simulated QA review; not a real client-quality assessment.',
          criteriaMet: task.status !== 'Rework Required',
          submittedAt: at,
          reviewedAt: at,
          round: 1,
          selfApprovalException: '',
        });
      }
      taskIndex++;
    }
    for (const [department, role] of [['Reddit', 'reddit_exec'], ['scrub', 'scrub_exec']] as const) {
      const assignee = accounts.get(role);
      if (!assignee) continue;
      const task: Task = {
        ...base('task', servicing.id, at, agencyId),
        code: nextCode(db, 'task', 'SIM-T-'),
        projectId: project.id,
        month,
        source: { kind: 'standalone', id: null },
        deliverableType: 'Internal demonstration',
        title: `[SIM] ${department} workflow practice`,
        description: 'Internal fictional exercise only; not a client SOW item and not evidence of real employee performance.',
        team: department,
        assigneeId: assignee.id,
        assignedById: servicing.id,
        startDate: today(),
        dueDate: addDays(today(), 7 + i),
        priority: 'Medium',
        status: i % 2 === 0 ? 'In Progress' : 'Assigned',
        quantity: 1,
        estimatedHours: 2,
        evidenceRequirement: 'Any',
        dependencyNA: true,
        dependencyIds: [],
        evidence: [],
        comments: [],
        history: [{ at, userId: servicing.id, text: 'Created as an internal simulated department exercise.' }],
        submittedAt: null,
        approvedAt: null,
        approvedById: null,
        reworkCount: 0,
      };
      db.tasks.push(task);
    }

    const firstDeliverable = db.deliverables.find((row) => row.projectId === project.id);
    const firstTask = db.tasks.find((row) => row.projectId === project.id);
    if (firstDeliverable) {
      db.backlog.push({
        ...base('backlog', admin.id, at, agencyId),
        code: `SIM-B-${String(i + 1).padStart(3, '0')}`,
        projectId: project.id,
        originalMonth: addMonths(month, -1),
        sourceDeliverableId: firstDeliverable.id,
        deliverableName: firstDeliverable.name,
        team: firstDeliverable.team,
        evidence: firstDeliverable.evidence,
        originalQty: 1,
        reason: 'Synthetic carry-forward example; no actual historical backlog.',
        dependencyId: clientDependency.id,
        carriedToMonth: month,
        carryHistory: [{ month, remaining: 1 }],
        adjustments: [],
        status: 'Open',
        teamLeadId: null,
      });
    }
    db.approvals.push({
      ...base('approval', admin.id, at, agencyId),
      projectId: project.id,
      title: 'Review sample monthly content plan',
      description: 'Simulated client approval request for the local rehearsal.',
      type: 'Content',
      link: 'https://example.invalid/demo-approval',
      taskId: firstTask?.id || null,
      status: 'Pending',
      requestedBy: servicing.id,
      respondedBy: null,
      respondedAt: null,
      clientComment: '',
    });
    const report: Report = {
      ...base('report', servicing.id, at, agencyId),
      projectId: project.id,
      type: 'Monthly',
      title: 'Simulated monthly delivery report',
      period: month,
      status: 'Published',
      completed: 'Synthetic QA-approved work only.',
      pending: 'Synthetic open tasks and dependencies.',
      achievements: 'Demonstration content; not an actual client report.',
      updates: 'No external communications were sent.',
      nextPriorities: 'Continue the local rehearsal.',
      seoNotes: 'All figures and examples are simulated.',
      metrics: [{ label: 'Demonstration delivery units', value: String(clients[i].tasks.reduce((n, item) => n + item.quantity, 0)), change: 'SIMULATED' }],
      links: [],
      publishedAt: at,
      publishedBy: servicing.id,
    };
    db.reports.push(report);

    const invoice: Invoice = {
      ...base('invoice', admin.id, at, agencyId),
      number: `OP-DEMO-${month.replace('-', '')}-${String(i + 1).padStart(3, '0')}`,
      projectId: project.id,
      companyId: company.id,
      clientId: company.id,
      billingMonth: month,
      billingModel: project.commercial.billingModel,
      invoiceDate: today(),
      dueDate: addDays(today(), 15),
      retainer: project.commercial.retainer,
      additional: 0,
      discount: 0,
      taxRate: 18,
      status: 'Draft',
      notes: 'SIMULATED DRAFT ONLY. Not sent, payable or connected to payment collection.',
    };
    db.invoices.push(invoice);
    if (i === 0) {
      const payment: Payment = {
        ...base('payment', admin.id, at, agencyId),
        invoiceId: invoice.id,
        amount: 2500,
        date: today(),
        reference: 'SIMULATED-PAYMENT-001',
        method: 'UPI',
      };
      db.payments.push(payment);
    }
  }
  db.activity.push({
    id: uid('activity'),
    at,
    userId: admin.id,
    action: 'Initialized local demonstration workspace',
    entity: 'agency',
    entityId: agencyId,
    projectId: null,
    details: 'Simulated scope, tasks, dependencies, QA, reports and draft finance records; no external actions.',
  });
}

export function createLocalDemoDB(pilotValue: unknown, rosterValue: unknown): DB {
  const clients = parsePilot(pilotValue);
  if (clients.length !== 5) throw new AppError('The local showcase needs exactly five client records.');
  const roster = parseRoster(rosterValue);
  if (roster.length !== 88) throw new AppError('Expected the private 88-record employee directory; no partial import was saved.');

  const previous = swapStore(new MemoryAdapter(), emptyDB());
  try {
    const db = getDB();
    const at = new Date().toISOString();
    const { agency, admin } = recordAgency(db, at);
    const teams = addTeams(db, roster, agency.id, admin.id, at);
    db.employeeRoster = roster.map((row) => ({ ...row, agencyId: agency.id }));
    importPilot(admin.id, pilotValue, DEMO_PASSWORD);
    const seeded = getDB();
    seeded.settings.agencyName = agency.name;
    const clientUsers = seeded.users.filter((user) => user.role === 'client_admin' && user.agencyId === agency.id);
    seeded.users = seeded.users.filter((user) => user.role === 'client_admin' || !user.email.endsWith('@pilot.example'));
    const accountMap = new Map<RoleKey, User>();
    for (const spec of demoAccounts) accountMap.set(spec.role, makeUser(seeded, agency.id, admin.id, spec, teams, at));

    for (let index = 0; index < clients.length; index++) {
      const client = clients[index];
      const company = seeded.companies[index];
      const project = seeded.projects.find((item) => item.companyId === company.id)!;
      company.name = client.brand;
      company.industry = 'Demonstration client';
      company.city = '';
      company.state = '';
      company.country = 'India';
      company.gstin = '';
      company.status = 'Active';
      project.productName = client.brand;
      project.services = [client.service];
      project.website = 'https://example.invalid';
      project.industry = 'Demonstration';
      project.commercial.retainer = 25000 + index * 5000;
      project.commercial.taxRate = 18;
      project.commercial.notes = 'SIMULATED billing example only. No current commercial agreement is confirmed.';
      const clientUser = clientUsers[index];
      if (clientUser) addClientUser(clientUser, client, index, company.id);
    }

    addOperationalRecords(seeded, clients, agency.id, admin, accountMap, at);
    return structuredClone(seeded);
  } finally {
    restoreStore(previous);
  }
}

export function importOptionalArtoreal(actorId: string, value: unknown): void {
  if (!isDemoModeActive()) throw new AppError('Optional demo clients can be imported only in local demo mode.', 'forbidden');
  const [client] = parsePilot(value, 1);
  if (client.brand.toLowerCase() !== 'artoreal') throw new AppError('The separate optional demo file must contain the Artoreal client alias.');
  importPilot(actorId, [client], DEMO_PASSWORD, { allowAppend: true });

  const at = new Date().toISOString();
  transact((db) => {
    const admin = db.users.find((user) => user.id === actorId && user.active && user.role === 'super_admin' && user.agencyId);
    if (!admin) throw new AppError('Agency administrator access is required.', 'forbidden');
    const agencyId = admin.agencyId!;
    const company = db.companies.find((row) => row.agencyId === agencyId && row.name === `${client.name} [REHEARSAL]`);
    const project = company && db.projects.find((row) => row.companyId === company.id && row.agencyId === agencyId);
    if (!company || !project) throw new AppError('The optional Artoreal records were not created.');
    company.name = 'Artoreal';
    company.industry = 'Demonstration client';
    company.country = 'India';
    company.gstin = '';
    const clientAccount = db.users.find((user) => user.companyId === company.id && user.role === 'client_admin');
    if (clientAccount) addClientUser(clientAccount, client, db.companies.filter((row) => row.agencyId === agencyId).length - 1, company.id);
    const accounts = new Map<RoleKey, User>();
    for (const role of ['account_manager', 'project_manager', 'seo_exec', 'content_exec', 'tech_exec', 'outreach_exec', 'qa_exec'] as RoleKey[]) {
      const user = db.users.find((candidate) => candidate.agencyId === agencyId && candidate.role === role && candidate.email.endsWith('@sample.sutram.invalid'));
      if (user) accounts.set(role, user);
    }
    const servicing = accounts.get('account_manager');
    const operations = accounts.get('project_manager');
    const qa = accounts.get('qa_exec');
    if (!servicing || !operations || !qa) throw new AppError('Required fictional demo accounts are missing.');
    project.productName = client.brand;
    project.services = [client.service];
    project.website = 'https://example.invalid';
    project.industry = 'Demonstration';
    project.description = 'Artoreal is an optional simulated client workspace. Historical contract terms are unavailable and are not represented as current agreements.';
    project.objectives = 'Demonstrate monthly delivery, QA and client collaboration; all scope is simulated.';
    project.team.accountManagerId = servicing.id;
    project.team.projectManagerId = operations.id;
    project.team.memberIds = [...accounts.values()].map((user) => user.id);
    project.commercial.retainer = 50000;
    project.commercial.agreementStart = '';
    project.commercial.agreementEnd = '';
    project.commercial.taxRate = 18;
    project.commercial.notes = 'SIMULATED billing example only. No current commercial agreement is confirmed.';
    project.demo = true;
    project.pilotRehearsal = false;
    project.brandGuidelines = 'DEMO ONLY. Do not treat generated scope, evidence or performance as a client commitment.';
    const dependency = db.dependencies.find((row) => row.projectId === project.id)!;
    dependency.description = '[SIMULATION] Sample client dependency for demonstration only.';
    dependency.expectedDate = addDays(today(), 4);
    const month = currentMonth();
    const departmentRoles: Partial<Record<TeamKey, RoleKey>> = { SEO: 'seo_exec', Content: 'content_exec', Technical: 'tech_exec', Outreach: 'outreach_exec' };
    const taskStatuses = ['Blocked', 'In Progress', 'QA Approved', 'Submitted for QA', 'Rework Required', 'Completed'];
    const projectTasks = db.tasks.filter((task) => task.projectId === project.id);
    for (const [index, task] of projectTasks.entries()) {
      const mappedRole = departmentRoles[task.team];
      const assignee = mappedRole ? accounts.get(mappedRole) : null;
      if (assignee) task.assigneeId = assignee.id;
      task.assignedById = servicing.id;
      task.status = taskStatuses[index % taskStatuses.length] as typeof task.status;
      task.estimatedHours = Math.max(2, task.quantity * 3);
      task.description = `SIMULATION ONLY. Estimated effort ${task.estimatedHours} hours. Not evidence of real employee performance or current contracted work.`;
      task.startDate = today();
      task.dueDate = index === 0 ? addDays(today(), -2) : addDays(today(), 5 + index);
      task.priority = index === 0 ? 'High' : 'Medium';
      task.evidence = [];
      task.submittedAt = null;
      task.approvedAt = null;
      task.approvedById = null;
      task.reworkCount = 0;
      task.dependencyIds = [];
      task.dependencyNA = true;
      if (task.status === 'Blocked') {
        task.dependencyIds = [dependency.id];
        task.dependencyNA = false;
        dependency.taskIds.push(task.id);
      }
      if (['Submitted for QA', 'QA Approved', 'Completed', 'Rework Required'].includes(task.status)) {
        task.evidence = [fakeEvidence(task.id, task.assigneeId || servicing.id, at)];
        task.submittedAt = at;
      }
      if (task.status === 'QA Approved' || task.status === 'Completed') {
        task.approvedAt = at;
        task.approvedById = qa.id;
      }
      if (task.status === 'Rework Required') task.reworkCount = 1;
      if (['QA Approved', 'Completed', 'Rework Required'].includes(task.status)) {
        db.qaReviews.push({
          ...base('qa_review', qa.id, at, agencyId),
          taskId: task.id,
          projectId: project.id,
          reviewerId: qa.id,
          decision: task.status === 'Rework Required' ? 'Rework Required' : 'Approved',
          comments: 'Simulated QA review; not a real client-quality assessment.',
          criteriaMet: task.status !== 'Rework Required',
          submittedAt: at,
          reviewedAt: at,
          round: 1,
          selfApprovalException: '',
        });
      }
    }
    db.users = db.users.filter((user) => !user.email.endsWith('@pilot.example'));
    const projectIndex = db.projects.filter((row) => row.agencyId === agencyId).length;
    db.dependencies.push({
      ...base('dependency', admin.id, at, agencyId),
      code: `SIM-D-${String(projectIndex).padStart(3, '0')}`,
      projectId: project.id,
      taskIds: [],
      type: 'Internal Agency',
      description: '[SIMULATION] Internal delivery capacity check.',
      responsibleParty: 'Agency',
      assigneeId: operations.id,
      assigneeName: operations.name,
      raisedAt: today(),
      expectedDate: addDays(today(), 6),
      resolvedAt: null,
      impact: 'Medium',
      priority: 'Medium',
      status: 'Open',
      clientVisible: false,
      comments: [],
      documents: [],
    });
    const firstTask = projectTasks[0];
    db.backlog.push({
      ...base('backlog', admin.id, at, agencyId),
      code: `SIM-B-${String(projectIndex).padStart(3, '0')}`,
      projectId: project.id,
      originalMonth: addMonths(month, -1),
      sourceDeliverableId: db.deliverables.find((row) => row.projectId === project.id)?.id || null,
      deliverableName: db.deliverables.find((row) => row.projectId === project.id)?.name || 'Artoreal simulated work',
      team: projectTasks[0]?.team || 'SEO',
      evidence: 'Any',
      originalQty: 1,
      reason: 'Synthetic carry-forward example; no actual historical backlog.',
      dependencyId: dependency.id,
      carriedToMonth: month,
      carryHistory: [{ month, remaining: 1 }],
      adjustments: [],
      status: 'Open',
      teamLeadId: null,
    });
    db.approvals.push({
      ...base('approval', admin.id, at, agencyId),
      projectId: project.id,
      title: 'Review sample Artoreal content plan',
      description: 'Simulated client approval request for the local rehearsal.',
      type: 'Content',
      link: 'https://example.invalid/demo-approval',
      taskId: firstTask?.id || null,
      status: 'Pending',
      requestedBy: servicing.id,
      respondedBy: null,
      respondedAt: null,
      clientComment: '',
    });
    db.reports.push({
      ...base('report', servicing.id, at, agencyId),
      projectId: project.id,
      type: 'Monthly',
      title: 'Simulated monthly delivery report',
      period: month,
      status: 'Published',
      completed: 'Synthetic QA-approved work only.',
      pending: 'Synthetic open tasks and dependencies.',
      achievements: 'Demonstration content; not an actual client report.',
      updates: 'No external communications were sent.',
      nextPriorities: 'Continue the local rehearsal.',
      seoNotes: 'All figures and examples are simulated.',
      metrics: [{ label: 'Demonstration delivery units', value: String(client.tasks.reduce((sum, task) => sum + task.quantity, 0)), change: 'SIMULATED' }],
      links: [],
      publishedAt: at,
      publishedBy: servicing.id,
    });
    db.invoices.push({
      ...base('invoice', admin.id, at, agencyId),
      number: `OP-DEMO-${month.replace('-', '')}-${String(projectIndex).padStart(3, '0')}`,
      projectId: project.id,
      companyId: company.id,
      clientId: company.id,
      billingMonth: month,
      billingModel: project.commercial.billingModel,
      invoiceDate: today(),
      dueDate: addDays(today(), 15),
      retainer: project.commercial.retainer,
      additional: 0,
      discount: 0,
      taxRate: 18,
      status: 'Draft',
      notes: 'SIMULATED DRAFT ONLY. Not sent, payable or connected to payment collection.',
    });
    db.activity.push({
      id: uid('activity'),
      at,
      userId: admin.id,
      action: 'Imported optional Artoreal demo client',
      entity: 'company',
      entityId: company.id,
      projectId: project.id,
      details: 'Local simulation only; no external action.',
    });
  });
}
