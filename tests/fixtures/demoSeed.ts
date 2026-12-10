// DEMONSTRATION DATA. All companies, people, URLs and figures are fictional.
// The seed is produced by replaying the real services month by month with a controlled clock,
// so every number obeys the same business rules as live usage.
import type { Agency, DB, User, Team, RoleKey, TeamKey, SowDeliverable, Task, ID, Month, Project, Ownership, EvidenceRequirement } from '../../src/core/types.ts';
import { MemoryAdapter, swapStore, restoreStore, getDB, transact, setFastTransactions } from '../../src/data/store.ts';
import * as S from '../../src/data/services.ts';
import { setNow, now, toISODate, addMonths, monthDay, monthEnd, addDays, pad, currentMonth, monthOf } from '../../src/core/util.ts';
import { isOpenTask, deliverableStats, backlogStats } from '../../src/core/calc.ts';
import { emptyDB } from '../../src/data/empty.ts';

export const DEMO_PASSWORD = 'Demo@123';

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COLORS = ['#2563EB', '#7C3AED', '#0891B2', '#DB2777', '#EA580C', '#16A34A', '#9333EA', '#0D9488'];

type Spec = [id: string, name: string, email: string, role: RoleKey, designation: string, dept: User['department'], team: string | null, manager: string | null, company?: string];
const PEOPLE: Spec[] = [
  ['u_admin', 'Aarav Mehta', 'admin@sutram.demo', 'super_admin', 'Super Admin', 'Management', null, null],
  ['u_mgmt', 'Nisha Kapoor', 'director@sutram.demo', 'super_admin', 'Super Admin', 'Management', 't_mgmt', null],
  ['u_am1', 'Rohan Verma', 'rohan.am@sutram.demo', 'account_manager', 'Senior Account Manager', 'Account Management', 't_am', 'u_mgmt'],
  ['u_am2', 'Priya Nair', 'priya.am@sutram.demo', 'account_manager', 'Account Manager', 'Account Management', 't_am', 'u_mgmt'],
  ['u_pm', 'Kabir Singh', 'kabir.pm@sutram.demo', 'project_manager', 'Project Manager', 'Account Management', 't_am', 'u_mgmt'],
  ['u_seotl', 'Ananya Rao', 'ananya.seo@sutram.demo', 'seo_tl', 'SEO Team Leader', 'SEO', 't_seo', 'u_pm'],
  ['u_contl', 'Vikram Joshi', 'vikram.content@sutram.demo', 'content_tl', 'Content Team Leader', 'Content', 't_content', 'u_pm'],
  ['u_techtl', 'Meera Iyer', 'meera.tech@sutram.demo', 'tech_tl', 'Technical SEO Lead', 'Technical', 't_tech', 'u_pm'],
  ['u_outtl', 'Arjun Malhotra', 'arjun.outreach@sutram.demo', 'outreach_tl', 'Outreach Team Leader', 'Outreach', 't_out', 'u_pm'],
  ['u_seo1', 'Sample Employee 01 Patel', 'sample.employee01.seo@sutram.demo', 'seo_exec', 'SEO Executive', 'SEO', 't_seo', 'u_seotl'],
  ['u_seo2', 'Rahul Gupta', 'rahul.seo@sutram.demo', 'seo_exec', 'SEO Executive', 'SEO', 't_seo', 'u_seotl'],
  ['u_con1', 'Ishita Das', 'ishita.content@sutram.demo', 'content_exec', 'Content Writer', 'Content', 't_content', 'u_contl'],
  ['u_con2', 'Dev Khanna', 'dev.content@sutram.demo', 'content_exec', 'Content Writer', 'Content', 't_content', 'u_contl'],
  ['u_tech1', 'Farhan Ali', 'farhan.tech@sutram.demo', 'tech_exec', 'Technical SEO Executive', 'Technical', 't_tech', 'u_techtl'],
  ['u_out1', 'Kavya Reddy', 'kavya.outreach@sutram.demo', 'outreach_exec', 'Outreach Executive', 'Outreach', 't_out', 'u_outtl'],
  ['u_out2', 'Siddharth Jain', 'sid.outreach@sutram.demo', 'outreach_exec', 'Outreach Executive', 'Outreach', 't_out', 'u_outtl'],
  ['u_qa', 'Tanvi Shah', 'tanvi.qa@sutram.demo', 'qa_exec', 'QA Executive', 'QA', 't_qa', 'u_pm'],
  ['u_qa2', 'Manish Kulkarni', 'manish.qa@sutram.demo', 'qa_exec', 'QA Executive', 'QA', 't_qa', 'u_pm'],
  ['u_fin', 'Pooja Bansal', 'pooja.finance@sutram.demo', 'finance_exec', 'Finance Executive', 'Finance', 't_fin', 'u_mgmt'],
  ['u_cl_auto', 'Sample Client Contact 01 Sharma', 'client@autonova.demo', 'client_admin', 'Head of Marketing', 'Client', null, null, 'c_auto'],
  ['u_cl_auto2', 'Amit Bose', 'viewer@autonova.demo', 'client_viewer', 'Marketing Analyst', 'Client', null, null, 'c_auto'],
  ['u_cl_urban', 'Rhea Fernandes', 'client@urbanstay.demo', 'client_admin', 'Brand Manager', 'Client', null, null, 'c_urban'],
  ['u_cl_pet', 'Karan Oberoi', 'client@petwell.demo', 'client_admin', 'Growth Lead', 'Client', null, null, 'c_pet'],
  ['u_cl_elev', 'Sanjana Pillai', 'client@elevate.demo', 'client_admin', 'Marketing Director', 'Client', null, null, 'c_elev'],
  ['u_cl_mer', 'Harsh Vardhan', 'client@meridian.demo', 'client_admin', 'CMO', 'Client', null, null, 'c_mer'],
];

const TEAMS: [string, string, TeamKey, string | null][] = [
  ['t_mgmt', 'Leadership', 'Management', 'u_mgmt'],
  ['t_am', 'Account Management', 'Account Management', 'u_pm'],
  ['t_seo', 'SEO Team', 'SEO', 'u_seotl'],
  ['t_content', 'Content Team', 'Content', 'u_contl'],
  ['t_tech', 'Technical SEO Team', 'Technical', 'u_techtl'],
  ['t_out', 'Outreach & Digital PR', 'Outreach', 'u_outtl'],
  ['t_qa', 'Quality Assurance', 'QA', null],
  ['t_fin', 'Finance', 'Finance', null],
];

