// AI client onboarding: website URL + signed contract -> research and contract analysis ->
// editable review -> SOW, monthly plan and task hierarchy with recommended owners ->
// one admin approval that activates the client and assigns the work.
import { aiFetch } from '../app/aiFetch.ts';
import { html, cx, raw } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, field, select, textarea, badge, alertBox, kpi, formError } from '../ui/components.ts';
import { actions, viewState, ui, rerender, formValues, toast, me as currentUser, db as getDb } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { forbidden } from './common.ts';
import { can, ROLE_LABELS, LEAD_ROLE_FOR_TEAM } from '../core/permissions.ts';
import { userName, userWorkload } from '../core/calc.ts';
import { today, uid, fmtMoney, fmtMonth, addMonths, currentMonth, fmtDate, addDays } from '../core/util.ts';
import type { Project, SowDeliverable, TeamKey, EvidenceRequirement, DocumentRec, Month } from '../core/types.ts';
import { normaliseExtraction, buildPlan, PERIOD_LABEL, PERIODS, TEAM_KEYS, EVIDENCES } from '../core/sowPlan.ts';
import type { QuantityPeriod, ExtractedDeliverable } from '../core/sowPlan.ts';
import { reviewItems, toSowExtraction, SERVICE_NAMES } from '../core/contractIntel.ts';
import type { ContractAnalysis, Fact, ReviewItem } from '../core/contractIntel.ts';
import type { ClientProfile } from '../core/clientProfile.ts';
import { buildExecutionPlan } from '../core/executionPlan.ts';
import type { ExecutionPlan, PlannedTask } from '../core/executionPlan.ts';
import { launchOnboardedClient, addSampleDeliveryTeam } from '../data/aiOnboarding.ts';
import type { LaunchResult } from '../data/aiOnboarding.ts';
import { planTable } from './sowAi.ts';
import * as S from '../data/services.ts';
import { putFile } from '../app/files.ts';
import { isDemoModeActive } from '../data/store.ts';

const ENDPOINT = '/api/ai/onboard-analyze';
const MAX_BYTES = 10 * 1024 * 1024;
const INDUSTRIES = ['Automotive', 'Hospitality', 'Pet Care', 'Real Estate', 'Education', 'Fintech', 'Energy', 'Healthcare', 'E-commerce', 'SaaS', 'Travel', 'Retail', 'Manufacturing', 'Other'];

interface Row extends ExtractedDeliverable { id: string }
interface CompetitorRow { name: string; url: string; notes: string }
interface DependencyRow { text: string; days: number; include: boolean }

interface OnboardResult {
  profile: ClientProfile | null;
  profileError: string;
  contract: ContractAnalysis | null;
  contractError: string;
  review: ReviewItem[];
  document: { fileName: string; format: string; pages: number | null; characters: number; warnings: string[] } | null;
  ai: { available: boolean; used: boolean; note: string };
}

interface AionState {
  phase: 'input' | 'analyzing' | 'review' | 'plan' | 'done';
  url: string;
  error: string;
  result: OnboardResult | null;
  form: Record<string, string>;
  services: string[];
  rows: Row[];
  competitors: CompetitorRow[];
  dependencies: DependencyRow[];
  team: Project['team'];
  month: Month;
  plan: ExecutionPlan | null;
  sow: SowDeliverable[];
  done: LaunchResult | null;
  samplePassword: string;
}

let picked: { file: File; dataBase64: string } | null = null;

const fresh = (): AionState => ({
  phase: 'input', url: '', error: '', result: null, form: {}, services: [], rows: [], competitors: [], dependencies: [],
  team: { accountManagerId: null, projectManagerId: null, seoTlId: null, contentTlId: null, techTlId: null, outreachTlId: null, memberIds: [] },
  month: currentMonth(), plan: null, sow: [], done: null, samplePassword: '',
});
const st = (): AionState => viewState<AionState>('aion', fresh());

// ---------------------------------------------------------------- small views

const CONF_TONE: Record<string, string> = { high: 'green', medium: 'amber', low: 'red', missing: 'gray' };
function evidence(f: Fact<unknown> | undefined, inferred = false): Raw {
  if (!f || f.value === null || (Array.isArray(f.value) && !f.value.length)) return html`<span class="aion-src">${badge('Not found', 'gray', 'Not stated in the source; enter it manually if you know it.')}</span>`;
  return html`<span class="aion-src">${badge(inferred ? `inferred · ${f.confidence}` : f.confidence, CONF_TONE[f.confidence] || 'gray')}${f.sourceQuote ? html`<details><summary>Source</summary><blockquote>“${f.sourceQuote}”</blockquote></details>` : ''}</span>`;
}

function stepper(phase: AionState['phase']): Raw {
  const steps: [AionState['phase'][], string][] = [[['input', 'analyzing'], 'Website & contract'], [['review'], 'Review AI findings'], [['plan'], 'SOW, plan & assignment'], [['done'], 'Active & assigned']];
  const index = steps.findIndex(([ps]) => ps.includes(phase));
  return html`<ol class="aion-steps" aria-label="Onboarding progress">${steps.map(([, label], i) => html`<li class="${cx(i === index && 'current', i < index && 'done')}"><span class="step-num">${i < index ? icon('check', 13) : i + 1}</span>${label}</li>`)}</ol>`;
}

function value(f: Fact<string | number> | undefined): string {
  return f?.value === null || f?.value === undefined ? '' : String(f.value);
}

// ---------------------------------------------------------------- page

export function aiOnboardPage(ctx: Ctx): Raw {
  const { me } = ctx;
  if (!can(me, 'create', 'projects')) return forbidden();
  const s = st();
  const body = s.phase === 'input' || s.phase === 'analyzing' ? inputView(s)
    : s.phase === 'review' ? reviewView(s)
    : s.phase === 'plan' ? planView(s)
    : doneView(s);
  return html`<div class="page aion">
    ${pageHeader('Onboard New Client', 'Client website + signed contract → AI research, contract analysis, SOW, monthly plan and assigned work. Nothing is activated until you approve it.',
      s.phase !== 'input' && s.phase !== 'analyzing' ? html`<button class="btn" data-act="aion.restart">${icon('refresh', 14)} Start over</button>` : '',
      [['Projects', '#/projects'], ['Onboard New Client']])}
    ${stepper(s.phase)}
    ${body}
  </div>`;
}

