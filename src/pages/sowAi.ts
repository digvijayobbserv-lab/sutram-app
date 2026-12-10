// AI SOW extraction dialog: upload a Scope of Work, let Claude (on the server) read it,
// review what it found with source quotes and confidence, preview the monthly plan,
// then load the chosen deliverables into the SOW editor. Nothing is saved until the
// user saves the SOW draft as usual, so management approval still applies.
import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { badge, alertBox, card } from '../ui/components.ts';
import { actions, openModal, closeModal, modalShell, ui, rerender, setView, toast, db as getDb } from '../app/core.ts';
import { readSowRows } from './onboarding.ts';
import { fmtMonth, addMonths, currentMonth, uid } from '../core/util.ts';
import { normaliseExtraction, buildPlan, PERIOD_LABEL } from '../core/sowPlan.ts';
import type { ReviewedDeliverable, SowExtraction, MonthlyPlan, ExtractedCommercialTerms, ExtractedTerm } from '../core/sowPlan.ts';
import type { SowDeliverable, Project, Month } from '../core/types.ts';

const ENDPOINT = '/api/ai/sow-extract';
const MAX_BYTES = 10 * 1024 * 1024;
const PLAN_MONTHS = 6;

interface AiState {
  pid: string;
  listKey: string; // ui.view key of the SOW editor rows to fill
  existing: SowDeliverable[];
  phase: 'pick' | 'loading' | 'review';
  fileName: string;
  text: string;
  error: string;
  rows: ReviewedDeliverable[];
  include: Record<string, boolean>;
  ambiguities: string[];
  clientName: string;
  termMonths: number;
  commercialTerms: ExtractedCommercialTerms | null;
  startMonth: Month;
  mode: 'replace' | 'append';
  model: string;
  lockStart: boolean; // true when the SOW editor already fixes the effective month
}

let state: AiState | null = null;
let picked: { name: string; mediaType: string; dataBase64?: string; text?: string } | null = null;
let projectCtx: { projectName: string; services: string[] } = { projectName: '', services: [] };

/** Open the dialog. `existing` are the rows currently in the editor (unsaved edits included). */
export function openSowAi(p: Project, listKey: string, existing: SowDeliverable[], startMonth?: Month, lockStart = false) {
  picked = null;
  projectCtx = { projectName: p.productName, services: p.services };
  state = {
    pid: p.id, listKey, existing, phase: 'pick', fileName: '', text: '', error: '', rows: [], include: {}, ambiguities: [],
    clientName: '', termMonths: 0, commercialTerms: null, startMonth: startMonth || addMonths(currentMonth(), 1), mode: existing.some((d) => d.name.trim()) ? 'append' : 'replace', model: '', lockStart,
  };
  openModal(render, 'xl');
}

const confTone = { high: 'green', medium: 'amber', low: 'red' } as const;

export function planTable(plan: MonthlyPlan): Raw {
  return html`<div class="table-scroll"><table class="table table-compact"><thead><tr><th>Deliverable</th><th>Team</th>${plan.months.map((m) => html`<th class="ta-right">${fmtMonth(m)}</th>`)}<th class="ta-right">Total</th></tr></thead><tbody>
    ${plan.rows.map((r) => html`<tr><td class="strong">${r.name}</td><td>${r.team}</td>${r.byMonth.map((q) => html`<td class="ta-right ${q ? '' : 'muted'}">${q || '–'}</td>`)}<td class="ta-right strong">${r.total}</td></tr>`)}
    <tr><td class="strong">Units per month</td><td></td>${plan.monthTotals.map((t) => html`<td class="ta-right strong">${t}</td>`)}<td class="ta-right strong">${plan.monthTotals.reduce((a, b) => a + b, 0)}</td></tr>
  </tbody></table></div>`;
}

