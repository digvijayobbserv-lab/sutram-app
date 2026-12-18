                                                                 

                                       
                
                      
 

                                  
             
               
                                                                                                
                     
                     
                                                                                      
                     
                                   
                           
                          
                                 
                             
                            
                           
 

export const SUTRAM_MODULES                    = [
  {
    id: 'command-centre',
    name: 'Agency Overview & Command Centre',
    category: 'Core',
    keywords: ['overview', 'command centre', 'command center', 'executive', 'agency health', 'dashboard', 'home'],
    whatItDoes: 'Provides executive visibility into active MRR, portfolio delivery rate, AI QC throughput, overdue collections, and at-risk accounts across the agency.',
    locationByRole: {
      agency_admin: { label: 'Command Centre', routeSuffix: '/overview' },
      operations: { label: 'Operations Overview', routeSuffix: '' },
      default: { label: 'Agency Overview', routeSuffix: '/overview' },
    },
    howToUse: [
      'Open Agency Overview from the top workspace navigation.',
      'Filter by reporting month or inspect Predictive Churn Radar flags.',
      'Click any highlighted client or invoice to drill down directly into its operational queue.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager', 'finance'],
    requiredInputs: ['Active agency tenant ID', 'Reporting period month'],
    businessRules: [
      'All metrics are computed dynamically from Supabase via canonicalMetrics — zero hardcoded totals.',
      'Client Health is judged strictly against deliverables due by the reporting cutoff date rather than the full monthly scope.',
    ],
    workflowDependencies: ['Requires active records in op_clients, op_contracts, op_work, and op_invoices.'],
    availableActions: ['View Portfolio Health', 'Switch Workspace Preview', 'Open Ask Sutram', 'Download Founder Report'],
    relevantReports: ['Founder Executive Report (PDF/PPT)', 'Agency Health Matrix'],
    databaseTables: ['op_clients', 'op_contracts', 'op_projects', 'op_work', 'op_invoices', 'op_payments'],
  },
  {
    id: 'client-management',
    name: 'Client Management',
    category: 'Core',
    keywords: ['client management', 'clients', 'portfolio', 'accounts', 'client list', 'client directory'],
    whatItDoes: 'Manages active agency client accounts, primary contacts, service subscriptions (Reddit, SEO, GEO/AEO), health status, and portal access.',
    locationByRole: {
      agency_admin: { label: 'Clients Directory', routeSuffix: '/clients' },
      account_manager: { label: 'My Accounts', routeSuffix: '' },
      operations: { label: 'Client Health & Scope', routeSuffix: '/client-health' },
      default: { label: 'Clients', routeSuffix: '/clients' },
    },
    howToUse: [
      'Navigate to Clients in Agency Admin or My Accounts in Account Manager.',
      'Select any client row to view purchased services, active projects, retainers, and health breakdown.',
      'Launch the Onboarding Wizard or Preview Client Portal directly from the row.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager', 'finance'],
    requiredInputs: ['Client Name', 'Industry', 'Target Market', 'Engagement Status'],
    businessRules: [
      'Each client stays strictly isolated by client_id across portal views and AI queries.',
      'Deactivating a client requires active projects to be paused or closed first via client_capacity_guard.',
    ],
    workflowDependencies: ['Links Client Profile -> Signed Agreement -> Active Projects -> Monthly Deliverables.'],
    availableActions: ['View Client Profile', 'Onboard Client', 'Open Client Portal Preview', 'Archive Sample Client'],
    relevantReports: ['Client Health Scorecard', 'Portfolio MRR Summary'],
    databaseTables: ['op_clients', 'clients', 'op_projects', 'op_contracts'],
  },
  {
    id: 'client-onboarding',
    name: 'Client Onboarding & Zero-Touch SOW',
    category: 'Operations & Delivery',
    keywords: ['onboard', 'onboarding', 'new client', 'sow', 'zero-touch', 'website scan', 'parse sow', 'agreement upload'],
    whatItDoes: 'Automates client creation using Website + SOW extraction or guided manual onboarding to generate services, monthly deliverables, team allocations, and GST/TDS billing schedules.',
    locationByRole: {
      agency_admin: { label: 'Clients · SOW Onboarding', routeSuffix: '/clients' },
      operations: { label: 'Client Onboarding', routeSuffix: '/onboarding' },
      default: { label: 'Client Onboarding', routeSuffix: '/clients' },
    },
    howToUse: [
      'Open Agency Admin -> Clients or Operations -> Client Onboarding.',
      'Enter client website URL or paste/upload signed SOW text and click Auto-Populate from SOW with AI.',
      'Review extracted deliverables, monthly retainer, and Needs Confirmation flags before confirming activation.',
    ],
    allowedRoles: ['agency_admin', 'operations'],
    requiredInputs: ['Registered Organization Name', 'Services (Reddit/SEO/GEO)', 'Monthly Retainer', 'SOW Text / Website URL'],
    businessRules: [
      'AI generates a structured draft first; human confirmation is required before writing live contracts and schedules.',
      'Full contract/SOW text is stored cleanly in op_contracts and op_files for instant retrieval by Ask Sutram.',
    ],
    workflowDependencies: ['Creates op_clients -> op_contracts -> op_projects -> op_work -> op_schedules atomically.'],
    availableActions: ['Scan Website & Extract SOW', 'Confirm & Provision Client Workspace', 'Assign Team Members'],
    relevantReports: ['Signed Onboarding Summary', 'Initial Delivery Plan'],
    databaseTables: ['op_clients', 'op_contracts', 'op_projects', 'op_work', 'op_schedules', 'op_files'],
  },
  {
    id: 'scope-agreements',
    name: 'Scope & Agreements',
    category: 'Operations & Delivery',
    keywords: ['scope', 'agreement', 'contract', 'sow', 'change order', 'scope creep', 'retainer terms'],
    whatItDoes: 'Stores signed client retainers, contracted monthly deliverable quotas, payment terms (credit days, GST, TDS), and checks incoming asks for scope creep.',
    locationByRole: {
      agency_admin: { label: 'Scope & Contracts', routeSuffix: '/clients' },
      operations: { label: 'Scope & Delivery', routeSuffix: '/scope' },
      account_manager: { label: 'Scope & Margin Guard', routeSuffix: '/scope-guard' },
      default: { label: 'Scope & Agreements', routeSuffix: '/clients' },
    },
    howToUse: [
      'Open Scope & Delivery (Operations) or Scope-Creep Guard (Account Manager).',
      'Inspect monthly committed quantities per service or paste a new client ask to validate against the signed SOW.',
      'Retrieve full signed contract text anytime by asking Ask Sutram for a specific client contract.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager', 'finance', 'client'],
    requiredInputs: ['Client ID', 'Contract Retainer Minor', 'Credit Days', 'Service Quotas'],
    businessRules: [
      'Scope-Creep Margin Guard flags uncontracted asks against signed SOW units and drafts an add-on quote.',
      'Clients see their contracted deliverables and payment terms without internal margin telemetry.',
    ],
    workflowDependencies: ['Governs op_work deliverable ceilings and op_schedules billing installments.'],
    availableActions: ['Check Scope Creep', 'Retrieve Signed Contract', 'View Approved Deliverables'],
    relevantReports: ['Scope Utilization Report', 'Add-on Change Order Draft'],
    databaseTables: ['op_contracts', 'op_schedules', 'op_files', 'op_work'],
  },
  {
    id: 'projects-services',
    name: 'Projects & Services',
    category: 'Operations & Delivery',
    keywords: ['project', 'projects', 'service', 'services', 'reddit', 'seo', 'geo', 'aeo'],
    whatItDoes: 'Organizes client delivery into service-line projects (Reddit Marketing, Search Engine Optimization, GEO/AEO) with independent owners and monthly targets.',
    locationByRole: {
      agency_admin: { label: 'Workflows & Projects', routeSuffix: '/workflows' },
      operations: { label: 'Scope & Delivery', routeSuffix: '/scope' },
      default: { label: 'Projects', routeSuffix: '/workflows' },
    },
    howToUse: [
      'Select a client workspace or Operations -> Scope & Delivery.',
      'Inspect active projects per service track and track completion percentages against expected dates.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager', 'execution', 'content', 'client'],
    requiredInputs: ['Agency ID', 'Client ID', 'Service Line'],
    businessRules: [
      'A multi-service client (such as Vardaan FinTech with Reddit + SEO/GEO) links deliverables across independent service pipelines.',
    ],
    workflowDependencies: ['Projects connect Agreements (op_contracts) to individual Deliverables & Tasks (op_work).'],
    availableActions: ['Inspect Service Track', 'Filter by Service Line', 'View Progress'],
    relevantReports: ['Service-Line Delivery Breakdown'],
    databaseTables: ['op_projects', 'op_work', 'op_contracts'],
  },
  {
    id: 'deliverables',
    name: 'Deliverables',
    category: 'Operations & Delivery',
    keywords: ['deliverable', 'deliverables', 'thread', 'comment', 'article', 'audit', 'report unit', 'pending deliverables'],
    whatItDoes: 'Tracks every contractual monthly unit (Reddit threads/comments, SEO articles/audits, GEO answer assets, monthly reports) from brief to verified completion.',
    locationByRole: {
      operations: { label: 'Delivery Tracker', routeSuffix: '/delivery' },
      execution: { label: 'My Deliverables', routeSuffix: '' },
      content: { label: 'Content Queue', routeSuffix: '' },
      account_manager: { label: 'Deliverables & Approvals', routeSuffix: '/deliverables' },
      client: { label: 'My Deliverables', routeSuffix: '/deliverables' },
      default: { label: 'Deliverables', routeSuffix: '/workflows' },
    },
    howToUse: [
      'Open Delivery Tracker (Operations) or Deliverables inside your role workspace.',
      'Filter by status (e.g., Strategy Pending, Content in Progress, AI Quality Check, Awaiting Client Approval, Verified Completion).',
      'Click an item to submit work, view proof links, inspect AI Quality Scores, or trigger transitions.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager', 'execution', 'content', 'client'],
    requiredInputs: ['Project ID', 'Deliverable Title', 'Service Line', 'Due Date'],
    businessRules: [
      'Workflow transitions run through controlled state rules and persist full audit history.',
      'Submitting a strategy or content brief activates downstream work without falsely marking the final deliverable complete.',
    ],
    workflowDependencies: ['Brief -> Content Draft -> AI Quality Gate -> Human/AM Review -> Client Approval -> Live Execution Proof -> Verified.'],
    availableActions: ['Submit Draft/Evidence', 'Run AI QC', 'Send to AM/Client', 'Approve or Request Revision'],
    relevantReports: ['Monthly Deliverable Ledger', 'Client Completion Summary'],
    databaseTables: ['op_work', 'op_audit', 'op_files', 'approval_tokens'],
  },
  {
    id: 'task-management',
    name: 'Task Management',
    category: 'Operations & Delivery',
    keywords: ['task', 'tasks', 'dependency', 'dependencies', 'overdue task', 'blocked', 'to-do'],
    whatItDoes: 'Breaks deliverables into actionable departmental tasks with owners, due dates, priority tags, and upstream/downstream dependency links.',
    locationByRole: {
      agency_admin: { label: 'Workflows Board', routeSuffix: '/workflows' },
      operations: { label: 'Dependencies & Tasks', routeSuffix: '/dependencies' },
      execution: { label: 'Task Queue', routeSuffix: '' },
      content: { label: 'Content Tasks', routeSuffix: '' },
      default: { label: 'Tasks', routeSuffix: '/workflows' },
    },
    howToUse: [
      'Open your workspace task queue or Operations -> Dependencies.',
      'Identify blocked items waiting on content briefs, strategy sign-off, or client inputs.',
      'Complete or update assigned tasks to automatically unblock dependent downstream work.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager', 'execution', 'content'],
    requiredInputs: ['Assigned User/Role', 'Due Date', 'Linked Deliverable'],
    businessRules: [
      'Tasks marked Blocked by Dependency cannot advance to final publication until upstream dependency clears.',
    ],
    workflowDependencies: ['Maintains synchronized blocker visibility across Workflow Board, Operations, Execution, and Content.'],
    availableActions: ['Allocate Task', 'Resolve Blocker', 'Update Status', 'Escalate Overdue Task'],
    relevantReports: ['Team Workload & Bottleneck Report'],
    databaseTables: ['op_work', 'op_audit'],
  },
  {
    id: 'calendar',
    name: 'Calendar & Monthly Delivery Schedule',
    category: 'Operations & Delivery',
    keywords: ['calendar', 'schedule', 'due date', 'deadline', 'upcoming', 'timeline'],
    whatItDoes: 'Displays scheduled deliverables, client approval deadlines, monthly reporting dates, and recurring billing installments along a chronological timeline.',
    locationByRole: {
      operations: { label: 'Delivery Calendar', routeSuffix: '/delivery' },
      account_manager: { label: 'Meetings & Deadlines', routeSuffix: '/meetings' },
      finance: { label: 'Billing Schedule', routeSuffix: '/billing' },
      default: { label: 'Delivery Schedule', routeSuffix: '/workflows' },
    },
    howToUse: [
      'View upcoming due dates inside Delivery Tracker or AM Meetings.',
      'Monitor items due within the next 48 hours to prevent client SLAs from slipping.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager', 'execution', 'content', 'finance', 'client'],
    requiredInputs: ['Due dates on op_work and bill_on dates on op_schedules'],
    businessRules: [
      'Expectations by as-of date derive directly from task due dates and monthly delivery pacing.',
    ],
    workflowDependencies: ['Drives overdue reminders, billing schedule triggers, and 48-hour client approval nudges.'],
    availableActions: ['Inspect Upcoming Deadlines', 'Reschedule Deliverable Due Date'],
    relevantReports: ['Monthly Pacing & SLA Timeline'],
    databaseTables: ['op_work', 'op_schedules', 'op_invoices'],
  },
  {
    id: 'operations',
    name: 'Operations Workspace',
    category: 'Operations & Delivery',
    keywords: ['operations', 'ops', 'allocation', 'monthly closure', 'capacity', 'work allocation', 'dependency'],
    whatItDoes: 'Central hub for scope alignment, team allocation, cross-department bottlenecks, QC governance, billing readiness validation, and monthly closure.',
    locationByRole: {
      operations: { label: 'Operations Workspace', routeSuffix: '' },
      agency_admin: { label: 'Switch to Operations', routeSuffix: '/operations' },
      default: { label: 'Operations', routeSuffix: '/operations' },
    },
    howToUse: [
      'Use Work Allocation to assign unassigned deliverables directly to Execution or Content owners without duplicating records.',
      'Review Dependencies, QC & Approvals, and Billing Validation before running Monthly Closure.',
    ],
    allowedRoles: ['agency_admin', 'operations'],
    requiredInputs: ['Client ID', 'Target Assignee', 'Monthly Period'],
    businessRules: [
      'Allocating a task immediately updates the assigned department workspace on the same op_work record.',
    ],
    workflowDependencies: ['Links Client Onboarding -> Execution/Content Assignment -> Finance Billing Validation.'],
    availableActions: ['Allocate Work', 'Clear Dependencies', 'Validate Billing Readiness', 'Close Month'],
    relevantReports: ['Department Performance Report', 'Monthly Closure Checklist'],
    databaseTables: ['op_work', 'op_projects', 'op_schedules', 'op_audit'],
  },
  {
    id: 'execution',
    name: 'Execution Workspace',
    category: 'Operations & Delivery',
    keywords: ['execution', 'live url', 'proof of work', 'verify url', 'reddit strategy', 'audit evidence'],
    whatItDoes: 'Enables Reddit, SEO, and GEO specialists to submit channel strategies, create content briefs, upload audit evidence, and run live Proof-of-Work URL verification.',
    locationByRole: {
      execution: { label: 'Execution Workspace', routeSuffix: '' },
      agency_admin: { label: 'Switch to Execution', routeSuffix: '/my-tasks' },
      default: { label: 'Execution Workspace', routeSuffix: '/my-tasks' },
    },
    howToUse: [
      'Open assigned strategy, brief creation, or evidence upload tasks.',
      'Paste publication URLs and click Verify Live URL to run server-side HTTP status and brand-mention checks.',
      'Submit completed audit or execution packs for AI QC review.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'execution'],
    requiredInputs: ['Strategy/Brief fields or Live Publication URLs'],
    businessRules: [
      'Server-side URL verification checks HTTP status, SSRF safety, Reddit deletion markers, and brand keyword presence.',
      'Submitting a Content Brief automatically activates the downstream Content task.',
    ],
    workflowDependencies: ['Receives allocations from Operations; hands content briefs to Content and evidence to AI QC.'],
    availableActions: ['Submit Reddit Strategy', 'Create Content Brief', 'Upload Audit Evidence', 'Verify Live URL'],
    relevantReports: ['Live Proof-of-Work Verification Log'],
    databaseTables: ['op_work', 'op_files', 'op_audit'],
  },
  {
    id: 'content-management',
    name: 'Content Management & 3-Panel Content Studio',
    category: 'Operations & Delivery',
    keywords: ['content', 'content studio', 'draft', 'first draft', 'revision', 'brief', 'writer', 'seo article', 'reddit thread'],
    whatItDoes: 'Houses the 3-Panel Content Studio with linked brief context, AI Brief-to-First-Draft generation, One-Click Revision Resolver, and submission to AI QC.',
    locationByRole: {
      content: { label: 'Content Studio', routeSuffix: '' },
      agency_admin: { label: 'Switch to Content', routeSuffix: '/content' },
      default: { label: 'Content Studio', routeSuffix: '/content' },
    },
    howToUse: [
      'Open Content Studio and select an assigned content brief on the left panel.',
      'Click Generate AI First Draft in the center editor to draft directly from the approved brief and brand rules.',
      'If revisions are requested, click Resolve with AI (1-Click) in the right panel to review diff fixes before submitting for QC.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'content'],
    requiredInputs: ['Brief ID', 'Target Keyword/Channel', 'Draft Content Body'],
    businessRules: [
      'Auto-saves drafts continuously across page reloads.',
      'Enforces client brand voice and prohibited-phrase checks before allowing QC promotion.',
    ],
    workflowDependencies: ['Triggered by Execution Content Briefs; submits finished drafts to AI Quality Centre.'],
    availableActions: ['Generate First Draft with AI', 'Resolve Revisions with AI', 'Submit to Quality Check'],
    relevantReports: ['Content Turnaround & Revision Metrics'],
    databaseTables: ['op_work', 'op_audit', 'ai_usage_logs'],
  },
  {
    id: 'quality-assurance',
    name: 'Quality Assurance & Rule-Based Auto-Advance QC',
    category: 'Operations & Delivery',
    keywords: ['qc', 'quality', 'quality check', 'auto-advance', 'ai approved', 'rule check', 'score', 'remediation'],
    whatItDoes: 'Evaluates content and execution evidence using deterministic hard rules plus weighted 4-dimension AI scoring, auto-advancing high-confidence work with full rule rationale.',
    locationByRole: {
      agency_admin: { label: 'Quality Centre', routeSuffix: '/qa-centre' },
      operations: { label: 'QC & Approvals', routeSuffix: '/qc' },
      account_manager: { label: 'QC Review Queue', routeSuffix: '/approvals' },
      default: { label: 'Quality Centre', routeSuffix: '/qa-centre' },
    },
    howToUse: [
      'Submissions automatically trigger Stage A deterministic gates (non-empty length, no spam phrases, format alignment, brief link) and Stage B 4-dimension AI scoring.',
      'Items scoring >= threshold (default 85–90%) advance to Awaiting Client Approval with badge "AI Approved · XX/100" and persisted rule_checks.',
      'Low-scoring or failed items show exact remediation_steps and route cleanly to Revision Required.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager', 'execution', 'content'],
    requiredInputs: ['Deliverable Content/Evidence', 'Client Brand Rules', 'Agency QC Threshold'],
    businessRules: [
      'Every AI approval stores pass/fail rule checks, dimension scores, and decision rationale — never a silent black-box pass.',
      'Final client sign-off always remains explicitly with the Client.',
    ],
    workflowDependencies: ['Sits between Content/Execution submissions and Account Manager / Client Approval.'],
    availableActions: ['Run Explainable AI QC', 'Inspect Rule Rationale', 'Override or Request Revision'],
    relevantReports: ['AI QC Pass Rate & Rejection Diagnostics'],
    databaseTables: ['op_work', 'op_audit', 'ai_usage_logs'],
  },
  {
    id: 'account-management',
    name: 'Account Management Workspace',
    category: 'Operations & Delivery',
    keywords: ['account manager', 'am', 'am approval', 'client queue', 'am workspace', 'escalation'],
    whatItDoes: 'Equips Account Managers with portfolio health tracking, AM release approval queues, Scope-Creep Guard, Meeting Intelligence, and client-ready release controls.',
    locationByRole: {
      account_manager: { label: 'Account Manager Workspace', routeSuffix: '' },
      agency_admin: { label: 'Switch to AM Workspace', routeSuffix: '/client-management' },
      default: { label: 'Account Manager', routeSuffix: '/client-management' },
    },
    howToUse: [
      'Inspect pending approvals queued after AI/human QC.',
      'Release verified work to the Client Workspace or generate a 1-Click Tokenized Client Approval Link.',
      'Monitor Predictive Churn Radar and white-space expansion pitches.',
    ],
    allowedRoles: ['agency_admin', 'account_manager'],
    requiredInputs: ['Assigned Clients', 'QC-Cleared Deliverables'],
    businessRules: [
      'Account Managers only see clients assigned to their portfolio (unless previewed by Agency Admin).',
    ],
    workflowDependencies: ['Validates internal QC output and sends approved deliverables to Client Workspace & 1-Click Approval Links.'],
    availableActions: ['Approve & Release to Client', 'Send 1-Click Approval Link', 'Flag Scope Creep', 'Review Meeting Actions'],
    relevantReports: ['Account Retention & Expansion Brief'],
    databaseTables: ['op_clients', 'op_work', 'approval_tokens', 'op_audit'],
  },
  {
    id: 'client-approvals',
    name: 'Client Approvals & 1-Click Tokenized Links',
    category: 'Operations & Delivery',
    keywords: ['client approval', 'approval link', '1-click', 'approve', 'nudge', 'awaiting client', 'token'],
    whatItDoes: 'Lets clients review delivered work with live AI Quality Scores inside the Client Portal or via passwordless 1-Click Tokenized Approval Links with 48-hour auto-nudges.',
    locationByRole: {
      client: { label: 'Pending Approvals', routeSuffix: '/approvals' },
      account_manager: { label: 'Client Approval Links', routeSuffix: '/approvals' },
      agency_admin: { label: 'Client Approvals', routeSuffix: '/workflows' },
      default: { label: 'Approvals', routeSuffix: '/approvals' },
    },
    howToUse: [
      'Clients inspect deliverable preview + AI Quality Summary and click Approve or Request Revision.',
      'Account Managers can generate expiring tokenized URLs (/approve/:token) for frictionless sign-off.',
    ],
    allowedRoles: ['agency_admin', 'account_manager', 'client'],
    requiredInputs: ['Deliverable in Awaiting Client Approval status', 'Optional tokenized approval_tokens record'],
    businessRules: [
      'Tokens are scoped strictly to a single deliverable/client and expire after use or expiry timestamp.',
      'Pending approvals older than 48 hours qualify for automated email/Teams nudges.',
    ],
    workflowDependencies: ['Completes the final client gate, updating deliverable status to Approved/Verified Completion.'],
    availableActions: ['Approve Deliverable', 'Request Revision', 'Generate 1-Click Link', 'Trigger 48h Auto-Nudge'],
    relevantReports: ['Approval Turnaround Time Report'],
    databaseTables: ['approval_tokens', 'op_work', 'op_audit'],
  },
  {
    id: 'finance-billing',
    name: 'Finance, Billing, Collections & 60-Day Forecast',
    category: 'Finance & Governance',
    keywords: ['finance', 'invoice', 'invoices', 'billing', 'payment', 'mrr', 'overdue', 'tds', 'gst', 'collections', 'cashflow', 'forecast'],
    whatItDoes: 'Manages monthly retainer billing schedules, GST (18%) & TDS (10%) invoice issuance, payment reconciliation, overdue collection nudges, and 60-day cashflow forecasting.',
    locationByRole: {
      finance: { label: 'Finance & Billing', routeSuffix: '' },
      agency_admin: { label: 'Agency Finance', routeSuffix: '/finance' },
      client: { label: 'Invoices & Payments', routeSuffix: '/invoices' },
      default: { label: 'Finance', routeSuffix: '/finance' },
    },
    howToUse: [
      'Open Finance -> Invoices & Billing to generate monthly draft/issued invoices from op_schedules.',
      'Open Collections tab to draft AI payment reminders for overdue accounts.',
      'Run 60-Day Cashflow & TDS Check under Revenue Forecasts to spot unbilled retainers or tax mismatches.',
    ],
    allowedRoles: ['agency_admin', 'finance', 'client'],
    requiredInputs: ['Schedule ID', 'Invoice Date', 'Due Date', 'Base Minor + GST/TDS bps'],
    businessRules: [
      'All monetary amounts store in minor units (paise) and format cleanly in INR (₹) excluding tax unless total invoice is requested.',
      'Content, Execution, and non-commercial Client roles are strictly blocked from internal agency finance numbers.',
    ],
    workflowDependencies: ['op_contracts -> op_schedules -> op_invoices -> op_payments -> 60-Day Cashflow Forecast.'],
    availableActions: ['Issue Invoice', 'Record Payment', 'Draft Collection Reminder', 'Download Invoice PDF', 'Run 60-Day Forecast'],
    relevantReports: ['Client-Wise Pending Invoices PDF', 'Tax & TDS Reconciliation', '60-Day Cashflow Forecast'],
    databaseTables: ['op_schedules', 'op_invoices', 'op_payments', 'op_contracts'],
  },
  {
    id: 'founder-reports',
    name: 'Founder & Executive Reports',
    category: 'Intelligence & Growth',
    keywords: ['founder report', 'executive report', 'monthly report', 'pdf report', 'ppt', 'deck', 'download pdf'],
    whatItDoes: 'Compiles database-verified agency MRR, department output, risk matrix, collections ageing, and 16:9 board/expansion decks into downloadable PDF/PPT/CSV artifacts.',
    locationByRole: {
      agency_admin: { label: 'Founder Reports', routeSuffix: '/reports' },
      finance: { label: 'Reports & Forecasts', routeSuffix: '/reports' },
      default: { label: 'Reports', routeSuffix: '/reports' },
    },
    howToUse: [
      'Open Reports in Agency Admin or Ask Sutram and request a Founder Report or Client Invoice PDF.',
      'Click Download PDF or Export 16:9 Deck directly from the report panel or chat response.',
    ],
    allowedRoles: ['agency_admin', 'finance', 'account_manager', 'operations', 'client'],
    requiredInputs: ['Reporting Period', 'Target Client or Full Agency Scope'],
    businessRules: [
      'Generated PDFs and PPTs use zero-dependency in-process engines backed by live canonicalMetrics totals.',
    ],
    workflowDependencies: ['Aggregates data across op_work, op_clients, op_invoices, and ai_usage_logs.'],
    availableActions: ['Download Executive PDF', 'Export 16:9 Expansion PPT', 'Ask Sutram for Custom PDF'],
    relevantReports: ['Executive Agency Monthly PDF', '16:9 Growth & Upsell Deck', 'Client Monthly Report PDF'],
    databaseTables: ['op_clients', 'op_work', 'op_invoices', 'op_payments'],
  },
  {
    id: 'department-reports',
    name: 'Department Performance Reports',
    category: 'Intelligence & Growth',
    keywords: ['department', 'department report', 'reddit team', 'seo team', 'geo team', 'throughput', 'workload'],
    whatItDoes: 'Breaks down task completion rates, overdue counts, average turnaround, and QC pass rates across Reddit, SEO, GEO/AEO, Content, and Execution teams.',
    locationByRole: {
      operations: { label: 'Department Performance', routeSuffix: '/departments' },
      agency_admin: { label: 'Operations · Departments', routeSuffix: '/reports' },
      default: { label: 'Department Reports', routeSuffix: '/reports' },
    },
    howToUse: [
      'Navigate to Operations -> Department Performance or ask Ask Sutram which department has the highest backlog.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager'],
    requiredInputs: ['Active op_work records grouped by service/assignee'],
    businessRules: [
      'Highlights team overload when active open tasks exceed capacity threshold.',
    ],
    workflowDependencies: ['Reads live op_work assignment and state-transition timestamps.'],
    availableActions: ['Compare Service Output', 'Reallocate Overloaded Tasks'],
    relevantReports: ['Department Throughput & Capacity Report'],
    databaseTables: ['op_work', 'employees', 'op_audit'],
  },
  {
    id: 'client-health',
    name: 'Predictive Churn & Client Health Radar',
    category: 'Intelligence & Growth',
    keywords: ['client health', 'churn', 'risk', 'at risk', 'needs attention', 'on track', 'health score', 'radar'],
    whatItDoes: 'Combines expected-to-date delivery pacing, open blockers, revision rates, and overdue invoice signals into On Track / Needs Attention / At Risk classifications.',
    locationByRole: {
      agency_admin: { label: 'Command Centre Health', routeSuffix: '/overview' },
      operations: { label: 'Client Health', routeSuffix: '/client-health' },
      account_manager: { label: 'Portfolio Health Radar', routeSuffix: '' },
      default: { label: 'Client Health', routeSuffix: '/overview' },
    },
    howToUse: [
      'Review red/amber/green health pills across Command Centre, Operations, and Account Manager.',
      'Ask Sutram "Which clients require attention and why?" to inspect the exact contributing risk drivers.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager', 'finance'],
    requiredInputs: ['Expected vs Verified deliverables as-of date', 'Overdue invoice ageing'],
    businessRules: [
      'Computed uniformly through canonicalMetrics so Command Centre, Operations, and AM never show conflicting client health.',
    ],
    workflowDependencies: ['Synthesizes op_work pacing + blocker count + op_invoices ageing.'],
    availableActions: ['Inspect Risk Drivers', 'Trigger AM Recovery Plan', 'Notify Teams Channel'],
    relevantReports: ['Predictive Churn & Account Risk Summary'],
    databaseTables: ['op_clients', 'op_work', 'op_invoices', 'op_audit'],
  },
  {
    id: 'meeting-intelligence',
    name: 'AM Meeting Intelligence & Auto-Action Creator',
    category: 'Intelligence & Growth',
    keywords: ['meeting', 'meetings', 'mom', 'transcript', 'recap', 'action items', 'sutrameet'],
    whatItDoes: 'Transforms meeting transcripts and notes into structured `op_work` action tasks, client dependencies, scope-creep checks, and ready-to-send client recap drafts.',
    locationByRole: {
      account_manager: { label: 'Meetings · Meeting Intelligence', routeSuffix: '/meetings' },
      agency_admin: { label: 'Meetings', routeSuffix: '/meetings' },
      default: { label: 'Meeting Intelligence', routeSuffix: '/meetings' },
    },
    howToUse: [
      'Open Account Manager -> Meetings -> Meeting Intelligence.',
      'Select client, paste call notes or transcript, and click Extract Action Items & Recap.',
      'Review extracted items and click Create Selected Tasks in Workspace to persist them live.',
    ],
    allowedRoles: ['agency_admin', 'account_manager', 'operations'],
    requiredInputs: ['Client ID', 'Meeting Notes or Transcript'],
    businessRules: [
      'Also invokes Scope-Creep Guard automatically if meeting action items ask for out-of-contract work.',
    ],
    workflowDependencies: ['Persists confirmed action tasks directly into op_work and triggers Slack/Teams notification if configured.'],
    availableActions: ['Extract Action Items', 'Create Workspace Tasks', 'Copy Client Recap Email'],
    relevantReports: ['Post-Call MOM & Action Log'],
    databaseTables: ['op_work', 'op_audit', 'ai_usage_logs'],
  },
  {
    id: 'growth-intelligence',
    name: 'Growth Intelligence & White-Space Upsell Engine',
    category: 'Intelligence & Growth',
    keywords: ['growth', 'upsell', 'cross-sell', 'white space', 'expansion', 'pitch', 'opportunity'],
    whatItDoes: 'Identifies service gaps across healthy retainers (e.g., Reddit-only clients missing SEO/GEO or high AI visibility gaps) and builds a 1-Click 16:9 Expansion PPT Deck.',
    locationByRole: {
      agency_admin: { label: 'Growth Intelligence', routeSuffix: '/growth' },
      account_manager: { label: 'Growth & Upsell', routeSuffix: '/growth' },
      default: { label: 'Growth Intelligence', routeSuffix: '/growth' },
    },
    howToUse: [
      'Open Growth Intelligence and inspect AI-ranked white-space opportunities backed by client performance signals.',
      'Click Generate 16:9 Expansion Deck to export a tailored executive proposal presentation.',
    ],
    allowedRoles: ['agency_admin', 'account_manager'],
    requiredInputs: ['Active services per client', 'Monthly delivery health & engagement metrics'],
    businessRules: [
      'Only pitches expansion to accounts with transparent rule-backed rationale (service gap + healthy delivery/opportunity signal).',
    ],
    workflowDependencies: ['Reads active op_projects + canonicalMetrics health -> exports via 16:9 PPT reporting engine.'],
    availableActions: ['Inspect Cross-Sell Rationale', 'Export 16:9 Expansion PPT Deck'],
    relevantReports: ['Account Expansion Opportunity Matrix', '16:9 Pitch Deck'],
    databaseTables: ['op_clients', 'op_projects', 'op_contracts', 'op_work'],
  },
  {
    id: 'document-management',
    name: 'Document & Contract Management',
    category: 'Intelligence & Growth',
    keywords: ['document', 'documents', 'file', 'files', 'sow document', 'contract text', 'evidence file', 'pdf'],
    whatItDoes: 'Centralizes signed client agreements, SOW documents, audit spreadsheets, monthly reports, and invoice PDFs with instant retrieval inside workspaces and Ask Sutram.',
    locationByRole: {
      agency_admin: { label: 'Clients & Contracts', routeSuffix: '/clients' },
      client: { label: 'Reports & Documents', routeSuffix: '/reports' },
      default: { label: 'Documents', routeSuffix: '/reports' },
    },
    howToUse: [
      'Upload agreements during Client Onboarding or audit attachments inside Execution tasks.',
      'Ask Ask Sutram for any client contract, onboarding doc, or pending invoice PDF to view and download it immediately.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager', 'execution', 'finance', 'client'],
    requiredInputs: ['File/Text reference scoped by agency_id and client_id'],
    businessRules: [
      'Documents inherit client-level and finance-level access permissions automatically.',
    ],
    workflowDependencies: ['Supports SOW onboarding parsing, Execution evidence, and Ask Sutram document retrieval.'],
    availableActions: ['Retrieve Contract Summary', 'Download PDF Report', 'Inspect Audit Attachment'],
    relevantReports: ['Stored Agreement Repository Index'],
    databaseTables: ['op_files', 'op_contracts', 'op_invoices'],
  },
  {
    id: 'integrations',
    name: 'Integrations (Teams, Resend Email, GA4 & GSC, MCP)',
    category: 'Finance & Governance',
    keywords: ['integration', 'integrations', 'teams', 'microsoft teams', 'resend', 'email', 'ga4', 'gsc', 'google analytics', 'search console', 'mcp'],
    whatItDoes: 'Connects external webhooks and data feeds: Microsoft Teams alerts/daily digests, Resend client nudges, Google Analytics 4 / Search Console OAuth metrics, and MCP tools.',
    locationByRole: {
      agency_admin: { label: 'Integrations', routeSuffix: '/integrations' },
      default: { label: 'Integrations', routeSuffix: '/integrations' },
    },
    howToUse: [
      'Open Agency Admin -> Integrations.',
      'Test Microsoft Teams webhook pings, push live operational digests, or connect Google Analytics/Search Console properties per client.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager'],
    requiredInputs: ['Environment keys (TEAMS_WEBHOOK_URL, RESEND_API_KEY, GOOGLE_CLIENT_ID/SECRET)'],
    businessRules: [
      'Gracefully reports Connected vs Configuration Required without crashing if optional keys are unset.',
    ],
    workflowDependencies: ['Feeds real GSC/GA4 insights into Client Reporting and sends real-time approval/overdue alerts to Teams & Email.'],
    availableActions: ['Send Teams Test Alert', 'Push Daily Ops Digest', 'Connect Google GA4/GSC'],
    relevantReports: ['Integration Connection Status Log'],
    databaseTables: ['integration_connections', 'op_audit'],
  },
  {
    id: 'team-management',
    name: 'Team & Employee Management',
    category: 'Finance & Governance',
    keywords: ['team', 'employee', 'employees', 'members', 'staff', 'invite', 'workload', 'manager'],
    whatItDoes: 'Manages agency staff profiles, department roles (Operations, Account Manager, Execution, Content, Finance), active status, and task assignments.',
    locationByRole: {
      agency_admin: { label: 'Team Management', routeSuffix: '/team' },
      operations: { label: 'Work Allocation', routeSuffix: '/allocation' },
      default: { label: 'Team Management', routeSuffix: '/team' },
    },
    howToUse: [
      'Open Agency Admin -> Team to inspect active specialists, managers, and invitations.',
      'Check workload balances before assigning new monthly deliverables.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager'],
    requiredInputs: ['Email', 'Full Name', 'Department Role'],
    businessRules: [
      'Clients never have access to internal employee lists, workloads, or compensation records.',
    ],
    workflowDependencies: ['Supplies valid assignee IDs for Operations Work Allocation and Client Team Mapping.'],
    availableActions: ['Invite Team Member', 'Inspect Active Workload', 'Update Role'],
    relevantReports: ['Employee Capacity & Task Allocation Matrix'],
    databaseTables: ['agency_members', 'profiles', 'op_work'],
  },
  {
    id: 'settings-permissions',
    name: 'Settings, AI Governance & User Permissions',
    category: 'Finance & Governance',
    keywords: ['settings', 'permission', 'permissions', 'role', 'rbac', 'ai preferences', 'threshold', 'model routing', 'usage'],
    whatItDoes: 'Controls role-based workspace access controls, AI Router usage telemetry, Confidence-Based Auto-Advance QC thresholds, and agency preferences.',
    locationByRole: {
      agency_admin: { label: 'Settings & AI Preferences', routeSuffix: '/settings' },
      default: { label: 'Settings', routeSuffix: '/settings' },
    },
    howToUse: [
      'Open Agency Admin -> Settings -> AI Preferences.',
      'Toggle Confidence-Based Auto-Advance QC, tune the minimum threshold (85–98%), and inspect Tier 1 vs Tier 2 AI run telemetry.',
    ],
    allowedRoles: ['agency_admin'],
    requiredInputs: ['Agency Admin privilege'],
    businessRules: [
      'Strict tenant isolation (agency_id + client_id) and RBAC checks execute server-side on every request.',
    ],
    workflowDependencies: ['Governs auto-advance QC thresholds and smart model routing across the entire agency.'],
    availableActions: ['Configure Auto-Advance QC', 'Monitor AI Token Usage', 'Manage Role Access'],
    relevantReports: ['AI Model Routing & Usage Summary'],
    databaseTables: ['agencies', 'agency_members', 'ai_usage_logs', 'op_audit'],
  },
  {
    id: 'ask-sutram',
    name: 'Ask Sutram — Intelligent Voice & Workspace Assistant',
    category: 'Core',
    keywords: ['ask sutram', 'voice assistant', 'ai assistant', 'copilot', 'avatar', 'voice mode', 'hindi', 'hinglish'],
    whatItDoes: 'Voice- and text-enabled hybrid AI assistant combining Sutram feature knowledge, live database queries, document retrieval, PDF generation, and role-safe analytics.',
    locationByRole: {
      agency_admin: { label: 'Ask Sutram', routeSuffix: '/ask' },
      operations: { label: 'Ask Sutram', routeSuffix: '/ask' },
      account_manager: { label: 'Ask Sutram', routeSuffix: '/ask' },
      execution: { label: 'Ask Sutram', routeSuffix: '/ask' },
      content: { label: 'Ask Sutram', routeSuffix: '/ask' },
      finance: { label: 'Ask Sutram', routeSuffix: '/ask' },
      client: { label: 'Ask Sutram Copilot', routeSuffix: '/ask' },
      default: { label: 'Ask Sutram', routeSuffix: '/ask' },
    },
    howToUse: [
      'Type any operational, financial, document, or platform how-to question, or click the Microphone to speak in English, Hindi, or Hinglish.',
      'Ask follow-up questions naturally in the same thread — Ask Sutram remembers client/entity context until you click New Conversation.',
      'Request downloadable PDFs (e.g., Pending Invoices PDF or Founder Report PDF) directly inside the conversation.',
    ],
    allowedRoles: ['agency_admin', 'operations', 'account_manager', 'execution', 'content', 'finance', 'client'],
    requiredInputs: ['Authenticated session context (agencyId, role, optional clientId)'],
    businessRules: [
      'Deterministic fast path answers platform & live DB questions cleanly without slow LLM overhead; complex synthesis uses aiRouter.',
      'Strictly enforces role & client isolation; clears active conversation memory cleanly on workspace switches.',
    ],
    workflowDependencies: ['Integrates sutramKnowledgeBase, canonicalMetrics, op_contracts/op_invoices/op_work, and PDF engine.'],
    availableActions: ['Voice Input / Playback', 'Switch EN/HI Language', 'Download PDF Report', 'Navigate to Module'],
    relevantReports: ['On-Demand Ask Sutram PDF Exports'],
    databaseTables: ['op_clients', 'op_contracts', 'op_work', 'op_invoices', 'op_payments', 'ai_usage_logs'],
  },
];

export function resolveRoleBasePath(role        , agencyId        , clientId         )         {
  const safeAgency = agencyId || '7313a46a-8a1c-424f-ab68-af4d18f0d05f';
  switch (role) {
    case 'operations':
      return `#/agency/${safeAgency}/operations`;
    case 'account_manager':
      return `#/agency/${safeAgency}/client-management`;
    case 'execution':
      return `#/agency/${safeAgency}/my-tasks`;
    case 'content':
      return `#/agency/${safeAgency}/content`;
    case 'finance':
      return `#/agency/${safeAgency}/finance`;
    case 'client':
      return `#/portal/${safeAgency}/${clientId || ''}`;
    case 'agency_admin':
    default:
      return `#/agency/${safeAgency}`;
  }
}

export function resolveModuleLocation(mod                 , role        )                       {
  const r = role                    ;
  return mod.locationByRole[r] || mod.locationByRole.default || { label: mod.name, routeSuffix: '' };
}

export function isProductHelpQuery(question        )          {
  const q = String(question || '').toLowerCase().trim();
  if (!q) return false;
  return /\b(where\s+(?:is|are|can\s+i|do\s+i)|how\s+(?:do\s+i|to|can\s+i|does\s+|do\s+.+\s+work)|what\s+(?:is\s+|are\s+)?(?:the\s+)?(?:purpose|database\s+tables|sutram|qc|sow|margin\s+guard|churn|ask\s+sutram|meeting\s+intelligence|content\s+studio|growth\s+intelligence|integration)|explain\s+(?:how|the\s+workflow|what\s+each|sutram)|who\s+(?:can|has)\s+access|which\s+module|which\s+workspace|does\s+ai\s+auto[-\s]?advance\s+bypass|kahan\s+hai|kaise\s+(?:use|kare|karen|kaam|chalta)|kya\s+karta\s+hai|guide\s+me)\b/i.test(
    q,
  );
}

export function matchSutramModules(query        , limit = 3)                    {
  const q = String(query || '').toLowerCase().trim();
  if (!q) return [];
  const scored                                                 = [];
  for (const mod of SUTRAM_MODULES) {
    let score = 0;
    const nameLower = mod.name.toLowerCase();
    if (q.includes(nameLower)) score += 12;
    for (const kw of mod.keywords) {
      if (q.includes(kw.toLowerCase())) {
        score += kw.includes(' ') ? 7 : 4;
      }
    }
    const words = q.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    for (const w of words) {
      if (nameLower.includes(w)) score += 2;
      if (mod.whatItDoes.toLowerCase().includes(w)) score += 1;
    }
    if (score > 0) scored.push({ mod, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.mod);
}

export function buildModuleExplanationAnswer(
  query        ,
  role        ,
  agencyId         ,
  clientId         ,
)   
                 
                       
                                                
                      
         {
  const matches = matchSutramModules(query, 2);
  if (!matches.length) return null;
  const primary = matches[0];
  const safeRole = (role || 'agency_admin')                    ;
  const hasAccess = primary.allowedRoles.includes(safeRole);
  const loc = resolveModuleLocation(primary, safeRole);
  const base = agencyId ? resolveRoleBasePath(safeRole, agencyId, clientId) : '';
  const href = base ? `${base}${loc.routeSuffix}` : '';

  const accessText = hasAccess
    ? `Your current role (${safeRole.replace('_', ' ')}) has authorized access at ${loc.label}.`
    : `Access note: this capability is restricted to ${primary.allowedRoles.map((r) => r.replace('_', ' ')).join(', ')}.`;

  const lines = [
    `**${primary.name}** — ${primary.whatItDoes}`,
    '',
    `**How to use it:**`,
    ...primary.howToUse.map((step, i) => `${i + 1}. ${step}`),
    '',
    `**Business rules & dependencies:** ${primary.businessRules.join(' ')} ${primary.workflowDependencies[0] || ''}`,
    `**Access & Reports:** ${accessText} Reports available: ${primary.relevantReports.join(', ')}.`,
  ];

  const links                                         = [];
  if (hasAccess && href) {
    links.push({ label: `Open ${loc.label}`, href });
  }
  if (matches[1]) {
    const sec = matches[1];
    if (sec.allowedRoles.includes(safeRole) && agencyId) {
      const secLoc = resolveModuleLocation(sec, safeRole);
      links.push({ label: `Open ${secLoc.label}`, href: `${base}${secLoc.routeSuffix}` });
    }
  }

  return {
    answer: lines.join('\n'),
    highlights: [
      `Module: ${primary.name}`,
      `Access: ${hasAccess ? 'Authorized' : 'Restricted to ' + primary.allowedRoles.join('/')}`,
      `Tables: ${primary.databaseTables.slice(0, 3).join(', ')}`,
    ],
    links,
    followUps: [
      `What required inputs does ${primary.name} expect?`,
      matches[1] ? `How does ${matches[1].name} work?` : 'Show live data from my current workspace.',
    ],
  };
}

export function getKnowledgeBaseSummaryForPrompt()         {
  return SUTRAM_MODULES.map(
    (m) =>
      `- ${m.name} (${m.id}): ${m.whatItDoes} Roles: ${m.allowedRoles.join(',')}. Tables: ${m.databaseTables.join(',')}.`,
  ).join('\n');
}

export function getRoleQuickNavigationLinks(
  role        ,
  query        ,
  agencyId        ,
  clientId         ,
)                                         {
  const safeRole = (role || 'agency_admin')                    ;
  const base = resolveRoleBasePath(safeRole, agencyId, clientId);
  const matches = matchSutramModules(query, 3);
  const links                                         = [];
  const seen = new Set        ();
  for (const mod of matches) {
    if (!mod.allowedRoles.includes(safeRole)) continue;
    const loc = resolveModuleLocation(mod, safeRole);
    const href = `${base}${loc.routeSuffix}`;
    if (seen.has(href)) continue;
    seen.add(href);
    links.push({ label: loc.label, href });
  }
  return links;
}

export function getRoleSuggestedPrompts(role                  )           {
  switch (role) {
    case 'finance':
      return [
        'Give me client-wise pending invoices and overdue ageing.',
        'What is our current monthly retainer vs invoiced and collected?',
        'Check 60-day expected cashflow and TDS discrepancies.',
        'Generate a downloadable PDF of client-wise pending invoices.',
      ];
    case 'operations':
      return [
        'Which clients are At Risk or behind schedule today?',
        'Which tasks are unassigned or blocked by dependencies?',
        'Which department has the highest pending workload?',
        'Show monthly closure readiness across all 5 clients.',
      ];
    case 'account_manager':
      return [
        'Which accounts need immediate attention today and why?',
        'Show deliverables awaiting my approval or client approval.',
        'Check Vardaan FinTech deliverables, blockers, and cross-sell opportunities.',
        'Summarize our signed agreement and pending actions for Kaveri Mobility.',
      ];
    case 'execution':
      return [
        'What execution tasks and live URL checks are due for me today?',
        'What work is pending for Vardaan FinTech?',
        'Which items are blocked waiting on Content or briefs?',
        'How does Live Proof-of-Work URL verification work?',
      ];
    case 'content':
      return [
        'What content briefs and drafts are assigned to me?',
        'Which deliverables have Revision Requested or need AI QC?',
        'मुझे कौन-कौन से articles और threads submit करने हैं?',
        'How do I use AI First Draft and 1-Click Revision Resolver?',
      ];
    case 'client':
      return [
        'How many deliverables are verified vs pending for my account this month?',
        'Show items awaiting my approval and their AI quality scores.',
        'What is my latest invoice and payment status?',
        'Show my signed onboarding agreement and scope summary.',
      ];
    case 'agency_admin':
    default:
      return [
        'Give me today’s executive summary across MRR, health, and overdue invoices.',
        'Which clients need immediate attention and why?',
        'Show AI Quality Approval reasons for recently cleared deliverables.',
        'Generate a downloadable PDF report of agency pending invoices.',
      ];
  }
}


//# sourceURL=src\core\sutramKnowledgeBase.ts