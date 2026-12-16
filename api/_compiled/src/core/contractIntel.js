// Contract intelligence shared by the server and the browser.
//
// The AI path (server/onboardAnalyze.ts) and the rule-based path below both produce a
// ContractAnalysis. Every value carries the verbatim sentence it came from, and anything the
// document does not state stays null. reviewItems() then lists what a person must check.
                                                                          
                                                                                                                  

                                                               

                          
                  
                      
                         
 

                         
               
                                              
                      
 

                                   
                         
                 
                           
                           
                                        
                        
                               
                           
                                       
                             
                      
                 
                         
                         
                           
                              
                        
                                                                             
                                             
                                 
                        
 

                             
                                              
                
                  
 

export const SERVICE_NAMES = ['Traditional SEO', 'AEO', 'GEO', 'Local SEO', 'Technical SEO', 'Content Marketing', 'Reddit Marketing', 'AI Listicles', 'Guest Posting', 'Digital PR', 'Link Building', 'ASO'];

const missing =    ()          => ({ value: null, sourceQuote: '', confidence: 'missing' });
const fact =    (value   , sourceQuote        , confidence             = 'high')          => ({ value, sourceQuote: sourceQuote.trim().slice(0, 400), confidence });

// ---------------------------------------------------------------- text helpers

const NUMBER_WORDS                         = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, eighteen: 18, twenty: 20, 'twenty-four': 24, thirty: 30, 'thirty-six': 36,
};
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

