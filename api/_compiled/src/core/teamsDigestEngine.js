// Pure TypeScript Microsoft Teams Smart Digest, Adaptive Card & Scheduling Engine.
// Shared seamlessly between backend cron/event dispatchers and frontend preview UI.

                                                          

                             
            
           
                           
                          
                     

                               
                    
                           
                          
                            
                          
                              
                              
                          
                            
                     
                          
                              
                                   

                                                                                   

                                      
                   
                  
                      
                                            
                   
                                
                                                                          
                                                                                                                         
                                                                                                               
                                                     
                                         
                     
 

                                           
                 
               
                
                         
                              
                  
                             
                               
                          
                         
                           
                             
                                                               
                           
 

                                   
                
                
 

                                   
                
              
 

                                     
                
                      
                       
                 
                  
               
 

                                    
                        
                                
                   
                     
                          
                        
                         
                                  
                        
                    
                            
                
                   
                      
                   
                      
                            
                                   
                                                          
                              
                    
 

                                        
             
                   
                          
                        
                                  
                        
                                
                
                                                                                                                          
                                                                         
                   
                    
                    
                        
                       
                        
                                      
 

export const ALL_CRITICAL_EVENTS                                                                           = [
  { type: 'task_allocated', label: 'New task allocation', confidential: false },
  { type: 'high_priority_overdue', label: 'High-priority task overdue', confidential: false },
  { type: 'content_ready_for_qc', label: 'Content submission ready for execution QC', confidential: false },
  { type: 'execution_qc_completed', label: 'Execution QC completed', confidential: false },
  { type: 'am_approval_required', label: 'Account Manager approval required', confidential: false },
  { type: 'client_approval_required', label: 'Client approval required', confidential: true },
  { type: 'client_feedback_received', label: 'Client feedback received', confidential: true },
  { type: 'deliverable_rejected', label: 'Deliverable rejected / returned for revision', confidential: false },
  { type: 'client_health_critical', label: 'Critical client health deterioration', confidential: true },
  { type: 'invoice_overdue', label: 'Invoice overdue', confidential: true },
  { type: 'monthly_report_ready', label: 'Monthly report ready', confidential: true },
  { type: 'client_meeting_scheduled', label: 'Client meeting scheduled', confidential: false },
  { type: 'qualified_growth_opportunity', label: 'New qualified growth opportunity', confidential: true },
];

export function defaultTeamsScheduleConfig(agencyId        )                      {
  const events = {}                                      ;
  for (const ev of ALL_CRITICAL_EVENTS) events[ev.type] = true;
  return {
    agencyId,
    paused: false,
    channelName: 'Sutram Shared Ops Channel',
    allowConfidentialOnSharedChannel: false,
    timeZone: 'Asia/Kolkata',
    workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    weeklySchedule: { enabled: true, day: 'Mon', time: '09:30' },
    dailySchedule: { enabled: true, time: '09:30', suppressAllClear: false, includePrioritiesOnMondayWeekly: true },
    monthlySchedule: { enabled: true, monthEndReminderDays: 3, newMonthActionDay: 1, time: '09:45' },
    criticalEvents: events,
    recipients: [],
  };
}

export function buildRoleDeepLink(opts   
                     
                   
                         
                    
                  
 )         {
  const base = String(opts.appBaseUrl || 'http://localhost:5173').replace(/\/+$/, '');
  const a = opts.agencyId;
  const sub = opts.subTab ? `/${opts.subTab}` : '';
  if (opts.role === 'client') {
    const cid = opts.clientId || '';
    return `${base}/tool.html#/portal/${a}/${cid}${sub || '/dashboard'}`;
  }
  if (opts.role === 'agency_admin') {
    const adminTab = opts.subTab || 'overview';
    return `${base}/tool.html#/agency/${a}/${adminTab}`;
  }
  if (opts.role === 'operations') return `${base}/tool.html#/agency/${a}/operations${sub}`;
  if (opts.role === 'account_manager') return `${base}/tool.html#/agency/${a}/client-management${sub}`;
  if (opts.role === 'execution') return `${base}/tool.html#/agency/${a}/my-tasks${sub}`;
  if (opts.role === 'content') return `${base}/tool.html#/agency/${a}/content${sub}`;
  if (opts.role === 'finance') return `${base}/tool.html#/agency/${a}/finance${sub}`;
  return `${base}/tool.html#/agency/${a}/overview`;
}

