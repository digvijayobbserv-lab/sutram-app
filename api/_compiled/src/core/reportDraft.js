// Drafts a client report from recorded delivery: QA-approved tasks (with their evidence),
// open work and open client dependencies. Only facts already in the workspace are used —
// nothing is invented, and performance metrics are left for a person to enter.
                                                       
import { isOpenTask } from './calc.js';
import { today, addDays, monthOf } from './util.js';

                              
                    
                  
                       
                  
                         
                        
 

const APPROVED = new Set(['QA Approved', 'Completed']);

function evidenceText(t      )         {
  const links = t.evidence.map((e) => e.url || e.fileName).filter(Boolean);
  return links.length ? ` — ${links.slice(0, 2).join(', ')}` : '';
}

function unitsByDeliverable(tasks        )           {
  const m = new Map                ();
  for (const t of tasks) m.set(t.deliverableType, (m.get(t.deliverableType) || 0) + t.quantity);
  return [...m].map(([name, qty]) => `${qty} × ${name}`);
}

/**
 * Weekly: work QA-approved in the last 7 days. Monthly: work planned for, or approved in, `period` (YYYY-MM).
 */
export function draftReportFromWork(db    , projectId    , type                , period        , now = today())              {
  const tasks = db.tasks.filter((t) => t.projectId === projectId && t.status !== 'Cancelled');
  const weekAgo = addDays(now, -7);
  const inWindow = (t      ) => type === 'Weekly'
    ? !!t.approvedAt && t.approvedAt.slice(0, 10) >= weekAgo
    : t.month === period || monthOf(t.approvedAt) === period;
  const approved = tasks.filter((t) => APPROVED.has(t.status) && inWindow(t));
  const open = tasks.filter(isOpenTask).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const scopeOpen = type === 'Monthly' ? open.filter((t) => t.month === period) : open;
  const deps = db.dependencies.filter((d) => d.projectId === projectId && d.status !== 'Resolved');
  const planned = type === 'Monthly' ? tasks.filter((t) => t.month === period) : [];
  const plannedUnits = planned.reduce((s, t) => s + t.quantity, 0);
  const approvedUnits = approved.reduce((s, t) => s + t.quantity, 0);

  const completed = approved.length
    ? approved.map((t) => `• ${t.title} (qty ${t.quantity})${evidenceText(t)}`).join('\n')
    : '';
  const pending = scopeOpen.slice(0, 10).map((t) => `• ${t.title} — ${t.status}, due ${t.dueDate}`).join('\n')
    + (scopeOpen.length > 10 ? `\n• …and ${scopeOpen.length - 10} more open tasks` : '');
  const achievements = approved.length
    ? `QA-verified delivery: ${unitsByDeliverable(approved).join('; ')}.` + (plannedUnits ? ` ${approvedUnits} of ${plannedUnits} planned units for the month are approved.` : '')
    : '';
  const updates = deps.length
    ? 'Waiting on the client:\n' + deps.map((d) => `• ${d.description} (expected ${d.expectedDate})`).join('\n')
    : '';
  const nextPriorities = open.filter((t) => !['Submitted for QA'].includes(t.status)).slice(0, 5).map((t) => `• ${t.title} by ${t.dueDate}`).join('\n');
  return { completed, pending, achievements, updates, nextPriorities, approvedCount: approved.length };
}


//# sourceURL=src\core\reportDraft.ts