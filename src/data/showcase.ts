// Opositive showcase workspace: a one-click, file-free presentation dataset.
//
// Uses the existing presentation builder (createLocalDemoDB) with generated inputs:
// - 88 ANONYMIZED employee profiles across 18 departments (illustrative split; no real names,
//   emails or employee records). The private roster is never read.
// - Five reference clients named by the user, with illustrative scope and workload.
// Delivery staff get linked local test logins, so live AI onboarding can recommend and assign
// them exactly as it would for a real Employee Master.
import type { DB, EmployeeRosterEntry, RoleKey, User } from '../core/types.ts';
import { createLocalDemoDB, DEMO_PASSWORD } from './demoWorkspace.ts';
import { uid } from '../core/util.ts';

export const SHOWCASE_DOMAIN = 'showcase.sutram.invalid';
export const SHOWCASE_LABEL = 'ILLUSTRATIVE — anonymized profiles and simulated workload for presentation';

/** 18 departments, 88 people. Department sizes are illustrative, not the real split. */
const DEPARTMENTS: { team: string; size: number; lead?: [string, RoleKey]; member: [string, RoleKey | null]; skills: string[] }[] = [
  { team: 'Management', size: 3, member: ['Director', null], skills: ['agency leadership', 'client strategy', 'P&L'] },
  { team: 'Client Servicing', size: 8, member: ['Account Manager', 'account_manager'], skills: ['client communication', 'reporting', 'SEO strategy', 'account planning'] },
  { team: 'Operations', size: 4, member: ['Delivery Manager', 'project_manager'], skills: ['delivery planning', 'resource allocation', 'month-end closure'] },
  { team: 'SEO', size: 14, lead: ['SEO Team Leader', 'seo_tl'], member: ['SEO Executive', 'seo_exec'], skills: ['keyword research', 'on-page SEO', 'technical audits', 'local SEO', 'Google Business Profile'] },
  { team: 'Content', size: 12, lead: ['Content Team Leader', 'content_tl'], member: ['Content Writer', 'content_exec'], skills: ['SEO blog articles', 'B2B long-form content', 'product descriptions', 'editing'] },
  { team: 'Technical', size: 5, lead: ['Technical SEO Lead', 'tech_tl'], member: ['Technical SEO Executive', 'tech_exec'], skills: ['technical SEO audit', 'site migration', 'schema markup', 'page speed'] },
  { team: 'Outreach', size: 8, lead: ['Outreach Team Leader', 'outreach_tl'], member: ['Outreach Executive', 'outreach_exec'], skills: ['backlinks', 'digital PR', 'guest posts', 'DA 40+ placements'] },
  { team: 'Social Media', size: 5, member: ['Social Media Executive', null], skills: ['LinkedIn content', 'Instagram', 'community management'] },
  { team: 'Performance Marketing', size: 5, member: ['Performance Marketer', null], skills: ['Google Ads', 'Meta Ads', 'conversion tracking'] },
  { team: 'Design', size: 4, member: ['Graphic Designer', null], skills: ['brand creatives', 'infographics', 'presentation design'] },
  { team: 'Video Production', size: 2, member: ['Video Editor', null], skills: ['short-form video', 'motion graphics'] },
  { team: 'IT & Technology', size: 3, member: ['Web Developer', null], skills: ['WordPress', 'Shopify', 'site maintenance'] },
  { team: 'Quality Assurance', size: 3, member: ['QA Reviewer', 'qa_exec'], skills: ['content QA', 'link verification', 'brand compliance'] },
  { team: 'Reddit', size: 2, member: ['Reddit Marketing Executive', 'reddit_exec'], skills: ['Reddit engagement', 'community research'] },
  { team: 'scrub', size: 2, member: ['Data Scrub Executive', 'scrub_exec'], skills: ['data cleansing', 'lead lists'] },
  { team: 'Finance & Administration', size: 3, member: ['Finance Executive', 'finance_exec'], skills: ['invoicing', 'collections', 'GST'] },
  { team: 'People & Culture', size: 2, member: ['People Partner', 'people_exec'], skills: ['hiring', 'onboarding', 'engagement'] },
  { team: 'Analytics & Reporting', size: 3, member: ['Analytics Executive', null], skills: ['GA4', 'Search Console', 'Looker Studio dashboards'] },
];

