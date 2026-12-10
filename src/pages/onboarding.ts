// Multi-step project onboarding (9 steps). Each step is saved to the project draft on "Save & continue".
import { html, cx } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { pageHeader, card, field, select, textarea, checkbox, formError, badge, alertBox, empty } from '../ui/components.ts';
import { actions, viewState, setView, ui, navigate, formValues, attempt, toast, me as currentUser, db as getDb, confirmDialog, rerender } from '../app/core.ts';
import type { Ctx } from './common.ts';
import { TEAMS, OWNERSHIP, EVIDENCE, usersByRoles, notFound, forbidden } from './common.ts';
import * as S from '../data/services.ts';
import { can, canManageProject, ROLE_LABELS } from '../core/permissions.ts';
import { companyName, userName, userWorkload } from '../core/calc.ts';
import { today, uid, fmtMoney, fmtDate } from '../core/util.ts';
import type { Project, SowDeliverable, Contact, Competitor, TeamKey } from '../core/types.ts';
import type { WebsiteResearch } from '../core/research.ts';
import type { ExtractedCommercialTerms, ExtractedTerm } from '../core/sowPlan.ts';
import { researchWebsite } from '../data/websiteResearch.ts';
import { websiteResearchSummary } from '../ui/research.ts';

const STEPS = ['Basic Information', 'Client Point of Contact', 'Agency Team', 'Services', 'Scope of Work', 'Competitors', 'Commercial Details', 'Documents', 'Review & Activation'];
const INDUSTRIES = ['Automotive', 'Hospitality', 'Pet Care Technology', 'Real Estate', 'Education', 'Fintech', 'Energy', 'Healthcare', 'E-commerce', 'SaaS', 'Travel', 'Other'];
interface OnboardingResearchState {
  requestedUrl: string;
  research: WebsiteResearch | null;
  logoDataUrl: string;
  error: string;
  loading: boolean;
  logoWarning: string;
  formValues?: Record<string, string>;
}

function researchKey(p: Project | null): string {
  return `onb-website-research-${p?.id || 'new'}`;
}

function researchState(p: Project | null): OnboardingResearchState {
  return viewState(researchKey(p), {
    requestedUrl: p?.website || '',
    research: p?.websiteResearch || null,
    logoDataUrl: p?.websiteResearch?.logoDataUrl || '',
    error: '',
    loading: false,
    logoWarning: '',
  });
}

function researchedValue(research: WebsiteResearch | null, key: keyof WebsiteResearch): string {
  const fieldValue = research?.[key];
  if (!fieldValue || typeof fieldValue !== 'object' || !('value' in fieldValue)) return '';
  return typeof fieldValue.value === 'string' ? fieldValue.value : '';
}

function sameWebsite(a: string, b: string): boolean {
  try { return new URL(a).href === new URL(b).href; } catch { return false; }
}

const TEMPLATES: Record<string, [string, number, TeamKey, string, string][]> = {
  'Traditional SEO': [['Meta Tag Suggestions', 10, 'SEO', 'Agency', 'Document']],
  'Link Building': [['Backlinks', 20, 'SEO', 'Agency', 'URL']],
  'Technical SEO': [['Technical Implementation', 5, 'Technical', 'Client', 'Before/After']],
  'Content Marketing': [['Blog Content', 8, 'Content', 'Agency', 'URL']],
  'Guest Posting': [['Guest Posts', 4, 'Outreach', 'Agency', 'URL']],
  'AI Listicles': [['AI Listicles', 4, 'SEO', 'Agency', 'URL']],
  'Reddit Marketing': [['Reddit Activities', 10, 'Outreach', 'Agency', 'URL']],
  'Local SEO': [['Local Citations', 15, 'SEO', 'Agency', 'URL'], ['GBP Posts', 8, 'SEO', 'Agency', 'URL']],
  'Digital PR': [['Digital PR Placements', 2, 'Outreach', 'Agency', 'URL']],
  ASO: [['ASO Updates', 2, 'SEO', 'Shared', 'Document']],
  AEO: [['FAQ Schema Implementation', 4, 'Technical', 'Agency', 'Before/After']],
  GEO: [['AI Answer Optimisation', 4, 'Content', 'Agency', 'Document']],
};

function rows<T>(key: string, init: () => T[]): T[] {
  return viewState(key, init());
}

export function onboardingPage(ctx: Ctx, projectId: string | null): Raw {
  const { db, me } = ctx;
  if (!projectId) {
    if (!can(me, 'create', 'projects')) return forbidden();
    return shell(null, 1, step1(null));
  }
  const p = db.projects.find((x) => x.id === projectId);
  if (!p) return notFound('Project');
  const editable = canManageProject(me, p) || p.createdBy === me.id;
  if (!editable && !can(me, 'approve', 'projects')) return forbidden();
  const maxStep = Math.min(9, Math.max(1, p.onboardingStep));
  let step = Number(ctx.route.query.step) || (p.status === 'Draft' ? maxStep : 9);
  if (step > maxStep && p.status === 'Draft') step = maxStep;
  step = Math.min(9, Math.max(1, step));
  const bodies: Record<number, () => Raw> = { 1: () => step1(p), 2: () => step2(p), 3: () => step3(p), 4: () => step4(p), 5: () => step5(p), 6: () => step6(p), 7: () => step7(p), 8: () => step8(p), 9: () => step9(p) };
  return shell(p, step, bodies[step]());
}

