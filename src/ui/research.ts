import { html } from './html.ts';
import type { Raw } from './html.ts';
import { badge } from './components.ts';
import type { ResearchField, WebsiteResearch } from '../core/research.ts';

function row<T>(label: string, field: ResearchField<T>): Raw {
  const found = field.value !== null && field.value !== undefined && field.value !== '';
  const value = Array.isArray(field.value)
    ? field.value.map((item) => typeof item === 'string' ? item : JSON.stringify(item)).join(', ')
    : field.value && typeof field.value === 'object'
      ? JSON.stringify(field.value)
      : String(field.value ?? '');
  return html`<div class="research-row"><dt>${label}</dt><dd>${found ? value : 'Not found on source page'} ${badge(found ? `${field.confidence} · unverified` : 'Missing', found ? 'amber' : 'gray')}
    ${field.sourceQuote ? html`<details class="small"><summary class="muted">Source quote</summary><blockquote class="muted">“${field.sourceQuote}”</blockquote></details>` : ''}</dd></div>`;
}

export function websiteResearchSummary(research: WebsiteResearch, logoDataUrl?: string, registration = false): Raw {
  return html`<div class="research-summary">
    <p class="small muted">Source: <a class="link" href="${research.sourceUrl}" target="_blank" rel="noopener noreferrer">${research.sourceUrl}</a> · researched ${research.fetchedAt}. Suggestions are editable and unverified; missing values were left blank.</p>
    ${logoDataUrl ? html`<div class="research-logo"><img src="${logoDataUrl}" alt="Unverified logo from the website"><span class="small muted">Unverified website logo suggestion</span></div>` : ''}
    <dl class="research-fields">
      ${registration ? html`${row('Brand name',research.brandName)}${row('Legal company name',research.legalName)}${row('Industry',research.industry)}${row('Services',research.services)}${row('Country',research.country)}` : html`
      ${row('Brand name', research.brandName)}
      ${row('Legal company name', research.legalName)}
      ${row('Industry', research.industry)}
      ${row('Business description', research.description)}
      ${row('Business model', research.businessModel)}
      ${row('Services', research.services)}
      ${row('Administrator / contact name', research.administratorName)}
      ${row('Official work email', research.officialEmail)}
      ${row('Phone', research.phone)}
      ${row('City', research.city)}
      ${row('State / region', research.state)}
      ${row('Country', research.country)}
      ${row('Competitors', research.competitors)}
      ${row('Logo URL', research.logoUrl)}` }
    </dl>
  </div>`;
}