export function getLocalZonedClock(date      , timeZone = 'Asia/Kolkata')   
                  
               
                
              
                          
               
                 
               
                  
  {
  let parts                           ;
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
  } catch {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
  }
  const map                         = {};
  for (const p of parts) if (p.type !== 'literal') map[p.type] = p.value;
  const year = Number(map.year || date.getUTCFullYear());
  const month = Number(map.month || date.getUTCMonth() + 1);
  const day = Number(map.day || date.getUTCDate());
  const hour = Number(map.hour === '24' ? '0' : map.hour || '0');
  const minute = Number(map.minute || '0');
  const wdRaw = (map.weekday || 'Mon').slice(0, 3);
  const weekday = (['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].includes(wdRaw) ? wdRaw : 'Mon')                  ;
  const dateIso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  // Compute clean ISO week label
  const dUtc = new Date(Date.UTC(year, month - 1, day));
  const dayNum = dUtc.getUTCDay() || 7;
  dUtc.setUTCDate(dUtc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dUtc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dUtc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  const isoWeek = `${dUtc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;

  return { dateIso, year, month, day, weekday, hour, minute, hhmm, isoWeek };
}

function workingDaysOfMonth(year        , month1To12        , workingDays                  )           {
  const names                   = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const allowed = new Set(workingDays);
  const totalDays = new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
  const out           = [];
  for (let d = 1; d <= totalDays; d++) {
    const wd = names[new Date(Date.UTC(year, month1To12 - 1, d)).getUTCDay()];
    if (allowed.has(wd)) out.push(d);
  }
  return out;
}

export function isDueWithinMinutes(localHhmm        , targetHhmm        , windowMins = 20)          {
  const toMins = (s        ) => {
    const [h, m] = s.split(':').map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const diff = toMins(localHhmm) - toMins(targetHhmm);
  return diff >= 0 && diff <= windowMins;
}

export function evaluateDueSchedules(config                     , now      )   
                                               
                              
  {
  const clock = getLocalZonedClock(now, config.timeZone);
  const dueKinds                    = [];
  if (config.paused) return { clock, dueKinds };
  if (!config.workingDays.includes(clock.weekday)) return { clock, dueKinds };

  const mWorkDays = workingDaysOfMonth(clock.year, clock.month, config.workingDays);
  const isFirstWorkDay = mWorkDays[0] === clock.day;
  const lastN = mWorkDays.slice(-Math.max(1, config.monthlySchedule.monthEndReminderDays || 3));
  const isMonthEndWindow = lastN.includes(clock.day);

  const isWeeklyDay = clock.weekday === (config.weeklySchedule.day || 'Mon');
  const weeklyDue = config.weeklySchedule.enabled && isWeeklyDay && isDueWithinMinutes(clock.hhmm, config.weeklySchedule.time || '09:30');
  const dailyDue = config.dailySchedule.enabled && isDueWithinMinutes(clock.hhmm, config.dailySchedule.time || '09:30');

  if (weeklyDue) {
    // Monday weekly incorporates daily priorities to avoid duplicate alerts
    dueKinds.push('weekly');
  } else if (dailyDue && !(isWeeklyDay && config.weeklySchedule.enabled && config.dailySchedule.includePrioritiesOnMondayWeekly)) {
    dueKinds.push('daily');
  }

  if (config.monthlySchedule.enabled && isDueWithinMinutes(clock.hhmm, config.monthlySchedule.time || '09:45')) {
    if (isMonthEndWindow) dueKinds.push('monthly_end_readiness');
    if (isFirstWorkDay) dueKinds.push('monthly_start_action');
  }

  return { clock, dueKinds };
}

                                       
                   
                       
                     
                             
                         
                     
                   
                     
                                      
                  
               
                 
                   
                        
                          
                          
                         
                                 
                           
                                  
     
                
               
                  
                     
                       
                       
                  
                  
                   
                        
                          
                                
                           
                             
                         
                            
                      
                              
                                  
                            
     
                                                                                                             
                                                                                                                 
             
                             
                           
                               
                                 
                        
                         
                           
                       
                        
                                 
                                  
                                 
                                
    
                                                                                                                          
                                      
 

const INR = (n                           ) => `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;

export function isRoleConfidential(role                  , kind                 )          {
  if (role === 'finance' || role === 'agency_admin' || role === 'client' || role === 'account_manager') return true;
  if (kind === 'monthly_end_readiness' || kind === 'monthly_start_action') return true;
  return false;
}

export function buildRoleDigestPayload(opts   
                                                   
                             
                                                      
                         
 )                    {
  const { kind, data, periodStamp } = opts;
  const r = data.recipient;
  const role = r.role;
  const firstName = String(r.name || 'Team').split(' ')[0];
  const today = data.todayIso;
  const primaryClientId = r.assignedClientIds[0] || data.clients[0]?.id;

  // Enforce strict role & assigned client scoping BEFORE constructing any metrics or rows
  const allowedClientSet =
    role === 'agency_admin' ||
    role === 'operations' ||
    role === 'finance' ||
    ((role === 'execution' || role === 'content') && r.assignedClientIds.length === 0)
      ? null
      : new Set(r.assignedClientIds);

  const scopedClients = allowedClientSet ? data.clients.filter((c) => allowedClientSet.has(c.id)) : data.clients;
  const scopedClientNames = new Set(scopedClients.map((c) => c.id));
  let scopedTasks = data.tasks.filter((t) => !allowedClientSet || scopedClientNames.has(t.clientId));

  // Individual team members see only their responsibilities (unless agency_admin / operations)
  if (role === 'execution') {
    scopedTasks = scopedTasks.filter(
      (t) =>
        (!t.assigneeId || t.assigneeId === r.userId || t.department === 'Reddit Marketing' || t.department === 'SEO & Content' || t.department === 'GEO / AEO') &&
        !t.needsAmApproval &&
        !t.needsClientApproval,
    );
  } else if (role === 'content') {
    scopedTasks = scopedTasks.filter(
      (t) =>
        (!t.assigneeId || t.assigneeId === r.userId || /content|reddit|seo|article|brief/i.test(`${t.department} ${t.title}`)) &&
        (t.needsRevision || t.needsBrief || t.stage === 'content_in_progress' || t.stage === 'content_brief_pending'),
    );
  }

  const openTasks = scopedTasks.filter((t) => t.state !== 'approved' && t.stage !== 'released_to_client');
  const dueToday = openTasks.filter((t) => t.dueOn === today);
  const overdue = openTasks.filter((t) => Boolean(t.dueOn && t.dueOn < today));
  const dueThisWeek = openTasks.filter((t) => Boolean(t.dueOn && t.dueOn >= data.weekStartIso && t.dueOn <= data.weekEndIso));
  const highPriority = openTasks.filter((t) => t.priority === 'High' || (t.dueOn && t.dueOn < today));
  const blocked = openTasks.filter((t) => Boolean(t.blockedReason));
  const revisions = openTasks.filter((t) => Boolean(t.needsRevision));
  const carriedForward = openTasks.filter((t) => Boolean(t.carriedForward));
  const approvalsAwaiting = openTasks.filter((t) =>
    role === 'account_manager' ? t.needsAmApproval || t.needsClientApproval : role === 'client' ? t.needsClientApproval : t.needsAmApproval || t.needsClientApproval,
  );
  const scopedDeps = data.dependencies.filter((d) => !allowedClientSet || scopedClients.some((c) => c.name === d.clientName));
  const scopedMeetings = data.meetings.filter((m) => !allowedClientSet || scopedClients.some((c) => c.name === m.clientName));

  const deepLink = (subTab         ) =>
    buildRoleDeepLink({ appBaseUrl: data.appBaseUrl, agencyId: data.agencyId, role, clientId: primaryClientId, subTab });

  // Priority sorting: Overdue -> Blocked / Dependency Critical -> High Priority -> Due Today
  const sortedPriorities                       = [
    ...overdue.map((t) => ({
      title: `OVERDUE: ${t.title}`,
      clientName: t.clientName,
      dueOn: t.dueOn,
      reason: t.blockedReason || `Due ${t.dueOn}`,
      url: deepLink(),
    })),
    ...blocked
      .filter((b) => !overdue.some((o) => o.id === b.id))
      .map((t) => ({
        title: `BLOCKED: ${t.title}`,
        clientName: t.clientName,
        dueOn: t.dueOn,
        reason: t.blockedReason,
        url: deepLink(),
      })),
    ...dueToday
      .filter((d) => !overdue.some((o) => o.id === d.id))
      .map((t) => ({
        title: t.title,
        clientName: t.clientName,
        dueOn: t.dueOn,
        reason: t.stage.replace(/_/g, ' '),
        url: deepLink(),
      })),
  ].slice(0, 6);

  const facts                     = [];
  const sections                                                = [];
  const actions                     = [];
  let title = '';
  let subtitle = '';
  let summaryText = '';
  let allClear = false;

  if (kind === 'weekly') {
    title = `${data.agencyName} · Weekly Work Plan (${role.replace(/_/g, ' ').toUpperCase()})`;
    subtitle = `Week ${periodStamp} · Includes Monday Daily Priorities`;
    facts.push(
      { title: 'Assigned This Week', value: String(dueThisWeek.length || openTasks.length) },
      { title: 'Overdue / Carried Over', value: `${overdue.length} / ${carriedForward.length}` },
      { title: 'High-Priority', value: String(highPriority.length) },
      { title: 'Pending Approvals', value: String(approvalsAwaiting.length) },
    );

    if (role === 'agency_admin' || role === 'operations') {
      const byDept = new Map                ();
      for (const t of openTasks) byDept.set(t.department || 'Operations', (byDept.get(t.department || 'Operations') || 0) + 1);
      sections.push({
        heading: 'Department & Agency Workload Summary',
        bullets: Array.from(byDept.entries()).map(([d, n]) => `${d}: ${n} open deliverable(s)`),
      });
    } else if (role === 'account_manager') {
      sections.push({
        heading: 'Client-Wise Weekly Commitments',
        bullets: scopedClients.map(
          (c) => `${c.name}: ${c.pendingCount} pending (${c.pendingApprovalsCount} approvals) · Health: ${c.health}`,
        ),
      });
    } else {
      sections.push({
        heading: 'Client & Deliverable Commitments',
        bullets: openTasks.slice(0, 5).map((t) => `${t.clientName}: ${t.title} (Due ${t.dueOn || 'TBD'})`),
      });
    }
    if (scopedMeetings.length) {
      sections.push({
        heading: 'Upcoming Meetings',
        bullets: scopedMeetings.slice(0, 4).map((m) => `${m.date} · ${m.clientName}: ${m.title}`),
      });
    }
    if (scopedDeps.length) {
      sections.push({
        heading: 'Pending Dependencies',
        bullets: scopedDeps.slice(0, 4).map((d) => `${d.clientName}: ${d.title} (Due ${d.dueOn || 'Pending'})`),
      });
    }
    summaryText = opts.aiSummaryNote || `Weekly plan prepared with ${dueThisWeek.length || openTasks.length} active commitment(s) and Monday priorities combined.`;
    actions.push(
      { label: 'View Weekly Plan', url: deepLink(role === 'agency_admin' ? 'calendar' : undefined) },
      { label: role === 'account_manager' ? 'View Pending Approvals' : 'Open My Tasks', url: deepLink(role === 'account_manager' ? 'approvals' : undefined) },
    );
  } else if (kind === 'daily') {
    allClear = openTasks.length === 0 && approvalsAwaiting.length === 0 && scopedMeetings.length === 0 && overdue.length === 0;
    title = `${data.agencyName} · Daily Action Digest (${today})`;
    subtitle = `Role: ${role.replace(/_/g, ' ')}`;
    if (allClear) {
      summaryText = `All clear for today, ${firstName}! You have 0 overdue items, 0 pending submissions, and 0 awaiting approvals.`;
      facts.push({ title: 'Pending Actions', value: '0 (All Clear)' });
    } else {
      facts.push(
        { title: 'Due Today', value: String(dueToday.length) },
        { title: 'Overdue (Priority Top)', value: String(overdue.length) },
        { title: 'Blocked / Revisions', value: `${blocked.length} / ${revisions.length}` },
        { title: 'Approvals Awaiting', value: String(approvalsAwaiting.length) },
      );
      if (revisions.length) {
        sections.push({
          heading: 'Pending Revisions & Submissions',
          bullets: revisions.slice(0, 4).map((t) => `${t.clientName}: ${t.title}`),
        });
      }
      if (scopedMeetings.length) {
        sections.push({
          heading: 'Today / Upcoming Client Meetings',
          bullets: scopedMeetings.slice(0, 3).map((m) => `${m.date} · ${m.clientName}: ${m.title}`),
        });
      }
      summaryText = opts.aiSummaryNote || (overdue.length ? `${overdue.length} overdue item(s) prioritized at top.` : `${dueToday.length} item(s) due today.`);
    }
    actions.push(
      { label: 'Open My Tasks', url: deepLink() },
      ...(approvalsAwaiting.length ? [{ label: 'View Pending Approvals', url: deepLink(role === 'client' || role === 'account_manager' ? 'approvals' : 'quality') }] : []),
    );
  } else {
    // Monthly End Readiness (Final 3 working days) or Monthly Start Action Digest (1st working day)
    const isEnd = kind === 'monthly_end_readiness';
    title = isEnd
      ? `${data.agencyName} · Month-End Closure Readiness (${data.previousMonthLabel})`
      : `${data.agencyName} · Monthly Action Digest (${data.nextMonthLabel})`;
    subtitle = isEnd ? 'Month-End Closure Window (Final 3 Working Days)' : 'First Working Day Action Plan';

    if (role === 'agency_admin') {
      const fin = data.finance;
      facts.push(
        { title: 'Total Retainer MRR', value: INR(fin?.totalRetainerInr) },
        { title: 'New / Expansion', value: `${INR(fin?.newRetainerInr)} / ${INR(fin?.expansionRetainerInr)}` },
        { title: 'Invoiced / Cleared', value: `${INR(fin?.invoicedInr)} / ${INR(fin?.collectedInr)}` },
        { title: 'Overdue / Unbilled', value: `${INR(fin?.overdueInr)} / ${INR(fin?.unbilledInr)}` },
      );
      sections.push({
        heading: 'Client Health, Retention Risks & Growth',
        bullets: [
          `At-Risk / Attention Clients: ${scopedClients.filter((c) => /risk|attention/i.test(c.health)).map((c) => c.name).join(', ') || 'None'}`,
          `Qualified Growth Opportunities: ${(data.growthOpportunities || []).length} active (${INR((data.growthOpportunities || []).reduce((s, g) => s + Number(g.monthlyPotentialInr || 0), 0))}/mo potential)`,
          `Founder Report Status: ${fin?.founderReportReady ? 'Ready to review & export' : 'Generation available'}`,
        ],
      });
      actions.push(
        { label: 'View Founder Report', url: deepLink('reports') },
        { label: 'View Growth Opportunities', url: deepLink('growth') },
      );
    } else if (role === 'operations') {
      const totalVerified = scopedClients.reduce((s, c) => s + c.verifiedCount, 0);
      const totalMissingEv = scopedClients.reduce((s, c) => s + c.missingEvidenceCount, 0);
      const totalPendingQc = scopedClients.reduce((s, c) => s + c.pendingQcCount, 0);
      facts.push(
        { title: 'Verified Completions', value: String(totalVerified) },
        { title: 'Missing Evidence', value: String(totalMissingEv) },
        { title: 'Pending QC & Closures', value: String(totalPendingQc) },
        { title: 'Billing Inputs Pending', value: String(data.finance?.pendingOpsInputsCount || 0) },
      );
      sections.push({
        heading: isEnd ? 'Closure Checklist & Billing Readiness' : 'New Month Workflow & Allocation',
        bullets: scopedClients.map((c) => `${c.name}: ${c.verifiedCount}/${c.expectedCount} verified · ${c.missingEvidenceCount} missing proof · ${c.pendingQcCount} pending QC`),
      });
      actions.push(
        { label: 'Open Monthly Closure', url: deepLink('closure') },
        { label: 'Review Quality Centre', url: deepLink('quality') },
      );
    } else if (role === 'account_manager') {
      facts.push(
        { title: 'Assigned Accounts', value: String(scopedClients.length) },
        { title: 'Pending Approvals', value: String(approvalsAwaiting.length) },
        { title: 'Client Dependencies', value: String(scopedDeps.length) },
        { title: 'White-Space Opps', value: String((data.growthOpportunities || []).filter((g) => scopedClients.some((c) => c.name === g.clientName)).length) },
      );
      sections.push({
        heading: 'Account Performance, Meetings & White Space',
        bullets: scopedClients.map((c) => `${c.name} (${c.health}): ${c.pendingApprovalsCount} pending approvals`),
      });
      actions.push(
        { label: 'Open Client Workspace', url: deepLink('clients') },
        { label: 'View Growth Opportunities', url: deepLink('growth') },
      );
    } else if (role === 'execution') {
      const missingEv = openTasks.filter((t) => t.needsEvidence);
      const qcPend = openTasks.filter((t) => t.needsQc);
      facts.push(
        { title: 'Pending Evidence', value: String(missingEv.length) },
        { title: 'Pending QC', value: String(qcPend.length) },
        { title: 'Content Dependencies', value: String(blocked.length) },
        { title: 'Open Exec Commitments', value: String(openTasks.length) },
      );
      actions.push({ label: 'Open My Tasks', url: deepLink() });
    } else if (role === 'content') {
      const missingBriefs = openTasks.filter((t) => t.needsBrief);
      facts.push(
        { title: 'Pending Revisions', value: String(revisions.length) },
        { title: 'Awaiting Execution QC', value: String(openTasks.filter((t) => t.needsQc).length) },
        { title: 'Missing Briefs / Strategy', value: String(missingBriefs.length) },
        { title: 'Content Commitments', value: String(openTasks.length) },
      );
      actions.push({ label: 'Open My Tasks', url: deepLink() });
    } else if (role === 'finance') {
      const fin = data.finance;
      facts.push(
        { title: 'Invoices Raised', value: INR(fin?.invoicedInr) },
        { title: 'Unraised / Unbilled', value: INR(fin?.unbilledInr) },
        { title: 'Outstanding Net', value: INR(fin?.outstandingInr) },
        { title: 'Overdue Payments', value: INR(fin?.overdueInr) },
      );
      sections.push({
        heading: 'Reconciliation, Retainer Changes & Ops Inputs',
        bullets: [
          `Retainer Changes Tracked: ${fin?.retainerChangesCount || 0}`,
          `Pending Billing Inputs from Operations: ${fin?.pendingOpsInputsCount || 0}`,
          `Overdue Invoices: ${fin?.overdueInvoicesCount || 0}`,
        ],
      });
      actions.push({ label: 'View Invoice', url: deepLink('collections') });
    } else {
      // Client Role: STRICTLY authorized & approved client info only!
      const c = scopedClients[0];
      facts.push(
        { title: 'Deliverables Verified', value: `${c?.verifiedCount || 0} / ${c?.expectedCount || 0}` },
        { title: 'Pending Your Approval', value: String(approvalsAwaiting.length) },
        { title: 'Inputs Required', value: String(scopedDeps.length) },
        { title: 'Approved Reports', value: String(data.approvedClientReportsCount || 0) },
      );
      if (data.finance && data.finance.outstandingInr > 0) {
        facts.push({ title: 'Invoice Balance Due', value: INR(data.finance.outstandingInr) });
      }
      actions.push(
        { label: 'Open Client Workspace', url: deepLink('dashboard') },
        ...(approvalsAwaiting.length ? [{ label: 'View Pending Approvals', url: deepLink('approvals') }] : []),
        ...(data.approvedClientReportsCount ? [{ label: 'Download Report', url: deepLink('reports') }] : []),
      );
    }
    summaryText = opts.aiSummaryNote || `${title} generated from live Sutram database records.`;
  }

  return {
    kind,
    agencyId: data.agencyId,
    agencyName: data.agencyName,
    recipientUserId: r.userId,
    recipientName: r.name,
    recipientEmail: r.email,
    recipientRole: role,
    confidential: isRoleConfidential(role, kind),
    allClear,
    suppressDelivery: Boolean(allClear && (r.suppressAllClear ?? false)),
    title,
    subtitle,
    periodLabel: periodStamp,
    greeting: `Hi ${firstName},`,
    summaryText,
    facts,
    priorities: sortedPriorities,
    sections,
    actions: actions.slice(0, 4),
    dedupeKey: `${kind}:${data.agencyId}:${r.userId}:${periodStamp}`,
  };
}

export function buildCriticalEventPayload(opts   
                               
                   
                     
                                      
                    
                     
                       
                    
                 
                  
                   
                  
                     
                                  
 )                    {
  const firstName = String(opts.recipient.name || 'Team').split(' ')[0];
  const evMeta = ALL_CRITICAL_EVENTS.find((e) => e.type === opts.eventType);
  const label = evMeta?.label || opts.eventType;
  const confidential = Boolean(evMeta?.confidential || opts.recipient.role === 'finance' || opts.recipient.role === 'client');

  const actionUrlMap                                                             = {
    task_allocated: { label: 'Open My Tasks' },
    high_priority_overdue: { label: 'Open My Tasks' },
    content_ready_for_qc: { label: 'Review Submission', sub: opts.recipient.role === 'operations' ? 'quality' : 'workflows' },
    execution_qc_completed: { label: 'View Pending Approvals', sub: 'approvals' },
    am_approval_required: { label: 'View Pending Approvals', sub: 'approvals' },
    client_approval_required: { label: 'View Pending Approvals', sub: 'approvals' },
    client_feedback_received: { label: 'Open My Tasks' },
    deliverable_rejected: { label: 'Review Submission' },
    client_health_critical: { label: 'Open Client Workspace', sub: 'clients' },
    invoice_overdue: { label: 'View Invoice', sub: 'collections' },
    monthly_report_ready: { label: opts.recipient.role === 'agency_admin' ? 'View Founder Report' : 'Download Report', sub: 'reports' },
    client_meeting_scheduled: { label: 'Open Client Workspace', sub: 'meetings' },
    qualified_growth_opportunity: { label: 'View Growth Opportunities', sub: 'growth' },
  };
  const actMeta = actionUrlMap[opts.eventType];

  return {
    kind: 'critical_event',
    eventType: opts.eventType,
    agencyId: opts.agencyId,
    agencyName: opts.agencyName,
    recipientUserId: opts.recipient.userId,
    recipientName: opts.recipient.name,
    recipientEmail: opts.recipient.email,
    recipientRole: opts.recipient.role,
    confidential,
    allClear: false,
    suppressDelivery: false,
    title: `Sutram Alert · ${label}: ${opts.clientName}`,
    subtitle: opts.itemTitle,
    periodLabel: opts.dateIso,
    greeting: `Hi ${firstName},`,
    summaryText: opts.reason || `${label} recorded for ${opts.clientName}.`,
    facts: [
      { title: 'Client', value: opts.clientName },
      ...(opts.projectName ? [{ title: 'Project / Service', value: opts.projectName }] : []),
      ...(opts.dueOn ? [{ title: 'Due Date', value: opts.dueOn }] : []),
      ...(opts.extraFacts || []),
    ],
    priorities: [
      {
        title: opts.itemTitle,
        clientName: opts.clientName,
        dueOn: opts.dueOn,
        reason: opts.reason || label,
      },
    ],
    sections: [],
    actions: [
      {
        label: actMeta.label,
        url: buildRoleDeepLink({
          appBaseUrl: opts.appBaseUrl,
          agencyId: opts.agencyId,
          role: opts.recipient.role,
          clientId: opts.clientId,
          subTab: actMeta.sub,
        }),
      },
    ],
    dedupeKey: `event:${opts.eventType}:${opts.agencyId}:${opts.recipient.userId}:${opts.entityId}:${opts.dateIso}`,
  };
}

/**
 * Formats a RoleDigestPayload into a genuine Microsoft Teams Adaptive Card v1.4 payload
 * with Sutram Crimson branding (#E60000), FactSet metrics, priority list, and OpenUrl Action buttons.
 */
export function buildTeamsAdaptiveCard(payload                   )                          {
  const body                                 = [
    {
      type: 'ColumnSet',
      columns: [
        {
          type: 'Column',
          width: 'stretch',
          items: [
            { type: 'TextBlock', text: 'SUTRAM · AGENCY OS', weight: 'Bolder', size: 'Small', color: 'Attention' },
            { type: 'TextBlock', text: payload.title, weight: 'Bolder', size: 'Medium', wrap: true, spacing: 'None' },
            { type: 'TextBlock', text: payload.subtitle, isSubtle: true, size: 'Small', wrap: true, spacing: 'None' },
          ],
        },
        {
          type: 'Column',
          width: 'auto',
          items: [
            { type: 'TextBlock', text: payload.periodLabel, isSubtle: true, size: 'Small', horizontalAlignment: 'Right' },
          ],
        },
      ],
    },
    { type: 'TextBlock', text: `${payload.greeting} ${payload.summaryText}`, wrap: true, spacing: 'Medium' },
  ];

  if (payload.facts.length) {
    body.push({
      type: 'FactSet',
      facts: payload.facts.slice(0, 6).map((f) => ({ title: `${f.title}:`, value: f.value })),
      spacing: 'Medium',
    });
  }

  if (payload.priorities.length) {
    body.push({ type: 'TextBlock', text: 'Priority Actions', weight: 'Bolder', size: 'Small', spacing: 'Medium' });
    for (const p of payload.priorities.slice(0, 4)) {
      body.push({
        type: 'TextBlock',
        text: `• **${p.title}**${p.clientName ? ` (${p.clientName})` : ''}${p.dueOn ? ` — Due ${p.dueOn}` : ''}${p.reason ? ` · _${p.reason}_` : ''}`,
        wrap: true,
        size: 'Small',
        spacing: 'Small',
      });
    }
  }

  for (const sec of payload.sections.slice(0, 3)) {
    if (!sec.bullets.length) continue;
    body.push({ type: 'TextBlock', text: sec.heading, weight: 'Bolder', size: 'Small', spacing: 'Medium' });
    for (const b of sec.bullets.slice(0, 4)) {
      body.push({ type: 'TextBlock', text: `• ${b}`, wrap: true, size: 'Small', spacing: 'Small' });
    }
  }

  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        contentUrl: null,
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.4',
          body,
          actions: payload.actions.map((a) => ({
            type: 'Action.OpenUrl',
            title: a.label,
            url: a.url,
          })),
        },
      },
    ],
  };
}


//# sourceURL=src\core\teamsDigestEngine.ts