function shell(p: Project | null, step: number, body: Raw): Raw {
  const reached = p ? Math.min(9, p.onboardingStep) : 1;
  return html`<div class="page">
    ${pageHeader(p ? `${p.status === 'Draft' ? 'Onboarding' : 'Edit'}: ${p.productName}` : 'Onboard Project', p ? `Step ${step} of 9 — ${STEPS[step - 1]}` : 'Step 1 of 9 — Basic Information. The project stays in Draft until onboarding is complete and approved.', p ? html`<a class="btn" href="#/projects/${p.id}">Open workspace</a>` : '', [['Projects', '#/projects'], [p ? p.productName : 'Onboard Project', p ? `#/projects/${p.id}` : undefined], ...(p ? [['Onboarding'] as [string]] : [])])}
    <div class="wizard">
      <ol class="stepper" aria-label="Onboarding steps">${STEPS.map((s, i) => {
        const n = i + 1;
        const done = n < reached || (p && p.status !== 'Draft');
        const reachable = p && (n <= reached || p.status !== 'Draft');
        return html`<li class="${cx('step', n === step && 'current', done && 'done')}">${reachable ? html`<a href="#/projects/${p!.id}/onboarding?step=${n}"><span class="step-num">${done && n !== step ? icon('check', 13) : n}</span><span class="step-label">${s}</span></a>` : html`<span><span class="step-num">${n}</span><span class="step-label">${s}</span></span>`}</li>`;
      })}</ol>
      <div class="wizard-body">${body}</div>
    </div>
  </div>`;
}

function nav(p: Project | null, step: number, nextLabel = 'Save & continue'): Raw {
  return html`<div class="wizard-foot">${p && step > 1 ? html`<a class="btn" href="#/projects/${p.id}/onboarding?step=${step - 1}">${icon('chevronLeft', 15)} Back</a>` : html`<a class="btn" href="#/projects">Cancel</a>`}
    <span class="toolbar-spacer"></span>${formError()}<button class="btn btn-primary" type="submit">${nextLabel} ${icon('chevronRight', 15)}</button></div>`;
}

function step1(p: Project | null): Raw {
  const db = getDb();
  const state = researchState(p);
  const v = { ...(p || {}), ...(state.formValues || {}) } as Partial<Project> & Record<string, string>;
  return card('', html`<form data-submit="onb.save" data-step="1" data-project="${p?.id || ''}" novalidate>
    ${state.research ? card('Website research suggestions', websiteResearchSummary(state.research, state.logoDataUrl)) : ''}
    ${state.error ? alertBox('warning', state.error) : ''}
    ${state.logoWarning ? alertBox('warning', state.logoWarning) : ''}
    <div class="form-grid">
      ${field({ label: 'Product / brand name', name: 'productName', value: v.productName, required: true, hint: 'The brand clients know, e.g. “AutoNova Motors”' })}
      ${field({ label: 'Company name (legal entity)', name: 'companyName', value: state.formValues?.companyName ?? (p ? companyName(db, p) : ''), required: true, list: 'companies', hint: 'Kept separate from the product name' })}
      <datalist id="companies">${db.companies.filter((c) => !ctx.me.agencyId || c.agencyId === ctx.me.agencyId).map((c) => html`<option value="${c.name}"></option>`)}</datalist>
      ${field({ label: 'Founder name', name: 'founderName', value: v.founderName })}
      <div class="field"><label for="f-website">Website URL<span class="req">*</span></label><div class="input-group">${html`<input id="f-website" name="website" type="url" value="${v.website || ''}" required placeholder="https://www.example.com">`}<button type="button" class="btn btn-sm" data-act="onb.research" ${state.loading ? 'disabled' : ''}>${icon('sparkles', 14)} ${state.loading ? 'Researching…' : 'Research website'}</button></div><div class="hint">Research uses public website content only. Suggestions remain editable and unverified.</div></div>
      ${select({ label: 'Industry', name: 'industry', value: v.industry, required: true, options: Array.from(new Set([...INDUSTRIES, ...(v.industry ? [v.industry] : []), ...(researchedValue(state.research, 'industry') ? [researchedValue(state.research, 'industry')] : [])])), empty: 'Select industry' })}
      ${field({ label: 'Business model', name: 'businessModel', value: v.businessModel, placeholder: 'e.g. B2B SaaS, D2C' })}
      ${field({ label: 'Project start date', name: 'startDate', type: 'date', value: v.startDate || today(), required: true })}
      ${field({ label: 'Client city', name: 'city', value: v.city })}
      ${field({ label: 'State', name: 'state', value: v.state })}
      ${field({ label: 'Country', name: 'country', value: v.country, required: true })}
      ${textarea({ label: 'Business description', name: 'description', value: v.description, cls: 'span-2' })}
      ${field({ label: 'Target audience', name: 'targetAudience', value: v.targetAudience })}
      ${field({ label: 'Target area', name: 'targetLocation', value: v.targetLocation })}
      ${field({ label: 'Target age', name: 'targetAge', value: v.targetAge, placeholder: 'e.g. 25–45' })}
      ${field({ label: 'Target gender', name: 'targetGender', value: v.targetGender })}
      ${field({ label: 'SEO COD', name: 'seoCod', value: v.seoCod, hint: 'Internal designation / reference; confirm meaning with your team' })}
      ${field({ label: 'TL name of AM', name: 'amLeadName', value: v.amLeadName })}
      ${field({ label: 'Client finance POC', name: 'financePoc', value: v.financePoc })}
      ${textarea({ label: 'Business objectives', name: 'objectives', value: v.objectives, cls: 'span-2' })}
      <div class="field"><label>Project status</label><div>${badge(p?.status || 'Draft')} <span class="muted small">Becomes Active only after approval.</span></div></div>
    </div>${nav(p, 1, p ? 'Save & continue' : 'Create draft & continue')}</form>`);
}

function step2(p: Project): Raw {
  const list = rows<Contact>('onb-contacts-' + p.id, () => (p.contacts.length ? structuredClone(p.contacts) : [{ id: uid('ct'), name: '', designation: '', email: '', phone: '', primary: true }]));
  return card('', html`<form data-submit="onb.save" data-step="2" data-project="${p.id}" novalidate>
    <p class="muted">Primary contact receives approvals and reports in the Client Portal (client users are created by an admin).</p>
    ${list.map((c, i) => html`<div class="repeat-row" data-field="contacts.${i}">
      <div class="form-grid cols-4">${field({ label: 'Client name', name: `contacts.${i}.name`, value: c.name, required: true })}${field({ label: 'Designation', name: `contacts.${i}.designation`, value: c.designation })}${field({ label: 'Email', name: `contacts.${i}.email`, type: 'email', value: c.email, required: true })}${field({ label: 'Phone', name: `contacts.${i}.phone`, value: c.phone })}</div>
      <input type="hidden" name="contacts.${i}.id" value="${c.id}"><label class="check small"><input type="radio" name="primary" value="${i}" ${c.primary ? 'checked' : ''}><span>Primary contact</span></label>
      ${list.length > 1 ? html`<button type="button" class="btn btn-ghost btn-sm" data-act="onb.removeRow" data-list="contacts" data-index="${i}">${icon('trash', 14)} Remove</button>` : ''}</div>`)}
    <button type="button" class="btn btn-sm" data-act="onb.addRow" data-list="contacts">${icon('plus', 14)} Additional contact</button>
    ${nav(p, 2)}</form>`);
}

function step3(p: Project): Raw {
  const db = getDb();
  const t = p.team;
  const opt = (roles: Parameters<typeof usersByRoles>[1]) => usersByRoles(db, roles).map((u) => [u.id, `${u.name} (${userWorkload(db, u.id, today()).activeTasks} active tasks)`] as [string, string]);
  const execs = usersByRoles(db, ['seo_exec', 'content_exec', 'tech_exec', 'outreach_exec', 'qa_exec']);
  return card('', html`<form data-submit="onb.save" data-step="3" data-project="${p.id}" novalidate>
    <div class="form-grid">
      ${select({ label: 'Account Manager', name: 'accountManagerId', value: t.accountManagerId, required: true, options: opt(['account_manager']), empty: 'Select' })}
      ${select({ label: 'Project Manager', name: 'projectManagerId', value: t.projectManagerId, options: opt(['project_manager']), empty: 'None' })}
      ${select({ label: 'SEO Team Leader', name: 'seoTlId', value: t.seoTlId, options: opt(['seo_tl']), empty: 'None' })}
      ${select({ label: 'Content Team Leader', name: 'contentTlId', value: t.contentTlId, options: opt(['content_tl']), empty: 'None' })}
      ${select({ label: 'Technical Team Leader', name: 'techTlId', value: t.techTlId, options: opt(['tech_tl']), empty: 'None' })}
      ${select({ label: 'Outreach Team Leader', name: 'outreachTlId', value: t.outreachTlId, options: opt(['outreach_tl']), empty: 'None' })}
    </div>
    <fieldset class="fieldset"><legend>Other team members</legend><div class="check-grid">${execs.map((u) => checkbox('memberIds', `${u.name} · ${ROLE_LABELS[u.role]}`, t.memberIds.includes(u.id), u.id))}</div></fieldset>
    <p class="hint">Team Leaders are required for every team that owns a deliverable in the SOW.</p>
    ${nav(p, 3)}</form>`);
}

function step4(p: Project): Raw {
  const custom = p.services.filter((s) => !S.SERVICES.includes(s));
  const suggested = p.websiteResearch?.services.value || [];
  const selected = new Set([...p.services, ...suggested.filter((s) => S.SERVICES.some((known) => known.toLowerCase() === s.toLowerCase()))]);
  const customSuggested = suggested.filter((s) => !S.SERVICES.some((known) => known.toLowerCase() === s.toLowerCase()));
  return card('', html`<form data-submit="onb.save" data-step="4" data-project="${p.id}" novalidate>
    ${suggested.length ? alertBox('warning', html`Website suggestions are unverified. Review the selected services and edit them before saving. <details class="small"><summary>Source quote</summary><blockquote>${p.websiteResearch?.services.sourceQuote || ''}</blockquote></details>`) : ''}
    <div class="field" data-field="services"><label>Services in scope<span class="req">*</span></label><div class="check-grid">${S.SERVICES.map((s) => checkbox('services', s, selected.has(s), s))}</div></div>
    ${field({ label: 'Custom services', name: 'custom', value: [...custom, ...customSuggested.filter((s) => !custom.includes(s))].join(', '), hint: 'Comma-separated, e.g. “YouTube SEO, Marketplace SEO”. Website suggestions are not verified.' })}
    ${nav(p, 4)}</form>`);
}

function step5(p: Project): Raw {
  const db = getDb();
  const draft = db.sowVersions.find((s) => s.projectId === p.id && s.status === 'Draft') || db.sowVersions.filter((s) => s.projectId === p.id).sort((a, b) => b.version - a.version)[0];
  if (p.status !== 'Draft' && p.status !== 'Pending Approval') {
    return card('', html`${alertBox('info', html`This project is ${p.status}. Contractual scope changes create a new SOW version from the <a class="link" href="#/projects/${p.id}/sow">Scope of Work</a> tab so history is preserved.`)}<div class="wizard-foot"><a class="btn" href="#/projects/${p.id}/onboarding?step=4">Back</a><span class="toolbar-spacer"></span><a class="btn btn-primary" href="#/projects/${p.id}/onboarding?step=6">Continue</a></div>`);
  }
  const list = rows<SowDeliverable>('onb-sow-' + p.id, () => (draft?.deliverables.length ? structuredClone(draft.deliverables) : []));
  return card('', html`<form data-submit="onb.save" data-step="5" data-project="${p.id}" novalidate>
    <div class="row-between"><p class="muted">Monthly contractual deliverables. Quantities pre-fill every monthly deployment. CRM sample: Tech Implementation (0) is excluded from active scope; Scrub Team is mapped to Outreach until a dedicated role is implemented.</p><div style="display:flex;flex-wrap:wrap;gap:8px"><button type="button" class="btn btn-sm" data-act="onb.template" data-project="${p.id}">${icon('sparkles', 14)} Suggest from services</button><button type="button" class="btn btn-sm" data-act="onb.pdfTemplate" data-project="${p.id}">Load CRM UI/UX sample</button><button type="button" class="btn btn-sm btn-primary" data-act="aiSow.open" data-project="${p.id}">${icon('upload', 14)} Extract from SOW document</button></div></div>
    ${list.length ? '' : empty('No deliverables yet', 'Upload the signed SOW and let AI extract the deliverables, add them manually, or generate suggestions from the selected services.')}
    <div data-field="deliverables">${sowRowsEditor(list)}</div>
    <button type="button" class="btn btn-sm" data-act="onb.addRow" data-list="sow">${icon('plus', 14)} Add deliverable</button>
    ${nav(p, 5)}</form>`);
}

export function sowRowsEditor(list: SowDeliverable[], listKey = 'sow'): Raw {
  return html`<div class="table-scroll"><table class="table table-compact sow-edit"><thead><tr><th>Deliverable</th><th style="width:90px">Monthly qty</th><th>Responsible team</th><th>Ownership</th><th>Evidence required</th><th>Frequency</th><th>Completion criteria</th><th></th></tr></thead><tbody>
    ${list.map((d, i) => html`<tr data-field="deliverables.${i}">
      <td><input name="d.${i}.name" value="${d.name}" aria-label="Deliverable name" required><input type="hidden" name="d.${i}.id" value="${d.id}"></td>
      <td><input name="d.${i}.monthlyQty" type="number" min="1" step="1" value="${d.monthlyQty}" aria-label="Monthly quantity" required></td>
      <td><select name="d.${i}.team" aria-label="Team">${TEAMS.map((t) => html`<option ${t === d.team ? 'selected' : ''}>${t}</option>`)}</select></td>
      <td><select name="d.${i}.ownership" aria-label="Ownership">${OWNERSHIP.map((t) => html`<option ${t === d.ownership ? 'selected' : ''}>${t}</option>`)}</select></td>
      <td><select name="d.${i}.evidence" aria-label="Evidence">${EVIDENCE.map((t) => html`<option ${t === d.evidence ? 'selected' : ''}>${t}</option>`)}</select></td>
      <td><select name="d.${i}.frequency" aria-label="Frequency">${['Monthly', 'Weekly', 'Quarterly', 'One-time'].map((t) => html`<option ${t === d.frequency ? 'selected' : ''}>${t}</option>`)}</select></td>
      <td><input name="d.${i}.completionCriteria" value="${d.completionCriteria}" aria-label="Completion criteria" placeholder="e.g. Live & indexed"></td>
      <td><button type="button" class="icon-btn" data-act="onb.removeRow" data-list="${listKey}" data-index="${i}" aria-label="Remove ${d.name || 'row'}">${icon('trash', 15)}</button></td></tr>`)}
  </tbody></table></div>`;
}

export function readSowRows(form: HTMLFormElement): SowDeliverable[] {
  const v = formValues(form);
  const out: SowDeliverable[] = [];
  for (let i = 0; `d.${i}.name` in v; i++) {
    out.push({ id: v[`d.${i}.id`] || uid('sd'), name: v[`d.${i}.name`], monthlyQty: Number(v[`d.${i}.monthlyQty`]), team: v[`d.${i}.team`] as TeamKey, ownership: v[`d.${i}.ownership`] as SowDeliverable['ownership'], evidence: v[`d.${i}.evidence`] as SowDeliverable['evidence'], frequency: v[`d.${i}.frequency`] as SowDeliverable['frequency'], completionCriteria: v[`d.${i}.completionCriteria`] });
  }
  return out;
}

function step6(p: Project): Raw {
  const list = rows<Competitor>('onb-comp-' + p.id, () => structuredClone(p.competitors));
  const suggestions = p.websiteResearch?.competitors.value || [];
  return card('', html`<form data-submit="onb.save" data-step="6" data-project="${p.id}" novalidate>
    <p class="muted">Optional — used for benchmarking in reports.</p>
    ${suggestions.length ? alertBox('warning', html`The source website explicitly named these possible competitors. They are unverified suggestions; do not treat them as confirmed without review. <details class="small"><summary>Source quote</summary><blockquote>${p.websiteResearch?.competitors.sourceQuote || ''}</blockquote></details><button type="button" class="btn btn-sm" data-act="onb.addResearchCompetitors" data-project="${p.id}">Add suggestions for review</button>`) : ''}
    ${list.map((c, i) => html`<div class="repeat-row" data-field="competitors.${i}"><div class="form-grid cols-4">
      ${field({ label: 'Competitor name', name: `c.${i}.name`, value: c.name })}${field({ label: 'Website URL', name: `c.${i}.url`, value: c.url, type: 'url' })}
      ${select({ label: 'Category', name: `c.${i}.category`, value: c.category, options: ['Direct', 'Indirect', 'SERP', 'Aspirational'] })}${field({ label: 'Notes', name: `c.${i}.notes`, value: c.notes, hint: 'Use a non-sensitive account reference only; do not enter bank credentials.' })}</div>
      <input type="hidden" name="c.${i}.id" value="${c.id}"><button type="button" class="btn btn-ghost btn-sm" data-act="onb.removeRow" data-list="comp" data-index="${i}">${icon('trash', 14)} Remove</button></div>`)}
    <button type="button" class="btn btn-sm" data-act="onb.addRow" data-list="comp">${icon('plus', 14)} Add competitor</button>
    ${nav(p, 6)}</form>`);
}

function step7(p: Project): Raw {
  const me = currentUser()!;
  if (!can(me, 'edit', 'commercial')) return card('', html`${alertBox('info', 'Commercial details are restricted to Account Managers, Finance and Management.')}<div class="wizard-foot"><span class="toolbar-spacer"></span><a class="btn btn-primary" href="#/projects/${p.id}/onboarding?step=8">Continue</a></div>`);
  const c = p.commercial;
  const suggestionKey = `onb-commercial-suggest-${p.id}`;
  const applyKey = `onb-commercial-apply-${p.id}`;
  const suggestions = viewState<ExtractedCommercialTerms | null>(suggestionKey, null);
  const applySuggestions = viewState(applyKey, false);
  const value = <T>(current: T, suggested: ExtractedTerm<T> | undefined, use: boolean, defaultValue?: T): T | string => {
    if (use && (current === '' || current === 0 || current === defaultValue) && suggested?.value !== null && suggested?.value !== undefined) return suggested.value;
    return current;
  };
  const using = !!suggestions && applySuggestions;
  return card('', html`<form data-submit="onb.save" data-step="7" data-project="${p.id}" novalidate>
    ${suggestions ? alertBox('warning', html`Contract values are unverified references, not confirmed current terms. ${suggestions.currency.value ? html`Detected currency: ${suggestions.currency.value} (this local invoice workflow still uses agency-level currency). ` : ''}${!using ? html`<button type="button" class="btn btn-sm" data-act="onb.applyContractTerms" data-project="${p.id}">Apply supported values to this editable draft</button>` : html`Supported values are prefilled below; verify them against the original contract before saving.`}
      <details class="small"><summary>Extracted values and source quotes</summary>${([
        ['Currency', suggestions.currency], ['Retainer', suggestions.retainer], ['Billing frequency', suggestions.billingFrequency],
        ['Billing model', suggestions.billingModel], ['Agreement start', suggestions.agreementStart], ['Agreement end', suggestions.agreementEnd],
        ['Tax rate', suggestions.taxRate], ['Additional budget', suggestions.additionalBudget],
      ] as [string, ExtractedTerm<unknown>][]).map(([label, term]) => html`<div class="research-row"><dt>${label}</dt><dd>${term.value === null ? 'Not stated' : term.value} ${term.sourceQuote ? html`<blockquote class="muted">“${term.sourceQuote}”</blockquote>` : ''}</dd></div>`)}</details>`) : ''}
    <div class="form-grid">
      ${field({ label: 'Monthly retainer', name: 'retainer', type: 'number', min: 0, step: '1', value: value(c.retainer || '', suggestions?.retainer, using), required: true, hint: suggestions?.currency.value ? `Contract currency suggestion: ${suggestions.currency.value}; invoicing still uses agency currency.` : '' })}
      ${select({ label: 'Billing frequency', name: 'billingFrequency', value: value(c.billingFrequency, suggestions?.billingFrequency, using, 'Monthly'), options: ['Monthly', 'Quarterly', 'Half-Yearly', 'Yearly'] })}
      ${select({ label: 'Billing model', name: 'billingModel', value: value(c.billingModel, suggestions?.billingModel, using, 'Prepaid'), options: [['Prepaid', 'Prepaid — invoice in advance'], ['Postpaid', 'Postpaid — invoice after month reconciliation']] })}
      ${field({ label: 'GST / tax rate (%)', name: 'taxRate', type: 'number', min: 0, max: 50, step: '0.01', value: value(c.taxRate, suggestions?.taxRate, using, getDb().settings.defaultTaxRate) })}
      ${field({ label: 'Agreement start date', name: 'agreementStart', type: 'date', value: value(c.agreementStart, suggestions?.agreementStart, using), required: true })}
      ${field({ label: 'Agreement end date', name: 'agreementEnd', type: 'date', value: value(c.agreementEnd, suggestions?.agreementEnd, using) })}
      ${field({ label: 'Additional budgets', name: 'additionalBudget', type: 'number', min: 0, value: value(c.additionalBudget || 0, suggestions?.additionalBudget, using, 0) })}
      ${textarea({ label: 'Account details / commercial notes', name: 'notes', value: c.notes, hint: 'Use a non-sensitive account reference only; do not enter bank credentials.' })}
    </div>${nav(p, 7)}</form>`);
}

function step8(p: Project): Raw {
  const db = getDb();
  const docs = db.documents.filter((d) => d.projectId === p.id);
  const need = ['Client Agreement', 'Approved SOW', 'Commercial Proposal'];
  return card('', html`<form data-submit="onb.save" data-step="8" data-project="${p.id}" novalidate>
    <p class="muted">Upload the signed agreement, approved SOW, proposal and any supporting documents. Files are stored privately; only approved documents can be shared with the client.</p>
    <div class="list bordered">${need.map((n) => {
      const d = docs.find((x) => x.category === n);
      return html`<div class="list-row">${d ? badge('Uploaded') : badge('Missing', 'amber')}<span class="list-main"><strong>${n}</strong>${d ? html`<span class="muted small"> · ${d.name} ${d.fileName ? '(' + d.fileName + ')' : ''}</span>` : ''}</span></div>`;
    })}${docs.filter((d) => !need.includes(d.category)).map((d) => html`<div class="list-row">${badge(d.category, 'gray')}<span class="list-main">${d.name}</span></div>`)}</div>
    <button type="button" class="btn btn-sm" data-act="doc.upload" data-project="${p.id}">${icon('upload', 14)} Upload document</button>
    <p class="hint">Documents are recommended but not mandatory for activation.</p>
    ${nav(p, 8)}</form>`);
}

function step9(p: Project): Raw {
  const db = getDb();
  const me = currentUser()!;
  const issues = S.projectActivationIssues(db, p);
  const sow = db.sowVersions.filter((s) => s.projectId === p.id).sort((a, b) => b.version - a.version)[0];
  const row = (l: string, v: Raw | string) => html`<div class="dl-row"><dt>${l}</dt><dd>${v || '—'}</dd></div>`;
  const canSubmit = (p.status === 'Draft' || p.status === 'Inactive') && (canManageProject(me, p) || me.role === 'super_admin' || p.createdBy === me.id);
  const canApprove = p.status === 'Pending Approval' && can(me, 'approve', 'projects');
  return html`${issues.length ? alertBox('error', html`<ul class="bullets">${issues.map((i) => html`<li>${i}</li>`)}</ul>`, 'Mandatory information missing:') : alertBox('success', 'All mandatory onboarding information is complete.')}
    <div class="grid-2">
      ${card('Summary', html`<dl class="dl">${row('Product', p.productName)}${row('Company', companyName(db, p))}${row('Website', p.website)}${row('Industry', p.industry)}${row('Start date', fmtDate(p.startDate))}${row('Primary contact', p.contacts.find((c) => c.primary)?.name || '')}${row('Account Manager', userName(db, p.team.accountManagerId))}${row('Services', p.services.join(', '))}${row('Competitors', String(p.competitors.length))}${can(me, 'view', 'commercial') ? row('Retainer', `${fmtMoney(p.commercial.retainer)} / month · ${p.commercial.billingModel}`) : ''}${row('Status', badge(p.status))}</dl>`)}
      ${card(`Scope of Work${sow ? ` v${sow.version}` : ''}`, sow?.deliverables.length ? html`<table class="table table-compact"><thead><tr><th>Deliverable</th><th class="ta-right">Qty</th><th>Team</th><th>Ownership</th></tr></thead><tbody>${sow.deliverables.map((d) => html`<tr><td>${d.name}</td><td class="ta-right">${d.monthlyQty}</td><td>${d.team}</td><td>${badge(d.ownership)}</td></tr>`)}</tbody></table>` : empty('No deliverables'), { pad: false })}
    </div>
    <div class="wizard-foot card-like"><a class="btn" href="#/projects/${p.id}/onboarding?step=8">${icon('chevronLeft', 15)} Back</a><span class="toolbar-spacer"></span>
      ${canSubmit ? html`<button class="btn btn-primary" data-act="onb.submit" data-project="${p.id}" ${issues.length ? 'disabled' : ''}>${icon('send', 15)} Submit for approval</button>` : ''}
      ${canApprove ? html`<button class="btn" data-act="project.return" data-id="${p.id}">Return to draft</button><button class="btn btn-primary" data-act="project.approve" data-id="${p.id}" ${issues.length ? 'disabled' : ''}>${icon('check', 15)} Approve & activate</button>` : ''}
      ${p.status === 'Pending Approval' && !canApprove ? html`<span class="muted">Waiting for Super Admin approval.</span>` : ''}
      ${p.status === 'Active' ? html`<a class="btn btn-primary" href="#/projects/${p.id}">Project is active — open workspace</a>` : ''}
    </div>`;
}

function captureRows(list: string, form: HTMLFormElement, pid: string) {
  const v = formValues(form);
  if (list === 'contacts') {
    const arr: Contact[] = [];
    for (let i = 0; `contacts.${i}.name` in v; i++) arr.push({ id: v[`contacts.${i}.id`] || uid('ct'), name: v[`contacts.${i}.name`], designation: v[`contacts.${i}.designation`], email: v[`contacts.${i}.email`], phone: v[`contacts.${i}.phone`], primary: v.primary === String(i) });
    return arr;
  }
  if (list === 'sow') return readSowRows(form);
  const arr: Competitor[] = [];
  for (let i = 0; `c.${i}.name` in v; i++) arr.push({ id: v[`c.${i}.id`] || uid('cmp'), name: v[`c.${i}.name`], url: v[`c.${i}.url`], category: v[`c.${i}.category`] as Competitor['category'], notes: v[`c.${i}.notes`] });
  return arr;
}

const LIST_KEY: Record<string, string> = { contacts: 'onb-contacts-', sow: 'onb-sow-', comp: 'onb-comp-' };

actions({
  'onb.research': async (el) => {
    const form = el.closest('form') as HTMLFormElement | null;
    if (!form) return;
    const projectId = form.dataset.project || '';
    const project = projectId ? getDb().projects.find((item) => item.id === projectId) || null : null;
    const state = researchState(project);
    state.formValues = formValues(form);
    const website = (form.querySelector('[name=website]') as HTMLInputElement | null)?.value.trim() || '';
    state.requestedUrl = website;
    state.error = '';
    if (!website) {
      state.error = 'Enter a public website URL before researching.';
      rerender();
      return;
    }
    state.loading = true;
    rerender();
    try {
      const result = await researchWebsite(website);
      state.research = result.research;
      state.logoDataUrl = result.logoDataUrl || '';
      state.research.logoDataUrl = state.logoDataUrl || undefined;
      state.logoWarning = result.logoWarning || '';
      const suggestions: Partial<Record<string, string>> = {
        productName: researchedValue(state.research, 'brandName'),
        companyName: researchedValue(state.research, 'legalName'),
        industry: researchedValue(state.research, 'industry'),
        businessModel: researchedValue(state.research, 'businessModel'),
        city: researchedValue(state.research, 'city'),
        state: researchedValue(state.research, 'state'),
        country: researchedValue(state.research, 'country'),
        description: researchedValue(state.research, 'description'),
      };
      for (const [key, value] of Object.entries(suggestions)) {
        if (value && !state.formValues[key]?.trim()) state.formValues[key] = value;
      }
    } catch (error) {
      state.error = (error as Error).message || 'Website research failed.';
    } finally {
      state.loading = false;
      rerender();
    }
  },
  'onb.addResearchCompetitors': (el) => {
    const project = getDb().projects.find((item) => item.id === el.dataset.project);
    if (!project?.websiteResearch?.competitors.value?.length) return;
    const key = 'onb-comp-' + project.id;
    const existing = rows<Competitor>(key, () => structuredClone(project.competitors));
    const names = new Set(existing.map((item) => item.name.toLowerCase()));
    const added = project.websiteResearch.competitors.value
      .filter((item) => !names.has(item.name.toLowerCase()))
      .map((item): Competitor => ({
        id: uid('cmp'),
        name: item.name,
        url: item.url,
        category: 'Direct',
        notes: `Unverified suggestion from ${project.websiteResearch!.sourceUrl}. Source quote: ${project.websiteResearch!.competitors.sourceQuote}`,
      }));
    setView(key, [...existing, ...added]);
  },
  'onb.applyContractTerms': (el) => {
    const projectId = el.dataset.project!;
    setView(`onb-commercial-apply-${projectId}`, true);
  },
  'onb.addRow': (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const pid = form.dataset.project!;
    const list = el.dataset.list!;
    const arr = captureRows(list, form, pid) as unknown[];
    if (list === 'contacts') arr.push({ id: uid('ct'), name: '', designation: '', email: '', phone: '', primary: false });
    else if (list === 'sow') arr.push({ id: uid('sd'), name: '', monthlyQty: 1, team: 'SEO', ownership: 'Agency', evidence: 'URL', frequency: 'Monthly', completionCriteria: '' });
    else arr.push({ id: uid('cmp'), name: '', url: '', category: 'Direct', notes: '' });
    setView(LIST_KEY[list] + pid, arr);
  },
  'onb.removeRow': (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const pid = form.dataset.project!;
    const list = el.dataset.list!;
    const arr = (captureRows(list, form, pid) as unknown[]).filter((_, i) => i !== Number(el.dataset.index));
    setView(LIST_KEY[list] + pid, arr);
  },
  'onb.pdfTemplate': (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const current = readSowRows(form);
    const names = new Set(current.map(d => d.name.toLowerCase()));
    const template: [string, number, TeamKey, SowDeliverable['ownership'], SowDeliverable['evidence']][] = [
      ['Content Writing',10,'Content','Client','Document'], ['Content Strategy',10,'SEO','Agency','Document'], ['Backlink',10,'SEO','Agency','URL'], ['Outreach',10,'SEO','Agency','URL'], ['Tech Recommendation',10,'SEO','Agency','Document'], ['Reddit Thread',10,'Outreach','Agency','URL'], ['Reddit Comment',20,'Outreach','Agency','URL']
    ];
    const add = template.filter(([name]) => !names.has(name.toLowerCase())).map(([name, monthlyQty, team, ownership, evidence]): SowDeliverable => ({id:uid('sd'),name,monthlyQty,team,ownership,evidence,frequency:'Monthly',completionCriteria:''}));
    setView('onb-sow-' + el.dataset.project!, [...current,...add]);
    toast('PDF sample loaded. Review quantities and team mapping. Zero-count Tech Implementation is excluded; Scrub maps to Outreach.','info');
  },
  'onb.template': (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const pid = el.dataset.project!;
    const p = getDb().projects.find((x) => x.id === pid)!;
    const current = readSowRows(form);
    const names = new Set(current.map((d) => d.name.toLowerCase()));
    const add: SowDeliverable[] = [];
    for (const s of [...p.services, '__reports']) {
      const tpl = s === '__reports' ? [['Monthly Reports', 1, 'Account Management', 'Agency', 'Report File']] as [string, number, TeamKey, string, string][] : TEMPLATES[s] || [];
      for (const [name, qty, team, own, ev] of tpl) if (!names.has(name.toLowerCase())) { names.add(name.toLowerCase()); add.push({ id: uid('sd'), name, monthlyQty: qty, team, ownership: own as SowDeliverable['ownership'], evidence: ev as SowDeliverable['evidence'], frequency: 'Monthly', completionCriteria: '' }); }
    }
    if (!add.length) toast('All suggested deliverables for the selected services are already listed.', 'info');
    setView('onb-sow-' + pid, [...current, ...add]);
  },
  'onb.save': (el) => {
    const f = el as HTMLFormElement;
    const step = Number(f.dataset.step);
    const pid = f.dataset.project || '';
    const v = formValues(f);
    const me = currentUser()!;
    attempt(() => {
      if (step === 1) {
        const research = researchState(pid ? getDb().projects.find((item) => item.id === pid) || null : null);
        const data: S.BasicInfo = { productName: v.productName, companyName: v.companyName, founderName: v.founderName, website: v.website, industry: v.industry, businessModel: v.businessModel, startDate: v.startDate, city: v.city, state: v.state, country: v.country, description: v.description, targetAudience: v.targetAudience, targetLocation: v.targetLocation, targetAge: v.targetAge, targetGender: v.targetGender, seoCod: v.seoCod, amLeadName: v.amLeadName, financePoc: v.financePoc, objectives: v.objectives, websiteResearch: research.research && sameWebsite(research.requestedUrl, v.website) ? research.research : undefined };
        if (!pid) {
          const p = S.createProjectDraft(me.id, data);
          delete ui.view[researchKey(null)];
          toast('Draft project created.', 'success');
          navigate(`#/projects/${p.id}/onboarding?step=2`);
          return;
        }
        S.saveOnboardingStep(me.id, pid, { step: 1, data });
        research.formValues = undefined;
      } else if (step === 2) {
        S.saveOnboardingStep(me.id, pid, { step: 2, data: { contacts: captureRows('contacts', f, pid) as Contact[] } });
      } else if (step === 3) {
        S.saveOnboardingStep(me.id, pid, { step: 3, data: { accountManagerId: v.accountManagerId || null, projectManagerId: v.projectManagerId || null, seoTlId: v.seoTlId || null, contentTlId: v.contentTlId || null, techTlId: v.techTlId || null, outreachTlId: v.outreachTlId || null, memberIds: v._all.memberIds || [] } });
      } else if (step === 4) {
        const services = [...(v._all.services || []), ...(v.custom || '').split(',').map((s) => s.trim()).filter(Boolean)];
        S.saveOnboardingStep(me.id, pid, { step: 4, data: { services } });
      } else if (step === 5) {
        S.saveOnboardingStep(me.id, pid, { step: 5, data: { deliverables: readSowRows(f) } });
      } else if (step === 6) {
        S.saveOnboardingStep(me.id, pid, { step: 6, data: { competitors: captureRows('comp', f, pid) as Competitor[] } });
      } else if (step === 7) {
        S.saveOnboardingStep(me.id, pid, { step: 7, data: { retainer: Number(v.retainer), billingFrequency: v.billingFrequency as 'Monthly', billingModel: v.billingModel as 'Prepaid', agreementStart: v.agreementStart, agreementEnd: v.agreementEnd, additionalBudget: Number(v.additionalBudget || 0), taxRate: Number(v.taxRate || 0), notes: v.notes } });
        delete ui.view[`onb-commercial-suggest-${pid}`];
        delete ui.view[`onb-commercial-apply-${pid}`];
      } else if (step === 8) {
        S.saveOnboardingStep(me.id, pid, { step: 8, data: {} });
      }
      for (const k of Object.values(LIST_KEY)) delete ui.view[k + pid];
      toast(`Step ${step} saved.`, 'success');
      navigate(`#/projects/${pid}/onboarding?step=${step + 1}`);
    }, f);
  },
  'onb.submit': (el) => {
    const pid = el.dataset.project!;
    confirmDialog({ title: 'Submit for approval?', body: 'An authorized Super Admin will review the onboarding and activate the project. You can still edit details while it is pending.', confirmLabel: 'Submit for approval', tone: 'primary', onConfirm: () => { S.submitProjectForApproval(currentUser()!.id, pid); toast('Submitted for approval.', 'success'); } });
  },
});

