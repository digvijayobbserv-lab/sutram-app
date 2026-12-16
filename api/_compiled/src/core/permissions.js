                                                                 

                                                                                                                     
                    
               
                
              
             
                
           
         
                  
        
             
             
             
                 
             
                
               
        
           
           
              
              
               
               
                    

export const ACTIONS           = ['view', 'create', 'edit', 'assign', 'approve', 'reject', 'archive', 'export', 'publish'];
const LETTER                         = { v: 'view', c: 'create', e: 'edit', a: 'assign', p: 'approve', r: 'reject', d: 'archive', x: 'export', u: 'publish' };

export const ROLE_LABELS                          = {
  platform_owner: 'Sutram Product Owner',
  super_admin: 'Super Admin',
  account_manager: 'Account Manager',
  project_manager: 'Project Manager',
  seo_tl: 'SEO Team Leader',
  content_tl: 'Content Team Leader',
  tech_tl: 'Technical Team Leader',
  outreach_tl: 'Outreach Team Leader',
  seo_exec: 'SEO Executive',
  content_exec: 'Content Executive',
  tech_exec: 'Technical Executive',
  outreach_exec: 'Outreach Executive',
  qa_exec: 'QA Executive',
  finance_exec: 'Finance Executive',
  reddit_exec: 'Reddit Executive',
  scrub_exec: 'Scrub Executive',
  people_exec: 'People & Culture',
  client_admin: 'Client Admin',
  client_viewer: 'Client Viewer',
};

export const ROLE_GROUP                                                                                                                        = {
  platform_owner: 'platform',
  super_admin: 'admin',
  account_manager: 'manager',
  project_manager: 'manager',
  seo_tl: 'lead',
  content_tl: 'lead',
  tech_tl: 'lead',
  outreach_tl: 'lead',
  seo_exec: 'executive',
  content_exec: 'executive',
  tech_exec: 'executive',
  outreach_exec: 'executive',
  qa_exec: 'qa',
  finance_exec: 'finance',
  reddit_exec: 'executive',
  scrub_exec: 'executive',
  people_exec: 'executive',
  client_admin: 'client',
  client_viewer: 'client',
};

const ALL = 'vceaprdxu';
                                              

const lead         = {
  dashboard: 'v', projects: 'v', clients: 'v', deployment: 'va', tasks: 'vceadx', sow: 'v', dependencies: 'vcex',
  qa: 'v', backlog: 'vax', closure: 'v', reports: 'vcex', performance: 'vx', documents: 'vc', employees: 'v',
};
const exec         = {
  dashboard: 'v', projects: 'v', tasks: 've', dependencies: 'vc', backlog: 'v', documents: 'v', reports: 'v',
};

export const MATRIX                          = {
  platform_owner: {},
  super_admin: {
    dashboard: ALL, management: ALL, projects: ALL, clients: ALL, deployment: ALL, tasks: ALL, sow: ALL, dependencies: ALL,
    qa: ALL, backlog: ALL, closure: ALL, reports: ALL, performance: ALL, finance: ALL, commercial: ALL, employees: ALL, hr: ALL,
    users: ALL, roles: ALL, activity: ALL, settings: ALL, documents: ALL, approvals: ALL,
  },
  account_manager: {
    dashboard: 'v', projects: 'vcedx', clients: 'vcex', deployment: 'vcea', tasks: 'vceadx', sow: 'vcex', dependencies: 'vcedx',
    qa: 'v', backlog: 'vceax', closure: 'vcepx', reports: 'vcexu', performance: 'vx', commercial: 'vce', documents: 'vced',
    approvals: 'vc', employees: 'v',
  },
  project_manager: {
    dashboard: 'v', management: 'v', projects: 'vex', clients: 'v', deployment: 'va', tasks: 'vceadx', sow: 'v',
    dependencies: 'vcex', qa: 'v', backlog: 'vx', closure: 'v', reports: 'vcex', performance: 'vx', documents: 'vc', employees: 'v',
  },
  seo_tl: lead,
  content_tl: lead,
  tech_tl: lead,
  outreach_tl: lead,
  seo_exec: exec,
  content_exec: exec,
  tech_exec: exec,
  outreach_exec: exec,
  reddit_exec: exec,
  scrub_exec: exec,
  qa_exec: { dashboard: 'v', projects: 'v', tasks: 'v', qa: 'vprx', dependencies: 'v', documents: 'v', performance: 'v' },
  finance_exec: { dashboard: 'v', finance: 'vcedx', commercial: 'vce' },
  people_exec: { dashboard: 'v', employees: 'v', performance: 'v', hr: 'vce' },
  client_admin: { client_portal: 'v', approvals: 'vpr', reports: 'v', documents: 'v', finance: 'v' },
  client_viewer: { client_portal: 'v', reports: 'v', documents: 'v' },
};

export function can(user                         , action        , module        )          {
  if (!user || !user.active) return false;
  if (user.role !== 'platform_owner' && !user.agencyId) return false;
  const letters = MATRIX[user.role]?.[module];
  if (!letters) return false;
  const letter = Object.keys(LETTER).find((k) => LETTER[k] === action) ;
  return letters.includes(letter);
}

export function isClient(user                         )          {
  return !!user && (user.role === 'client_admin' || user.role === 'client_viewer');
}

export function isAgencyWide(user      )          {
  return !!user.agencyId && ['super_admin', 'project_manager', 'qa_exec', 'finance_exec'].includes(user.role);
}

/** Is the user a named member of the project team? */
export function isProjectMember(user      , p         )          {
  const t = p.team;
  return [t.accountManagerId, t.projectManagerId, t.seoTlId, t.contentTlId, t.techTlId, t.outreachTlId, ...t.memberIds].includes(user.id);
}

/** Row-level visibility: which projects may this user read? (mirrors RLS policy `project_visible`) */
export function canSeeProject(user      , p         , db    )          {
  if (!user.active || !user.agencyId || p.agencyId !== user.agencyId) return false;
  if (isClient(user)) return p.companyId === user.companyId && (p.status === 'Active' || p.status === 'On Hold');
  if (isAgencyWide(user)) return true;
  if (isProjectMember(user, p)) return true;
  // Executives can also see projects where they hold tasks.
  return db.tasks.some((t) => t.projectId === p.id && t.assigneeId === user.id);
}

export function visibleProjectIds(user      , db    )          {
  return new Set(db.projects.filter((p) => canSeeProject(user, p, db)).map((p) => p.id));
}

/** Can the user manage (edit / deploy / close) this specific project? */
export function canManageProject(user      , p         )          {
  if (user.role === 'super_admin') return !!user.agencyId && p.agencyId === user.agencyId;
  if (user.role === 'account_manager') return p.team.accountManagerId === user.id;
  return false;
}

export function teamLeadFieldFor(team        )                               {
  switch (team) {
    case 'SEO':
      return 'seoTlId';
    case 'Content':
      return 'contentTlId';
    case 'Technical':
      return 'techTlId';
    case 'Outreach':
      return 'outreachTlId';
    case 'Account Management':
      return 'accountManagerId';
    default:
      return null;
  }
}

export const LEAD_ROLE_FOR_TEAM                          = { SEO: 'seo_tl', Content: 'content_tl', Technical: 'tech_tl', Outreach: 'outreach_tl' };
export const EXEC_ROLE_FOR_TEAM                          = {
  SEO: 'seo_exec', Content: 'content_exec', Technical: 'tech_exec', Outreach: 'outreach_exec',
  Reddit: 'reddit_exec', scrub: 'scrub_exec',
};


//# sourceURL=src\core\permissions.ts