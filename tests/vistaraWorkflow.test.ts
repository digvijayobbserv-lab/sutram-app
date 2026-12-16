import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeNextTransition, resolveStage } from '../src/core/workflowEngine.ts';

test('016 migration restructures portfolio to 4 active clients (₹11,50,000 MRR) and seeds Vistara Living', () => {
  const sql = readFileSync('supabase/production_migrations/016_vistara_workflow_and_seed.sql', 'utf8');
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.workflow_transition/);
  // Archives Eduvora (003) and UrbanNest Living (005)
  assert.match(sql, /SET status = 'Archived'/);
  assert.match(sql, /10000000-0000-4000-8000-000000000003/);
  assert.match(sql, /10000000-0000-4000-8000-000000000005/);
  // Creates Vistara Living (006) with ₹4,50,000 retainer across Reddit, SEO, GEO/AEO
  assert.match(sql, /'Vistara Living'/);
  assert.match(sql, /"retainer_minor": 45000000/);
  assert.match(sql, /"Reddit Marketing": 15000000/);
  assert.match(sql, /"SEO": 17500000/);
  assert.match(sql, /"GEO\/AEO": 12500000/);
});

test('End-to-end content-dependent workflow: Content -> QC -> Revision -> AM -> Client -> Evidence -> Final QC -> Release', () => {
  let state = 'open';
  let details: Record<string, unknown> = {
    service: 'SEO',
    deliverable_type: 'SEO Articles',
    content_required: true,
    client_approval_required: true,
    stage: 'assigned',
    brief: { primary_keyword: 'how to choose a sofa' },
  };

  // 1. Writer starts work and saves draft
  let t = computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'save_draft',
    details,
    payload: { title: 'Sofa Buying Guide', body: 'Draft in progress' },
    actorId: 'u-writer',
    actorName: 'Content Writer',
    effectiveRole: 'content',
  });
  state = t.nextState;
  details = t.nextDetails;
  assert.equal(t.nextStage, 'in_progress');
  assert.equal(state, 'open');

  // 2. Writer submits content v1
  t = computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'submit_content',
    details,
    payload: {
      title: 'How to Choose the Right Sofa for Your Living Room',
      body: '## How to Choose a Sofa\n\nMeasure your living room doorway and seating area first. Look for kiln-dried solid wood frames, high-resilience foam cushions, and durable upholstery tailored for Indian homes. Compare seat depth, arm height, and warranty terms before purchasing online.',
    },
    actorId: 'u-writer',
    actorName: 'Content Writer',
    effectiveRole: 'content',
  });
  state = t.nextState;
  details = t.nextDetails;
  assert.equal(t.nextStage, 'awaiting_exec_qc');
  assert.equal(details.current_version, 1);
  assert.ok(details.ai_qc);

  // 3. Execution reviewer requests changes (requires comment)
  assert.throws(() => computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'exec_qc_rework',
    details,
    payload: { comment: '' },
    actorId: 'u-exec',
    actorName: 'Execution Lead',
    effectiveRole: 'department',
  }));

  t = computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'exec_qc_rework',
    details,
    payload: { comment: 'Add internal link anchor for Vistara Living modular sofas.' },
    actorId: 'u-exec',
    actorName: 'Execution Lead',
    effectiveRole: 'department',
  });
  state = t.nextState;
  details = t.nextDetails;
  assert.equal(t.nextStage, 'revision_required');
  assert.equal(state, 'rework');

  // 4. Writer resubmits v2
  t = computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'submit_content',
    details,
    payload: {
      title: 'How to Choose the Right Sofa for Your Living Room',
      body: '## How to Choose a Sofa\n\nMeasure your doorway and living room layout. Choose kiln-dried timber frames, 40-density foam, and pet-friendly upholstery. Explore modular sofa configurations and compare frame warranties before ordering.',
    },
    actorId: 'u-writer',
    actorName: 'Content Writer',
    effectiveRole: 'content',
  });
  state = t.nextState;
  details = t.nextDetails;
  assert.equal(t.nextStage, 'awaiting_exec_qc');
  assert.equal(details.current_version, 2);
  assert.equal((details.versions as unknown[]).length, 2);

  // 5. Execution QC approves -> Account Manager
  t = computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'exec_qc_approve',
    details,
    payload: { comment: 'All brief requirements met.' },
    actorId: 'u-exec',
    actorName: 'Execution Lead',
    effectiveRole: 'department',
  });
  state = t.nextState;
  details = t.nextDetails;
  assert.equal(t.nextStage, 'awaiting_am_approval');

  // 6. Account Manager approves -> Client Workspace
  t = computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'am_approve',
    details,
    payload: { comment: 'Aligned with Vistara Living strategy.' },
    actorId: 'u-am',
    actorName: 'Account Manager',
    effectiveRole: 'account_manager',
  });
  state = t.nextState;
  details = t.nextDetails;
  assert.equal(t.nextStage, 'awaiting_client_approval');

  // 7. Client approves -> Ready for Execution
  t = computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'client_approve',
    details,
    payload: { comment: 'Approved for publication.' },
    actorId: 'u-admin',
    actorName: 'Vistara Living (Sample)',
    effectiveRole: 'portal',
  });
  state = t.nextState;
  details = t.nextDetails;
  assert.equal(t.nextStage, 'ready_for_execution');

  // 8. Execution submits evidence -> Final QC -> Final AM Release -> Released to Client
  t = computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'submit_evidence',
    details,
    payload: { work_description: 'Published article & verified metadata', execution_notes: 'Sample internal evidence' },
    actorId: 'u-exec',
    actorName: 'SEO Specialist',
    effectiveRole: 'department',
  });
  state = t.nextState;
  details = t.nextDetails;
  assert.equal(t.nextStage, 'awaiting_final_qc');

  t = computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'verify_evidence',
    details,
    payload: { comment: 'Verified against SOW.' },
    actorId: 'u-lead',
    actorName: 'SEO Lead',
    effectiveRole: 'department',
  });
  state = t.nextState;
  details = t.nextDetails;
  assert.equal(t.nextStage, 'awaiting_final_am_release');

  t = computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'am_release',
    details,
    payload: {},
    actorId: 'u-am',
    actorName: 'Account Manager',
    effectiveRole: 'account_manager',
  });
  assert.equal(t.nextStage, 'released_to_client');
  assert.equal(t.nextState, 'approved');
  assert.ok((t.nextDetails.audit_trail as unknown[]).length >= 9);
});

