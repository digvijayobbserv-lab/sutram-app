import {factLabels,type Profile} from '../core/businessWebsite.ts';
import { html } from './html.ts';
import type { Raw } from './html.ts';
import { badge } from './components.ts';
import type { ResearchField, WebsiteResearch } from '../core/research.ts';

export function businessSummary(profile:Profile){
  const {facts,limited,sources}=profile;
  const entries=Object.entries(facts);
  return html`<div class="bi-summary">
    ${limited.length?html`<p class="bi-note" role="status">${limited.join(' ')}</p>`:''}
    ${sources.length?html`<div class="bi-title">
      ${profile.logoDataUrl?html`<img src="${profile.logoDataUrl}" alt="Company logo">`:''}
      <div><h2>${facts.brandName.values[0]||new URL(sources[0]).hostname}</h2>
      <span class="muted small">${profile.ai} · ${sources.length} public page${sources.length===1?'':'s'}</span></div></div>
      <p>${facts.description.values[0]}</p>
      <dl class="bi-facts">${entries.filter(([k,f])=>!['description','brandName'].includes(k)&&(f.values.length||['legalName','industry','headquarters','founded','country'].includes(k))).map(([k,f])=>html`
        <div class="${f.values.length>1||['services','specialties','social','officialEmail'].includes(k)?'bi-wide':''}"><dt>${factLabels[k]}</dt>
        <dd>${['services','specialties','targets'].includes(k)?f.values.map(v=>html`<span class="bi-chip">${v}</span>`):k==='social'?f.values.filter(v=>/^https:\/\/[a-z.]+\//i.test(v)).map(v=>html`<a class="bi-chip link" href="${v}" target="_blank" rel="noopener noreferrer">${new URL(v).hostname.replace(/^www\./,'')}</a>`):f.values.join(' · ')}
        ${f.status!=='Official source'?html`<small>${f.status}</small>`:''}</dd></div>`)}</dl>
      <details class="bi-proof"><summary>Sources &amp; evidence</summary>
        ${entries.map(([k,f])=>html`<section><strong>${factLabels[k]}</strong> · ${f.status}
          ${f.evidence.map(e=>html`<p>${e.value} — “${e.excerpt}”<br><a class="link" href="${e.url}" target="_blank" rel="noopener noreferrer">${e.url}</a> · ${e.type} · ${e.retrieved}</p>`)}</section>`)}
      </details>`:''}
  </div>`;
}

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
  if(research.business)return businessSummary(research.business);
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