const COMPANIES: [string, string, string, string, string][] = [
  ['c_auto', 'AutoNova Mobility Pvt. Ltd.', 'Automotive', 'Pune', 'Maharashtra'],
  ['c_urban', 'Stayward Hospitality Pvt. Ltd.', 'Hospitality', 'Goa', 'Goa'],
  ['c_pet', 'PetWell Technologies Pvt. Ltd.', 'Pet Care Technology', 'Bengaluru', 'Karnataka'],
  ['c_elev', 'Elevate Group Ltd.', 'Real Estate & Education', 'Gurugram', 'Haryana'],
  ['c_mer', 'Meridian Holdings Pvt. Ltd.', 'Financial Services & Healthcare', 'Mumbai', 'Maharashtra'],
];

const EXECS: Record<string, string[]> = { SEO: ['u_seo1', 'u_seo2'], Content: ['u_con1', 'u_con2'], Technical: ['u_tech1'], Outreach: ['u_out1', 'u_out2'] };
const LEADS: Record<string, string> = { SEO: 'u_seotl', Content: 'u_contl', Technical: 'u_techtl', Outreach: 'u_outtl' };

type D = [name: string, qty: number, team: TeamKey, ownership: Ownership, evidence: EvidenceRequirement, criteria: string];
interface ProjSpec {
  key: string; product: string; company: string; industry: string; model: string; site: string; am: string; city: string; state: string;
  services: string[]; sow: D[]; retainer: number; billing: 'Prepaid' | 'Postpaid'; founder: string; audience: string; objectives: string;
  closeLast: boolean; status: 'Active' | 'Pending Approval' | 'Draft'; competitors: [string, string][]; contact: [string, string, string];
}

// Fictional brand rules used by the AI QA Gate demo.
const BRAND_RULES: Record<string, string> = {
  p_auto: `Voice: confident, friendly and plain-spoken. Talk to first-time buyers like a helpful friend, not a salesperson.
Always write "AutoNova" (capital A and N), never "Autonova" or "Auto Nova".
Use "EV" after spelling out "electric vehicle" once.
Never promise exact range, savings or prices. Say "up to" and point to the official spec sheet.
Do not name or criticise competitors (DriveSpark Auto, VoltWheels).
No superlatives we cannot prove: avoid "best", "cheapest", "#1".
Every post ends with a call to action to book a test drive at an AutoNova showroom.
Use Indian English spelling (colour, kilometre) and rupee amounts written as ₹.`,
  p_urban: `Voice: warm, relaxed and sensory, like a well-travelled friend. Second person ("you").
Always mention that guests book direct at urbanstay.example for the best rate.
Never use the words "cheap" or "budget"; say "great value".
No claims about weather, festival dates or prices without "check before you travel".
Use Indian English spelling.`,
  p_pet: `Voice: caring, practical and calm. Never fear-based.
All health advice must say it was reviewed by a PetWell vet and must recommend seeing a vet for symptoms.
Never recommend medicine doses.
Refer to owners as "pet parents".
Mention the PetWell app once, naturally; no hard sell.`,
  p_bright: `Voice: encouraging and exam-focused. Short paragraphs for mobile readers.
Never guarantee ranks, marks or selection.
Cite the official exam body for dates and syllabus.
Call to action: free mock test on brightpath.example.`,
  p_fin: `Voice: expert, concise, B2B. Write for CFOs: numbers, outcomes, no hype.
Never give tax or legal advice; recommend consulting a qualified advisor.
Write "accounts payable (AP)" on first use.
No unverified ROI figures.`,
  p_care: `Voice: reassuring, clear and clinically accurate. Plain language at a Class 8 reading level.
Every medical article must be reviewed by a CarePlus doctor and say so.
Never diagnose or promise outcomes; recommend booking a consultation.
No before/after claims.`,
};

