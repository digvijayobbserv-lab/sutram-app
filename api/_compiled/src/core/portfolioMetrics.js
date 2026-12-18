import { compareDelivery, money } from './operationalAnswers.js';
import { computeCanonicalDelivery, resolvePurchasedServices } from './canonicalMetrics.js';

                               

export function summarize(projects       , from        , to        , today        ) {
  const active = projects.filter(p => p.status === 'active'), views = active.map(p => p.view).filter(Boolean);
  const allWork = views.flatMap(v => v.work || []);
  const work = allWork.filter(t => t.kind === 'task' && !['approved', 'cancelled'].includes(t.state));
  const tasks = work.filter(t => !t.due || t.due >= from && t.due <= to);
  const delivery = views.flatMap(v => v.delivery || []);
  const canonical = computeCanonicalDelivery(allWork, delivery, today);
  const [rawPeriod] = compareDelivery(delivery, from, to);
  const period = rawPeriod.contracted > 0
    ? rawPeriod
    : { from, to, contracted: canonical.expectedToDate, verified: canonical.verifiedToDate, completed: canonical.verified };
  const late = tasks.filter(t => t.due && t.due < today);
  const approvals = delivery.filter(d => d.verified && !d.accepted);
  const pendingApprovalsCount = Math.max(approvals.length, canonical.clientApprovals);
  const pipeline = views.flatMap(v => v.pipeline || []).filter(g => !['won', 'lost'].includes(g.state));
  const services = resolvePurchasedServices(active, [], views.flatMap(v => v.purchased || []));
  const finance = views.filter(v => v.finance);
  const totals             = [];
  for (const currency of new Set(finance.map(v => v.currency))) {
    const list = finance.filter(v => v.currency === currency);
    const issued = list.flatMap(v => v.invoices || []).filter(i => i.state === 'historical' && i.currency === currency);
    const inPeriod = issued.filter(i => i.invoice_on >= from && i.invoice_on <= to);
    const sumKnown = (rows       , field        ) => {
      const valid = rows.filter(v => typeof v[field] === 'number' && Number.isFinite(v[field]) && (field !== 'fee' || Number(v[field]) > 0));
      return valid.length ? money(currency, valid.reduce((n, v) => n + Number(v[field]), 0)) : 'Unavailable';
    };
    const sumInvoices = (rows       , field        ) => {
      if (!rows.length) return money(currency, 0);
      return rows.some(v => v[field] == null) ? 'Unavailable' : money(currency, rows.reduce((n, v) => n + Number(v[field]), 0));
    };
    totals.push(['Monthly Retainer', sumKnown(list, 'fee')], ['Scheduled revenue', sumKnown(list, 'expected')], ['Invoiced', sumInvoices(inPeriod, 'gross_minor')], ['Collected on these invoices', sumInvoices(inPeriod, 'collected')], ['Outstanding · all invoices', sumInvoices(issued, 'balance')]);
  }
  return { active, tasks, late, period, approvals, pendingApprovalsCount, canonical, pipeline, services, totals };
}


//# sourceURL=src\core\portfolioMetrics.ts