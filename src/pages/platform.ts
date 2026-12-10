import { html } from '../ui/html.ts';
import type { Raw } from '../ui/html.ts';
import { icon } from '../ui/icons.ts';
import { actions, attempt, formValues, me, navigate, db, viewState, rerender, ui } from '../app/core.ts';
import { registerAgency } from '../data/workspace.ts';
import { isDemoModeActive } from '../data/store.ts';
import { pageHeader, field, select, formError, alertBox } from '../ui/components.ts';
import type { Agency, AgencyPlan, AgencyStatus } from '../core/types.ts';
import type { WebsiteResearch } from '../core/research.ts';
import { researchWebsite } from '../data/websiteResearch.ts';
import { websiteResearchSummary } from '../ui/research.ts';
import type { Ctx } from './common.ts';

const plans: AgencyPlan[] = ['Trial', 'Starter', 'Growth', 'Scale', 'Enterprise'];
const statuses: AgencyStatus[] = ['Active', 'Suspended'];
const AGENCY_RESEARCH_KEY = 'agency-register-research';

interface AgencyResearchState {
  website: string;
  research: WebsiteResearch | null;
  logoDataUrl: string;
  loading: boolean;
  manual: boolean;
  error: string;
  logoWarning: string;
}

function agencyResearchState(): AgencyResearchState {
  return viewState(AGENCY_RESEARCH_KEY, { website: '', research: null, logoDataUrl: '', loading: false, manual: false, error: '', logoWarning: '' });
}

function researchValue(research: WebsiteResearch | null, key: keyof WebsiteResearch): string {
  const fieldValue = research?.[key];
  if (!fieldValue || typeof fieldValue !== 'object' || !('value' in fieldValue)) return '';
  return typeof fieldValue.value === 'string' ? fieldValue.value : '';
}

function sameWebsite(a: string, b: string): boolean {
  try { return new URL(a).href === new URL(b).href; } catch { return false; }
}