const REPORTS: D[] = [['Monthly Reports', 1, 'Account Management', 'Agency', 'Report File', 'Final PDF/PPT shared with client']];
const PROJECTS: ProjSpec[] = [
  {
    key: 'p_auto', product: 'AutoNova Motors', company: 'c_auto', industry: 'Automotive', model: 'B2C – Dealership network', site: 'https://www.autonovamotors.example', am: 'u_am1',
    city: 'Pune', state: 'Maharashtra', founder: 'Vivek Nanda', audience: 'First-time car buyers and EV switchers aged 25–40', objectives: 'Grow organic test-drive bookings by 30%; win AI Overview citations for EV comparison queries',
    services: ['Traditional SEO', 'Technical SEO', 'Content Marketing', 'Link Building', 'Guest Posting', 'GEO', 'AI Listicles'],
    sow: [
      ['Blog Content', 8, 'Content', 'Agency', 'URL', 'Published on blog, internally linked, meta set'],
      ['Backlinks', 20, 'SEO', 'Agency', 'URL', 'Live, indexed, DA 30+, do-follow'],
      ['Guest Posts', 6, 'Outreach', 'Agency', 'URL', 'Published on approved publisher with brand link'],
      ['Meta Tag Suggestions', 10, 'SEO', 'Agency', 'Document', 'Recommendation sheet shared'],
      ['Technical Implementation', 5, 'Technical', 'Client', 'Before/After', 'Fix verified live with before/after proof'],
      ['AI Listicles', 4, 'SEO', 'Agency', 'URL', 'Brand placed in top-3 of a live listicle'],
      ['Weekly Reports', 4, 'Account Management', 'Agency', 'Report File', 'Weekly update shared'],
      ...REPORTS,
    ],
    retainer: 185000, billing: 'Prepaid', closeLast: false, status: 'Active', competitors: [['DriveSpark Auto', 'https://www.drivesparkauto.example'], ['VoltWheels', 'https://www.voltwheels.example']],
    contact: ['Sample Client Contact 01 Sharma', 'Head of Marketing', 'client@autonova.demo'],
  },
  {
    key: 'p_urban', product: 'UrbanStay Hospitality', company: 'c_urban', industry: 'Hospitality', model: 'B2C – Boutique hotels', site: 'https://www.urbanstay.example', am: 'u_am2',
    city: 'Panaji', state: 'Goa', founder: 'Lisa D\'Souza', audience: 'Domestic leisure travellers and remote workers', objectives: 'Increase direct bookings and local pack visibility in 6 cities',
    services: ['Local SEO', 'Content Marketing', 'Reddit Marketing'],
    sow: [
      ['Blog Content', 6, 'Content', 'Agency', 'URL', 'Published destination guide'],
      ['Local Citations', 15, 'SEO', 'Agency', 'URL', 'Live NAP-consistent citation'],
      ['GBP Posts', 8, 'SEO', 'Agency', 'URL', 'Post live on Google Business Profile'],
      ['Reddit Activities', 10, 'Outreach', 'Agency', 'URL', 'Live helpful thread/comment, no spam flags'],
      ...REPORTS,
    ],
    retainer: 120000, billing: 'Postpaid', closeLast: false, status: 'Active', competitors: [['CoastNest Stays', 'https://www.coastnest.example']],
    contact: ['Rhea Fernandes', 'Brand Manager', 'client@urbanstay.demo'],
  },
  {
    key: 'p_pet', product: 'PetWell Technologies', company: 'c_pet', industry: 'Pet Care Technology', model: 'D2C app + subscriptions', site: 'https://www.petwell.example', am: 'u_am1',
    city: 'Bengaluru', state: 'Karnataka', founder: 'Karan Oberoi', audience: 'Urban pet parents', objectives: 'Grow app installs from organic search and app stores',
    services: ['ASO', 'Traditional SEO', 'Content Marketing', 'Link Building'],
    sow: [
      ['Blog Content', 10, 'Content', 'Agency', 'URL', 'Vet-reviewed article published'],
      ['Backlinks', 15, 'SEO', 'Agency', 'URL', 'Live, indexed link'],
      ['ASO Updates', 2, 'SEO', 'Shared', 'Document', 'Listing copy & keyword set delivered'],
      ['Meta Tag Suggestions', 8, 'SEO', 'Agency', 'Document', 'Recommendation sheet shared'],
      ...REPORTS,
    ],
    retainer: 140000, billing: 'Prepaid', closeLast: true, status: 'Active', competitors: [['PawPal', 'https://www.pawpal.example'], ['Tailwise', 'https://www.tailwise.example']],
    contact: ['Karan Oberoi', 'Growth Lead', 'client@petwell.demo'],
  },
  {
    key: 'p_elev', product: 'Elevate Realty', company: 'c_elev', industry: 'Real Estate', model: 'B2C – Residential projects', site: 'https://www.elevaterealty.example', am: 'u_am2',
    city: 'Gurugram', state: 'Haryana', founder: 'Rajat Sethi', audience: 'Home buyers in NCR', objectives: 'Rank micro-market location pages; generate site-visit leads',
    services: ['Local SEO', 'Technical SEO', 'Link Building'],
    sow: [
      ['Backlinks', 25, 'SEO', 'Agency', 'URL', 'Live, relevant real-estate link'],
      ['Location Pages', 4, 'Content', 'Agency', 'URL', 'Page live and indexed'],
      ['Technical Audit Fixes', 6, 'Technical', 'Shared', 'Before/After', 'Fix verified in crawl'],
      ...REPORTS,
    ],
    retainer: 160000, billing: 'Postpaid', closeLast: true, status: 'Active', competitors: [['SkyNest Homes', 'https://www.skynest.example']],
    contact: ['Sanjana Pillai', 'Marketing Director', 'client@elevate.demo'],
  },
  {
    key: 'p_bright', product: 'BrightPath Academy', company: 'c_elev', industry: 'Education', model: 'B2C – Online courses', site: 'https://www.brightpath.example', am: 'u_am1',
    city: 'Gurugram', state: 'Haryana', founder: 'Meenal Arora', audience: 'Competitive-exam aspirants and parents', objectives: 'Own exam-prep answer boxes and AI answers',
    services: ['Content Marketing', 'AEO', 'AI Listicles', 'Guest Posting'],
    sow: [
      ['Blog Content', 12, 'Content', 'Agency', 'URL', 'Published, SME-reviewed'],
      ['FAQ Schema Implementation', 4, 'Technical', 'Agency', 'Before/After', 'Valid in Rich Results Test'],
      ['AI Listicles', 6, 'SEO', 'Agency', 'URL', 'Brand listed in live listicle'],
      ['Guest Posts', 4, 'Outreach', 'Agency', 'URL', 'Published on edu publisher'],
      ['Weekly Reports', 4, 'Account Management', 'Agency', 'Report File', 'Weekly update shared'],
      ...REPORTS,
    ],
    retainer: 150000, billing: 'Prepaid', closeLast: true, status: 'Active', competitors: [['RankUp Classes', 'https://www.rankup.example']],
    contact: ['Sanjana Pillai', 'Marketing Director', 'client@elevate.demo'],
  },
  {
    key: 'p_fin', product: 'FinEdge Solutions', company: 'c_mer', industry: 'Fintech', model: 'B2B SaaS', site: 'https://www.finedge.example', am: 'u_am1',
    city: 'Mumbai', state: 'Maharashtra', founder: 'Harsh Vardhan', audience: 'CFOs and finance teams at mid-market companies', objectives: 'Pipeline from organic + GEO visibility for “AP automation” category',
    services: ['Traditional SEO', 'GEO', 'Digital PR', 'Link Building'],
    sow: [
      ['Blog Content', 6, 'Content', 'Agency', 'URL', 'Compliance-reviewed and published'],
      ['Digital PR Placements', 3, 'Outreach', 'Agency', 'URL', 'Live coverage in tier-1/2 publication'],
      ['Backlinks', 12, 'SEO', 'Agency', 'URL', 'Live, indexed link'],
      ['Meta Tag Suggestions', 10, 'SEO', 'Agency', 'Document', 'Recommendation sheet shared'],
      ...REPORTS,
    ],
    retainer: 210000, billing: 'Prepaid', closeLast: false, status: 'Active', competitors: [['LedgerLoop', 'https://www.ledgerloop.example'], ['PayFlux', 'https://www.payflux.example']],
    contact: ['Harsh Vardhan', 'CMO', 'client@meridian.demo'],
  },
  {
    key: 'p_green', product: 'GreenFuel Energy', company: 'c_auto', industry: 'Energy', model: 'B2B/B2C – EV charging', site: 'https://www.greenfuel.example', am: 'u_am2',
    city: 'Pune', state: 'Maharashtra', founder: 'Vivek Nanda', audience: 'Fleet operators and EV owners', objectives: 'Launch organic presence for charging network',
    services: ['Traditional SEO', 'Local SEO', 'Content Marketing'],
    sow: [['Blog Content', 6, 'Content', 'Agency', 'URL', 'Published'], ['Local Citations', 20, 'SEO', 'Agency', 'URL', 'Live citation'], ...REPORTS],
    retainer: 110000, billing: 'Postpaid', closeLast: false, status: 'Pending Approval', competitors: [['ChargeGrid', 'https://www.chargegrid.example']],
    contact: ['Sample Client Contact 01 Sharma', 'Head of Marketing', 'client@autonova.demo'],
  },
  {
    key: 'p_care', product: 'CarePlus Healthcare', company: 'c_mer', industry: 'Healthcare', model: 'B2C – Clinics', site: 'https://www.careplus.example', am: 'u_am1',
    city: 'Mumbai', state: 'Maharashtra', founder: 'Dr. Asha Menon', audience: 'Patients searching for specialists nearby', objectives: 'Local visibility for 12 clinics',
    services: ['Local SEO', 'Content Marketing'],
    sow: [], retainer: 0, billing: 'Postpaid', closeLast: false, status: 'Draft', competitors: [], contact: ['Harsh Vardhan', 'CMO', 'client@meridian.demo'],
  },
];

