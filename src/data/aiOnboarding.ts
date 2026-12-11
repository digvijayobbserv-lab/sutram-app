// AI onboarding orchestration: one admin approval turns the reviewed analysis into an active
// client project, an approved SOW, a deployed first month, client dependencies and assigned
// tasks. It reuses the existing services (and their permission and validation rules) and runs
// them all-or-nothing, so a failure leaves the workspace unchanged.
import * as S from './services.ts';
import { atomically, getDB, transact } from './store.ts';
import type { BasicInfo } from './services.ts';
import type { Project, SowDeliverable, Competitor, Contact, Month, ISODate, ID, TeamKey, User, EmployeeRosterEntry } from '../core/types.ts';
import type { PlannedTask } from '../core/executionPlan.ts';
import { uid } from '../core/util.ts';

export interface LaunchInput {
  basic: BasicInfo;
  contact: Omit<Contact, 'id' | 'primary'>;
  team: Project['team'];
  services: string[];
  deliverables: SowDeliverable[];
  competitors: Omit<Competitor, 'id'>[];
  commercial: Project['commercial'];
  month: Month;
  tasks: PlannedTask[];
  clientDependencies: { description: string; expectedDate: ISODate }[];
}

export interface LaunchResult {
  projectId: ID;
  deploymentId: ID;
  taskIds: ID[];
  dependencyIds: ID[];
}

export function launchOnboardedClient(actorId: ID, input: LaunchInput): LaunchResult {
  const unassigned = input.tasks.filter((t) => !t.assigneeId);
  if (unassigned.length) throw new Error(`${unassigned.length} task(s) have no assignee. Choose an owner for every task before approving.`);
  return atomically(() => {
    const p = S.createProjectDraft(actorId, input.basic);
    S.saveOnboardingStep(actorId, p.id, { step: 2, data: { contacts: [{ ...input.contact, id: '', primary: true }] } });
    S.saveOnboardingStep(actorId, p.id, { step: 3, data: input.team });
    S.saveOnboardingStep(actorId, p.id, { step: 4, data: { services: input.services } });
    S.saveOnboardingStep(actorId, p.id, { step: 5, data: { deliverables: input.deliverables } });
    S.saveOnboardingStep(actorId, p.id, { step: 6, data: { competitors: input.competitors.map((c) => ({ ...c, id: '' })) } });
    S.saveOnboardingStep(actorId, p.id, { step: 7, data: input.commercial });
    S.saveOnboardingStep(actorId, p.id, { step: 8, data: {} });
    S.submitProjectForApproval(actorId, p.id);
    S.approveProject(actorId, p.id, true, 'Approved in AI onboarding review');
    const dep = S.generateDeploymentDraft(actorId, p.id, input.month);
    S.deployMonth(actorId, dep.id, 'Deployed from the AI onboarding execution plan');

    const db = getDB();
    const monthly = db.deliverables.filter((d) => d.deploymentId === dep.id);
    const project = db.projects.find((x) => x.id === p.id)!;
    const dependencyIds = input.clientDependencies.filter((d) => d.description.trim()).map((d) => S.createDependency(actorId, {
      projectId: p.id, taskIds: [], type: 'Client', description: d.description.trim().slice(0, 300), responsibleParty: 'Client',
      assigneeId: null, assigneeName: input.contact.name || 'Client point of contact', expectedDate: d.expectedDate, impact: 'High', priority: 'High', clientVisible: true,
    }).id);

    const byKey = new Map(input.tasks.map((t) => [t.key, t]));
    const sowNameById = new Map(input.deliverables.map((d) => [d.id, d.name.trim().toLowerCase()]));
    const created = S.createTasksBulk(actorId, input.tasks.map((t) => {
      const md = t.standalone ? undefined : monthly.find((m) => m.name.trim().toLowerCase() === sowNameById.get(t.deliverableId));
      if (!t.standalone && !md) throw new Error(`"${t.deliverableName}" is not due in this month's deployment.`);
      const after = t.dependsOn.map((k) => byKey.get(k)?.title).filter(Boolean);
      // Client access and approvals gate the first piece of work in each stream.
      const gated = dependencyIds.length && (t.standalone || !t.dependsOn.some((k) => !k.startsWith('setup-')));
      return {
        projectId: p.id,
        sourceKind: t.standalone ? 'standalone' as const : 'deliverable' as const,
        sourceId: md ? md.id : null,
        title: t.title,
        description: [t.description, `Reviewer: ${t.reviewer}.`, after.length ? `Starts after: ${after.join('; ')}.` : ''].filter(Boolean).join('\n'),
        assigneeId: t.assigneeId,
        startDate: t.startDate,
        dueDate: t.dueDate,
        priority: t.priority,
        quantity: t.quantity,
        dependencyNA: !gated,
        dependencyIds: gated ? dependencyIds : [],
        team: t.team,
        deliverableType: t.standalone ? t.stage : undefined,
        evidenceRequirement: t.evidence,
      };
    }));
    return { projectId: project.id, deploymentId: dep.id, taskIds: created.map((t) => t.id), dependencyIds };
  });
}