function render(): Raw {
  const s = state!;
  if (s.phase === 'review') return renderReview(s);
  const loading = s.phase === 'loading';
  return modalShell(
    'Extract deliverables from a SOW',
    html`<form id="ai-sow-form" data-submit="aiSow.extract" novalidate>
      <p class="muted">Upload the client's Scope of Work. The selected contract text or PDF will be sent to the server-configured Anthropic service only after you confirm below. Review every extracted value before it enters the SOW; no employee directory data is sent.</p>
      <div class="field"><label>SOW document (PDF, TXT or MD, up to 10 MB)</label>
        <input type="file" name="file" accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown" data-change="aiSow.file" ${loading ? 'disabled' : ''}>
        ${s.fileName ? html`<p class="hint">${icon('fileText', 13)} ${s.fileName}</p>` : ''}</div>
      <div class="field"><label>Or paste the SOW text</label><textarea name="text" rows="6" placeholder="Paste the deliverables section of the contract…" data-input="aiSow.text" ${loading ? 'disabled' : ''}>${s.text}</textarea></div>
      <label class="check"><input type="checkbox" name="contractConsent" value="yes" required ${loading ? 'disabled' : ''}><span>I authorize sending this selected contract/SOW content to the configured AI service for extraction. I will not include employee records or unrelated personal data.</span></label>
      ${s.error ? alertBox('error', s.error) : ''}
      ${loading ? alertBox('info', 'Reading the document. This usually takes 20 to 60 seconds…') : ''}
    </form>`,
    html`<button class="btn" data-act="modal.close">Cancel</button><button class="btn btn-primary" type="submit" form="ai-sow-form" ${loading ? 'disabled' : ''}>${icon('sparkles', 14)} ${loading ? 'Extracting…' : 'Extract with AI'}</button>`,
    `For ${projectCtx.projectName}`,
  );
}

function chosen(s: AiState): ReviewedDeliverable[] {
  return s.rows.filter((r) => s.include[r.id]);
}

function renderReview(s: AiState): Raw {
  const rows = chosen(s);
  const plan = buildPlan(rows, s.startMonth, PLAN_MONTHS);
  const lowCount = s.rows.filter((r) => r.confidence !== 'high' || r.notes.length).length;
  const startOptions = Array.from({ length: 13 }, (_, i) => addMonths(currentMonth(), i - 3));
  if (!startOptions.includes(s.startMonth)) startOptions.unshift(s.startMonth);
  return modalShell(
    html`${icon('sparkles', 16)} Review extracted deliverables`,
    html`<div class="stack">
      <p class="muted small">From <strong>${s.fileName || 'pasted text'}</strong>${s.clientName ? html` · client: ${s.clientName}` : ''}${s.termMonths ? html` · term: ${s.termMonths} months` : ''} · ${s.rows.length} deliverables found. AI output can be wrong: check each row against its source line.</p>
      ${lowCount ? alertBox('warning', `${lowCount} row${lowCount === 1 ? ' needs' : 's need'} a closer look (medium or low confidence, or a conversion was assumed). See the notes under each name.`) : ''}
      ${s.ambiguities.length ? alertBox('info', html`<ul class="plain-list">${s.ambiguities.map((a) => html`<li>${a}</li>`)}</ul>`, 'Questions to confirm with the client:') : ''}
      ${s.commercialTerms ? commercialTermsPanel(s.commercialTerms) : ''}
      <div class="table-scroll"><table class="table table-compact"><thead><tr><th></th><th>Deliverable</th><th>Contract says</th><th class="ta-right">Monthly qty</th><th>Frequency</th><th>Team</th><th>Evidence</th><th>Confidence</th></tr></thead><tbody>
        ${s.rows.map((r) => html`<tr>
          <td><input type="checkbox" data-change="aiSow.toggle" data-id="${r.id}" aria-label="Include ${r.name}" ${s.include[r.id] ? 'checked' : ''}></td>
          <td><div class="strong">${r.name}</div>
            ${r.notes.map((n) => html`<div class="small muted">${icon('info', 12)} ${n}</div>`)}
            ${r.sourceQuote ? html`<details class="small"><summary class="muted">Source line</summary><blockquote class="muted">“${r.sourceQuote}”</blockquote></details>` : ''}</td>
          <td>${r.originalQty} ${PERIOD_LABEL[r.originalPeriod]}</td>
          <td class="ta-right strong">${r.monthlyQty}</td><td>${r.frequency}</td><td>${r.team}</td><td>${r.evidence}</td>
          <td>${badge(r.confidence[0].toUpperCase() + r.confidence.slice(1), confTone[r.confidence])}</td></tr>`)}
      </tbody></table></div>
      ${card(
        html`Monthly plan preview`,
        rows.length ? planTable(plan) : html`<p class="muted">Select at least one deliverable.</p>`,
        {
          sub: 'Quarterly items fall in the first month of each quarter of the SOW; one-time items in its first month.',
          actions: html`<label class="small">Starting <select data-change="aiSow.start">${startOptions.map((m) => html`<option value="${m}" ${m === s.startMonth ? 'selected' : ''}>${fmtMonth(m)}</option>`)}</select></label>`,
          pad: false,
        },
      )}
      ${s.existing.some((d) => d.name.trim()) ? html`<fieldset class="fieldset"><legend>The SOW editor already has ${s.existing.filter((d) => d.name.trim()).length} deliverables</legend>
        <label class="check"><input type="radio" name="ai-mode" value="append" data-change="aiSow.mode" ${s.mode === 'append' ? 'checked' : ''}> Add the new ones (skip names already there)</label>
        <label class="check"><input type="radio" name="ai-mode" value="replace" data-change="aiSow.mode" ${s.mode === 'replace' ? 'checked' : ''}> Replace them</label></fieldset>` : ''}
    </div>`,
    html`<button class="btn" data-act="aiSow.back">Try another file</button><span class="toolbar-spacer"></span><button class="btn" data-act="modal.close">Cancel</button>
      <button class="btn btn-primary" data-act="aiSow.apply" ${rows.length ? '' : 'disabled'}>${icon('check', 14)} Use ${rows.length} deliverable${rows.length === 1 ? '' : 's'}</button>`,
    s.model ? `Read by ${s.model}` : '',
  );
}

