import { getIntegrationStatus } from './integrations.js';
import { verifyEvidenceUrl } from './phase2Intel.js';
import { sendTeamsNotification, isAgencyGoogleConnected, syncClientGa4GscMetrics } from './phase4Intel.js';

                                    
               
                      
                         
                                       
                                    
 

                                 
                   
                 
               
                                          
 

const AGENCY_INTERNAL_ROLES = ['super_admin', 'agency_admin', 'cod', 'ops_head', 'account_manager', 'project_manager', 'finance_lead', 'content_tl', 'seo_tl', 'tech_tl', 'outreach_tl'];

export function listMcpTools(envMap                                    , agencyId         )                      {
  const st = getIntegrationStatus(envMap);
  const googleConnected = agencyId ? isAgencyGoogleConnected(agencyId) : st.googleConfigured;
  return [
    {
      name: 'sutram_db_summary',
      description: 'Query permission-scoped agency or client operational and financial counts from Supabase.',
      allowedRoles: [...AGENCY_INTERNAL_ROLES, 'client'],
      inputSchema: { type: 'object', properties: { agencyId: { type: 'string' }, clientId: { type: 'string' } }, required: ['agencyId'] },
      status: 'active',
    },
    {
      name: 'verify_live_url',
      description: 'Run SSRF-safe live HTTP verification on a submitted publication URL.',
      allowedRoles: AGENCY_INTERNAL_ROLES,
      inputSchema: { type: 'object', properties: { url: { type: 'string' }, brandKeyword: { type: 'string' } }, required: ['url'] },
      status: 'active',
    },
    {
      name: 'teams_post_alert',
      description: 'Post a formatted notification card to the configured Microsoft Teams Incoming Webhook.',
      allowedRoles: AGENCY_INTERNAL_ROLES,
      inputSchema: { type: 'object', properties: { title: { type: 'string' }, text: { type: 'string' } }, required: ['title', 'text'] },
      status: st.teamsConfigured ? 'active' : 'needs_config',
    },
    {
      name: 'create_client_approval_link',
      description: 'Generate a tokenized 1-click client approval link for a deliverable in Awaiting Client Approval.',
      allowedRoles: ['super_admin', 'agency_admin', 'account_manager', 'project_manager'],
      inputSchema: { type: 'object', properties: { workId: { type: 'string' }, recipientEmail: { type: 'string' } }, required: ['workId'] },
      status: 'active',
    },
    {
      name: 'sync_ga4_gsc_metrics',
      description: 'Pull live GA4 sessions/users and Search Console clicks/impressions for a mapped client.',
      allowedRoles: ['super_admin', 'agency_admin', 'account_manager', 'ops_head', 'seo_tl'],
      inputSchema: { type: 'object', properties: { clientId: { type: 'string' } }, required: ['clientId'] },
      status: googleConnected ? 'active' : 'needs_config',
    },
  ];
}

export async function executeMcpTool(opts   
                   
                                
                      
                                                                                          
                                                                                                       
 )                                   {
  const tools = listMcpTools(opts.ctx.env, opts.ctx.agencyId);
  const def = tools.find((t) => t.name === opts.toolName);
  if (!def) throw new Error(`Unknown MCP tool: ${opts.toolName}`);
  if (!opts.ctx.agencyId || !opts.ctx.userId) throw new Error('Authenticated agency context required.');
  if (!def.allowedRoles.includes(opts.ctx.role)) {
    throw new Error(`Role "${opts.ctx.role}" is not permitted to invoke ${opts.toolName}.`);
  }

  switch (opts.toolName) {
    case 'sutram_db_summary':
      if (!opts.dbSummaryFn) return { agencyId: opts.ctx.agencyId, note: 'Summary handler attached at API layer.' };
      return await opts.dbSummaryFn(opts.ctx.agencyId, opts.args.clientId ? String(opts.args.clientId) : undefined);

    case 'verify_live_url':
      return (await verifyEvidenceUrl({
        url: String(opts.args.url || ''),
        checkedBy: opts.ctx.userId,
        brandKeyword: opts.args.brandKeyword ? String(opts.args.brandKeyword) : undefined,
      }))                                      ;

    case 'teams_post_alert':
      return (await sendTeamsNotification({
        webhookUrl: opts.ctx.env.TEAMS_WEBHOOK_URL,
        title: String(opts.args.title || 'Sutram Alert'),
        text: String(opts.args.text || ''),
      }))                                      ;

    case 'create_client_approval_link':
      if (!opts.createApprovalLinkFn) throw new Error('Approval link handler unavailable.');
      return await opts.createApprovalLinkFn(
        String(opts.args.workId || ''),
        opts.args.recipientEmail ? String(opts.args.recipientEmail) : undefined,
      );

    case 'sync_ga4_gsc_metrics':
      return (await syncClientGa4GscMetrics({
        agencyId: opts.ctx.agencyId,
        clientId: String(opts.args.clientId || ''),
      }))                                      ;

    default:
      throw new Error(`Unhandled MCP tool: ${opts.toolName}`);
  }
}


//# sourceURL=server\mcpRegistry.ts