/** Industries match the reference clients, so industry-experience scoring has something to show. */
const INDUSTRIES = [
  ['Industrial instrumentation', 'B2B manufacturing'],
  ['Footwear and fashion retail', 'E-commerce'],
  ['Renewable energy', 'B2B'],
  ['Healthcare marketing', 'Pharma'],
  ['Supply chain automation', 'B2B manufacturing'],
  ['E-commerce', 'D2C brands'],
  ['SaaS', 'Technology'],
];

/** Accounts that take delivery work in the onboarding flow get linked logins. */
const LOGIN_TEAMS = new Set(['Client Servicing', 'Operations', 'SEO', 'Content', 'Technical', 'Outreach', 'Quality Assurance']);

export const SHOWCASE_CLIENTS = [
  { name: 'Tempsens', brand: 'Tempsens', industry: 'Industrial temperature measurement and instrumentation', service: 'B2B SEO and technical content', tasks: [{ name: 'Product category page optimisation', team: 'SEO', quantity: 8 }, { name: 'Technical application articles', team: 'Content', quantity: 4 }, { name: 'Industry directory and PR backlinks', team: 'Outreach', quantity: 10 }, { name: 'Technical SEO health check', team: 'Technical', quantity: 1 }] },
  { name: 'Novo Shoes Group', brand: 'Novo Shoes Group', industry: 'Footwear and fashion retail (e-commerce)', service: 'E-commerce SEO and content', tasks: [{ name: 'Collection page optimisation', team: 'SEO', quantity: 12 }, { name: 'Style guide blog articles', team: 'Content', quantity: 6 }, { name: 'Fashion publication backlinks', team: 'Outreach', quantity: 15 }, { name: 'Product schema and speed fixes', team: 'Technical', quantity: 2 }] },
  { name: 'Sunsure Energy', brand: 'Sunsure Energy', industry: 'Renewable energy (solar and wind)', service: 'SEO and thought-leadership content', tasks: [{ name: 'Service and project page optimisation', team: 'SEO', quantity: 6 }, { name: 'Thought-leadership articles', team: 'Content', quantity: 4 }, { name: 'Energy media placements', team: 'Outreach', quantity: 8 }, { name: 'Technical SEO audit', team: 'Technical', quantity: 1 }] },
  { name: 'Newristics', brand: 'Newristics', industry: 'Healthcare marketing and behavioural science', service: 'B2B SEO and content marketing', tasks: [{ name: 'Solution page optimisation', team: 'SEO', quantity: 6 }, { name: 'Insight articles for pharma marketers', team: 'Content', quantity: 5 }, { name: 'Healthcare marketing backlinks', team: 'Outreach', quantity: 8 }, { name: 'Core Web Vitals fixes', team: 'Technical', quantity: 1 }] },
  { name: 'Godrej Koerber', brand: 'Godrej Koerber', industry: 'Supply chain and warehouse automation', service: 'B2B SEO and lead generation content', tasks: [{ name: 'Solution and industry page optimisation', team: 'SEO', quantity: 10 }, { name: 'Case-study style articles', team: 'Content', quantity: 4 }, { name: 'Logistics media backlinks', team: 'Outreach', quantity: 12 }, { name: 'Site migration SEO checks', team: 'Technical', quantity: 1 }] },
] as const;

/** 88 anonymized profiles: role-based labels and codes only (no names, emails or personal data). */
export function showcaseRoster(): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  let n = 0;
  for (const dept of DEPARTMENTS) {
    for (let i = 0; i < dept.size; i++) {
      n++;
      const isLead = !!dept.lead && i === 0;
      const title = isLead ? dept.lead![0] : dept.member[0];
      const seq = isLead ? '' : ` ${String(dept.lead ? i : i + 1).padStart(2, '0')}`;
      const industries = INDUSTRIES[n % INDUSTRIES.length];
      rows.push({
        name: `${title}${seq}`,
        team: dept.team,
        jobTitle: title,
        employeeCode: `OPS-${String(n).padStart(3, '0')}`,
        officialEmail: `ops-${String(n).padStart(3, '0')}@${SHOWCASE_DOMAIN}`,
        skills: [...dept.skills.slice(i % 2, (i % 2) + 3), ...(i % 3 === 0 ? [dept.skills[dept.skills.length - 1]] : [])],
        weeklyCapacityHours: n % 7 === 0 ? 32 : 40,
        industries,
      });
    }
  }
  return rows;
}

export function showcaseDepartments(): { team: string; size: number }[] {
  return DEPARTMENTS.map((d) => ({ team: d.team, size: d.size }));
}

