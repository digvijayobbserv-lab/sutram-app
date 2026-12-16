// Monthly execution plan: turns approved SOW deliverables into dated, assignable tasks.
//
// Pure functions only, so the plan is the same in the browser and in tests. Quantities come
// from the SOW (qtyForMonth); this module decides batches, dates, order, evidence and reviewers,
// and spreads the work over the recommended people without overloading anyone.
                                                                                                                      
import { qtyForMonth } from './sowPlan.js';
import { recommendAssignees } from './allocation.js';
                                                              

                              
              
                                                                  
                          
                
                
                
                      
                   
                     
                   
                                                              
                                
                   
                     
                            
                                              
                                                              
 

                                 
                
                
                
                         
 

                                
               
                       
                                
                     
 

const pad = (n        ) => String(n).padStart(2, '0');
function day(month       , d        )          {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${pad(Math.min(Math.max(1, d), last))}`;
}
function lastDay(month       )         {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const REVIEWER                         = {
  Content: 'QA reviewer, then client approval where the contract requires it',
  Outreach: 'QA reviewer (link live and indexable)',
  Technical: 'Technical Team Leader',
  SEO: 'SEO Team Leader',
  'Account Management': 'Account Manager',
};

/** How many delivery batches a monthly quantity is split into (roughly weekly). */
export function batchCount(qty        , d                                                     )         {
  if (qty <= 1 || d.team === 'Account Management' || d.frequency === 'One-time' || d.frequency === 'Quarterly') return 1;
  if (/audit|report|strategy|plan\b/i.test(d.name)) return 1;
  return Math.min(4, qty);
}

/** Split qty into n near-equal parts, larger parts first. */
export function splitQty(qty        , n        )           {
  const base = Math.floor(qty / n);
  const extra = qty % n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0)).filter((q) => q > 0);
}

function stageName(d                )         {
  if (d.team === 'Content') return 'Write and submit';
  if (d.team === 'Outreach') return 'Secure and verify';
  if (d.team === 'Technical') return 'Implement and verify';
  if (d.team === 'Account Management') return 'Prepare and deliver';
  return 'Execute and document';
}

/**
 * Task hierarchy for one month. Setup tasks (kick-off, access, research) are included only in
 * the first month of the contract and are marked standalone because they are not contracted units.
 */
export function buildExecutionTasks(deliverables                  , effectiveFrom       , month       , opts                                                     )                {
  const tasks                = [];
  const end = lastDay(month);
  const setupKeys           = [];
  if (opts.firstMonth) {
    tasks.push({
      key: 'setup-kickoff', deliverableId: '', deliverableName: 'Onboarding', team: 'Account Management', stage: 'Kick-off',
      title: 'Client kick-off call and access checklist', description: 'Run the kick-off call, confirm contacts and approval routes, and collect the access the contract asks the client to provide.',
      quantity: 1, startDate: day(month, 1), dueDate: day(month, 3), dependsOn: [], evidence: 'Document', reviewer: 'Account Manager', priority: 'High',
      assigneeId: null, recommendation: [], standalone: true,
    });
    setupKeys.push('setup-kickoff');
    if (deliverables.some((d) => d.team === 'Content' || d.team === 'SEO')) {
      tasks.push({
        key: 'setup-research', deliverableId: '', deliverableName: 'Onboarding', team: 'SEO', stage: 'Research',
        title: 'Keyword research and month-1 content plan', description: 'Map priority keywords to pages and plan this month\'s articles so writing can start on brief.',
        quantity: 1, startDate: day(month, 2), dueDate: day(month, 6), dependsOn: ['setup-kickoff'], evidence: 'Document', reviewer: 'SEO Team Leader', priority: 'High',
        assigneeId: null, recommendation: [], standalone: true,
      });
      setupKeys.push('setup-research');
    }
  }
  for (const d of deliverables) {
    const qty = qtyForMonth(d, effectiveFrom, month);
    if (qty <= 0) continue;
    const parts = splitQty(qty, batchCount(qty, d));
    const window = Math.max(1, end - (opts.firstMonth ? 7 : 1) - 2); // leave two days for QA at month end
    const firstDay = opts.firstMonth ? 7 : 1;
    let previous = '';
    parts.forEach((q, i) => {
      const key = `${d.id}-b${i + 1}`;
      let start = firstDay + Math.floor((window * i) / parts.length);
      let due = firstDay + Math.floor((window * (i + 1)) / parts.length) - 1;
      if (d.team === 'Account Management') { start = Math.max(1, end - 4); due = end; }
      if (d.frequency === 'One-time') { start = firstDay; due = Math.min(end - 2, firstDay + 10); }
      const deps           = [];
      if (opts.firstMonth && i === 0 && d.team !== 'Account Management') deps.push(...(d.team === 'Content' || d.team === 'SEO' ? setupKeys.slice(-1) : setupKeys.slice(0, 1)));
      if (previous) deps.push(previous);
      const batchLabel = parts.length > 1 ? ` (batch ${i + 1} of ${parts.length})` : '';
      tasks.push({
        key, deliverableId: d.id, deliverableName: d.name, team: d.team, stage: stageName(d),
        title: `${d.name}: ${q} ${q === 1 ? 'unit' : 'units'}${batchLabel}`,
        description: [d.completionCriteria, d.team === 'Content' && opts.approvalsRequired ? 'Client approval is required before publishing (per contract).' : ''].filter(Boolean).join(' '),
        quantity: q, startDate: day(month, start), dueDate: day(month, Math.max(start, due)), dependsOn: deps,
        evidence: d.evidence, reviewer: REVIEWER[d.team] || 'Team Leader', priority: i === 0 ? 'High' : 'Medium',
        assigneeId: null, recommendation: [], standalone: false,
      });
      previous = key;
    });
  }
  return tasks;
}

/**
 * Assign each task to the best available person for its team. Scores come from
 * recommendAssignees; each assignment adds load so work spreads across the team.
 */
export function allocateTasks(db    , project         , tasks               )                                                                              {
  // recommendAssignees reads the project from db; plan against a draft that is not saved yet.
  const planningDb     = db.projects.some((p) => p.id === project.id) ? db : { ...db, projects: [...db.projects, project] };
  const cache = new Map                                  ();
  const extraLoad = new Map                ();
  const out = tasks.map((t) => ({ ...t }));
  for (const t of out) {
    const key = `${t.team}|${t.dueDate.slice(0, 7)}`;
    if (!cache.has(key)) cache.set(key, recommendAssignees(planningDb, t.team, project.id, t.dueDate, `${t.deliverableName} ${project.industry}`, 8));
    const ranked = (cache.get(key) || [])
      .map((r) => ({ r, score: r.score - (extraLoad.get(r.userId) || 0) }))
      .sort((a, b) => b.score - a.score);
    const best = ranked[0];
    if (!best) continue;
    t.assigneeId = best.r.userId;
    t.recommendation = best.r.reasons;
    extraLoad.set(best.r.userId, (extraLoad.get(best.r.userId) || 0) + 8 + t.quantity * 2);
  }
  const byTeam = new Map                         ();
  for (const t of out) {
    const need = byTeam.get(t.team) || { team: t.team, units: 0, tasks: 0, eligiblePeople: 0 };
    need.tasks++;
    if (!t.standalone) need.units += t.quantity;
    byTeam.set(t.team, need);
  }
  for (const need of byTeam.values()) {
    const key = [...cache.keys()].find((k) => k.startsWith(need.team + '|'));
    need.eligiblePeople = key ? (cache.get(key) || []).length : 0;
  }
  return { tasks: out, departments: [...byTeam.values()], unassigned: out.filter((t) => !t.assigneeId).length };
}

export function buildExecutionPlan(db    , project         , deliverables                  , effectiveFrom       , month       , approvalsRequired         )                {
  const tasks = buildExecutionTasks(deliverables, effectiveFrom, month, { firstMonth: month === effectiveFrom, approvalsRequired });
  const allocated = allocateTasks(db, project, tasks);
  return { month, ...allocated };
}


//# sourceURL=src\core\executionPlan.ts