function inputView(s: AionState): Raw {
  const busy = s.phase === 'analyzing';
  return html`<form class="aion-hero" data-submit="aion.analyze" novalidate>
    <div class="aion-hero-text">
      <h2>Two inputs. A working client in minutes.</h2>
      <p>Paste the client's website and upload the signed agreement. Sutram researches the company, reads the contract, flags what is missing, and builds the scope, monthly plan and team assignment for your approval.</p>
      <ul class="aion-points">
        <li>${icon('check', 14)} Facts come with their source quote; nothing is invented</li>
        <li>${icon('check', 14)} PDF and DOCX contracts, read on the server</li>
        <li>${icon('check', 14)} You review and edit everything before activation</li>
      </ul>
    </div>
    <div class="aion-hero-form">
      ${field({ label: 'Client website URL', name: 'url', type: 'url', value: s.url, placeholder: 'https://client-website.com', required: true })}
      <div class="field" data-field="contract"><label for="f-contract">Signed contract or agreement (PDF or DOCX)<span class="req">*</span></label>
        <input id="f-contract" type="file" name="contract" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" data-change="aion.file" ${busy ? raw('disabled') : ''}>
        <div class="hint">${picked ? html`${icon('fileText', 13)} ${picked.file.name} · ${Math.ceil(picked.file.size / 1024)} KB` : 'Up to 10 MB. Scanned image-only PDFs cannot be read yet.'}</div></div>
      <label class="check"><input type="checkbox" name="consent" ${raw(picked ? 'checked' : '')}><span>I am authorized to send this contract to Sutram's AI provider for analysis. Free-tier AI services may keep inputs to improve their models, so use only contracts you are allowed to share (or the fictional sample).</span></label>
      ${s.error ? alertBox('error', s.error) : ''}
      <button class="btn btn-primary btn-block aion-go" type="submit" ${busy ? raw('disabled') : ''}>${busy ? html`<span class="aion-spin" aria-hidden="true"></span> Researching website and reading contract…` : html`${icon('sparkles', 16)} Analyse with AI`}</button>
      <p class="muted small">Only a website? Leave the contract empty and you can enter the scope manually in review.</p>
    </div>
  </form>`;
}

// ---------------------------------------------------------------- review

function teamsNeeded(s: AionState): TeamKey[] {
  return [...new Set(s.rows.map((r) => r.team))].filter((t) => LEAD_ROLE_FOR_TEAM[t]);
}

function people(roles: string[]): [string, string][] {
  const d = getDb();
  const agencyId = currentUser()?.agencyId;
  return d.users.filter((u) => u.active && u.agencyId === agencyId && roles.includes(u.role))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((u) => [u.id, `${u.name} · ${userWorkload(d, u.id, today()).activeTasks} active tasks`]);
}