export function agencyMasterPage(ctx: Ctx): Raw {
  if (ctx.me.role !== 'platform_owner' || ctx.me.agencyId) return html`<div class="page">${alertBox('error', 'Sutram Product Owner access is required.')}</div>`;
  const registering = ctx.route.parts[2] === 'new';
  const agencies = ctx.db.agencies;
  if (registering) {
    const state = agencyResearchState();
    const initial = !state.research && !state.manual;
    if (initial) return html`<div class="page">
      ${pageHeader('Register agency', 'Start with the agency website. Review editable research suggestions before creating an empty workspace.', html`<a class="btn" href="#/platform/agencies" data-act="agency.cancel">Cancel</a>`, [['Agency Master', '#/platform/agencies'], ['Register agency']])}
      ${alertBox('info', 'Local rehearsal only. Website research sends public page content to the configured server-side AI service after you request it. Employee records are never sent. Browser storage is not secure tenant isolation or durable production storage.')}
      <form class="card agency-form" data-submit="agency.research" novalidate><div class="card-body">
        <h2 class="section-title">Agency website</h2>
        ${field({ label: 'Agency website URL', name: 'website', type: 'url', value: state.website, placeholder: 'https://agency.example', required: true })}
        ${state.error ? alertBox('error', state.error) : ''}
        ${formError()}
        <div class="page-actions"><button class="btn btn-primary" type="submit" ${state.loading ? 'disabled' : ''}>${icon('sparkles', 15)} ${state.loading ? 'Researching…' : 'Research website'}</button><button type="button" class="btn" data-act="agency.manual">Continue with manual details</button></div>
      </div></form>
    </div>`;
    const research = state.research;
    return html`<div class="page">
      ${pageHeader('Register agency', 'Review suggested details, complete required fields and create an empty agency workspace.', html`<a class="btn" href="#/platform/agencies" data-act="agency.cancel">Cancel</a>`, [['Agency Master', '#/platform/agencies'], ['Register agency']])}
      ${alertBox('info', 'Local rehearsal only. All website suggestions are unverified and editable. Only values with source evidence are suggested; missing details stay blank. The local administrator account is not a production invitation.')}
      ${research ? card('Website research — review before saving', websiteResearchSummary(research, state.logoDataUrl)) : ''}
      ${state.logoWarning ? alertBox('warning', state.logoWarning) : ''}
      ${state.error ? alertBox('warning', state.error) : ''}
      <form class="card agency-form" data-submit="agency.register" novalidate>
        <div class="card-body">
          <h2 class="section-title">Agency details</h2>
          <div class="form-grid">
            ${field({ label: 'Agency name', name: 'name', value: researchValue(research, 'brandName'), required: true })}
            ${field({ label: 'Legal company name', name: 'legalName', value: researchValue(research, 'legalName'), required: true })}
            ${field({ label: 'Agency website', name: 'website', type: 'url', value: state.website || research?.sourceUrl || '', placeholder: 'https://agency.example', required: true })}
            ${field({ label: 'Industry', name: 'industry', value: researchValue(research, 'industry'), required: true })}
            ${field({ label: 'Administrator name', name: 'administratorName', value: researchValue(research, 'administratorName'), required: true })}
            ${field({ label: 'Official work email', name: 'workEmail', type: 'email', value: researchValue(research, 'officialEmail'), required: true })}
            ${field({ label: 'Phone number', name: 'phone', type: 'tel', value: researchValue(research, 'phone'), required: true })}
            ${field({ label: 'Country', name: 'country', value: researchValue(research, 'country'), required: true })}
            ${field({ label: 'Time zone', name: 'timeZone', placeholder: 'e.g. Asia/Kolkata', required: true })}
            ${field({ label: 'Currency (ISO 4217)', name: 'currency', placeholder: 'e.g. INR', required: true })}
            ${select({ label: 'Subscription plan', name: 'plan', options: plans })}
            ${select({ label: 'Account status', name: 'status', options: statuses })}
            <div class="field" data-field="logo"><label for="f-logo">Agency logo</label><input id="f-logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml"><input type="hidden" name="logoDataUrl" value="${state.logoDataUrl}"><div class="hint">Website logo suggestion can be replaced. Local rehearsal image, maximum 2 MB.</div></div>
          </div>
          <h2 class="section-title">Local rehearsal account</h2>
          <div class="form-grid">
            ${field({ label: 'Temporary local password (8+ characters)', name: 'localPassword', type: 'password', required: true, minLength: 8, hint: 'Use a unique test password; this is not a production invitation.' })}
          </div>
          ${formError()}
          <div class="page-actions"><button class="btn" type="button" data-act="agency.restart">Research another website</button><button class="btn btn-primary" type="submit">${icon('plus', 15)} Register agency</button></div>
        </div>
      </form>
    </div>`;
  }
  return html`<div class="page">
    ${pageHeader('Agency Master', `Platform administration · ${agencies.length} registered ${agencies.length === 1 ? 'agency' : 'agencies'}.`, html`<a class="btn btn-primary" href="#/platform/agencies/new">${icon('plus', 15)} Register agency</a>`)}
    ${alertBox('info', isDemoModeActive()
      ? 'Opositive is preconfigured in this local simulation workspace. Additional registrations create only an agency record and local rehearsal administrator; operational data remains empty.'
      : 'Registration creates only an agency record and its local rehearsal administrator; operational data remains empty.')}
    <section class="card"><div class="card-body">
      ${agencies.length ? html`<div class="table-wrap"><table class="data-table"><thead><tr><th>Agency</th><th>Administrator</th><th>Plan</th><th>Currency</th><th>Status</th></tr></thead><tbody>${agencies.map(agencyRow)}</tbody></table></div>` : html`<div class="empty"><div class="empty-icon">${icon('building', 22)}</div><div class="empty-title">No agencies registered</div><p class="muted">Register a customer agency to create its empty workspace.</p><div class="empty-action"><a class="btn btn-primary" href="#/platform/agencies/new">Register first agency</a></div></div>`}
    </div></section>
  </div>`;
}

