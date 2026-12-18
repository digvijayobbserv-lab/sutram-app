/**
 * src/core/askSutramPrompts.ts
 * Shared, typed, role-specific suggested prompts for Ask Sutram across all workspaces.
 * Guarantees Client Workspace only receives authorized client-scoped questions.
 */

                           
                  
                
                     
               
             
             
             

export function getAskSutramSuggestedPrompts(
  role        ,
  opts                                                  = {},
)           {
  const norm = String(role || 'agency_admin').toLowerCase();
  if (norm === 'client' || norm === 'client_admin' || norm === 'client_viewer') {
    const basePrompts = [
      'How many deliverables have been completed this month?',
      'What activities are currently in progress?',
      'Which actions are pending from my end?',
      'What is my current delivery status?',
      'Show my latest performance report.',
      'What activities are planned for next week?',
    ];
    if (opts.isCommercial !== false && norm !== 'client_viewer') {
      basePrompts.push('What are my outstanding invoices?', 'Download my agreement.');
    }
    return basePrompts;
  }

  if (norm === 'finance' || norm === 'finance_lead' || norm === 'finance_exec') {
    return [
      'What is our total active MRR, invoices raised, collections, outstanding and overdue this month?',
      'Which invoices are overdue and require follow-up?',
      'What is our 60-day cashflow forecast and unbilled revenue?',
      'Which clients have draft invoices awaiting issuance?',
    ];
  }

  if (norm === 'account_manager') {
    return [
      'Which assigned clients are at risk or need immediate attention?',
      'Which deliverables are awaiting client or AM approval?',
      'Summarize pending client dependencies and recent MOM actions.',
      'Which accounts have qualified White Space expansion opportunities?',
    ];
  }

  if (norm === 'operations' || norm === 'ops_head') {
    return [
      'Give me today’s delivery completion and overdue task breakdown.',
      'Which projects or departments have bandwidth bottlenecks?',
      'Which submitted items are blocked by dependencies?',
      'What is pending AI Quality Check or release?',
    ];
  }

  if (norm === 'content' || norm === 'content_tl' || norm === 'content_exec') {
    return [
      'Which content briefs and drafts are due this week?',
      'Show my open revision feedback items.',
      'What content submissions are awaiting execution QC?',
    ];
  }

  if (norm === 'execution' || norm === 'seo_exec' || norm === 'reddit_exec') {
    return [
      'What deliverables and URL proofs are due from me today?',
      'Which tasks returned from Quality Review for rework?',
      'Which dependencies are blocking my assigned execution tasks?',
    ];
  }

  return [
    'Give me today’s agency overview (MRR, invoices raised, collections, outstanding, overdue).',
    'Which clients need immediate attention?',
    'What approvals and deliverables are overdue across the agency?',
    'Which accounts have high-priority growth opportunities?',
  ];
}


//# sourceURL=src\core\askSutramPrompts.ts