function reviewView(s: AionState): Raw {
  const r = s.result!;
  const p = r.profile;
  const c = r.contract;
  const review = c ? reviewItems({ ...c, deliverables: s.rows }) : [];
  const f = s.form;
  const missingCount = review.filter((x) => x.severity === 'missing').length;
  const ambiguous = review.filter((x) => x.severity !== 'missing');
  const needLeads = teamsNeeded(s);
  const amOptions = people(['account_manager']);
  const noLeads = needLeads.filter((t) => !people([LEAD_ROLE_FOR_TEAM[t]]).length);
  const aiBanner = r.ai.used
    ? alertBox('success', html`<strong>Live AI analysis complete.</strong> ${p?.method === 'ai' && p.model ? html`Website: <strong>${p.model}</strong>. ` : ''}${c?.method === 'ai' && c.model ? html`Contract: <strong>${c.model}</strong>. ` : ''}${r.ai.note ? html`${r.ai.note} ` : ''}Every AI value was checked against the source text; unsupported values were removed.`)
    : alertBox('info', html`<strong>Evidence-based extraction.</strong> ${r.ai.note || 'AI was not used.'} Values below were read directly from the website metadata and the contract text.`);
  return html`<form class="stack" data-submit="aion.plan" id="aion-review" novalidate>
    ${aiBanner}
    ${r.profileError ? alertBox('warning', html`<strong>Website:</strong> ${r.profileError} Fill in the client details manually.`) : ''}
    ${r.contractError ? alertBox('warning', html`<strong>Contract:</strong> ${r.contractError}`) : ''}
    ${r.document?.warnings.length ? alertBox('warning', r.document.warnings.join(' ')) : ''}

    <div class="aion-summary">
      ${kpi('Deliverables found', s.rows.length, { icon: 'list', tone: 'navy' })}
      ${kpi('Needs your input', missingCount, { icon: 'alert', tone: missingCount ? 'amber' : 'green', sub: 'missing in the contract' })}
      ${kpi('To double-check', ambiguous.length, { icon: 'eye', tone: ambiguous.length ? 'amber' : 'green', sub: 'ambiguous or calculated' })}
      ${kpi('Contract value', c?.contractValue.value ? fmtMoney(c.contractValue.value, c.currency.value || 'INR') : '—', { icon: 'wallet', tone: 'green', sub: c?.currency.value || 'currency not stated' })}
    </div>

    <div class="grid-2">
      ${card(html`<span class="aion-card-title">${p?.logoDataUrl ? html`<img class="aion-logo" src="${p.logoDataUrl}" alt="">` : icon('globe', 18)} Client research</span>`, html`
        <div class="form-grid">
          <div>${field({ label: 'Brand / product name', name: 'productName', value: f.productName, required: true })}${evidence(p?.companyName)}</div>
          <div>${field({ label: 'Company legal name', name: 'companyName', value: f.companyName, required: true })}${evidence(c?.clientName.value ? c.clientName : p?.companyName)}</div>
          <div>${field({ label: 'Website', name: 'website', type: 'url', value: f.website, required: true })}</div>
          <div>${field({ label: 'Industry', name: 'industry', value: f.industry, required: true, list: 'aion-industries' })}${evidence(p?.industry, p?.method === 'ai')}<datalist id="aion-industries">${INDUSTRIES.map((i) => html`<option value="${i}">`)}</datalist></div>
        </div>
        ${textarea({ label: 'Business overview', name: 'description', value: f.description, rows: 3 })}${evidence(p?.overview)}
        ${textarea({ label: 'Products and services', name: 'offerings', value: f.offerings, rows: 2, hint: 'One per line.' })}${evidence(p?.productsServices)}
        ${textarea({ label: 'Target audience', name: 'targetAudience', value: f.targetAudience, rows: 2 })}${evidence(p?.targetAudience, true)}
        <div class="form-grid">
          <div>${field({ label: 'Public email', name: 'publicEmail', value: f.publicEmail })}${evidence(p?.email)}</div>
          <div>${field({ label: 'Public phone', name: 'publicPhone', value: f.publicPhone })}${evidence(p?.phone)}</div>
          <div>${field({ label: 'City', name: 'city', value: f.city })}</div>
          <div>${field({ label: 'Country', name: 'country', value: f.country, required: true, hint: f.countryAssumed ? 'Taken from your agency profile; change it if the client is elsewhere.' : '' })}</div>
        </div>
        ${p?.socialLinks.length ? html`<p class="small muted">Social profiles: ${p.socialLinks.map((l) => html`<a href="${l}" target="_blank" rel="noopener noreferrer">${l.replace(/^https?:\/\/(www\.)?/, '')}</a> `)}</p>` : ''}
        ${p?.notes.length ? html`<ul class="small muted aion-notes">${p.notes.map((n) => html`<li>${n}</li>`)}</ul>` : ''}
      `, { sub: p ? `Source: ${p.sourceUrl}` : 'No website data' })}

      ${card('Contract intelligence', html`
        ${r.document ? html`<p class="small muted">${icon('fileText', 13)} ${r.document.fileName} · ${r.document.format.toUpperCase()}${r.document.pages ? ` · ${r.document.pages} pages` : ''} · ${r.document.characters.toLocaleString()} characters read</p>` : ''}
        <div class="form-grid">
          <div>${field({ label: 'Start date', name: 'startDate', type: 'date', value: f.startDate, required: true })}${evidence(c?.startDate)}</div>
          <div>${field({ label: 'End date', name: 'endDate', type: 'date', value: f.endDate })}${evidence(c?.endDate)}</div>
          <div>${field({ label: 'Duration (months)', name: 'durationMonths', type: 'number', min: 1, value: f.durationMonths })}${evidence(c?.durationMonths)}</div>
          <div>${field({ label: 'Currency', name: 'currency', value: f.currency })}${evidence(c?.currency)}</div>
          <div>${field({ label: 'Monthly retainer', name: 'retainer', type: 'number', min: 0, value: f.retainer, required: true })}${evidence(c?.monthlyFee)}</div>
          <div>${field({ label: 'Total contract value', name: 'contractValue', type: 'number', min: 0, value: f.contractValue })}${evidence(c?.contractValue)}</div>
          <div>${field({ label: 'Tax rate (%)', name: 'taxRate', type: 'number', min: 0, step: '0.01', value: f.taxRate })}${evidence(c?.taxRate)}</div>
          <div>${select({ label: 'Billing frequency', name: 'billingFrequency', value: f.billingFrequency, options: ['Monthly', 'Quarterly', 'Half-Yearly', 'Yearly'] })}${evidence(c?.billingFrequency)}</div>
          <div>${select({ label: 'Billing model', name: 'billingModel', value: f.billingModel, options: ['Prepaid', 'Postpaid'] })}${evidence(c?.billingModel)}</div>
          <div>${field({ label: 'Payment terms (days)', name: 'paymentDays', type: 'number', min: 0, value: f.paymentDays })}${evidence(c?.paymentTermsDays)}</div>
        </div>
        ${clauseBlock('KPIs', c?.kpis.map((k) => k.text) || [])}
        ${clauseBlock('Approval requirements', c?.approvals.map((k) => k.text) || [])}
        ${clauseBlock('Billing terms', c?.billingTerms.map((k) => k.text) || [])}
        ${clauseBlock('Agency responsibilities', c?.responsibilities.filter((x) => x.party !== 'Client').map((k) => k.text) || [])}
      `, { sub: c ? (c.method === 'ai' ? 'Read by AI and checked against the document text' : 'Read from the contract text with deterministic rules') : 'No contract uploaded' })}
    </div>

    ${review.length ? card(html`${icon('alert', 16)} Needs human review`, html`<ul class="aion-review">${review.map((x) => html`<li class="${x.severity}">${badge(x.severity === 'missing' ? 'Missing' : x.severity === 'ambiguous' ? 'Ambiguous' : 'Check', x.severity === 'missing' ? 'red' : 'amber')} ${x.message}</li>`)}</ul>`, { sub: 'Resolve or accept these before generating the plan. Missing values are left blank, not guessed.' }) : ''}

    ${card('Contracted deliverables', html`
      <div class="table-scroll"><table class="table table-compact aion-deliv"><thead><tr><th>Deliverable</th><th class="ta-right">Qty</th><th>Period</th><th>Department</th><th>Evidence</th><th>Source</th><th></th></tr></thead><tbody>
      ${s.rows.map((d, i) => html`<tr>
        <td><input class="input" name="dname" value="${d.name}" aria-label="Deliverable ${i + 1} name" required></td>
        <td><input class="input ta-right" name="dqty" type="number" min="1" value="${d.quantity}" aria-label="Quantity" style="width:72px"></td>
        <td><select name="dperiod" aria-label="Period">${PERIODS.map((pp) => html`<option value="${pp}" ${raw(pp === d.quantityPeriod ? 'selected' : '')}>${PERIOD_LABEL[pp]}</option>`)}</select></td>
        <td><select name="dteam" aria-label="Department">${TEAM_KEYS.map((t) => html`<option value="${t}" ${raw(t === d.team ? 'selected' : '')}>${t}</option>`)}</select></td>
        <td><select name="devidence" aria-label="Evidence">${EVIDENCES.map((e) => html`<option value="${e}" ${raw(e === d.evidence ? 'selected' : '')}>${e}</option>`)}</select></td>
        <td>${d.sourceQuote ? evidence({ value: d.name, sourceQuote: d.sourceQuote, confidence: d.confidence }) : badge('Added manually', 'gray')}${d.assumptions ? html`<div class="small muted">${d.assumptions}</div>` : ''}</td>
        <td><button type="button" class="btn btn-ghost btn-sm" data-act="aion.removeRow" data-i="${i}" aria-label="Remove ${d.name}">${icon('x', 14)}</button></td>
      </tr>`)}
      </tbody></table></div>
      <button type="button" class="btn btn-sm" data-act="aion.addRow">${icon('plus', 14)} Add deliverable</button>
    `, { sub: 'Quantities exactly as the contract states them. Sutram converts them to monthly quantities in the next step.' })}

    <div class="grid-2">
      ${card('Services', html`<div class="chips">${SERVICE_NAMES.map((name) => html`<label class="chip ${s.services.includes(name) ? 'on' : ''}"><input type="checkbox" name="services" value="${name}" ${raw(s.services.includes(name) ? 'checked' : '')}>${name}</label>`)}</div>${evidence(c?.services, true)}`)}
      ${card('Competitors', html`
        ${s.competitors.length ? '' : html`<p class="muted small">${p?.method === 'ai' ? 'Web research found no verifiable competitors.' : 'Competitor research needs the AI key on the server. Add known competitors manually.'}</p>`}
        ${s.competitors.map((cp, i) => html`<div class="aion-comp"><input class="input" name="cname" value="${cp.name}" placeholder="Competitor name" aria-label="Competitor ${i + 1} name"><input class="input" name="curl" value="${cp.url}" placeholder="https://" aria-label="Competitor ${i + 1} website"><input type="hidden" name="cnotes" value="${cp.notes}"><button type="button" class="btn btn-ghost btn-sm" data-act="aion.removeComp" data-i="${i}" aria-label="Remove competitor">${icon('x', 14)}</button>${cp.notes ? html`<div class="small muted">${cp.notes}</div>` : ''}</div>`)}
        <button type="button" class="btn btn-sm" data-act="aion.addComp">${icon('plus', 14)} Add competitor</button>
      `, { sub: p?.competitors.value?.length ? 'Found through web search; each links to the search result it came from.' : '' })}
    </div>

    <div class="grid-2">
      ${card('Client point of contact', html`<div class="form-grid">
        ${field({ label: 'Name', name: 'contactName', value: f.contactName, required: true })}
        ${field({ label: 'Designation', name: 'contactDesignation', value: f.contactDesignation })}
        ${field({ label: 'Email', name: 'contactEmail', type: 'email', value: f.contactEmail, required: true })}
        ${field({ label: 'Phone', name: 'contactPhone', value: f.contactPhone })}
      </div>`, { sub: 'Needed to activate the client. Contracts rarely list an operational contact.' })}
      ${card('Client dependencies from the contract', html`
        ${s.dependencies.length ? html`<ul class="aion-deps">${s.dependencies.map((d, i) => html`<li><label class="check"><input type="checkbox" name="dep${i}" ${raw(d.include ? 'checked' : '')}><span>${d.text}</span></label><span class="small muted">Due ${d.days} days after start</span></li>`)}</ul>` : html`<p class="muted small">No client obligations were found in the contract.</p>`}
      `, { sub: 'Tracked as client dependencies and linked to the first tasks they block.' })}
    </div>

    ${card('Delivery leadership', html`
      ${!amOptions.length || noLeads.length ? alertBox('warning', html`${!amOptions.length ? 'There is no Account Manager in this workspace. ' : ''}${noLeads.length ? `No Team Leader for: ${noLeads.join(', ')}. ` : ''}Create staff in Admin → Users, or add the fictional sample delivery team for a demonstration. <button type="button" class="btn btn-sm" data-act="aion.sampleTeam">Add sample delivery team</button>`) : ''}
      ${s.samplePassword ? alertBox('info', html`Sample team added (fictional, local only). Their local test password is <code>${s.samplePassword}</code>.${isDemoModeActive() ? ' In the presentation workspace you can also switch to them with the role switcher.' : ''}`) : ''}
      <div class="form-grid cols-4">
        ${select({ label: 'Account Manager', name: 'accountManagerId', value: s.team.accountManagerId || '', options: amOptions, empty: 'Choose…', required: true })}
        ${select({ label: 'Project Manager', name: 'projectManagerId', value: s.team.projectManagerId || '', options: people(['project_manager']), empty: 'None' })}
        ${needLeads.map((t) => {
          const key = ({ SEO: 'seoTlId', Content: 'contentTlId', Technical: 'techTlId', Outreach: 'outreachTlId' } as Record<string, keyof Project['team']>)[t];
          return select({ label: `${t} Team Leader`, name: key, value: String(s.team[key] || ''), options: people([LEAD_ROLE_FOR_TEAM[t]]), empty: 'Choose…', required: true });
        })}
      </div>
    `, { sub: 'Team Leaders review their department\'s work; the Account Manager owns the client.' })}

    ${formError()}
    <div class="aion-foot">
      <span class="muted small">Next: Sutram converts the scope to monthly quantities, builds the task plan and recommends who does each task.</span>
      <button class="btn btn-primary" type="submit">${icon('sparkles', 15)} Generate SOW & execution plan</button>
    </div>
  </form>`;
}