function agencyRow(agency: Agency): Raw {
  return html`<tr><td><span class="strong">${agency.name}</span><span class="muted small block">${agency.legalName}</span></td><td>${agency.administratorName}<span class="muted small block">${agency.workEmail}</span></td><td>${agency.plan}</td><td>${agency.currency}</td><td>${agency.status}</td></tr>`;
}

function readLogo(form: HTMLFormElement): Promise<string> {
  const input = form.querySelector('[name=logo]') as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (!file) return Promise.resolve('');
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'].includes(file.type) || file.size > 2 * 1024 * 1024) {
    return Promise.reject(new Error('Choose a PNG, JPEG, WebP or SVG image smaller than 2 MB.'));
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read the selected agency logo.'));
    reader.readAsDataURL(file);
  });
}

actions({
  'agency.research': async (el) => {
    const state = agencyResearchState();
    const form = el instanceof HTMLFormElement ? el : el.closest('form') as HTMLFormElement | null;
    const input = form?.querySelector('[name=website]') as HTMLInputElement | null;
    const website = input?.value.trim() || state.website.trim();
    state.website = website;
    state.error = '';
    if (!website) {
      state.error = 'Enter the agency website URL.';
      rerender();
      return;
    }
    state.loading = true;
    rerender();
    try {
      const result = await researchWebsite(website);
      state.research = result.research;
      state.logoDataUrl = result.logoDataUrl || '';
      state.logoWarning = result.logoWarning || '';
      state.research.logoDataUrl = state.logoDataUrl || undefined;
      state.manual = false;
    } catch (error) {
      state.error = (error as Error).message || 'Website research failed.';
    } finally {
      state.loading = false;
      rerender();
    }
  },
  'agency.manual': () => {
    const state = agencyResearchState();
    state.manual = true;
    state.error = '';
    rerender();
  },
  'agency.restart': () => {
    ui.view[AGENCY_RESEARCH_KEY] = { website: '', research: null, logoDataUrl: '', loading: false, manual: false, error: '', logoWarning: '' } satisfies AgencyResearchState;
    rerender();
  },
  'agency.cancel': () => {
    ui.view[AGENCY_RESEARCH_KEY] = { website: '', research: null, logoDataUrl: '', loading: false, manual: false, error: '', logoWarning: '' } satisfies AgencyResearchState;
  },
  'agency.register': async (el) => {
    const form = el as HTMLFormElement;
    const values = formValues(form);
    const state = agencyResearchState();
    const uploadedLogo = await readLogo(form);
    const logoDataUrl = uploadedLogo || values.logoDataUrl || state.logoDataUrl || '';
    if (state.research && !sameWebsite(state.website, values.website || '')) {
      attempt(() => { throw new Error('The website URL changed after research. Restart research for the current URL before registering.'); }, form);
      return;
    }
    const ok = attempt(() => {
      registerAgency(me()!.id, {
        name: values.name || '',
        legalName: values.legalName || '',
        website: values.website || '',
        industry: values.industry || '',
        administratorName: values.administratorName || '',
        workEmail: values.workEmail || '',
        phone: values.phone || '',
        country: values.country || '',
        timeZone: values.timeZone || '',
        currency: values.currency || '',
        logoDataUrl,
        logoUrl: state.research?.logoUrl.value || '',
        websiteResearch: state.research || undefined,
        plan: (values.plan || 'Trial') as AgencyPlan,
        status: (values.status || 'Active') as AgencyStatus,
        localPassword: values.localPassword || '',
      });
    }, form, 'Agency registered. Its workspace has no imported business data.');
    if (ok) {
      ui.view[AGENCY_RESEARCH_KEY] = { website: '', research: null, logoDataUrl: '', loading: false, manual: false, error: '', logoWarning: '' } satisfies AgencyResearchState;
      navigate('#/platform/agencies');
    }
  },
});
