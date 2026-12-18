// Shared End-to-End Operational Workflow State Machine & QC Engine.
// Used across Content, Execution, Account Manager, Client, and Operations workspaces.

                           
             
              
                 
                       
                        
                      
                       
                      
                          
                              
                              
                         
                           
                        
                       
                       
                               
                        
               
              

                            
                
                
                    
                     
                  
                                
                   
                     
                     
                    
                
               
                    
                            
                     
                     
                     
                
                      
                        
                       
                  

                             
                     
                   
                         
                   
                     
                         
             
                   
                   
 

                                 
                  
                
               
                    
                     
                       
                       
 

                            
                  
                   
                   
                            
                        
                     
                      
                 
 

export const STAGE_META                                                                                                      = {
  planned: { label: 'Planned', tone: 'gray' },
  assigned: { label: 'Assigned — Not Started', tone: 'gray' },
  in_progress: { label: 'Content In Progress', tone: 'blue' },
  content_submitted: { label: 'Content Submitted', tone: 'sky' },
  awaiting_editorial: { label: 'Awaiting Editorial Review', tone: 'amber' },
  awaiting_exec_qc: { label: 'Awaiting Execution QC', tone: 'amber' },
  revision_required: { label: 'Revision Required', tone: 'red' },
  exec_qc_approved: { label: 'Execution QC Approved', tone: 'sky' },
  awaiting_am_approval: { label: 'Awaiting AM Approval', tone: 'amber' },
  awaiting_client_approval: { label: 'Awaiting Client Approval', tone: 'amber' },
  client_changes_requested: { label: 'Client Changes Requested', tone: 'red' },
  ready_for_execution: { label: 'Ready for Execution', tone: 'blue' },
  execution_in_progress: { label: 'Execution In Progress', tone: 'blue' },
  evidence_submitted: { label: 'Evidence Submitted', tone: 'sky' },
  awaiting_final_qc: { label: 'Awaiting Final QC', tone: 'amber' },
  evidence_verified: { label: 'Evidence Verified', tone: 'sky' },
  awaiting_final_am_release: { label: 'Awaiting Final AM Release', tone: 'amber' },
  released_to_client: { label: 'Released to Client', tone: 'green' },
  completed: { label: 'Completed', tone: 'green' },
  blocked: { label: 'Blocked', tone: 'red' },
};

export function stageLabel(stage         )         {
  const s = (stage || 'assigned')                 ;
  return STAGE_META[s]?.label || s.replace(/_/g, ' ');
}

export function stageTone(stage         )                                                      {
  const s = (stage || 'assigned')                 ;
  return STAGE_META[s]?.tone || 'gray';
}

export function resolveStage(row                                                       )                {
  const d = row.details || {};
  const raw = typeof d.stage === 'string' ? d.stage : '';
  if (raw && raw in STAGE_META) return raw                 ;
  if (row.state === 'approved' || row.state === 'published') return 'released_to_client';
  if (row.state === 'rework') return 'revision_required';
  if (row.state === 'complete') return 'awaiting_exec_qc';
  return 'assigned';
}

