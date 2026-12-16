// Centralized Role & Permission Registry for Sutram Agency Operating System.
// Maps the 7 standard Workspace Roles to exact backend roles, default navigation, permissions, and data visibility.

                              
                  
                     
                
               
             
             
             

                           
                        
                
                        
                                    
                             
                                               
                    
                      
                            
                              
                       
 

export const WORKSPACE_ROLES             = [
  {
    key: 'agency_admin',
    label: 'Agency Admin',
    workspaceName: 'Agency Admin Workspace',
    inviteType: 'employee',
    defaultBackendRole: 'super_admin',
    subRoles: [{ value: 'super_admin', label: 'Agency Admin (Super Admin)' }],
    modules: ['Command Centre', 'Clients', 'People', "Founder's Report", 'Projects', 'Task Centre', 'Calendar', 'Workflows', 'Quality Centre', 'Finance', 'Meetings', 'Growth Intelligence', 'Ask Sutram', 'Integrations', 'Settings'],
    clientScope: 'All agency clients',
    approvalAuthority: 'Full agency governance & overrides',
    financialVisibility: 'Full organization financials & billing',
    aiDataAccess: 'Organization-wide authorized intelligence',
  },
  {
    key: 'account_manager',
    label: 'Account Manager',
    workspaceName: 'Account Manager Workspace',
    inviteType: 'employee',
    defaultBackendRole: 'account_manager',
    subRoles: [{ value: 'account_manager', label: 'Account Manager' }],
    modules: ['Dashboard', 'My Clients', 'Scope & Agreement', 'Performance & Reports', 'Deliverables', 'Tasks & Dependencies', 'Approvals', 'Calendar', 'Meetings', 'Documents', 'Billing & Invoices', 'Growth Opportunities', 'Ask Sutram', 'Settings'],
    clientScope: 'Assigned clients only',
    approvalAuthority: 'Mandatory client-facing release approval',
    financialVisibility: 'Assigned client retainers & invoices (read-only)',
    aiDataAccess: 'Assigned client intelligence',
  },
  {
    key: 'operations',
    label: 'Operations',
    workspaceName: 'Operations Workspace',
    inviteType: 'employee',
    defaultBackendRole: 'ops_manager',
    subRoles: [
      { value: 'ops_exec', label: 'Operations Executive' },
      { value: 'ops_manager', label: 'Operations Manager' },
      { value: 'ops_head', label: 'Operations Head' },
    ],
    modules: ['Command Centre', 'Client Onboarding', 'Client Health', 'Delivery Tracker', 'Work Allocation', 'Department Performance', 'QC & Approvals', 'Escalations', 'Billing Validation', 'Reporting Governance', 'Monthly Closure', 'Reports & Insights', 'Ask Sutram', 'Settings'],
    clientScope: 'Cross-department agency clients',
    approvalAuthority: 'Operational readiness, client activation (Manager/Head), monthly closure',
    financialVisibility: 'Billing validation (cannot alter issued invoices)',
    aiDataAccess: 'Operational & delivery governance intelligence',
  },
  {
    key: 'execution',
    label: 'Execution',
    workspaceName: 'Execution Workspace',
    inviteType: 'employee',
    defaultBackendRole: 'seo_exec',
    subRoles: [
      { value: 'reddit_exec', label: 'Reddit Execution Executive' },
      { value: 'seo_exec', label: 'SEO Execution Executive' },
      { value: 'tech_exec', label: 'GEO / Technical Executive' },
      { value: 'seo_tl', label: 'Service Lead (SEO/GEO)' },
      { value: 'cod', label: 'Department Head / COD' },
    ],
    modules: ['Dashboard', 'Assigned Clients', 'My Tasks', 'Calendar', 'Deliverables', 'Workflows', 'Quality Centre', 'Documents', 'My Performance', 'Ask Sutram', 'Settings'],
    clientScope: 'Assigned service clients only',
    approvalAuthority: 'Execution QC & Evidence Verification (Service Lead / COD)',
    financialVisibility: 'None (restricted by default)',
    aiDataAccess: 'Assigned service & deliverable intelligence',
  },
  {
    key: 'content',
    label: 'Content',
    workspaceName: 'Content Workspace',
    inviteType: 'employee',
    defaultBackendRole: 'content_writer',
    subRoles: [
      { value: 'content_writer', label: 'Content Writer' },
      { value: 'content_exec', label: 'Senior Content Writer / Editor' },
      { value: 'content_tl', label: 'Content Lead' },
    ],
    modules: ['Dashboard', 'Assigned Clients', 'Content Briefs', 'My Assignments', 'Content Calendar', 'Content Studio', 'Content Pipeline', 'Editorial Review', 'Content Library', 'My Performance', 'Ask Sutram', 'Settings'],
    clientScope: 'Assigned content briefs & clients only',
    approvalAuthority: 'Editorial Review & Allocation (Content Lead)',
    financialVisibility: 'None (restricted by default)',
    aiDataAccess: 'Assigned briefs, brand rules & content QC',
  },
  {
    key: 'finance',
    label: 'Finance',
    workspaceName: 'Finance Workspace',
    inviteType: 'employee',
    defaultBackendRole: 'finance_exec',
    subRoles: [
      { value: 'finance_exec', label: 'Finance Executive' },
      { value: 'finance_lead', label: 'Finance Manager / CFO' },
    ],
    modules: ['Dashboard', 'Revenue', 'Client Commercials', 'Invoices', 'Collections', 'Expenses & Vendors', 'Approvals', 'Documents', 'Profitability', 'Reports & Forecasts', 'Ask Sutram', 'Settings'],
    clientScope: 'Agency commercial & billing records',
    approvalAuthority: 'Invoice Authorization & Payment Verification (Finance Lead/Manager)',
    financialVisibility: 'Full financial & tax records',
    aiDataAccess: 'Financial & receivables intelligence',
  },
  {
    key: 'client',
    label: 'Client',
    workspaceName: 'Client Workspace',
    inviteType: 'client',
    defaultBackendRole: 'client_admin',
    subRoles: [
      { value: 'client_admin', label: 'Client Admin' },
      { value: 'client_viewer', label: 'Marketing / Leadership Viewer' },
    ],
    modules: ['Dashboard', 'Scope & Agreement', 'Performance & Reports', 'Deliverables', 'My Actions', 'Approvals', 'Documents', 'Billing & Invoices', 'Ask Sutram', 'Settings'],
    clientScope: 'Own client account only (strict tenant isolation)',
    approvalAuthority: 'Client deliverable & strategy approvals',
    financialVisibility: 'Own issued invoices & payments (Client Admin / Finance)',
    aiDataAccess: 'Own authorized client records only',
  },
];

export function resolveWorkspaceRoleSpec(workspaceRole                  , subRole         )   
                 
                      
                                    
  {
  const spec = WORKSPACE_ROLES.find((r) => r.key === workspaceRole) || WORKSPACE_ROLES[3];
  const validSub = spec.subRoles.some((s) => s.value === subRole) ? subRole  : spec.defaultBackendRole;
  return { spec, backendRole: validSub, inviteType: spec.inviteType };
}


//# sourceURL=src\core\roleRegistry.ts