function clauseBlock(title: string, items: string[]): Raw {
  if (!items.length) return html`<div class="aion-clauses"><h4>${title}</h4><p class="small muted">Not stated in the contract.</p></div>`;
  return html`<div class="aion-clauses"><h4>${title}</h4><ul>${items.slice(0, 6).map((t) => html`<li>${t}</li>`)}</ul></div>`;
}

// ---------------------------------------------------------------- plan

function draftProject(s: AionState): Project {
  const me = currentUser()!;
  return {
    id: 'aion-draft', agencyId: me.agencyId, productName: s.form.productName || 'New client', industry: s.form.industry || '', services: s.services,
    team: s.team, status: 'Draft', contacts: [], competitors: [],
  } as unknown as Project;
}

function planView(s: AionState): Raw {
  const plan = s.plan!;
  const d = getDb();
  const months = Math.max(1, Math.min(12, Number(s.form.durationMonths) || 12));
  const startMonth = (s.form.startDate || today()).slice(0, 7) as Month;
  const monthly = buildPlan(s.sow, startMonth, months, startMonth);
  const byDeliverable = new Map<string, PlannedTask[]>();
  for (const t of plan.tasks) byDeliverable.set(t.deliverableName, [...(byDeliverable.get(t.deliverableName) || []), t]);
  const assigneeOptions = (team: TeamKey, current: string | null) => {
    const roles = team === 'Account Management' ? ['account_manager', 'project_manager'] : Object.entries({ SEO: ['seo_exec', 'seo_tl'], Content: ['content_exec', 'content_tl'], Technical: ['tech_exec', 'tech_tl'], Outreach: ['outreach_exec', 'outreach_tl'] } as Record<string, string[]>).find(([k]) => k === team)?.[1] || [];
    const list = people(roles);
    return html`${list.length ? '' : html`<option value="">No eligible person</option>`}${list.map(([id, label]) => html`<option value="${id}" ${raw(id === current ? 'selected' : '')}>${label}</option>`)}`;
  };
  return html`<div class="stack">
    ${plan.unassigned ? alertBox('warning', html`${plan.unassigned} task(s) have no eligible person in their department. Add staff in Admin → Users, or <button type="button" class="btn btn-sm" data-act="aion.sampleTeam">add the fictional sample delivery team</button>.`) : alertBox('success', html`Every task has a recommended owner. Recommendations use department, designation, declared skills, industry experience, current workload, weekly capacity, other client assignments and QA-verified history.`)}
    <div class="aion-summary">
      ${kpi('Tasks this month', plan.tasks.length, { icon: 'list', tone: 'navy', sub: fmtMonth(plan.month) })}
      ${kpi('Contracted units', plan.tasks.filter((t) => !t.standalone).reduce((a, t) => a + t.quantity, 0), { icon: 'target', tone: 'blue' })}
      ${kpi('Departments', plan.departments.length, { icon: 'users', tone: 'violet', sub: plan.departments.map((x) => x.team).join(' · ') })}
      ${kpi('People assigned', new Set(plan.tasks.map((t) => t.assigneeId).filter(Boolean)).size, { icon: 'user', tone: 'green' })}
    </div>

    ${card('Structured scope of work', html`<div class="table-scroll"><table class="table table-compact"><thead><tr><th>Deliverable</th><th>Department</th><th class="ta-right">Per month</th><th>Frequency</th><th>Evidence</th><th>Done when</th></tr></thead><tbody>
      ${s.sow.map((x) => html`<tr><td class="strong">${x.name}</td><td>${x.team}</td><td class="ta-right">${x.monthlyQty}</td><td>${x.frequency}</td><td>${x.evidence}</td><td class="small">${x.completionCriteria}</td></tr>`)}
    </tbody></table></div>`, { sub: `Effective ${fmtMonth(startMonth)} · ${months}-month term` })}

    ${card('Monthly execution plan', planTable(monthly), { sub: 'Units due each month. Quarterly items fall in months 1, 4, 7 and 10; one-time items in month 1.' })}

    ${card(html`Task plan for <select data-change="aion.month" aria-label="Plan month">${Array.from({ length: Math.min(months, 3) }, (_, i) => addMonths(startMonth, i)).map((m) => html`<option value="${m}" ${raw(m === plan.month ? 'selected' : '')}>${fmtMonth(m)}</option>`)}</select>`, html`
      ${plan.departments.length ? html`<div class="chips aion-depts">${plan.departments.map((x) => html`<span class="chip">${x.team}: ${x.tasks} tasks · ${x.units} units · ${x.eligiblePeople} eligible</span>`)}</div>` : ''}
      ${[...byDeliverable.entries()].map(([name, tasks]) => html`<div class="aion-group"><h4>${name} <span class="muted small">· ${tasks[0].team} · reviewer: ${tasks[0].reviewer} · evidence: ${tasks[0].evidence}</span></h4>
        <div class="table-scroll"><table class="table table-compact"><thead><tr><th>Task</th><th class="ta-right">Qty</th><th>Start</th><th>Due</th><th>After</th><th>Owner (recommended)</th></tr></thead><tbody>
        ${tasks.map((t) => html`<tr>
          <td><span class="strong">${t.title}</span>${t.standalone ? html` ${badge('setup', 'gray', 'Standard onboarding step, not a contracted unit')}` : ''}<div class="small muted">${t.stage}</div></td>
          <td class="ta-right">${t.quantity}</td><td>${fmtDate(t.startDate)}</td><td>${fmtDate(t.dueDate)}</td>
          <td class="small">${t.dependsOn.map((k) => plan.tasks.find((x) => x.key === k)?.title.replace(/:.*$/, '') || k).join(', ') || '—'}</td>
          <td><select data-change="aion.assign" data-key="${t.key}" aria-label="Owner of ${t.title}">${assigneeOptions(t.team, t.assigneeId)}</select>
            ${t.recommendation.length ? html`<details class="small"><summary>Why ${t.assigneeId ? userName(d, t.assigneeId) : ''}</summary><ul>${t.recommendation.map((x) => html`<li>${x}</li>`)}</ul></details>` : ''}</td>
        </tr>`)}
        </tbody></table></div></div>`)}
    `, { sub: 'Work is batched roughly weekly, leaves time for QA before month end, and starts after kick-off and client access.' })}

    <div class="aion-approve card">
      <div><h3>${icon('shield', 18)} Admin approval</h3>
      <p class="small">Approving will: create <strong>${s.form.productName}</strong> as an active client, approve the SOW, deploy ${fmtMonth(plan.month)}, raise ${s.dependencies.filter((x) => x.include).length} client dependencies and assign ${plan.tasks.length} tasks to ${new Set(plan.tasks.map((t) => t.assigneeId).filter(Boolean)).size} people. Each person is notified.</p></div>
      <div class="row-actions"><button class="btn" data-act="aion.back">${icon('chevronLeft', 14)} Back to review</button>
      <button class="btn btn-primary" data-act="aion.approve" ${raw(plan.unassigned ? 'disabled' : '')}>${icon('check', 15)} Approve & assign work</button></div>
    </div>
  </div>`;
}