export function createShowcaseDB(): DB {
  const roster = showcaseRoster();
  const pilot = SHOWCASE_CLIENTS.map((c) => ({ name: c.name, brand: c.brand, service: c.service, tasks: c.tasks.map((t) => ({ ...t })) }));
  const db = createLocalDemoDB(pilot, roster);
  const agency = db.agencies[0];
  const at = new Date().toISOString();
  agency.industry = 'Digital marketing and SEO agency';
  agency.plan = 'Showcase';

  // Roster rows keep their anonymized profile data (createLocalDemoDB stores name/team/title/code/email/skills/capacity).
  const source = new Map(roster.map((r) => [String(r.employeeCode), r]));
  for (const row of db.employeeRoster || []) {
    const r = source.get(row.employeeCode || '');
    if (r) row.industries = r.industries as string[];
  }

  // Link the existing fictional test logins to one profile each in their department.
  const used = new Set<string>();
  const ROLE_TEAM: Partial<Record<RoleKey, string>> = { account_manager: 'Client Servicing', project_manager: 'Operations', seo_exec: 'SEO', content_exec: 'Content', tech_exec: 'Technical', outreach_exec: 'Outreach', reddit_exec: 'Reddit', scrub_exec: 'scrub', qa_exec: 'Quality Assurance', finance_exec: 'Finance & Administration', people_exec: 'People & Culture' };
  const testUsers = db.users.filter((u) => u.agencyId === agency.id && u.email.endsWith('@sample.sutram.invalid') && ROLE_TEAM[u.role]);
  for (const u of testUsers) {
    const row = [...(db.employeeRoster || [])].reverse().find((x) => x.team === ROLE_TEAM[u.role] && !used.has(x.id) && !/Lead|Leader/.test(x.jobTitle));
    if (!row) continue;
    used.add(row.id);
    u.employeeId = row.id;
    u.skills = row.skills;
    u.weeklyCapacityHours = row.weeklyCapacityHours;
    u.industries = row.industries;
    u.designation = `${row.jobTitle} (test login)`;
    u.department = row.team;
    u.teamId = db.teams.find((t) => t.agencyId === agency.id && t.name === row.team)?.id || u.teamId;
  }

  // Linked local logins for the remaining delivery staff, so allocation can use the whole team.
  const roleFor = (team: string, title: string): RoleKey | null => {
    const dept = DEPARTMENTS.find((d) => d.team === team);
    if (!dept) return null;
    if (dept.lead && title === dept.lead[0]) return dept.lead[1];
    return dept.member[1];
  };
  for (const row of db.employeeRoster || []) {
    if (used.has(row.id) || !LOGIN_TEAMS.has(row.team)) continue;
    const role = roleFor(row.team, row.jobTitle);
    if (!role) continue;
    const user: User = {
      id: uid('showcase_user'), createdAt: at, updatedAt: at, createdBy: null, updatedBy: null,
      agencyId: agency.id, clientId: null, companyId: null,
      name: row.name, email: row.officialEmail!, demoPassword: DEMO_PASSWORD, role,
      employeeCode: row.employeeCode || null, employeeId: row.id, designation: row.jobTitle, department: row.team,
      teamId: db.teams.find((t) => t.agencyId === agency.id && t.name === row.team)?.id || null,
      managerId: null, phone: '', active: true, color: '#c81020',
      skills: row.skills, weeklyCapacityHours: row.weeklyCapacityHours, industries: row.industries,
    };
    db.users.push(user);
  }

  // Reference clients: real names supplied for the showcase; scope and numbers are illustrative.
  for (const c of SHOWCASE_CLIENTS) {
    const company = db.companies.find((x) => x.agencyId === agency.id && x.name === c.brand);
    const project = db.projects.find((x) => x.agencyId === agency.id && x.productName === c.brand);
    if (company) company.industry = c.industry;
    if (project) {
      project.industry = c.industry;
      project.description = `${c.brand} reference client profile. ${SHOWCASE_LABEL}. Scope, quantities, tasks and billing are examples, not contract terms.`;
    }
  }
  db.activity.push({ id: uid('activity'), at, userId: db.users.find((u) => u.role === 'super_admin' && u.agencyId === agency.id)?.id || null, action: 'Initialized Opositive showcase', entity: 'agency', entityId: agency.id, projectId: null, details: `${SHOWCASE_LABEL}. 88 anonymized profiles across 18 departments; 5 reference clients.` });
  return db;
}
