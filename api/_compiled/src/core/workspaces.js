                                                   

export const legacySignIn=['agency/login','client/login','agency-login','client-login','login/agency','login/client'];

export function agencyPath(role       ) {
  switch(role){
    case 'super_admin': return 'overview';
    case 'account_manager': return 'client-management';
    case 'content_tl': case 'content_exec': case 'content_writer': case 'content_lead': return 'content';
    case 'ops_exec': case 'ops_manager': case 'ops_head': case 'operations_exec': case 'operations_manager': case 'operations_head': return 'operations';
    case 'project_manager': case 'cod': case 'seo_tl': case 'tech_tl': case 'outreach_tl': return 'department';
    case 'finance_lead': case 'finance_exec': return 'finance';
    default:return 'my-tasks';
  }
}
export function destinations(me          ){
  if(!me.profile?.active)return [];
  const active=(m                                    )=>m.status==='active'&&m.agencyStatus==='Active';
  return [
    ...me.agencies.filter(active).map(m=>({label:m.agencyName,role:m.role,path:'agency/'+m.agencyId+'/'+agencyPath(m.role)})),
    ...me.clients.filter(m=>active(m)&&m.clientStatus==='Active').map(m=>({label:m.agencyName+' / '+m.clientName,role:m.role,path:'portal/'+m.agencyId+'/'+m.clientId}))
  ];
}
export function landing(me          ){
  const access=destinations(me);
  return access.length===1&&!me.pendingInvitations.length?access[0].path:'account';
}


//# sourceURL=src\core\workspaces.ts