function doneView(s: AionState): Raw {
  const r = s.done!;
  const d = getDb();
  const p = d.projects.find((x) => x.id === r.projectId);
  const tasks = d.tasks.filter((t) => r.taskIds.includes(t.id));
  const owners = [...new Set(tasks.map((t) => t.assigneeId).filter(Boolean))] as string[];
  return html`<div class="stack">
    ${alertBox('success', html`<strong>${p?.productName || 'The client'} is active.</strong> SOW approved, ${fmtMonth(s.plan!.month)} deployed, ${tasks.length} tasks assigned and ${r.dependencyIds.length} client dependencies raised.`)}
    <div class="aion-summary">
      ${kpi('Tasks assigned', tasks.length, { icon: 'list', tone: 'navy', href: `#/tasks?project=${r.projectId}` })}
      ${kpi('People notified', owners.length, { icon: 'users', tone: 'green' })}
      ${kpi('Client dependencies', r.dependencyIds.length, { icon: 'link', tone: 'amber', href: '#/dependencies' })}
      ${kpi('Monthly retainer', p ? fmtMoney(p.commercial.retainer) : '—', { icon: 'wallet', tone: 'blue' })}
    </div>
    ${card('What happens next', html`<ol class="aion-next">
      <li><strong>Employees</strong> see their tasks on their dashboard and in My Tasks, with evidence requirements and due dates. ${owners.slice(0, 6).map((id) => html`<span class="chip">${userName(d, id)} · ${ROLE_LABELS[d.users.find((u) => u.id === id)!.role]}</span>`)}</li>
      <li><strong>QA</strong> reviews submitted work in the QA queue; rework goes back to the owner.</li>
      <li><strong>Client reporting</strong>: approved work and progress appear in weekly and monthly reports and the client portal.</li>
    </ol>
    <div class="row-actions">
      <a class="btn btn-primary" href="#/projects/${r.projectId}">Open client workspace</a>
      <a class="btn" href="#/tasks?project=${r.projectId}">View assigned tasks</a>
      <a class="btn" href="#/qa">QA queue</a>
      <a class="btn" href="#/reports/monthly">Client reports</a>
      ${isDemoModeActive() ? html`<button class="btn" data-act="shell.demoRole">Switch to an employee</button>` : ''}
    </div>`)}
  </div>`;
}

// ---------------------------------------------------------------- state transitions

function toRows(ds: ExtractedDeliverable[]): Row[] {
  return ds.map((d) => ({ ...d, id: uid('sd') }));
}

function seedReview(s: AionState, r: OnboardResult) {
  const p = r.profile;
  const c = r.contract;
  const me = currentUser()!;
  const agency = getDb().agencies.find((a) => a.id === me.agencyId);
  const country = '';
  const start = value(c?.startDate) || today();
  const brand = value(p?.companyName) || value(c?.clientName);
  s.form = {
    productName: brand.replace(/\s+(private limited|pvt\.? ltd\.?|limited|ltd\.?|llp|inc\.?|llc)$/i, ''),
    companyName: value(c?.clientName) || brand,
    website: p?.sourceUrl || s.url,
    industry: value(p?.industry),
    description: value(p?.overview),
    offerings: (p?.productsServices.value || []).join('\n'),
    targetAudience: value(p?.targetAudience),
    publicEmail: value(p?.email),
    publicPhone: value(p?.phone),
    city: '',
    country: country || agency?.country || '',
    countryAssumed: country ? '' : agency?.country ? '1' : '',
    startDate: start,
    endDate: value(c?.endDate),
    durationMonths: value(c?.durationMonths),
    currency: value(c?.currency),
    retainer: value(c?.monthlyFee),
    contractValue: value(c?.contractValue),
    taxRate: value(c?.taxRate) || String(getDb().settings.defaultTaxRate ?? ''),
    billingFrequency: value(c?.billingFrequency) || 'Monthly',
    billingModel: value(c?.billingModel) || 'Prepaid',
    paymentDays: value(c?.paymentTermsDays),
    contactName: '', contactDesignation: '', contactEmail: '', contactPhone: '',
  };
  s.services = (c?.services.value || []).filter((x) => SERVICE_NAMES.includes(x));
  s.rows = toRows(c?.deliverables || []);
  s.competitors = (p?.competitors.value || []).map((x) => ({ name: x.name, url: x.url, notes: x.reason ? `${x.reason} (source: ${x.sourceUrl})` : '' }));
  s.dependencies = (c?.responsibilities || []).filter((x) => x.party === 'Client').map((x) => ({ text: x.text, days: Number(x.text.match(/within\s+(\d{1,3})\s+(?:business\s+)?days/i)?.[1] || 7), include: /\b(provide|access|share|grant|supply|credentials|login)\b/i.test(x.text) && !/\bof approval\b/i.test(x.text) }));
  autoTeam(s);
  s.month = start.slice(0, 7) as Month;
}

/** Pick the least-loaded Account Manager and Team Leaders when nothing is chosen yet. */
function autoTeam(s: AionState) {
  const d = getDb();
  const least = (roles: string[]) => people(roles).map(([id]) => id).sort((a, b) => userWorkload(d, a, today()).activeTasks - userWorkload(d, b, today()).activeTasks)[0] || null;
  const me = currentUser()!;
  s.team.accountManagerId ||= me.role === 'account_manager' ? me.id : least(['account_manager']);
  const fields: [TeamKey, keyof Project['team']][] = [['SEO', 'seoTlId'], ['Content', 'contentTlId'], ['Technical', 'techTlId'], ['Outreach', 'outreachTlId']];
  for (const [team, key] of fields) if (!s.team[key] && s.rows.some((r) => r.team === team)) (s.team as unknown as Record<string, string | null>)[key] = least([LEAD_ROLE_FOR_TEAM[team]]);
}

function syncReview(form: HTMLFormElement | null) {
  const s = st();
  if (!form || s.phase !== 'review') return;
  const v = formValues(form);
  const all = v._all;
  for (const k of Object.keys(s.form)) if (typeof v[k] === 'string' && k !== 'countryAssumed') s.form[k] = v[k];
  s.services = all.services || [];
  const names = all.dname || [];
  s.rows = names.map((name, i) => ({
    ...(s.rows[i] || { id: uid('sd'), sourceQuote: '', confidence: 'high', assumptions: '', ownership: 'Agency', completionCriteria: '' }),
    name, quantity: Math.max(1, Math.round(Number(all.dqty?.[i]) || 1)),
    quantityPeriod: (all.dperiod?.[i] || 'per_month') as QuantityPeriod,
    team: (all.dteam?.[i] || 'SEO') as TeamKey,
    evidence: (all.devidence?.[i] || 'Any') as EvidenceRequirement,
  }) as Row);
  s.competitors = (all.cname || []).map((name, i) => ({ name, url: all.curl?.[i] || '', notes: all.cnotes?.[i] || '' }));
  s.dependencies = s.dependencies.map((d, i) => ({ ...d, include: v[`dep${i}`] === 'on' }));
  for (const key of ['accountManagerId', 'projectManagerId', 'seoTlId', 'contentTlId', 'techTlId', 'outreachTlId'] as const) {
    if (key in v) (s.team as unknown as Record<string, string | null>)[key] = v[key] || null;
  }
}

function regeneratePlan(s: AionState) {
  s.plan = buildExecutionPlan(getDb(), draftProject(s), s.sow, (s.form.startDate || today()).slice(0, 7) as Month, s.month, !!s.result?.contract?.approvals.length);
}

function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.onload = () => { const v = String(r.result || ''); resolve(v.slice(v.indexOf(',') + 1)); };
    r.readAsDataURL(file);
  });
}

function randomPassword(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return 'Sample-' + Array.from(bytes, (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
}

actions({
  'aion.file': async (el) => {
    const s = st();
    const file = (el as HTMLInputElement).files?.[0];
    picked = null;
    s.error = '';
    if (file) {
      if (file.size > MAX_BYTES) s.error = 'The file is larger than 10 MB.';
      else if (!/\.(pdf|docx)$/i.test(file.name)) s.error = 'Upload the signed contract as a PDF or DOCX file.';
      else {
        try { picked = { file, dataBase64: await readFileBase64(file) }; }
        catch (e) { s.error = (e as Error).message; }
      }
    }
    rerender();
  },
  'aion.analyze': async (el) => {
    const s = st();
    const form = el as HTMLFormElement;
    const v = formValues(form);
    s.url = (v.url || '').trim();
    s.error = '';
    if (s.url && !/^https?:\/\//i.test(s.url)) s.url = `https://${s.url}`;
    if (!s.url && !picked) { s.error = 'Enter the client website URL, upload the signed contract, or both.'; return rerender(); }
    if (picked && v.consent !== 'on') { s.error = 'Confirm that you may share the contract with the analysis service.'; return rerender(); }
    s.phase = 'analyzing';
    rerender();
    try {
      const res = await aiFetch(ENDPOINT, { url: s.url, consent: v.consent === 'on', contract: picked ? { fileName: picked.file.name, mediaType: picked.file.type || (/\.pdf$/i.test(picked.file.name) ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), dataBase64: picked.dataBase64 } : undefined });
      let body: OnboardResult & { error?: string };
      try { body = await res.json(); } catch { throw new Error(`The analysis service returned an unreadable response (HTTP ${res.status}).`); }
      if (!res.ok) throw new Error(body.error || `Analysis failed (HTTP ${res.status}).`);
      if (!body.profile && !body.contract) throw new Error([body.profileError, body.contractError].filter(Boolean).join(' ') || 'Nothing could be analysed.');
      s.result = body;
      seedReview(s, body);
      s.phase = 'review';
    } catch (e) {
      s.error = e instanceof TypeError ? 'Could not reach the Sutram server. Check that it is running.' : (e as Error).message;
      s.phase = 'input';
    }
    rerender();
  },
  'aion.addRow': (el) => {
    syncReview(el.closest('form'));
    st().rows.push({ id: uid('sd'), name: '', quantity: 1, quantityPeriod: 'per_month', team: 'SEO', ownership: 'Agency', evidence: 'Any', completionCriteria: '', sourceQuote: '', confidence: 'high', assumptions: '' });
    rerender();
  },
  'aion.removeRow': (el) => {
    syncReview(el.closest('form'));
    st().rows.splice(Number(el.dataset.i), 1);
    rerender();
  },
  'aion.addComp': (el) => {
    syncReview(el.closest('form'));
    st().competitors.push({ name: '', url: '', notes: '' });
    rerender();
  },
  'aion.removeComp': (el) => {
    syncReview(el.closest('form'));
    st().competitors.splice(Number(el.dataset.i), 1);
    rerender();
  },
  'aion.sampleTeam': (el) => {
    const s = st();
    syncReview(el.closest('form'));
    const password = s.samplePassword || randomPassword();
    try {
      const n = addSampleDeliveryTeam(currentUser()!.id, password);
      s.samplePassword = password;
      autoTeam(s);
      if (s.phase === 'plan') {
        if (!s.team.accountManagerId) autoTeam(s);
        regeneratePlan(s);
      }
      toast(n ? `Added ${n} fictional sample team members.` : 'The sample team is already in this workspace.', 'success');
    } catch (e) { toast((e as Error).message, 'error'); }
    rerender();
  },
  'aion.plan': (el) => {
    const s = st();
    const form = el as HTMLFormElement;
    syncReview(form);
    const f = s.form;
    const problems: string[] = [];
    if (!f.productName.trim()) problems.push('brand name');
    if (!f.companyName.trim()) problems.push('company legal name');
    if (!/^https?:\/\/\S+\.\S+/.test(f.website)) problems.push('website');
    if (!f.industry.trim()) problems.push('industry');
    if (!f.country.trim()) problems.push('country');
    if (!f.startDate) problems.push('start date');
    if (!(Number(f.retainer) > 0)) problems.push('monthly retainer');
    if (!f.contactName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.contactEmail)) problems.push('client contact name and email');
    if (!s.services.length) problems.push('at least one service');
    if (!s.rows.filter((r) => r.name.trim()).length) problems.push('at least one deliverable');
    if (!s.team.accountManagerId) problems.push('Account Manager');
    for (const t of teamsNeeded(s)) {
      const key = ({ SEO: 'seoTlId', Content: 'contentTlId', Technical: 'techTlId', Outreach: 'outreachTlId' } as Record<string, keyof Project['team']>)[t];
      if (!s.team[key]) problems.push(`${t} Team Leader`);
    }
    if (problems.length) {
      toast(`Complete before planning: ${problems.join(', ')}.`, 'warning');
      return rerender();
    }
    const term = Number(f.durationMonths) || 0;
    const reviewed = normaliseExtraction({ ...toSowExtraction({ ...s.result!.contract!, deliverables: s.rows }, f.productName), contractTermMonths: term, deliverables: s.rows.filter((r) => r.name.trim()) } as never, () => uid('sd'));
    s.sow = reviewed.map(({ sourceQuote: _q, confidence: _c, notes: _n, originalQty: _o, originalPeriod: _p, ...d }) => d);
    s.month = (f.startDate || today()).slice(0, 7) as Month;
    regeneratePlan(s);
    s.phase = 'plan';
    window.scrollTo(0, 0);
    rerender();
  },
  'aion.month': (el) => {
    const s = st();
    s.month = (el as HTMLSelectElement).value as Month;
    regeneratePlan(s);
    rerender();
  },
  'aion.assign': (el) => {
    const s = st();
    const t = s.plan?.tasks.find((x) => x.key === el.dataset.key);
    if (t) {
      t.assigneeId = (el as HTMLSelectElement).value || null;
      t.recommendation = t.assigneeId ? ['Chosen by you'] : [];
      s.plan!.unassigned = s.plan!.tasks.filter((x) => !x.assigneeId).length;
    }
    rerender();
  },
  'aion.back': () => { st().phase = 'review'; rerender(); },
  'aion.restart': () => { ui.view.aion = fresh(); picked = null; rerender(); },
  'aion.approve': async () => {
    const s = st();
    const me = currentUser()!;
    const f = s.form;
    const start = f.startDate;
    let result: LaunchResult;
    try {
      result = launchOnboardedClient(me.id, {
        basic: {
          productName: f.productName.trim(), companyName: f.companyName.trim(), founderName: '', website: f.website.trim(), industry: f.industry.trim(), businessModel: '',
          startDate: start, city: f.city, state: '', country: f.country.trim(), description: [f.description, f.offerings ? `Products and services: ${f.offerings.split('\n').filter(Boolean).join(', ')}` : ''].filter(Boolean).join('\n\n'),
          targetAudience: f.targetAudience, targetLocation: '', objectives: (s.result?.contract?.kpis || []).map((k) => k.text).join('\n'),
        },
        contact: { name: f.contactName.trim(), designation: f.contactDesignation, email: f.contactEmail.trim(), phone: f.contactPhone },
        team: s.team,
        services: s.services,
        deliverables: s.sow,
        competitors: s.competitors.filter((c) => c.name.trim()).map((c) => ({ name: c.name.trim(), url: /^https?:\/\//.test(c.url) ? c.url.trim() : '', category: 'Direct' as const, notes: c.notes })),
        commercial: {
          retainer: Number(f.retainer), billingFrequency: (f.billingFrequency || 'Monthly') as Project['commercial']['billingFrequency'], billingModel: (f.billingModel || 'Prepaid') as Project['commercial']['billingModel'],
          agreementStart: start, agreementEnd: f.endDate || '', additionalBudget: 0, taxRate: Number(f.taxRate) || 0,
          notes: [f.currency ? `Currency: ${f.currency}` : '', f.contractValue ? `Total contract value: ${f.contractValue}` : '', f.paymentDays ? `Payment terms: ${f.paymentDays} days` : '', 'Captured by AI onboarding from the signed contract.'].filter(Boolean).join(' · '),
        },
        month: s.plan!.month,
        tasks: s.plan!.tasks,
        clientDependencies: s.dependencies.filter((d) => d.include).map((d) => ({ description: d.text, expectedDate: addDays(start, d.days) })),
      });
    } catch (e) {
      toast(`Nothing was saved: ${(e as Error).message}`, 'error');
      return;
    }
    if (picked) {
      const id = uid('doc');
      try {
        S.addDocument(me.id, { id, projectId: result.projectId, name: 'Signed client agreement', category: 'Client Agreement', url: '', fileName: picked.file.name, fileSize: picked.file.size, mime: picked.file.type || 'application/octet-stream', clientVisible: false, approved: true } as DocumentRec);
        await putFile(id, picked.file);
      } catch (e) { toast(`Client activated, but the contract file was not attached: ${(e as Error).message}`, 'warning'); }
    }
    s.done = result;
    s.phase = 'done';
    toast('Client activated and work assigned.', 'success');
    window.scrollTo(0, 0);
    rerender();
  },
});

export function aiOnboardEntry(): Raw {
  return html`<a class="btn btn-primary" href="#/projects/ai-onboard">${icon('sparkles', 15)} Onboard New Client</a>`;
}