test('Execution-only deliverable skips Content and completes via Evidence -> Verify -> Release', () => {
  let state = 'open';
  let details: Record<string, unknown> = {
    service: 'SEO',
    deliverable_type: 'Technical SEO Fixes',
    content_required: false,
    client_approval_required: false,
    stage: 'assigned',
  };

  let t = computeNextTransition({
    currentStage: resolveStage({ state, details }),
    currentState: state,
    action: 'submit_evidence',
    details,
    payload: { work_description: 'Fixed LCP & product schema JSON-LD', execution_notes: 'Validated before/after' },
    actorId: 'u-exec',
    actorName: 'Tech SEO Specialist',
    effectiveRole: 'department',
  });
  assert.equal(t.nextStage, 'awaiting_final_qc');

  t = computeNextTransition({
    currentStage: t.nextStage,
    currentState: t.nextState,
    action: 'verify_evidence',
    details: t.nextDetails,
    payload: { comment: 'LCP improved in sample audit.' },
    actorId: 'u-lead',
    actorName: 'Tech SEO Lead',
    effectiveRole: 'department',
  });
  assert.equal(t.nextStage, 'awaiting_final_am_release');

  t = computeNextTransition({
    currentStage: t.nextStage,
    currentState: t.nextState,
    action: 'am_release',
    details: t.nextDetails,
    payload: {},
    actorId: 'u-am',
    actorName: 'Account Manager',
    effectiveRole: 'account_manager',
  });
  assert.equal(t.nextStage, 'released_to_client');
  assert.equal(t.nextState, 'approved');
});
