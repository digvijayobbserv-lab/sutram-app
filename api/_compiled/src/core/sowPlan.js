// AI SOW extraction: shared types and the deterministic maths that turn what the
// model read from a contract into SOW deliverables and a month-by-month plan.
// The model only reads the document; every quantity calculation happens here, in
// plain code, so it is testable and the same in the browser and on the server.
                                                                                                             
import { addMonths } from './util.js';

                                                                                                         
                                                   

/** One deliverable as the model extracted it (before normalisation). */
                                       
               
                   
                                 
                
                       
                                
                             
                      
                         
                      
 

                                
                     
                      
                                              
                                                                 
                                       
                        
                                            
 

                                   
                  
                      
                         
 

                                           
                                  
                                  
                                                                  
                                                          
                                        
                                      
                                 
                                          
 

/** A deliverable ready for the SOW editor, plus the review information the UI shows. */
                                                             
                      
                         
                                                                                 
                      
                                 
 

/** Weeks counted per month for weekly deliverables. Agencies usually plan 4; see notes. */
export const WEEKS_PER_MONTH = 4;
/** Term used to spread a whole-contract quantity when the SOW gives no term. */
export const DEFAULT_TERM_MONTHS = 12;

export const TEAM_KEYS            = ['SEO', 'Content', 'Technical', 'Outreach', 'Account Management'];
export const OWNERSHIPS              = ['Agency', 'Client', 'Third-Party Vendor', 'Shared'];
export const EVIDENCES                        = ['URL', 'Document', 'Before/After', 'Report File', 'Any'];
export const PERIODS                   = ['per_month', 'per_week', 'per_quarter', 'one_time', 'per_contract_term'];

export const PERIOD_LABEL                                 = {
  per_month: 'per month',
  per_week: 'per week',
  per_quarter: 'per quarter',
  one_time: 'one-time',
  per_contract_term: 'over the contract',
};

/** Convert one extracted line into a SOW deliverable, recording every guess made. */
export function normaliseDeliverable(x                      , termMonths        , newId              )                      {
  const notes           = [];
  if (x.assumptions?.trim()) notes.push(x.assumptions.trim());
  const qty = Math.max(0, Math.round(Number(x.quantity) || 0));
  let monthlyQty = qty;
  let frequency                              = 'Monthly';
  switch (x.quantityPeriod) {
    case 'per_week':
      monthlyQty = qty * WEEKS_PER_MONTH;
      frequency = 'Weekly';
      notes.push(`${qty} per week counted as ${monthlyQty} per month (${WEEKS_PER_MONTH} weeks).`);
      break;
    case 'per_quarter':
      frequency = 'Quarterly';
      notes.push(`Planned as ${qty} in the first month of each quarter.`);
      break;
    case 'one_time':
      frequency = 'One-time';
      notes.push('Planned once, in the first month of this SOW version.');
      break;
    case 'per_contract_term': {
      const term = termMonths > 0 ? termMonths : DEFAULT_TERM_MONTHS;
      monthlyQty = Math.ceil(qty / term);
      if (termMonths <= 0) notes.push(`Contract term not stated; assumed ${DEFAULT_TERM_MONTHS} months.`);
      notes.push(`${qty} over ${term} months spread as ${monthlyQty} per month (rounded up).`);
      break;
    }
    default:
      break;
  }
  if (monthlyQty < 1) {
    monthlyQty = 1;
    notes.push('No usable quantity found; set to 1. Check the contract.');
  }
  const team = TEAM_KEYS.includes(x.team) ? x.team : 'SEO';
  if (team !== x.team) notes.push(`Team "${x.team}" is not one of ours; set to SEO.`);
  return {
    id: newId(),
    name: (x.name || '').trim().slice(0, 120),
    monthlyQty,
    team,
    ownership: OWNERSHIPS.includes(x.ownership) ? x.ownership : 'Agency',
    evidence: EVIDENCES.includes(x.evidence) ? x.evidence : 'Any',
    frequency,
    completionCriteria: (x.completionCriteria || '').trim().slice(0, 200),
    sourceQuote: (x.sourceQuote || '').trim().slice(0, 400),
    confidence: x.confidence === 'high' || x.confidence === 'medium' ? x.confidence : 'low',
    notes,
    originalQty: qty,
    originalPeriod: PERIODS.includes(x.quantityPeriod) ? x.quantityPeriod : 'per_month',
  };
}

/** Merge rows the model returned twice under the same name (keeps the first, sums nothing). */
export function normaliseExtraction(e               , newId              )                        {
  const seen = new Set        ();
  const out                        = [];
  for (const x of e.deliverables || []) {
    const d = normaliseDeliverable(x, Number(e.contractTermMonths) || 0, newId);
    const key = d.name.toLowerCase();
    if (!d.name || seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}

/** Number of whole months from `from` to `to` (negative if `to` is earlier). */
export function monthIndex(from       , to       )         {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

/**
 * Quantity of a SOW deliverable due in `month`, for a SOW version effective from `effectiveFrom`.
 * Monthly and weekly items recur every month; quarterly items fall in months 1, 4, 7 … of the
 * version; one-time items only in its first month. Returns 0 when nothing is due.
 */
export function qtyForMonth(d                                                  , effectiveFrom       , month       )         {
  const i = monthIndex(effectiveFrom, month);
  if (i < 0) return d.frequency === 'One-time' || d.frequency === 'Quarterly' ? 0 : d.monthlyQty;
  if (d.frequency === 'One-time') return i === 0 ? d.monthlyQty : 0;
  if (d.frequency === 'Quarterly') return i % 3 === 0 ? d.monthlyQty : 0;
  return d.monthlyQty;
}

                          
             
               
                
                    
                
 
                              
                  
                  
                        
 

/**
 * Month-by-month plan for `count` months starting at `start`. `effectiveFrom` is the month the
 * SOW version starts (anchors quarterly and one-time items); it defaults to `start`.
 */
export function buildPlan(deliverables                  , start       , count        , effectiveFrom        = start)              {
  const months = Array.from({ length: count }, (_, i) => addMonths(start, i));
  const rows = deliverables.map((d) => {
    const byMonth = months.map((m) => qtyForMonth(d, effectiveFrom, m));
    return { id: d.id, name: d.name, team: d.team, byMonth, total: byMonth.reduce((a, b) => a + b, 0) };
  });
  const monthTotals = months.map((_, i) => rows.reduce((a, r) => a + r.byMonth[i], 0));
  return { months, rows, monthTotals };
}


//# sourceURL=src\core\sowPlan.ts