function at(month: Month, day: number, hour = 10, minute = 0): void {
  setNow(`${monthDay(month, day)}T${pad(hour)}:${pad(minute)}:00`);
}

export function buildDemoDB(realNow: Date = new Date()): DB {
  const fixture = emptyDB();
  const timestamp = new Date(realNow).toISOString();
  const agency: Agency = {
    id: 'agency_fixture', createdAt: timestamp, updatedAt: timestamp, createdBy: null, updatedBy: null, agencyId: null,
    name: 'Fictional Test Agency', legalName: 'Fictional Test Agency Ltd', website: 'https://agency.example', industry: 'Test Data',
    administratorName: 'Test Administrator', workEmail: 'admin@sutram.demo', phone: '', country: 'India', timeZone: 'Asia/Kolkata',
    currency: 'INR', logoDataUrl: '', plan: 'Trial', status: 'Active',
  };
  fixture.agencies.push(agency);
  const prev = swapStore(new MemoryAdapter(), fixture);
  setFastTransactions(true);
  try {
    seedInto(realNow);
    const db = getDB();
    finalize(db, realNow);
    return structuredClone(db);
  } finally {
    setFastTransactions(false);
    setNow(null);
    restoreStore(prev);
  }
}

function seedInto(realNow: Date) {
  const r = rng(20261202);
  const M0 = `${realNow.getFullYear()}-${pad(realNow.getMonth() + 1)}`;
  const M1 = addMonths(M0, -1);
  const M2 = addMonths(M0, -2);
  const M3 = addMonths(M0, -3);
  const setup = addMonths(M3, -1);
  at(setup, 2, 9);

  // ---- Bootstrap reference data (people, teams, companies) ----
  transact((db) => {
    const ts = now().toISOString();
    PEOPLE.forEach(([id, name, email, role, designation, dept, team, manager, company], i) => {
      db.users.push({
        id, name, email, role, designation, department: dept, teamId: team, managerId: manager, companyId: company || null, phone: `+91 98${pad(i)}0 ${pad(i * 7 % 100)}${pad(i * 3 % 100)}1`,
        agencyId: 'agency_fixture', clientId: company || null,
        active: true, employeeCode: company ? null : `GRW-${101 + i}`, demoPassword: DEMO_PASSWORD, color: COLORS[i % COLORS.length],
        createdAt: ts, updatedAt: ts, createdBy: 'u_admin', updatedBy: 'u_admin',
      });
    });
    db.counters.emp = 101 + PEOPLE.length;
    for (const [id, name, key, lead] of TEAMS) db.teams.push({ id, name, key, leadId: lead, description: `${name} (demo)`, agencyId: 'agency_fixture', createdAt: ts, updatedAt: ts, createdBy: 'u_admin', updatedBy: 'u_admin' });
    for (const [id, name, industry, city, state] of COMPANIES) db.companies.push({ id, name, industry, city, state, country: 'India', gstin: `27AAB${id.toUpperCase().slice(2, 6).padEnd(4, 'X')}1234Z5`, status: 'Active', agencyId: 'agency_fixture', createdAt: ts, updatedAt: ts, createdBy: 'u_admin', updatedBy: 'u_admin' });
    S.log(db, 'u_admin', 'Seeded demonstration data', 'system', null, null, 'Fictional sample agency');
  });
  S.createUser('u_admin', { name: 'Zoya Qureshi', email: 'zoya.seo@sutram.demo', role: 'seo_exec', designation: 'SEO Trainee', department: 'SEO', teamId: 't_seo', managerId: 'u_seotl', companyId: null, phone: '', demoPassword: DEMO_PASSWORD });

  // ---- Projects through the onboarding workflow ----
  const pid: Record<string, ID> = {};
  PROJECTS.forEach((ps, i) => {
    at(setup, 3 + i, 11);
    const company = COMPANIES.find((c) => c[0] === ps.company)!;
    const p = S.createProjectDraft(ps.am, {
      productName: ps.product, companyName: company[1], founderName: ps.founder, website: ps.site, industry: ps.industry, businessModel: ps.model,
      startDate: monthDay(addMonths(M3, -(i % 3) - 1), 1), city: ps.city, state: ps.state, country: 'India',
      description: `${ps.product} — ${ps.model}. Demo project.`, targetAudience: ps.audience, targetLocation: 'India', objectives: ps.objectives,
    });
    pid[ps.key] = p.id;
    transact((db) => {
      const pp = db.projects.find((x) => x.id === p.id)!;
      pp.demo = true;
      pp.brandGuidelines = BRAND_RULES[ps.key] || '';
    });
    S.saveOnboardingStep(ps.am, p.id, { step: 2, data: { contacts: [{ id: '', name: ps.contact[0], designation: ps.contact[1], email: ps.contact[2], phone: '+91 98200 11223', primary: true }] } });
    const teams = new Set(ps.sow.map((d) => d[2]));
    S.saveOnboardingStep(ps.am, p.id, {
      step: 3, data: {
        accountManagerId: ps.am, projectManagerId: 'u_pm', seoTlId: 'u_seotl', contentTlId: teams.has('Content') || ps.services.includes('Content Marketing') ? 'u_contl' : null,
        techTlId: teams.has('Technical') ? 'u_techtl' : null, outreachTlId: teams.has('Outreach') ? 'u_outtl' : null,
        memberIds: Array.from(teams).flatMap((t) => EXECS[t] || []),
      },
    });
    S.saveOnboardingStep(ps.am, p.id, { step: 4, data: { services: ps.services } });
    if (ps.status === 'Draft') return; // CarePlus: onboarding paused at step 5
    S.saveOnboardingStep(ps.am, p.id, {
      step: 5, data: { deliverables: ps.sow.map(([name, qty, team, ownership, evidence, criteria]) => ({ id: '', name, monthlyQty: qty, team, ownership, evidence, completionCriteria: criteria, frequency: name.startsWith('Weekly') ? 'Weekly' : 'Monthly' } as SowDeliverable)) },
    });
    S.saveOnboardingStep(ps.am, p.id, { step: 6, data: { competitors: ps.competitors.map(([n, u], k) => ({ id: '', name: n, url: u, category: k ? 'Indirect' : 'Direct', notes: '' })) } });
    S.saveOnboardingStep(ps.am, p.id, {
      step: 7, data: { retainer: ps.retainer, billingFrequency: 'Monthly', billingModel: ps.billing, agreementStart: monthDay(addMonths(M3, -1), 1), agreementEnd: monthDay(addMonths(M3, 11), 1), additionalBudget: i % 2 ? 25000 : 0, taxRate: 18, notes: 'Demo commercial terms' },
    });
    S.saveOnboardingStep(ps.am, p.id, { step: 8, data: {} });
    S.submitProjectForApproval(ps.am, p.id);
    if (ps.status === 'Active') {
      at(setup, 12 + i, 15);
      S.approveProject('u_mgmt', p.id, true, 'Onboarding complete');
    }
  });

  // Documents per project
  at(setup, 20, 12);
  for (const ps of PROJECTS.filter((x) => x.status === 'Active')) {
    const id = pid[ps.key];
    S.addDocument(ps.am, { projectId: id, name: 'Client Services Agreement', category: 'Client Agreement', url: '', fileName: 'services-agreement.pdf', fileSize: 482133, mime: 'application/pdf', clientVisible: false, approved: true });
    S.addDocument(ps.am, { projectId: id, name: 'Approved Scope of Work', category: 'Approved SOW', url: '', fileName: 'approved-sow.pdf', fileSize: 211874, mime: 'application/pdf', clientVisible: true, approved: true });
    S.addDocument(ps.am, { projectId: id, name: 'Commercial Proposal', category: 'Commercial Proposal', url: '', fileName: 'proposal.pdf', fileSize: 356002, mime: 'application/pdf', clientVisible: false, approved: true });
    S.addDocument(ps.am, { projectId: id, name: 'Keyword Universe', category: 'Supporting', url: 'https://docs.example/keyword-universe-' + ps.key, fileName: '', fileSize: 0, mime: '', clientVisible: true, approved: true });
  }

  const active = PROJECTS.filter((x) => x.status === 'Active');
  const projById = (key: string) => getDB().projects.find((p) => p.id === pid[key])!;

  // SOW revision for AutoNova effective M1 (version history demo)
  at(addMonths(M1, -1), 24, 16);
  const autoSow = getDB().sowVersions.find((s) => s.projectId === pid.p_auto && s.status === 'Approved')!;
  const revised = autoSow.deliverables.map((d) => (d.name === 'Blog Content' ? { ...d, monthlyQty: 10 } : d));
  S.saveSowDraft('u_am1', pid.p_auto, revised, 'Client upgraded content package: Blog Content 8 → 10 per month', M1);
  at(addMonths(M1, -1), 26, 11);
  S.approveSow('u_mgmt', getDB().sowVersions.find((s) => s.projectId === pid.p_auto && s.status === 'Draft')!.id);

  // ---- Month-by-month operations ----
  const months = [M3, M2, M1, M0];
  let urlSeq = 0;
  const evidenceFor = (t: Task, actor: ID) => {
    const p = getDB().projects.find((x) => x.id === t.projectId)!;
    const host = p.website.replace('https://www.', '');
    const slug = t.deliverableType.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    urlSeq++;
    if (t.evidenceRequirement === 'URL' || t.evidenceRequirement === 'Any') {
      S.addEvidence(actor, t.id, { kind: 'url', label: 'Live URL', url: t.deliverableType.match(/Backlink|Guest|Listicle|PR|Citation|Reddit/) ? `https://publisher${urlSeq % 37}.example/${slug}-${host.split('.')[0]}-${urlSeq}` : `https://www.${host}/${slug}-${urlSeq}`, fileName: '', fileSize: 0, mime: '' });
    } else if (t.evidenceRequirement === 'Before/After') {
      S.addEvidence(actor, t.id, { kind: 'file', label: 'Before screenshot', url: '', fileName: `before-${urlSeq}.png`, fileSize: 184000, mime: 'image/png' });
      S.addEvidence(actor, t.id, { kind: 'file', label: 'After screenshot', url: '', fileName: `after-${urlSeq}.png`, fileSize: 191000, mime: 'image/png' });
    } else {
      const ext = t.evidenceRequirement === 'Report File' ? 'pdf' : 'xlsx';
      S.addEvidence(actor, t.id, { kind: 'file', label: t.evidenceRequirement === 'Report File' ? 'Final report' : 'Recommendation sheet', url: '', fileName: `${slug}-${urlSeq}.${ext}`, fileSize: 96000 + urlSeq * 13, mime: ext === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }
  };

  const allocate = (ps: ProjSpec, month: Month, day: number) => {
    const db = getDB();
    const p = projById(ps.key);
    const dep = db.deployments.find((d) => d.projectId === p.id && d.month === month)!;
    for (const d of db.deliverables.filter((x) => x.deploymentId === dep.id)) {
      const s = deliverableStats(getDB(), d);
      if (!s.unallocated) continue;
      at(month, day, 10 + (r() * 6) | 0, (r() * 59) | 0);
      if (d.team === 'Account Management') {
        S.createTask(ps.am, { projectId: p.id, sourceKind: 'deliverable', sourceId: d.id, title: `${d.name} – ${ps.product}`, description: d.completionCriteria, assigneeId: ps.am, startDate: monthDay(month, 1), dueDate: d.dueDate, priority: 'Medium', quantity: s.unallocated, dependencyNA: true, dependencyIds: [] });
        continue;
      }
      const execs = EXECS[d.team];
      const lead = LEADS[d.team];
      const n = s.unallocated >= 10 ? 3 : s.unallocated >= 4 ? 2 : 1;
      const parts = Array.from({ length: n }, (_, k) => Math.floor(s.unallocated / n) + (k < s.unallocated % n ? 1 : 0));
      parts.forEach((q, k) => {
        S.createTask(lead, {
          projectId: p.id, sourceKind: 'deliverable', sourceId: d.id, title: `${d.name} (${q}) – ${ps.product}`, description: `Deliver ${q} × ${d.name}. Criteria: ${d.completionCriteria}`,
          assigneeId: execs[(k + month.length + ps.key.length) % execs.length], startDate: monthDay(month, 1), dueDate: monthDay(month, k ? 28 : 22 - (r() * 6 | 0)),
          priority: r() < 0.2 ? 'High' : r() < 0.1 ? 'Urgent' : 'Medium', quantity: q, dependencyNA: true, dependencyIds: [],
        });
      });
    }
    // Backlog allocations (carried-forward work)
    for (const b of getDB().backlog.filter((x) => x.projectId === p.id && (x.status === 'Open' || x.status === 'In Progress'))) {
      const s = backlogStats(getDB(), b);
      if (!s.unallocated) continue;
      at(month, day, 15, 30);
      const assignee = b.team === 'Account Management' ? ps.am : EXECS[b.team][0];
      S.createTask(b.team === 'Account Management' ? ps.am : LEADS[b.team], { projectId: p.id, sourceKind: 'backlog', sourceId: b.id, title: `Backlog: ${b.deliverableName} (${s.unallocated}) from ${b.originalMonth}`, description: 'Carried-forward work', assigneeId: assignee, startDate: monthDay(month, day), dueDate: monthDay(month, 15), priority: 'High', quantity: s.unallocated, dependencyNA: true, dependencyIds: [] });
    }
  };

  /** Simulate a month of execution. `mode` decides how far each task gets. */
  const work = (ps: ProjSpec, month: Month, mode: 'closed' | 'open') => {
    const p = projById(ps.key);
    const tasks = getDB().tasks.filter((t) => t.projectId === p.id && t.month === month && isOpenTask(t));
    tasks.forEach((t0, idx) => {
      const x = r();
      const actor = t0.assigneeId!;
      const subDay = 8 + ((idx * 3 + (r() * 14)) | 0) % 18;
      let outcome: 'approve' | 'reject-approve' | 'pending-qa' | 'rework' | 'progress' | 'idle';
      if (mode === 'closed') outcome = x < 0.72 ? 'approve' : x < 0.86 ? 'reject-approve' : x < 0.93 ? 'progress' : 'idle';
      else outcome = x < 0.36 ? 'approve' : x < 0.46 ? 'reject-approve' : x < 0.66 ? 'pending-qa' : x < 0.76 ? 'rework' : x < 0.92 ? 'progress' : 'idle';
      if (outcome === 'idle') return;
      const status = () => getDB().tasks.find((t) => t.id === t0.id)!.status;
      if (status() !== 'Submitted for QA') {
        at(month, Math.max(2, subDay - 5), 11, (r() * 50) | 0);
        if (status() !== 'In Progress') S.changeTaskStatus(actor, t0.id, 'In Progress');
        if (outcome === 'progress') return;
        at(month, subDay, 12, (r() * 50) | 0);
        evidenceFor(getDB().tasks.find((t) => t.id === t0.id)!, actor);
        S.submitForQA(actor, t0.id);
      }
      if (outcome === 'pending-qa' || outcome === 'progress') return;
      const reviewer = idx % 2 ? 'u_qa' : 'u_qa2';
      at(month, Math.min(subDay + 1, 28), 15, (r() * 50) | 0);
      if (outcome === 'reject-approve' || outcome === 'rework') {
        S.reviewTask(reviewer, t0.id, r() < 0.5 ? 'Rework Required' : 'Rejected', ['Anchor text over-optimised; use branded anchor.', 'Link is no-follow; criteria require do-follow.', 'Missing internal links and meta description.', 'Screenshot does not show the after state.', 'Publisher DA below 30.'][(idx + month.length) % 5], false);
        if (outcome === 'rework') return;
        at(month, Math.min(subDay + 2, 28), 11, 20);
        S.changeTaskStatus(actor, t0.id, 'In Progress');
        S.submitForQA(actor, t0.id, 'Corrections made as per QA feedback');
        at(month, Math.min(subDay + 3, 28), 16, 5);
      }
      S.reviewTask(reviewer, t0.id, 'Approved', 'Meets completion criteria.', true);
    });
  };

  for (const month of months) {
    const isCurrent = month === M0;
    for (const [i, ps] of active.entries()) {
      const prevMonth = addMonths(month, -1);
      const prevDep = getDB().deployments.find((d) => d.projectId === pid[ps.key] && d.month === prevMonth);
      // Close previous month (always for older months; for M1 only for some projects)
      if (prevDep && prevDep.status === 'Deployed' && (prevMonth !== M1 || ps.closeLast)) {
        if (isCurrent) setNow(new Date(Math.min(realNow.getTime() - 3 * 3600000 + i * 60000, new Date(`${monthDay(M0, 1)}T12:00:00`).getTime() + i * 60000)));
        else at(month, 1, 8, i);
        const pend = getDB().tasks.filter((t) => t.projectId === pid[ps.key] && t.month === prevMonth && t.status === 'Submitted for QA').length;
        S.closeMonth(ps.am, pid[ps.key], prevMonth, pend ? `${pend} task(s) pending QA carried forward. Delays mainly from client approvals.` : 'All planned work reconciled; remaining items carried forward with reasons.');
      }
      if (isCurrent && !ps.closeLast) continue; // these wait for closure before deployment (automation drafts them)
      if (isCurrent) setNow(new Date(Math.min(realNow.getTime() - 2 * 3600000 + i * 60000, new Date(`${monthDay(M0, 1)}T14:00:00`).getTime() + i * 60000)));
      else at(month, 1, 9, 30 + i);
      const dep = S.generateDeploymentDraft(ps.am, pid[ps.key], month);
      // Small planned variance with a reason (demo of variance flag)
      if (month === M1 && ps.key === 'p_fin') {
        const d = getDB().deliverables.find((x) => x.deploymentId === dep.id && x.name === 'Backlinks')!;
        S.updateMonthlyDeliverable(ps.am, d.id, { plannedQty: 10, varianceReason: 'Client paused link building for 1 week during site migration' });
      }
      if (month === M1 && ps.key === 'p_auto') {
        S.addAdhocDeliverable(ps.am, dep.id, { name: 'Diwali Landing Page Copy', plannedQty: 1, team: 'Content', ownership: 'Agency', evidence: 'Document', dueDate: monthDay(M1, 12), reason: 'Client requested festive campaign page (outside SOW)' });
      }
      S.deployMonth(ps.am, dep.id, 'Deployed per approved SOW');
      if (isCurrent) {
        setNow(new Date(Math.min(realNow.getTime() - 3600000 + i * 60000, new Date(`${monthDay(M0, 1)}T16:00:00`).getTime() + i * 60000)));
        const db = getDB();
        const ds = db.deliverables.filter((x) => x.deploymentId === dep.id);
        // Allocate roughly half the deliverables on day 1, leaving the rest for the demo.
        for (const [k, d] of ds.entries()) {
          if (k === ds.length - 2) continue; // leave one unallocated for the live demo
          if (d.team === 'Account Management') continue;
          const t = S.createTask(LEADS[d.team], { projectId: pid[ps.key], sourceKind: 'deliverable', sourceId: d.id, title: `${d.name} (${d.plannedQty}) – ${ps.product}`, description: d.completionCriteria, assigneeId: EXECS[d.team][k % EXECS[d.team].length], startDate: monthDay(M0, 1), dueDate: monthDay(M0, 18 + k), priority: k === 0 ? 'High' : 'Medium', quantity: d.plannedQty, dependencyNA: true, dependencyIds: [] });
          if (k % 2 === 0) S.changeTaskStatus(t.assigneeId!, t.id, 'In Progress');
        }
        for (const b of getDB().backlog.filter((x) => x.projectId === pid[ps.key] && x.status === 'Open' && x.team !== 'Account Management').slice(0, 2)) {
          const s = backlogStats(getDB(), b);
          if (s.unallocated) S.createTask(LEADS[b.team], { projectId: pid[ps.key], sourceKind: 'backlog', sourceId: b.id, title: `Backlog: ${b.deliverableName} (${s.unallocated}) from ${b.originalMonth}`, description: 'Carried-forward work', assigneeId: EXECS[b.team][1] || EXECS[b.team][0], startDate: monthDay(M0, 1), dueDate: monthDay(M0, 10), priority: 'High', quantity: s.unallocated, dependencyNA: true, dependencyIds: [] });
        }
        continue;
      }
      allocate(ps, month, 2);
      work(ps, month, month === M1 && !ps.closeLast ? 'open' : month === M1 ? 'closed' : 'closed');
    }
  }

  // ---- Dependencies (mix of internal / client / third-party; some overdue) ----
  const taskOn = (key: string, name: string) => getDB().tasks.find((t) => t.projectId === pid[key] && t.deliverableType === name && isOpenTask(t));
  const dep = (key: string, when: string, input: Omit<S.DependencyInput, 'projectId'>, then?: (id: ID) => void) => {
    setNow(when);
    const d = S.createDependency(projById(key).team.accountManagerId!, { ...input, projectId: pid[key] });
    then?.(d.id);
    return d;
  };
  const techTask = taskOn('p_auto', 'Technical Implementation');
  dep('p_auto', `${monthDay(M1, 6)}T10:00:00`, { taskIds: techTask ? [techTask.id] : [], type: 'Access', description: 'CMS admin access required to deploy canonical and redirect fixes', responsibleParty: 'Client', assigneeId: null, assigneeName: 'Sample Client Contact 01 Sharma (Client)', expectedDate: monthDay(M1, 18), impact: 'High', priority: 'High', clientVisible: true }, () => {
    if (techTask && ['Assigned', 'In Progress'].includes(getDB().tasks.find((t) => t.id === techTask.id)!.status)) {
      setNow(`${monthDay(M1, 6)}T11:00:00`);
      S.changeTaskStatus(techTask.assigneeId!, techTask.id, 'Blocked', 'Waiting for CMS access from client');
    }
  });
  dep('p_auto', `${monthDay(M1, 3)}T10:00:00`, { taskIds: [], type: 'Internal Agency', description: 'Content briefs for EV comparison cluster need SEO TL sign-off', responsibleParty: 'Agency', assigneeId: 'u_seotl', assigneeName: '', expectedDate: monthDay(M1, 8), impact: 'Medium', priority: 'Medium', clientVisible: false }, (id) => {
    setNow(`${monthDay(M1, 7)}T17:00:00`);
    S.updateDependency('u_am1', id, { status: 'Resolved', note: 'Briefs approved' });
  });
  dep('p_urban', `${monthDay(M1, 10)}T10:00:00`, { taskIds: [], type: 'Approval', description: 'Approval of 3 destination blog drafts (Goa, Coorg, Udaipur)', responsibleParty: 'Client', assigneeId: null, assigneeName: 'Rhea Fernandes (Client)', expectedDate: addDays(toISODate(realNow), 3), impact: 'Medium', priority: 'Medium', clientVisible: true });
  dep('p_urban', `${monthDay(M2, 4)}T10:00:00`, { taskIds: [], type: 'Access', description: 'Manager access to 6 Google Business Profiles', responsibleParty: 'Client', assigneeId: null, assigneeName: 'Rhea Fernandes (Client)', expectedDate: monthDay(M2, 9), impact: 'High', priority: 'High', clientVisible: true }, (id) => {
    setNow(`${monthDay(M2, 16)}T12:00:00`);
    S.updateDependency('u_am2', id, { status: 'Resolved', note: 'Access granted for all six profiles' });
  });
  const prTask = taskOn('p_fin', 'Digital PR Placements');
  dep('p_fin', `${monthDay(M1, 12)}T10:00:00`, { taskIds: prTask ? [prTask.id] : [], type: 'Third-Party', description: 'Legal vendor compliance review of PR copy (SEBI disclaimers)', responsibleParty: 'Third-Party', assigneeId: null, assigneeName: 'LexAssure Legal (vendor)', expectedDate: monthDay(M1, 22), impact: 'High', priority: 'Urgent', clientVisible: true });
  dep('p_elev', `${monthDay(M0, 1)}T11:00:00`, { taskIds: [], type: 'Technical', description: 'Staging server needed to test schema changes before production', responsibleParty: 'Agency', assigneeId: 'u_techtl', assigneeName: '', expectedDate: addDays(toISODate(realNow), 5), impact: 'Medium', priority: 'Medium', clientVisible: false }, (id) => {
    S.updateDependency('u_am2', id, { status: 'In Progress', note: 'DevOps ticket raised' });
  });
  dep('p_bright', `${monthDay(M2, 5)}T10:00:00`, { taskIds: [], type: 'Content', description: 'Subject-matter expert interview for exam-prep guides', responsibleParty: 'Client', assigneeId: null, assigneeName: 'BrightPath academic team', expectedDate: monthDay(M2, 12), impact: 'Medium', priority: 'Medium', clientVisible: true }, (id) => {
    setNow(`${monthDay(M2, 11)}T15:00:00`);
    S.updateDependency('u_am1', id, { status: 'Resolved', note: 'Interview recorded' });
  });
  dep('p_pet', `${monthDay(M1, 14)}T10:00:00`, { taskIds: [], type: 'Client', description: 'Play Console & App Store Connect access for ASO updates', responsibleParty: 'Client', assigneeId: null, assigneeName: 'Karan Oberoi (Client)', expectedDate: monthDay(M1, 21), impact: 'Critical', priority: 'High', clientVisible: true }, (id) => {
    setNow(`${monthDay(M1, 25)}T10:00:00`);
    S.updateDependency('u_am1', id, { status: 'Escalated', note: 'Escalated to client leadership' });
  });

  // ---- Client approvals ----
  setNow(`${monthDay(M1, 20)}T12:00:00`);
  S.requestClientApproval('u_am1', { projectId: pid.p_auto, title: 'EV vs Hybrid buyer guide – final draft', description: 'Please review the final draft before publishing.', type: 'Content', link: 'https://docs.example/autonova-ev-vs-hybrid', taskId: null });
  S.requestClientApproval('u_am1', { projectId: pid.p_auto, title: 'Meta tag recommendations – model pages', description: '10 title/description suggestions for model pages.', type: 'Recommendation', link: 'https://docs.example/autonova-meta', taskId: null });
  S.requestClientApproval('u_am1', { projectId: pid.p_fin, title: 'Press release: FinEdge AP Automation Index', description: 'Final copy for distribution.', type: 'Content', link: 'https://docs.example/finedge-pr', taskId: null });
  S.requestClientApproval('u_am2', { projectId: pid.p_urban, title: 'Coorg destination guide', description: 'Draft for approval.', type: 'Content', link: 'https://docs.example/urbanstay-coorg', taskId: null });
  setNow(`${monthDay(M1, 22)}T16:00:00`);
  const aps = getDB().approvals;
  S.respondClientApproval('u_cl_urban', aps[3].id, 'Approved', 'Looks great, go ahead.');
  S.respondClientApproval('u_cl_mer', aps[2].id, 'Changes Requested', 'Please add the compliance disclaimer and update the CEO quote.');

  // ---- Reports ----
  for (const ps of active) {
    for (const m of [M3, M2, M1]) {
      const closed = getDB().closures.find((c) => c.projectId === pid[ps.key] && c.month === m && c.status === 'Closed');
      if (!closed) continue;
      setNow(`${monthDay(addMonths(m, 1), 4)}T12:00:00`);
      if (addMonths(m, 1) === M0) setNow(new Date(Math.min(realNow.getTime() - 1800000, new Date(`${monthDay(M0, 1)}T18:00:00`).getTime())));
      const r1 = S.saveReport(ps.am, {
        projectId: pid[ps.key], type: 'Monthly', title: `${ps.product} – Monthly Performance Report`, period: m,
        completed: `${closed.totals.qaApproved} of ${closed.totals.totalWorkload} planned deliverables QA-approved (${closed.totals.completionPct}%).`,
        pending: `${closed.totals.remaining} item(s) carried forward to next month.`, achievements: 'Improved rankings for priority clusters; new AI Overview citations (sample data).',
        updates: 'See dependency summary for client-side items.', nextPriorities: 'Clear carried-forward backlog first, then new month scope.', seoNotes: 'Sample metrics entered manually for demo.',
        metrics: [{ label: 'Organic sessions (sample)', value: String(18000 + ((r() * 9000) | 0)), change: `+${(4 + r() * 12).toFixed(1)}%` }, { label: 'Top-10 keywords (sample)', value: String(120 + ((r() * 80) | 0)), change: `+${(r() * 15) | 0}` }, { label: 'AI answer citations (sample)', value: String((r() * 20) | 0), change: `+${(r() * 5) | 0}` }],
        links: [{ label: 'Report PDF', url: `https://reports.example/${ps.key}-${m}.pdf`, kind: 'PDF' }, { label: 'Looker dashboard', url: `https://dashboards.example/${ps.key}`, kind: 'Dashboard' }],
      });
      if (m !== M1) S.publishReport(ps.am, r1.id);
    }
  }
  for (const ps of active.filter((p) => p.sow.some((d) => d[0] === 'Weekly Reports'))) {
    [1, 2, 3, 4].forEach((w) => {
      setNow(`${monthDay(M1, w * 7)}T17:00:00`);
      const r2 = S.saveReport(ps.am, { projectId: pid[ps.key], type: 'Weekly', title: `${ps.product} – Weekly Update W${w}`, period: `${M1} · Week ${w}`, completed: 'Published content, built links and completed technical fixes as planned (see tracker).', pending: 'Items awaiting client approval listed under dependencies.', achievements: w % 2 ? 'Two priority pages moved into top 5 (sample).' : 'New featured snippet won (sample).', updates: 'No blockers on agency side.', nextPriorities: 'Continue backlog clearance; prepare month-end report.', links: [{ label: 'Weekly tracker', url: `https://sheets.example/${ps.key}-w${w}`, kind: 'Google Sheets' }] });
      S.publishReport(ps.am, r2.id);
    });
  }

  // ---- Finance ----
  for (const ps of active) {
    const p = projById(ps.key);
    for (const m of [M3, M2, M1, M0]) {
      const invDate = ps.billing === 'Prepaid' ? monthDay(addMonths(m, -1), 25) : monthDay(addMonths(m, 1), 3);
      if (invDate > toISODate(realNow)) continue;
      if (ps.billing === 'Postpaid' && !getDB().closures.some((c) => c.projectId === p.id && c.month === m && c.status === 'Closed')) continue;
      setNow(`${invDate}T11:00:00`);
      const inv = S.saveInvoice('u_fin', { projectId: p.id, billingMonth: m, invoiceDate: invDate, dueDate: addDays(invDate, 15), retainer: p.commercial.retainer, additional: m === M1 && ps.key === 'p_auto' ? 15000 : 0, discount: m === M3 && ps.key === 'p_pet' ? 10000 : 0, taxRate: 18, notes: `${ps.billing} retainer – ${m}` });
      S.setInvoiceStatus('u_fin', inv.id, 'Generated');
      S.setInvoiceStatus('u_fin', inv.id, 'Sent');
      const total = Math.round((p.commercial.retainer + inv.additional - inv.discount) * 1.18);
      const payDay = addDays(invDate, 9);
      if (payDay > toISODate(realNow)) continue;
      const lateProject = ps.key === 'p_fin' || ps.key === 'p_urban';
      if (m === M1 && lateProject) continue; // unpaid → overdue
      setNow(`${payDay}T15:00:00`);
      if (m === M1 && ps.key === 'p_auto') {
        S.recordPayment('u_fin', { invoiceId: inv.id, amount: Math.round(total / 2), date: payDay, reference: `UTR${(1e9 + urlSeq++ * 7919) | 0}`, method: 'Bank Transfer' });
      } else if (m !== M0) {
        S.recordPayment('u_fin', { invoiceId: inv.id, amount: total, date: payDay, reference: `UTR${(1e9 + urlSeq++ * 7919) | 0}`, method: r() < 0.7 ? 'Bank Transfer' : 'UPI' });
      }
    }
  }
}

function finalize(db: DB, realNow: Date) {
  db.seededAt = realNow.toISOString();
  // Keep notifications focused: recent ones unread, older ones read; cap per user.
  const weekAgo = new Date(realNow.getTime() - 7 * 86400000).toISOString();
  const perUser: Record<string, number> = {};
  db.notifications = db.notifications.filter((n) => {
    perUser[n.userId] = (perUser[n.userId] || 0) + 1;
    return perUser[n.userId] <= 40;
  });
  for (const n of db.notifications) if (n.createdAt < weekAgo) n.read = true;
  if (db.activity.length > 600) db.activity.length = 600;
  void currentMonth;
  void monthOf;
  void monthEnd;
}