function commercialTermsPanel(terms: ExtractedCommercialTerms): Raw {
  const entries: [string, ExtractedTerm<unknown>][] = [
    ['Currency', terms.currency], ['Retainer', terms.retainer], ['Billing frequency', terms.billingFrequency],
    ['Billing model', terms.billingModel], ['Agreement start', terms.agreementStart], ['Agreement end', terms.agreementEnd],
    ['Tax rate', terms.taxRate], ['Additional budget', terms.additionalBudget],
  ];
  const found = entries.some(([, term]) => term.value !== null && term.value !== '');
  return card('Commercial references from the contract', html`
    ${alertBox('warning', 'Historical contract terms are references only, not confirmed current commercial agreements. Check the original contract and get authorized approval before using these values.')}
    <div class="research-fields">${entries.map(([label, term]) => html`<div class="research-row"><dt>${label}</dt><dd>${term.value === null || term.value === '' ? 'Not stated' : term.value} ${badge(term.value === null || term.value === '' ? 'Missing' : `${term.confidence} · unverified`, term.value === null || term.value === '' ? 'gray' : 'amber')}${term.sourceQuote ? html`<details class="small"><summary class="muted">Source quote</summary><blockquote class="muted">“${term.sourceQuote}”</blockquote></details>` : ''}</dd></div>`)}</div>
    ${found ? html`<button type="button" class="btn btn-sm" data-act="aiSow.commercial">Use these suggestions in the commercial draft</button>` : ''}
  `, { sub: 'Nothing is saved to commercial records until an authorized user reviews and saves step 7.' });
}

function readFile(file: File): Promise<typeof picked> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.onload = () => {
      const v = String(r.result || '');
      resolve(isPdf ? { name: file.name, mediaType: 'application/pdf', dataBase64: v.slice(v.indexOf(',') + 1) } : { name: file.name, mediaType: 'text/plain', text: v });
    };
    if (isPdf) r.readAsDataURL(file);
    else r.readAsText(file);
  });
}