export function runStructuredQcChecklist(
  service        ,
  title        ,
  body        ,
  brief                          ,
  mode                  = 'manual',
)            {
  const svc = service.toLowerCase();
  const text = `${title}\n${body}`.trim();
  const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;
  const passed           = [];
  const failed           = [];
  const recommendations           = [];

  if (wordCount >= 40) passed.push(`Substantive draft length (${wordCount} words)`);
  else {
    failed.push(`Draft is too short (${wordCount} words)`);
    recommendations.push('Expand draft to meet brief word count guidance.');
  }

  if (svc.includes('reddit')) {
    if (!/\b(guaranteed|#1|best ever|miracle|buy now|100% off)\b/i.test(text)) {
      passed.push('Natural non-promotional community tone');
    } else {
      failed.push('Contains promotional or exaggerated phrasing');
      recommendations.push('Rewrite in a neutral, helpful peer-discussion tone.');
    }
    if (brief?.disclosure_required) {
      if (/\b(vistara|disclos|brand|team|affiliated)\b/i.test(text)) {
        passed.push('Brand/disclosure context checked');
      } else {
        failed.push('Missing brand/disclosure alignment per brief');
        recommendations.push('Ensure transparent brand reference or disclosure if mentioning Vistara Living.');
      }
    } else {
      passed.push('Community guideline & conversation context check');
    }
  } else if (svc.includes('seo')) {
    const kw = String(brief?.primary_keyword || '').trim().toLowerCase();
    if (!kw || text.toLowerCase().includes(kw.split(' ')[0])) {
      passed.push('Primary keyword & search intent alignment');
    } else {
      failed.push(`Primary keyword ("${kw}") not clearly present`);
      recommendations.push(`Incorporate primary keyword "${kw}" naturally in headings and intro.`);
    }
    if (/^#+\s|h2|h3|\n\n/im.test(body)) {
      passed.push('Structured sections / heading hierarchy');
    } else {
      failed.push('Missing clear heading structure');
      recommendations.push('Add H2/H3 sections matching the SEO brief.');
    }
  } else {
    // GEO / AEO
    if (/\?/.test(text) || /\b(what|which|how|why|compare|consider)\b/i.test(text)) {
      passed.push('Direct answer & query alignment');
    } else {
      failed.push('Answer does not directly address target query');
      recommendations.push('Lead with a concise, direct answer to the target query.');
    }
    if (/\b(source|study|material|dimension|warranty|care|india)\b/i.test(text)) {
      passed.push('Supporting entity & factual context included');
    } else {
      failed.push('Needs stronger factual/entity grounding');
      recommendations.push('Add verifiable material, sizing, or comparison criteria.');
    }
  }

  return {
    service,
    passed,
    failed,
    recommendations,
    mode,
    checked_at: new Date().toISOString(),
  };
}

export function computeNextTransition(params   
                              
                       
                         
                                   
                                   
                  
                    
                        
 )                                                                                                                             {
  const { currentStage, currentState, action, details, payload, actorId, actorName, effectiveRole } = params;
  const now = new Date().toISOString();
  const nextDetails                          = { ...details };
  const trail               = Array.isArray(details.audit_trail) ? [...(details.audit_trail                )] : [];
  const versions                   = Array.isArray(details.versions) ? [...(details.versions                    )] : [];
  let nextStage                = currentStage;
  let nextState                                              =
    currentState === 'approved' || currentState === 'complete' || currentState === 'rework' ? currentState : 'open';

  const comment = String(payload.comment || '').trim();
  const contentRequired = details.content_required !== false;
  const clientApprovalRequired = details.client_approval_required !== false;

  switch (action) {
    case 'start_work': {
      nextStage = contentRequired && ['planned', 'assigned'].includes(currentStage) ? 'in_progress' : 'execution_in_progress';
      nextState = 'open';
      break;
    }
    case 'allocate_task': {
      nextDetails.awaiting_allocation = false;
      nextDetails.allocated_by = actorName;
      nextDetails.allocated_at = now;
      if (payload.department) nextDetails.department = String(payload.department);
      if (payload.assigned_owner) nextDetails.assigned_owner = String(payload.assigned_owner);
      if (payload.assigned_owner_name) nextDetails.assigned_owner_name = String(payload.assigned_owner_name);
      if (payload.due_on) nextDetails.allocated_due_on = String(payload.due_on);
      if (payload.client_approval_required !== undefined) {
        nextDetails.client_approval_required = payload.client_approval_required === true || payload.client_approval_required === 'true' || payload.client_approval_required === 'on';
      }
      nextStage = currentStage === 'planned' ? 'assigned' : currentStage;
      nextState = 'open';
      break;
    }
    case 'submit_strategy': {
      const communities = String(payload.communities || '').trim();
      const topicMapping = String(payload.topic_mapping || '').trim();
      const audienceIntent = String(payload.audience_intent || '').trim();
      const formats = String(payload.recommended_formats || '').trim();
      const rationale = String(payload.strategic_rationale || '').trim();
      const compliance = String(payload.compliance_requirements || '').trim();
      const fileName = String(payload.file_name || '').trim();
      if (!communities && !topicMapping && !rationale && !fileName) {
        throw new Error('Provide strategy details (communities, mapping, rationale) or attach a strategy document.');
      }
      nextDetails.strategy_submission = {
        communities,
        topic_mapping: topicMapping,
        audience_intent: audienceIntent,
        recommended_formats: formats,
        strategic_rationale: rationale,
        compliance_requirements: compliance,
        file_name: fileName,
        submitted_by: actorName,
        submitted_at: now,
      };
      // Strategy submission advances into quality/AM validation without falsely marking final delivery completed
      nextDetails.submitted_content = [communities, topicMapping, audienceIntent, rationale, compliance].filter(Boolean).join('\n\n');
      nextStage = 'awaiting_final_qc';
      nextState = 'complete';
      break;
    }
    case 'submit_brief': {
      const topic = String(payload.topic || details.brief?.topic || '').trim();
      const objective = String(payload.objective || '').trim();
      if (!topic || !objective) {
        throw new Error('Topic and Objective are required to activate the Content Brief.');
      }
      nextDetails.brief = {
        topic,
        objective,
        target_audience: String(payload.target_audience || ''),
        recommended_community: String(payload.recommended_community || ''),
        search_intent: String(payload.search_intent || ''),
        word_count: String(payload.word_count || '350'),
        key_points: String(payload.key_points || ''),
        brand_guidelines: String(payload.brand_guidelines || ''),
        reference_links: String(payload.reference_links || ''),
        deadline: String(payload.deadline || ''),
        conversation_context: String(payload.recommended_community || objective),
        acceptance_criteria: String(payload.brand_guidelines || 'Follow client tone and community rules.'),
        submitted_by: actorName,
        submitted_at: now,
      };
      nextDetails.brief_submitted = true;
      nextDetails.content_required = true;
      // Keep the deliverable active/open in content creation (do not mark completed)
      nextStage = 'in_progress';
      nextState = 'open';
      break;
    }
    case 'submit_dependency_response': {
      const responseNote = String(payload.response_note || comment || '').trim();
      const fileName = String(payload.file_name || '').trim();
      const refUrl = String(payload.reference_url || '').trim();
      if (!responseNote && !fileName && !refUrl) {
        throw new Error('Enter your response, link, or upload the requested file.');
      }
      nextDetails.client_response = {
        note: responseNote,
        file_name: fileName,
        reference_url: refUrl,
        submitted_by: actorName,
        submitted_at: now,
      };
      nextStage = 'completed';
      nextState = 'approved';
      break;
    }
    case 'save_draft': {
      nextDetails.draft_title = String(payload.title || details.draft_title || '');
      nextDetails.draft_body = String(payload.body || '');
      if (payload.doc_link !== undefined) nextDetails.doc_link = String(payload.doc_link || '');
      if (payload.file_name !== undefined) nextDetails.file_name = String(payload.file_name || '');
      nextDetails.draft_updated_at = now;
      if (['planned', 'assigned'].includes(currentStage)) nextStage = 'in_progress';
      nextState = 'open';
      break;
    }
    case 'submit_content': {
      const title = String(payload.title || details.draft_title || '').trim();
      const body = String(payload.body || details.draft_body || '').trim();
      const docLink = String(payload.doc_link || details.doc_link || '').trim();
      const fileName = String(payload.file_name || details.file_name || '').trim();
      if (!body && !docLink && !fileName) {
        throw new Error('Enter content, add a document link, or attach a file before submitting.');
      }
      const nextVersion = versions.length + 1;
      versions.push({
        version: nextVersion,
        title: title || 'Content Submission',
        body,
        ...(docLink ? { doc_link: docLink } : {}),
        ...(fileName ? { file_name: fileName } : {}),
        submitted_by: actorName,
        submitted_at: now,
      });
      nextDetails.versions = versions;
      nextDetails.current_version = nextVersion;
      nextDetails.submitted_title = title || 'Content Submission';
      nextDetails.submitted_content = body;
      if (docLink) nextDetails.doc_link = docLink;
      if (fileName) nextDetails.file_name = fileName;
      nextDetails.submitted_by = actorName;
      nextDetails.submitted_at = now;
      nextDetails.ai_qc = runStructuredQcChecklist(
        String(details.service || 'Reddit Marketing'),
        title,
        body,
        (details.brief                           ) || {},
        'manual',
      );
      nextStage = 'awaiting_exec_qc';
      nextState = 'complete';
      break;
    }
    case 'exec_qc_approve': {
      nextDetails.human_qc = {
        status: 'approved',
        reviewer: actorName,
        reviewed_at: now,
        notes: comment || 'Execution QC passed against brief and quality criteria.',
      };
      nextStage = 'awaiting_am_approval';
      nextState = 'complete';
      break;
    }
    case 'exec_qc_rework': {
      if (!comment) throw new Error('Reviewer feedback is required when requesting changes.');
      nextDetails.human_qc = {
        status: 'rework',
        reviewer: actorName,
        reviewed_at: now,
        notes: comment,
      };
      nextDetails.revision_reason = comment;
      nextStage = 'revision_required';
      nextState = 'rework';
      break;
    }
    case 'am_approve': {
      nextDetails.am_approval = {
        status: 'approved',
        approver: actorName,
        approved_at: now,
        notes: comment || 'Cross-validated against scope, strategy, and brand guidelines.',
        version: Number(details.current_version || 1),
      };
      nextStage = clientApprovalRequired ? 'awaiting_client_approval' : 'ready_for_execution';
      nextState = 'open';
      break;
    }
    case 'am_return': {
      if (!comment) throw new Error('Provide return feedback for the Execution/Content team.');
      nextDetails.am_approval = { status: 'returned', approver: actorName, approved_at: now, notes: comment };
      nextDetails.revision_reason = comment;
      nextStage = contentRequired ? 'revision_required' : 'ready_for_execution';
      nextState = 'rework';
      break;
    }
    case 'client_approve': {
      nextDetails.client_approval = {
        status: 'approved',
        approver: actorName,
        effective_role: effectiveRole,
        approved_at: now,
        version: Number(details.current_version || 1),
        notes: comment || 'Approved for execution.',
      };
      nextStage = 'ready_for_execution';
      nextState = 'open';
      break;
    }
    case 'client_request_changes': {
      if (!comment) throw new Error('Enter requested changes before returning to the agency.');
      nextDetails.client_approval = {
        status: 'changes_requested',
        approver: actorName,
        effective_role: effectiveRole,
        approved_at: now,
        notes: comment,
      };
      nextDetails.revision_reason = comment;
      nextStage = 'client_changes_requested';
      nextState = 'rework';
      break;
    }
    case 'submit_evidence': {
      const workDesc = String(payload.work_description || '').trim();
      const pubUrl = String(payload.publication_url || '').trim();
      const fileName = String(payload.file_name || '').trim();
      const execNotes = String(payload.execution_notes || comment || '').trim();
      if (!workDesc && !pubUrl && !fileName && !execNotes) {
        throw new Error('Provide execution description, evidence link/file, or notes.');
      }
      nextDetails.evidence = {
        submission_title: String(payload.submission_title || details.submitted_title || 'Execution Evidence'),
        work_description: workDesc,
        completed_qty: Number(payload.completed_qty || 1),
        publication_url: pubUrl,
        file_name: fileName,
        supporting_links: String(payload.supporting_links || ''),
        execution_notes: execNotes,
        executed_on: String(payload.executed_on || now.slice(0, 10)),
        submitted_by: actorName,
        submitted_at: now,
      };
      nextStage = 'awaiting_final_qc';
      nextState = 'complete';
      break;
    }
    case 'verify_evidence': {
      nextDetails.final_qc = {
        status: 'verified',
        verified_by: actorName,
        verified_at: now,
        notes: comment || 'Execution evidence verified against committed scope.',
      };
      nextStage = 'awaiting_final_am_release';
      nextState = 'complete';
      break;
    }
    case 'reject_evidence': {
      if (!comment) throw new Error('Provide a reason when rejecting execution evidence.');
      nextDetails.final_qc = { status: 'rejected', verified_by: actorName, verified_at: now, notes: comment };
      nextDetails.revision_reason = comment;
      nextStage = 'ready_for_execution';
      nextState = 'rework';
      break;
    }
    case 'am_release': {
      nextDetails.client_release = {
        released_by: actorName,
        released_at: now,
        notes: comment || 'Verified deliverable released to Client Workspace.',
      };
      nextStage = 'released_to_client';
      nextState = 'approved';
      break;
    }
    case 'raise_dependency': {
      if (!comment) throw new Error('Describe the dependency blocker.');
      nextDetails.dependency_note = comment;
      nextDetails.blocked_from_stage = currentStage;
      nextStage = 'blocked';
      nextState = 'open';
      break;
    }
    case 'resolve_dependency': {
      const prev = String(details.blocked_from_stage || 'assigned')                 ;
      nextStage = prev === 'blocked' ? 'assigned' : prev;
      delete nextDetails.dependency_note;
      nextState = 'open';
      break;
    }
    case 'request_extension': {
      nextDetails.extension_request = {
        requested_by: actorName,
        requested_at: now,
        reason: comment || 'Timeline extension requested.',
        proposed_due: String(payload.proposed_due || ''),
      };
      break;
    }
    case 'add_comment': {
      const comments = Array.isArray(details.comments) ? [...(details.comments             )] : [];
      if (comment) comments.push({ by: actorName, role: effectiveRole, at: now, text: comment });
      nextDetails.comments = comments;
      break;
    }
    case 'request_content': {
      nextDetails.content_requested_at = now;
      nextDetails.content_requested_by = actorName;
      if (comment) nextDetails.content_request_note = comment;
      break;
    }
  }

  nextDetails.stage = nextStage;
  trail.push({
    from_stage: currentStage,
    to_stage: nextStage,
    action,
    actor_id: actorId,
    actor_name: actorName,
    effective_role: effectiveRole,
    at: now,
    ...(typeof nextDetails.current_version === 'number' ? { version: nextDetails.current_version } : {}),
    ...(comment ? { comment } : {}),
  });
  nextDetails.audit_trail = trail.slice(-40);
  return { nextStage, nextState, nextDetails };
}


//# sourceURL=src\core\workflowEngine.ts