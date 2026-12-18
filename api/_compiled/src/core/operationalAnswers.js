                                                                                                                                  
export function compareDelivery(rows            , start        , end        , calendarMonth = false) {
  const day = 86400000;
  const first = Date.parse(start), last = Date.parse(end);
  if (!Number.isFinite(first) || !Number.isFinite(last) || first > last) throw Error('Choose a valid date range.');
  const date = (ms        ) => new Date(ms).toISOString().slice(0, 10);
  function period(from        , to        ) {
    const due = rows.filter(x => x.due >= from && x.due <= to);
    const sum = (items            ) => items.reduce((n, x) => n + x.quantity, 0);
    return {
      from, to, contracted: sum(due), verified: sum(due.filter(x => x.verified && x.verified <= to)),
      completed: sum(rows.filter(x => x.verified && x.verified >= from && x.verified <= to))
    };
  }
  const previousEnd = date(first - day);
  const previousStart = calendarMonth ? previousEnd.slice(0, 8) + '01' : date(first - (last - first + day));
  return [period(start, end), period(previousStart, previousEnd)];
}
export function money(currency        , value         ) {
  return typeof value === 'number' && Number.isSafeInteger(value) ? currency + ' ' + (value / 100).toFixed(2) : 'Unavailable';
}
export function askWorkspace(v     , question        ) {
  const q = question.toLowerCase(), names = (rows       , field        ) => rows.map(x => x[field]).join(', ') || 'No visible records.';
  const unavailable = 'No authorized records for this question.';
  if (/growth|opportunit|upsell|pitch|cross.sell/.test(q)) return v.pipeline?.length ?
    v.pipeline.map(x => x.target_service + ' / ' + x.state + ' / estimated contribution ' + money(x.currency, x.contribution_minor)).join('\n') : unavailable;
  if (/revenue|retainer/.test(q)) return v.finance ? 'Monthly Retainer ' + money(v.currency, v.fee == null ? null : Number(v.fee)) + ' / scheduled ' + money(v.currency, v.expected) : unavailable;
  if (/invoice|collect|outstanding|payment|balance|paid|tds|gst|billing/.test(q)) return v.invoices?.length ?
    v.invoices.map(i => [i.external_no || i.state, i.due_on, 'GST ' + money(i.currency, i.gst_minor), 'Expected TDS ' + money(i.currency, i.expected_tds_minor), 'Collected ' + money(i.currency, i.collected), 'Outstanding ' + money(i.currency, i.balance),
    i.balance > 0 && i.due_on < v.today ? 'Overdue' : ''].join(' ')).join('\n') : unavailable;
  if (/employee|staff|team|workload|capacity|bandwidth|leave/.test(q)) return v.staff?.length ?
    v.staff.map(e => e.name + ' / ' + e.department + ' / ' + (e.free == null ? 'No capacity plan' : e.free + ' minutes free today')).join('\n') : unavailable;
  if (/deliver|contract|verified|approval/.test(q)) return v.delivery?.length ?
    v.delivery.map(x => x.title + ' x ' + x.quantity + ' / ' + (x.verified ? 'Verified ' + x.verified : 'Pending QC') + (x.accepted ? ' / Accepted' : '')).join('\n') : unavailable;
  if (/qc|quality|rework/.test(q) && v.work) return names(v.work.filter(x => x.kind === 'task' && x.state === (q.includes('rework') ? 'rework' : 'complete')), 'title');
  if (/blocked|dependenc/.test(q) && v.work) return names(v.work.filter(x => x.kind === 'dependency' && x.state === 'open' || x.kind === 'task' && x.effort && !x.ready && x.state === 'open'), 'title');
  if (/late|overdue|risk|backlog|unassigned|tasks?|project|delay/.test(q) && v.work)
    return names(v.work.filter(x => x.state !== 'approved' && (q.includes('backlog') ? x.kind === 'backlog' && x.state === 'open' :
      q.includes('unassigned') ? !x.owner && x.kind === 'task' : /late|overdue|risk/.test(q) ? x.due && x.due < v.today : x.kind === 'task')), 'title');
  return unavailable;
}


//# sourceURL=src\core\operationalAnswers.ts