/** Fictional delivery team for demonstrations and staging: Employee Master rows plus linked accounts. */
const SAMPLE_TEAM: { name: string; role: User['role']; department: TeamKey; designation: string; skills: string[]; industries: string[]; hours: number }[] = [
  { name: 'Sample Account Manager', role: 'account_manager', department: 'Account Management', designation: 'Account Manager', skills: ['client communication', 'reporting', 'SEO strategy'], industries: ['E-commerce', 'Pet care'], hours: 40 },
  { name: 'Sample SEO Lead', role: 'seo_tl', department: 'SEO', designation: 'SEO Team Leader', skills: ['keyword research', 'on-page SEO', 'local SEO', 'Google Business Profile'], industries: ['E-commerce', 'Healthcare'], hours: 40 },
  { name: 'Sample SEO Executive A', role: 'seo_exec', department: 'SEO', designation: 'SEO Executive', skills: ['on-page optimisation', 'Google Business Profile posts', 'local SEO'], industries: ['Pet care', 'Retail'], hours: 40 },
  { name: 'Sample SEO Executive B', role: 'seo_exec', department: 'SEO', designation: 'SEO Executive', skills: ['keyword research', 'meta tags', 'internal linking'], industries: ['SaaS'], hours: 40 },
  { name: 'Sample Content Lead', role: 'content_tl', department: 'Content', designation: 'Content Team Leader', skills: ['content strategy', 'editing', 'SEO blog articles'], industries: ['E-commerce'], hours: 40 },
  { name: 'Sample Content Writer A', role: 'content_exec', department: 'Content', designation: 'Content Writer', skills: ['SEO blog articles', 'long-form content', 'pet care writing'], industries: ['Pet care', 'E-commerce'], hours: 40 },
  { name: 'Sample Content Writer B', role: 'content_exec', department: 'Content', designation: 'Content Writer', skills: ['blog articles', 'product descriptions'], industries: ['Fintech'], hours: 32 },
  { name: 'Sample Technical Lead', role: 'tech_tl', department: 'Technical', designation: 'Technical SEO Team Leader', skills: ['technical SEO audit', 'site migration', 'schema'], industries: ['E-commerce'], hours: 40 },
  { name: 'Sample Technical Executive', role: 'tech_exec', department: 'Technical', designation: 'Technical SEO Executive', skills: ['technical SEO audit', 'page speed', 'migration checklist'], industries: ['SaaS', 'E-commerce'], hours: 40 },
  { name: 'Sample Outreach Lead', role: 'outreach_tl', department: 'Outreach', designation: 'Outreach Team Leader', skills: ['link building', 'digital PR'], industries: ['E-commerce'], hours: 40 },
  { name: 'Sample Outreach Executive A', role: 'outreach_exec', department: 'Outreach', designation: 'Outreach Executive', skills: ['backlinks', 'guest posts', 'DA 40+ placements'], industries: ['Pet care', 'Lifestyle'], hours: 40 },
  { name: 'Sample Outreach Executive B', role: 'outreach_exec', department: 'Outreach', designation: 'Outreach Executive', skills: ['backlinks', 'blogger outreach'], industries: ['Travel'], hours: 40 },
  { name: 'Sample QA Reviewer', role: 'qa_exec', department: 'Quality Assurance', designation: 'QA Reviewer', skills: ['content QA', 'link verification'], industries: [], hours: 40 },
];

export const SAMPLE_TEAM_DOMAIN = 'sample-team.sutram.invalid';

/** Adds the fictional team once per agency. Returns how many accounts were created. */
export function addSampleDeliveryTeam(actorId: ID, password: string): number {
  return atomically(() => {
    const db = getDB();
    const actor = db.users.find((u) => u.id === actorId);
    if (!actor?.agencyId) throw new Error('Sign in as an agency Super Admin to add the sample team.');
    const agencyId = actor.agencyId;
    const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '');
    let created = 0;
    for (const spec of SAMPLE_TEAM) {
      const email = `${slug(spec.name.replace(/^Sample /, ''))}.${agencyId.slice(-6).toLowerCase()}@${SAMPLE_TEAM_DOMAIN}`;
      if (getDB().users.some((u) => u.email === email)) continue;
      const rosterId = uid('emp');
      transact((draft) => {
        const row: EmployeeRosterEntry = { id: rosterId, agencyId, name: spec.name, team: spec.department, jobTitle: spec.designation, officialEmail: email, skills: spec.skills, weeklyCapacityHours: spec.hours, industries: spec.industries };
        (draft.employeeRoster ||= []).push(row);
      });
      const teamId = getDB().teams.find((t) => t.agencyId === agencyId && t.key === spec.department)?.id || null;
      const user = S.createUser(actorId, {
        name: spec.name, email, role: spec.role, designation: spec.designation, department: spec.department, teamId, managerId: null, companyId: null,
        phone: '', demoPassword: password, employeeId: rosterId, skills: spec.skills, weeklyCapacityHours: spec.hours,
      });
      transact((draft) => { const u = draft.users.find((x) => x.id === user.id); if (u) u.industries = spec.industries; });
      created++;
    }
    return created;
  });
}