actions({
  'aiSow.file': async (el) => {
    const s = state!;
    const file = (el as HTMLInputElement).files?.[0];
    picked = null;
    s.error = '';
    s.fileName = '';
    if (file) {
      if (file.size > MAX_BYTES) s.error = 'The file is larger than 10 MB.';
      else if (!/\.(pdf|txt|md|markdown)$/i.test(file.name)) s.error = 'Upload a PDF, TXT or MD file. For Word files, save as PDF first.';
      else {
        try {
          picked = await readFile(file);
          s.fileName = file.name;
        } catch (e) {
          s.error = (e as Error).message;
        }
      }
    }
    rerender();
  },
  'aiSow.extract': async (el) => {
    const s = state!;
    const form = el as HTMLFormElement;
    if (!(form.querySelector('[name=contractConsent]') as HTMLInputElement | null)?.checked) {
      s.error = 'Confirm the contract data-sharing notice before using AI extraction.';
      return rerender();
    }
    const pasted = s.text.trim();
    const source = picked || (pasted ? { name: 'Pasted text', mediaType: 'text/plain', text: pasted } : null);
    if (!source) {
      s.error = 'Choose a file or paste the SOW text.';
      return rerender();
    }
    s.phase = 'loading';
    s.error = '';
    s.fileName = source.name;
    rerender();
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ consent: true, fileName: source.name, mediaType: source.mediaType, dataBase64: source.dataBase64, text: source.text, projectName: projectCtx.projectName, services: projectCtx.services }),
      });
      const out = await res.json().catch(() => ({ error: res.status === 404 ? 'This server has no AI endpoint. Run the app with npm start (or deploy the Netlify function).' : `Server error ${res.status}.` }));
      if (!res.ok) throw new Error(out.error || `Server error ${res.status}.`);
      if (state !== s) return; // dialog was closed or reopened meanwhile
      const ex = out.extraction as SowExtraction;
      s.rows = normaliseExtraction(ex, () => uid('sd'));
      if (!s.rows.length) throw new Error('No deliverables were found in this document. Check it is the Scope of Work.');
      s.include = Object.fromEntries(s.rows.map((r) => [r.id, true]));
      s.ambiguities = ex.ambiguities || [];
      s.clientName = ex.clientName || '';
      s.termMonths = ex.contractTermMonths || 0;
      s.commercialTerms = ex.commercialTerms || null;
      if (!s.lockStart && /^\d{4}-\d{2}$/.test(ex.contractStartMonth || '')) s.startMonth = ex.contractStartMonth;
      s.model = out.model || '';
      s.phase = 'review';
    } catch (e) {
      s.phase = 'pick';
      s.error = (e as Error).message || 'Extraction failed.';
    }
    if (ui.modal) rerender();
  },
  'aiSow.text': (el) => {
    state!.text = (el as HTMLTextAreaElement).value; // no rerender: keeps typing smooth
  },
  'aiSow.open': (el) => {
    const form = el.closest('form') as HTMLFormElement;
    const p = getDb().projects.find((x) => x.id === el.dataset.project)!;
    const eff = (form.querySelector('select[name=effectiveFrom]') as HTMLSelectElement | null)?.value;
    const start = eff || (p.commercial.agreementStart ? p.commercial.agreementStart.slice(0, 7) : undefined);
    openSowAi(p, 'onb-sow-' + p.id, readSowRows(form), start, !!eff);
  },
  'aiSow.toggle': (el) => {
    state!.include[el.dataset.id!] = (el as HTMLInputElement).checked;
    rerender();
  },
  'aiSow.start': (el) => {
    state!.startMonth = (el as HTMLSelectElement).value;
    rerender();
  },
  'aiSow.mode': (el) => {
    state!.mode = (el as HTMLInputElement).value as AiState['mode'];
    rerender();
  },
  'aiSow.back': () => {
    const s = state!;
    s.phase = 'pick';
    s.error = '';
    picked = null;
    s.fileName = '';
    s.commercialTerms = null;
    rerender();
  },
  'aiSow.commercial': () => {
    const s = state!;
    if (!s.commercialTerms) return;
    ui.view[`onb-commercial-suggest-${s.pid}`] = s.commercialTerms;
    toast('Unverified commercial suggestions are ready for review in onboarding step 7.', 'info');
  },
  'aiSow.apply': () => {
    const s = state!;
    const toSow = (r: ReviewedDeliverable): SowDeliverable => ({ id: r.id, name: r.name, monthlyQty: r.monthlyQty, team: r.team, ownership: r.ownership, evidence: r.evidence, frequency: r.frequency, completionCriteria: r.completionCriteria });
    const picks = chosen(s).map(toSow);
    let list: SowDeliverable[];
    let added = picks.length;
    if (s.mode === 'append') {
      const kept = s.existing.filter((d) => d.name.trim());
      const names = new Set(kept.map((d) => d.name.trim().toLowerCase()));
      const fresh = picks.filter((d) => !names.has(d.name.toLowerCase()));
      added = fresh.length;
      list = [...kept, ...fresh];
    } else list = picks;
    state = null;
    closeModal();
    setView(s.listKey, list);
    toast(`${added} deliverable${added === 1 ? '' : 's'} added from the SOW. Check them, then save.`, 'success');
  },
});