/** Sentences, keeping table rows and headings as their own units. */
export function sentences(text        )           {
  return text
    .replace(/\r/g, '')
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.;])\s+(?=[A-Z0-9("“])/))
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length > 1);
}

/** Join lines into paragraphs (PDF text wraps mid-sentence), keeping short heading lines apart. */
function paragraphs(text        )           {
  const out           = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) { out.push(''); continue; }
    const prev = out[out.length - 1];
    if (prev && !/[.:;!?"”]$/.test(prev) && /^[a-z(0-9]/.test(line)) out[out.length - 1] = `${prev} ${line}`;
    else out.push(line);
  }
  return out.filter(Boolean);
}

function pad(n        )         { return String(n).padStart(2, '0'); }

/** Every date in a string, in order, as YYYY-MM-DD with its index. */
export function findDates(s        )                                   {
  const out                                   = [];
  const monthRe = MONTHS.map((m) => `${m}|${m.slice(0, 3)}`).join('|');
  const patterns                                                    = [
    [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:day\\s+of\\s+)?(${monthRe})\\.?,?\\s+(\\d{4})\\b`, 'gi'), (m) => iso(Number(m[3]), monthIndex(m[2]), Number(m[1]))],
    [new RegExp(`\\b(${monthRe})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'gi'), (m) => iso(Number(m[3]), monthIndex(m[1]), Number(m[2]))],
    [/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m) => iso(Number(m[1]), Number(m[2]), Number(m[3]))],
    // Numeric dates are read day-first (Indian and UK contracts).
    [/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/g, (m) => iso(Number(m[3]), Number(m[2]), Number(m[1]))],
  ];
  for (const [re, toIso] of patterns) {
    let m                        ;
    while ((m = re.exec(s))) {
      const d = toIso(m);
      if (d && !out.some((x) => Math.abs(x.index - m .index) < 3)) out.push({ iso: d, index: m.index });
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

function monthIndex(name        )         {
  return MONTHS.findIndex((m) => m.startsWith(name.toLowerCase().slice(0, 3))) + 1;
}

function iso(y        , m        , d        )                {
  if (!(y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function monthsBetween(start        , end        )         {
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  let months = (ey - sy) * 12 + (em - sm);
  if (ed >= sd - 1) months += 1; // 1 Jan to 31 Dec is 12 months
  return months;
}

export function addMonthsToDate(date        , months        )         {
  const [y, m, d] = date.split('-').map(Number);
  const end = new Date(Date.UTC(y, m - 1 + months, d - 1));
  return end.toISOString().slice(0, 10);
}

/** Parse an amount such as "1,50,000", "18,00,000.00", "2.5 lakh", "12k". */
export function parseAmount(raw        )                {
  const m = raw.trim().toLowerCase().match(/^([\d,]+(?:\.\d+)?)\s*(lakh|lakhs|lac|crore|cr|k|thousand|million|mn|m)?\b/);
  if (!m) return null;
  let n = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const unit = m[2] || '';
  if (/^(lakh|lakhs|lac)$/.test(unit)) n *= 100_000;
  else if (/^(crore|cr)$/.test(unit)) n *= 10_000_000;
  else if (/^(k|thousand)$/.test(unit)) n *= 1_000;
  else if (/^(million|mn|m)$/.test(unit)) n *= 1_000_000;
  return Math.round(n * 100) / 100;
}

const CURRENCY_RE = /(INR|Rs\.?|₹|USD|US\$|\$|EUR|€|GBP|£|AED|SGD|AUD)\s?([\d,]+(?:\.\d+)?(?:\s*(?:lakhs?|lac|crore|cr|k|thousand|million|mn))?)/i;
function currencyCode(sym        )         {
  const s = sym.toUpperCase().replace(/\s/g, '');
  if (s === 'INR' || s.startsWith('RS') || s === '₹') return 'INR';
  if (s === 'USD' || s === 'US$' || s === '$') return 'USD';
  if (s === 'EUR' || s === '€') return 'EUR';
  if (s === 'GBP' || s === '£') return 'GBP';
  return s;
}

// ---------------------------------------------------------------- deliverable classification

export function teamFor(name        )          {
  const n = name.toLowerCase();
  if (/report|review call|meeting|call\b|status update|dashboard/.test(n)) return 'Account Management';
  if (/backlink|link building|guest post|outreach|digital pr|press release|\bpr\b|placement|mention/.test(n)) return 'Outreach';
  if (/technical|audit|schema|site ?speed|core web|migration|crawl|redirect|sitemap|robots|page speed/.test(n)) return 'Technical';
  if (/blog|article|content|copy|write|writing|listicle|newsletter|caption|landing page copy/.test(n)) return 'Content';
  return 'SEO';
}

export function evidenceFor(name        )                      {
  const n = name.toLowerCase();
  if (/report/.test(n)) return 'Report File';
  if (/audit|checklist|plan|strategy|research|brief|calendar|proposal/.test(n)) return 'Document';
  if (/optimi[sz]|fix|on-page|on page|implementation|update|speed|schema/.test(n)) return 'Before/After';
  if (/blog|article|backlink|post|listicle|placement|citation|link|press/.test(n)) return 'URL';
  return 'Any';
}

const COMPLETION                         = {
  Content: 'Written to brief, QA-approved and published; live URL recorded.',
  Outreach: 'Link or placement is live and indexable; URL recorded.',
  Technical: 'Change implemented and verified; before/after evidence attached.',
  'Account Management': 'Delivered to the client and acknowledged.',
  SEO: 'Work completed and verified by the team lead; evidence attached.',
};

const PERIOD_PATTERNS                             = [
  [/^(per|a|each|every)\s+month$|^monthly$|^p\.?m\.?$|^\/\s*month$/i, 'per_month'],
  [/^(per|a|each|every)\s+week$|^weekly$|^\/\s*week$/i, 'per_week'],
  [/^(per|a|each|every)\s+quarter$|^quarterly$/i, 'per_quarter'],
  [/^one[- ]?time$|^once$/i, 'one_time'],
  [/^(over|during|for)\s+the\s+(term|contract)|^total$|^per\s+(year|annum)$|^annually$|^yearly$/i, 'per_contract_term'],
];
const PERIOD_WORDS = '(?:per|a|each|every)\\s+(?:month|week|quarter|year|annum)|monthly|weekly|quarterly|annually|yearly|one[- ]?time|once|over\\s+the\\s+(?:term|contract)';

function periodOf(s        )                        {
  const t = s.trim();
  for (const [re, p] of PERIOD_PATTERNS) if (re.test(t)) return p;
  return null;
}

function cleanName(name        )         {
  return name
    .replace(/\s*\|\s*/g, ' ')
    .replace(/^(?:[-•*·\d.)]+\s+)/, '')
    .replace(/^(?:and|the|of|up to|minimum of|at least|a total of)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}

function deliverable(name        , quantity        , period                , quote        , confidence                           , assumptions = '')                       {
  const team = teamFor(name);
  return {
    name: cleanName(name).slice(0, 120),
    quantity,
    quantityPeriod: period,
    team,
    ownership: 'Agency'             ,
    evidence: evidenceFor(name),
    completionCriteria: COMPLETION[team] || COMPLETION.SEO,
    sourceQuote: quote.replace(/\s*\|\s*/g, ' | ').trim().slice(0, 400),
    confidence,
    assumptions,
  };
}

const HEADER_WORDS = /^(deliverables?|quantity|qty|frequency|service|item|description|scope|no\.?|s\.? ?no\.?)$/i;

/** Deliverables from table rows and sentences such as "8 blog posts per month". */
export function extractDeliverables(text        )                         {
  const out                         = [];
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim());
  const seen = new Set        ();
  const add = (d                      ) => {
    const key = d.name.toLowerCase();
    if (d.name.length < 3 || seen.has(key) || HEADER_WORDS.test(d.name)) return;
    seen.add(key);
    out.push(d);
  };
  // DOCX tables arrive as "Name | 8 | per month" split over lines; join each row first.
  const rows           = [];
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    while (i + 1 < lines.length && /^\|/.test(lines[i + 1])) line += ' ' + lines[++i];
    rows.push(line);
  }
  const rowRe = new RegExp(`^(.*?[A-Za-z].*?)\\s*\\|?\\s+(\\d{1,4})\\s*\\|?\\s+(${PERIOD_WORDS})\\s*$`, 'i');
  const qtyPeriodOnly = new RegExp(`^\\|?\\s*(\\d{1,4})\\s*\\|?\\s+(${PERIOD_WORDS})\\s*$`, 'i');
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    let m = row.match(rowRe);
    if (m && !/[.;]\s/.test(m[1])) {
      const period = periodOf(m[3]);
      if (period) add(deliverable(m[1], Number(m[2]), period, row, 'high'));
      continue;
    }
    // PDF tables wrap long cells: "On-page optimisation of priority" / "pages" / "10 per month".
    m = row.match(qtyPeriodOnly);
    if (m) {
      const nameParts           = [];
      for (let j = i - 1; j >= 0 && nameParts.length < 3; j--) {
        const prev = rows[j];
        if (!prev || rowRe.test(prev) || qtyPeriodOnly.test(prev) || /[.:;]$/.test(prev) || HEADER_WORDS.test(prev.split(' ')[0] || '')) break;
        nameParts.unshift(prev);
      }
      const period = periodOf(m[2]);
      if (nameParts.length && period) add(deliverable(nameParts.join(' '), Number(m[1]), period, [...nameParts, row].join(' '), 'medium', 'Name joined from a wrapped table cell; check the wording.'));
    }
  }
  // Inline: "8 blog posts per month", "two (2) audits every quarter".
  const inlineRe = new RegExp(`\\b(\\d{1,4}|${Object.keys(NUMBER_WORDS).join('|')})(?:\\s*\\(\\d+\\))?\\s+([a-z][a-z0-9 +\\-/&()',]{2,70}?)\\s+(${PERIOD_WORDS})\\b`, 'gi');
  for (const s of paragraphs(text).flatMap(sentences)) {
    if (/retainer|fee|invoice|payable|inr|rs\.|₹|\$|days? of|days? notice|business days|within \d+ days|kpi|increase|traffic|leads|rank/i.test(s)) continue;
    let m                        ;
    while ((m = inlineRe.exec(s))) {
      const qty = /^\d+$/.test(m[1]) ? Number(m[1]) : NUMBER_WORDS[m[1].toLowerCase()];
      const period = periodOf(m[3]);
      if (!qty || !period) continue;
      add(deliverable(m[2], qty, period, s, 'high'));
    }
    // "complete a one-time website migration SEO checklist"
    const once = s.match(/\b(?:a|an|one)\s+one[- ]?time\s+([a-z][a-z0-9 \-/&]{3,70}?)(?=\s+(?:in|during|within|by|at|for)\b|[.,;]|$)/i);
    if (once) add(deliverable(once[1], 1, 'one_time', s, 'medium', 'One-time deliverable described in a sentence, not the deliverables table.'));
  }
  return out;
}

// ---------------------------------------------------------------- rule-based analysis

function firstMatch(units          , test        )                     {
  return units.find((s) => test.test(s));
}

function partyName(text        , role                     )               {
  const flat = text.replace(/\s+/g, ' ');
  const re = new RegExp(`\\((?:\\s*hereinafter[^()]*?)?\\s*["“'‘]?(?:the\\s+)?${role}["”'’]?\\s*\\)`, 'i');
  const m = re.exec(flat);
  if (!m) return missing();
  const before = flat.slice(Math.max(0, m.index - 260), m.index);
  const start = Math.max(before.lastIndexOf(' between '), before.lastIndexOf(' and '), before.lastIndexOf('. '));
  const segment = before.slice(start >= 0 ? start : 0).replace(/^\s*(?:between|and|\.)\s+/i, '');
  const name = segment.split(/,\s*(?:a |an |having|with|located|registered|incorporated|whose)|,\s*\d/i)[0].replace(/,\s*$/, '').trim();
  if (name.length < 3 || name.length > 120) return missing();
  return fact(name, flat.slice(Math.max(0, m.index - segment.length), m.index + m[0].length), 'high');
}

/** Deterministic analysis: only what the text states, each value with its source sentence. */
export function analyzeContractText(text        )                   {
  const paras = paragraphs(text);
  const units = paras.flatMap(sentences);
  const ambiguities           = [];

  // Dates and term
  let startDate = missing        ();
  let endDate = missing        ();
  for (const s of units) {
    const dates = findDates(s);
    if (!dates.length) continue;
    const lower = s.toLowerCase();
    if (!startDate.value) {
      const k = lower.search(/commenc|effective from|start(?:s|ing)? (?:on|from)|begin|with effect from|w\.e\.f/);
      if (k >= 0) {
        const d = dates.find((x) => x.index > k) || dates[0];
        startDate = fact(d.iso, s);
      }
    }
    if (!endDate.value) {
      const k = lower.search(/\bend(?:ing|s)? on|expir|until|till|terminat\w* on|valid up to|through/);
      if (k >= 0) {
        const d = dates.find((x) => x.index > k);
        if (d) endDate = fact(d.iso, s);
      }
    }
  }
  let durationMonths = missing        ();
  const durationSentence = firstMatch(units, /\b(?:period|term|duration|tenure)\b[^.]{0,80}?\b(?:\d+|one|two|three|six|nine|twelve|eighteen|twenty-four|thirty-six)\s*(?:\(\d+\)\s*)?(?:months?|years?)\b|\b(?:\d+|twelve|six)\s*(?:\(\d+\)\s*)?months?\b[^.]{0,40}\b(?:term|period|agreement|contract|engagement)\b/i);
  if (durationSentence) {
    const m = durationSentence.match(/\b(\d+|one|two|three|six|nine|twelve|eighteen|twenty-four|thirty-six)\s*(?:\((\d+)\)\s*)?(months?|years?)\b/i);
    if (m) {
      const n = m[2] ? Number(m[2]) : /^\d+$/.test(m[1]) ? Number(m[1]) : NUMBER_WORDS[m[1].toLowerCase()];
      if (n) durationMonths = fact(/year/i.test(m[3]) ? n * 12 : n, durationSentence);
    }
  }
  if (startDate.value && endDate.value) {
    const computed = monthsBetween(startDate.value, endDate.value);
    if (!durationMonths.value) durationMonths = fact(computed, `Calculated from ${startDate.value} to ${endDate.value}.`, 'medium');
    else if (Math.abs(computed - durationMonths.value) > 1) ambiguities.push(`The stated term (${durationMonths.value} months) does not match the start and end dates (${computed} months).`);
  } else if (startDate.value && durationMonths.value && !endDate.value) {
    endDate = fact(addMonthsToDate(startDate.value, durationMonths.value), `Calculated: start date plus ${durationMonths.value} months.`, 'medium');
  }

  // Services
  const serviceHits = new Map                ();
  const synonyms                     = [
    ['Traditional SEO', /\b(?:traditional|on-?page|organic)\s+seo\b|\bsearch engine optimi[sz]ation\b/i],
    ['Local SEO', /\blocal seo\b|google business profile|\bgbp\b|google my business/i],
    ['Technical SEO', /\btechnical seo\b/i],
    ['Content Marketing', /\bcontent marketing\b|\bcontent writing\b/i],
    ['Link Building', /\blink[- ]building\b|\bbacklinks?\b/i],
    ['Guest Posting', /\bguest post/i],
    ['Digital PR', /\bdigital pr\b|\bpress release/i],
    ['Reddit Marketing', /\breddit\b/i],
    ['AI Listicles', /\bai listicles?\b/i],
    ['ASO', /\bapp store optimi[sz]ation\b|\bASO\b/],
    ['AEO', /\banswer engine optimi[sz]ation\b|\bAEO\b/],
    ['GEO', /\bgenerative engine optimi[sz]ation\b|\bGEO\b/],
  ];
  for (const s of units) for (const [name, re] of synonyms) if (!serviceHits.has(name) && re.test(s)) serviceHits.set(name, s);
  const services                 = serviceHits.size
    ? fact([...serviceHits.keys()], [...new Set(serviceHits.values())].slice(0, 2).join(' … '), 'medium')
    : missing();

  // Clauses
  const responsibilities           = units
    .filter((s) => /\b(?:shall|will|must)\s+(?:be\s+responsible|provide|ensure|share|grant|give|supply|publish)\b|\bis responsible\b|\bresponsibilit/i.test(s) && !/^\d+\.\s*\w+$/.test(s))
    .map((s) => ({ text: s, party: /^(?:the\s+)?client\b/i.test(s) ? 'Client' : /^(?:the\s+)?agency\b/i.test(s) ? 'Agency' : /both parties|each party/i.test(s) ? 'Shared' : '', sourceQuote: s }          ))
    .filter((c) => c.text.length > 20);
  const approvals           = units
    .filter((s) => /\bapprov|sign[- ]off|deemed approved|written consent/i.test(s) && s.length > 20 && !/^\d+\.\s*approvals?$/i.test(s))
    .map((s) => ({ text: s, party: /client/i.test(s) ? 'Client' : '', sourceQuote: s }));
  const kpis           = units
    .filter((s) => /\bkpi|\btarget|increase|improve|grow|rank|traffic|leads?\b|conversion|impressions|visibility/i.test(s) && /\d/.test(s) && !/retainer|invoice|payable|inr|₹|\$|notice/i.test(s) && s.length > 15)
    .filter((s) => !extractDeliverables(s).length || /kpi/i.test(s))
    .map((s) => ({ text: s.replace(/^kpi\s*[:-]\s*/i, ''), sourceQuote: s }));
  const billingTerms           = units
    .filter((s) => /invoice|payable|payment|billing|billed|retainer|\bfee|gst|tax|late fee|advance|arrears/i.test(s) && s.length > 20)
    .map((s) => ({ text: s, sourceQuote: s }));

  // Money
  let currency = missing        ();
  let monthlyFee = missing        ();
  let contractValue = missing        ();
  let taxRate = missing        ();
  for (const s of units) {
    const m = s.match(CURRENCY_RE);
    if (m && !currency.value) currency = fact(currencyCode(m[1]), s);
    if (m && !contractValue.value && /total (?:contract )?(?:value|fee|consideration)|contract value|aggregate/i.test(s)) {
      const v = parseAmount(m[2]);
      if (v) contractValue = fact(v, s);
    } else if (m && !monthlyFee.value && /retainer|per month|monthly fee|monthly charges|p\.m\.|each month/i.test(s)) {
      const v = parseAmount(m[2]);
      if (v) monthlyFee = fact(v, s);
    }
    const t = s.match(/\b(?:GST|tax|VAT|IGST)\b[^%]{0,30}?(\d{1,2}(?:\.\d+)?)\s*%|(\d{1,2}(?:\.\d+)?)\s*%\s*(?:GST|tax|VAT|IGST)/i);
    if (t && !taxRate.value) taxRate = fact(Number(t[1] || t[2]), s);
  }
  if (monthlyFee.value && contractValue.value && durationMonths.value) {
    const expected = monthlyFee.value * durationMonths.value;
    if (Math.abs(expected - contractValue.value) > Math.max(1, expected * 0.01)) ambiguities.push(`Contract value (${contractValue.value}) is not the monthly fee × term (${expected}). Check for one-time fees or discounts.`);
  }
  const billingSentence = billingTerms.map((c) => c.text).join(' ');
  let billingFrequency = missing                                                    ();
  const freq = billingTerms.find((c) => /\b(monthly|quarterly|half-yearly|annually|yearly)\b/i.test(c.text) && /invoice|bill/i.test(c.text));
  if (freq) {
    const w = freq.text.match(/\b(monthly|quarterly|half-yearly|annually|yearly)\b/i) [1].toLowerCase();
    billingFrequency = fact(w === 'monthly' ? 'Monthly' : w === 'quarterly' ? 'Quarterly' : w === 'half-yearly' ? 'Half-Yearly' : 'Yearly', freq.text);
  }
  let billingModel = missing                        ();
  const adv = billingTerms.find((c) => /\bin advance\b|\bprepaid\b|\bupfront\b/i.test(c.text));
  const arr = billingTerms.find((c) => /\bin arrears\b|\bpostpaid\b|\bafter (?:the )?(?:end of|completion)/i.test(c.text));
  if (adv && !arr) billingModel = fact('Prepaid', adv.text);
  else if (arr && !adv) billingModel = fact('Postpaid', arr.text);
  else if (adv && arr) ambiguities.push('The contract mentions both advance and arrears billing.');
  let paymentTermsDays = missing        ();
  const pt = billingSentence.match(/(?:within|net)\s*(\d{1,3})\s*(?:\(\w+\)\s*)?days?/i);
  if (pt) paymentTermsDays = fact(Number(pt[1]), billingTerms.find((c) => c.text.includes(pt[0]))?.text || pt[0]);

  const deliverables = extractDeliverables(text);
  for (const d of deliverables) if (d.quantityPeriod === 'per_week') ambiguities.push(`"${d.name}" is ${d.quantity} per week; Sutram plans 4 weeks per month. Confirm whether months with 5 weeks need more.`);
  if (approvals.some((a) => /deemed approved/i.test(a.text))) ambiguities.push('The contract has a "deemed approved" clause. Track client review deadlines so silence is recorded correctly.');

  return {
    method: 'rules',
    clientName: partyName(text, 'Client'),
    agencyName: partyName(text, 'Agency'),
    startDate,
    endDate,
    durationMonths,
    services,
    deliverables,
    responsibilities: responsibilities.slice(0, 20),
    approvals: approvals.slice(0, 15),
    kpis: kpis.slice(0, 15),
    billingTerms: billingTerms.slice(0, 15),
    currency,
    monthlyFee,
    contractValue,
    taxRate,
    billingFrequency,
    billingModel,
    paymentTermsDays,
    ambiguities,
  };
}

/** What a person must check before the contract becomes the plan. */
export function reviewItems(a                  )               {
  const items               = [];
  const need = (f               , field        , label        ) => {
    if (f.value === null || f.value === undefined || (Array.isArray(f.value) && !f.value.length)) items.push({ severity: 'missing', field, message: `${label} is not stated in the contract.` });
    else if (f.confidence === 'low') items.push({ severity: 'check', field, message: `${label} was read with low confidence.` });
    else if (f.confidence === 'medium' && /^Calculated/.test(f.sourceQuote)) items.push({ severity: 'check', field, message: `${label} was calculated, not stated: ${f.sourceQuote}` });
  };
  need(a.clientName, 'clientName', 'Client legal name');
  need(a.startDate, 'startDate', 'Start date');
  need(a.endDate, 'endDate', 'End date');
  need(a.durationMonths, 'durationMonths', 'Contract duration');
  need(a.currency, 'currency', 'Currency');
  need(a.monthlyFee, 'monthlyFee', 'Monthly fee or retainer');
  need(a.contractValue, 'contractValue', 'Total contract value');
  need(a.billingFrequency, 'billingFrequency', 'Billing frequency');
  need(a.paymentTermsDays, 'paymentTermsDays', 'Payment terms');
  if (!a.deliverables.length) items.push({ severity: 'missing', field: 'deliverables', message: 'No deliverables with quantities were found. Add them before generating the plan.' });
  for (const d of a.deliverables) {
    if (d.confidence !== 'high') items.push({ severity: 'check', field: 'deliverables', message: `"${d.name}": ${d.assumptions || 'read with ' + d.confidence + ' confidence'}` });
  }
  if (!a.kpis.length) items.push({ severity: 'missing', field: 'kpis', message: 'No measurable KPIs found. Agree success measures with the client.' });
  if (!a.approvals.length) items.push({ severity: 'missing', field: 'approvals', message: 'No approval process is described. Confirm who approves deliverables.' });
  for (const q of a.ambiguities) items.push({ severity: 'ambiguous', field: 'general', message: q });
  return items;
}

/** The SOW extraction shape the existing planner understands. */
export function toSowExtraction(a                  , projectName = '')                {
  const term =    (f         ) => ({ value: f.value, sourceQuote: f.sourceQuote, confidence: (f.confidence === 'missing' ? 'low' : f.confidence)                              });
  const commercialTerms                           = {
    currency: term(a.currency),
    retainer: term(a.monthlyFee),
    billingFrequency: term(a.billingFrequency),
    billingModel: term(a.billingModel),
    agreementStart: term(a.startDate),
    agreementEnd: term(a.endDate),
    taxRate: term(a.taxRate),
    additionalBudget: { value: null, sourceQuote: '', confidence: 'low' },
  };
  return {
    clientName: a.clientName.value || '',
    projectName,
    contractStartMonth: a.startDate.value ? a.startDate.value.slice(0, 7) : '',
    contractTermMonths: a.durationMonths.value || 0,
    deliverables: a.deliverables,
    ambiguities: a.ambiguities,
    commercialTerms,
  };
}


//# sourceURL=src\core\contractIntel.ts