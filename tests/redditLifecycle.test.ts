import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { generate, template } from '../src/core/pilot.ts';
import { summarize } from '../src/core/portfolioMetrics.ts';
import { deliveryPulse } from '../src/core/pulse.ts';
import { askWorkspace } from '../src/core/operationalAnswers.ts';

test('isolated two-month Reddit client lifecycle: 5 threads + 25 comments/month, workflow, QA, delivery, reporting and finance', async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(async () => { await db.close(); });
  const run = async (sql: string) => {
    try { await db.exec(sql); } catch (e: any) { throw Error([e.message, e.detail, e.where, e.position].join(' ')); }
  };

  await run(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage;
    grant usage on schema auth,storage to authenticated,anon,service_role;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select current_user::text $$;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb);
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant all on storage.objects to authenticated,anon;
    create policy unrelated_legacy_policy on storage.objects for all using(true) with check(true);
  `);

  const dir = 'supabase/production_migrations';
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql') && !f.startsWith('008_')).sort()) {
    await run(readFileSync(`${dir}/${file}`, 'utf8'));
  }
  await run(readFileSync('supabase/candidates/016_team_directory.sql', 'utf8'));

  const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const [agencyId, clientId, projectId, contractId, contractFileId, wfId] = Array.from({ length: 6 }, (_, i) => id(i + 1));
  const [admin, redditCod, redditExec1, redditExec2, contentExec, accountMgr, opsLead, financeLead, financeExec, clientUser] =
    Array.from({ length: 10 }, (_, i) => id(100 + i));

  const as = async (user: string) => run(`reset role; set role authenticated; set request.jwt.claim.sub='${user}'`);
  const scalar = async (sql: string, params: unknown[] = []) => Object.values((await db.query(sql, params)).rows[0] as object)[0];
  const command = async (cmd: string, p: string | null, d: object) =>
    String(await scalar('select public.op_command($1,$2,$3,$4)', [agencyId, p, cmd, JSON.stringify(d)]));
  const rpc = async (cmd: string, d: any = {}, p = projectId) =>
    await scalar('select public.workspace_command($1,$2,$3,$4)', [agencyId, p, cmd, JSON.stringify(d)]) as any;

  // Users mirroring Opositive Reddit, Content, AM, Operations & Finance roles (no duplicate employees)
  const teamDefs = [
    [admin, 'Digvijay Singh', 'super_admin', 'Management', 'Super Admin'],
    [redditCod, 'Mohammed Atik', 'cod', 'Reddit', 'COD'],
    [redditExec1, 'Shailendra Singh Rathore', 'reddit_exec', 'Reddit', 'Executive+'],
    [redditExec2, 'Kalpit Sen', 'reddit_exec', 'Reddit', 'Executive+'],
    [contentExec, 'Ankita Sharma', 'content_exec', 'Content', 'Executive'],
    [accountMgr, 'Fatima Attari', 'account_manager', 'Account Management', 'COD Lead'],
    [opsLead, 'Pragya Jain', 'project_manager', 'Operations', 'COD Lead'],
    [financeLead, 'Finance Lead', 'finance_lead', 'Finance', 'Finance Lead'],
    [financeExec, 'Finance Exec', 'finance_exec', 'Finance', 'Finance Executive'],
    [clientUser, 'Validation Client Contact', 'client_admin', 'Client', 'Client'],
  ] as const;

  for (const [uid, name] of teamDefs) {
    const email = `${uid.slice(-4)}@synthetic.invalid`;
    await run(`
      insert into auth.users values('${uid}','${email}',now(),'{}');
      insert into account_profiles(user_id,name,email) values('${uid}','${name}','${email}');
    `);
  }

  // Isolated validation agency
  await run(`
    insert into agencies(id,name,legal_name,website,country,time_zone,currency,owner_user_id)
    values('${agencyId}','Opositive Validation','Opositive Synthetic','https://validation.invalid','IN','Asia/Kolkata','INR','${admin}');
  `);

  for (const [uid, name, role, dept, desig] of teamDefs) {
    const email = `${uid.slice(-4)}@synthetic.invalid`;
    if (role !== 'client_admin') {
      await run(`
        insert into agency_memberships(agency_id,user_id,role,department) values('${agencyId}','${uid}','${role}','${dept}');
        insert into employee_directory(id,agency_id,name,department,designation,work_email,source_key,user_id,service_groups)
        values('${uid}','${agencyId}','${name}','${dept}','${desig}','${email}','${email}','${uid}',array['${dept}'])
        on conflict do nothing;
      `);
    }
  }

  // Isolated validation client & project
  await run(`
    insert into app.onboarding_access values('${agencyId}',true,null,array['projects','catalogue','research','finance','reports']);
    insert into public.clients(id,agency_id,name,legal_name,website,industry,country,status)
    values('${clientId}','${agencyId}','Synthetic Reddit Validation Client','Synthetic Reddit Validation Client Pvt Ltd','https://reddit-validation.invalid','SaaS','India','Active');
    insert into client_memberships(agency_id,client_id,user_id,role) values('${agencyId}','${clientId}','${clientUser}','client_admin');
    insert into public.op_projects(id,agency_id,client_id,name,status) values('${projectId}','${agencyId}','${clientId}','Reddit Marketing · 2-Month Validation','active');
    insert into op_files(id,agency_id,project_id,category,object_key,uploader) values('${contractFileId}','${agencyId}','${projectId}','contract','${agencyId}/${projectId}/contract/${contractFileId}','${admin}');
    insert into op_contracts(id,agency_id,project_id,file_id,effective_on,ends_on,terms)
    values('${contractId}','${agencyId}','${projectId}','${contractFileId}','2026-10-01','2027-03-31','{"monthly_retainer_minor":6500000,"setup_minor":3000000,"gst_bps":1800,"threads_per_month":5,"comments_per_month":25}');
  `);

  // Assign existing team to project (no duplicate employees)
  await as(admin);
  for (const [uid] of teamDefs.filter(([, , r]) => r !== 'client_admin' && r !== 'super_admin')) {
    await command('assign', projectId, { user_id: uid, assignment: 'Team' });
  }
  await rpc('plan', { id: redditExec1, minutes: 480, skills: 'Reddit Marketing', days: '1,2,3,4,5' });
  await rpc('plan', { id: redditExec2, minutes: 480, skills: 'Reddit Marketing', days: '1,2,3,4,5' });
  await rpc('plan', { id: contentExec, minutes: 480, skills: 'Reddit Marketing, Content', days: '1,2,3,4,5' });

  // Generate Reddit Marketing workflow roadmap (5 threads + 25 comments/month)
  const tmpl = template('Reddit Marketing');
  const draft = {
    terms: { start: '2026-10-01', end: '2026-11-30' },
    services: [{
      ...tmpl.packages[0],
      service: 'Reddit Marketing',
      package: 'Standard',
      version: 1,
      items: [
        { name: 'Reddit Threads', qty: 5, frequency: 'monthly' },
        { name: 'Reddit Comments', qty: 25, frequency: 'monthly' },
      ],
      stages: tmpl.stages,
    }],
    strategy: 'Competitor subreddit analysis, authentic community participation and 5 threads + 25 comments monthly.',
    finding: 'Synthetic validation finding: target SaaS buyer communities identified.',
    verified: true,
    requirements: 'Weekly COD review, AI QA Gate and Client approval prior to execution.',
    priorities: ['Review audience questions and sentiment', 'Check community rules and disclosure'],
  };
  const generatedTasks = generate(draft);
  assert.ok(generatedTasks.length >= 10);

  await run(`reset role;
    insert into app.service_versions values('${agencyId}','Reddit Marketing',1,'[]',$$${JSON.stringify(tmpl.stages)}$$::jsonb,now());
    insert into app.project_workflows values('${agencyId}','${projectId}','${wfId}','${contractId}','Reddit Marketing',1,'{"name":"Reddit Marketing"}',$$${JSON.stringify(tmpl.stages)}$$::jsonb,now());
  `);

  const upload = async (category: string) => {
    const key = await command('reserve', projectId, { category });
    await run(`insert into storage.objects values('sutram-operations','${agencyId}/${projectId}/${category}/${key}')`);
    return key;
  };

  // Helper to create a deliverable task and optionally complete/QA/client-accept it
  async function createDeliverable(opts: {
    title: string; deliverable: string; qty: number; period: string; due: string; owner: string;
    outcome: 'approved_accepted' | 'approved_pending_client' | 'rework' | 'pending_qa' | 'open';
  }) {
    await as(admin);
    const tid = await command('work', projectId, {
      kind: 'task', title: opts.title, period_start: opts.period, due_on: opts.due, assignee: opts.owner,
      details: { deliverable: opts.deliverable, qty: opts.qty, frequency: 'monthly', skills: 'Reddit Marketing', minutes: 60 },
    });
    await run(`reset role;
      insert into app.workflow_occurrences values('${agencyId}','${projectId}','${wfId}','${opts.title.replace(/'/g,"''")}','${contractId}','monthly','${opts.due}','${tid}',60);
    `);
    if (opts.outcome === 'open') return tid;

    await as(opts.owner);
    const proofFile = await upload('evidence');
    const proofId = await command('work', projectId, {
      kind: 'evidence', title: `Synthetic proof: ${opts.title}`, parent_id: tid, file_id: proofFile,
      details: { synthetic: true, url: `https://reddit.com/r/synthetic/${tid.slice(-6)}` },
    });
    if (opts.outcome === 'pending_qa') return tid; // task is in 'complete' (Awaiting QA)

    await as(redditCod);
    if (opts.outcome === 'rework') {
      await command('work', projectId, { kind: 'qa', title: 'Needs revision', parent_id: proofId, decision: 'rework', details: { reason: 'Tone adjustment required' } });
      return tid;
    }
    await command('work', projectId, { kind: 'qa', title: 'AI + COD QA Approved', parent_id: proofId, decision: 'approved' });
    await as(admin);
    await rpc('share', { id: tid, file: proofFile });

    if (opts.outcome === 'approved_accepted') {
      await as(clientUser);
      await rpc('accept', { id: tid });
    }
    return tid;
  }

  // ---------------- MONTH 1 (2026-10): COMPLETED ----------------
  // Workflow stages: Business Research, Competitor & Keyword Analysis, Strategy, COD Approval, Content Req, Content Creation, AI QA
  const m1Stages = [
    ['Business & Audience Research', accountMgr],
    ['Competitor & Keyword Analysis', redditExec1],
    ['Reddit Strategy & Roadmap', redditCod],
    ['COD Approval & Content Requirements', redditCod],
    ['Month 1 Content Creation & AI QA', contentExec],
  ] as const;
  for (const [title, owner] of m1Stages) {
    await as(admin);
    const tid = await command('work', projectId, { kind: 'task', title, period_start: '2026-10-01', due_on: '2026-10-10', assignee: owner });
    await as(owner);
    const f = await upload('evidence');
    const pId = await command('work', projectId, { kind: 'evidence', title: `Synthetic evidence: ${title}`, parent_id: tid, file_id: f });
    await as(owner === redditCod ? admin : redditCod);
    await command('work', projectId, { kind: 'qa', title: 'Verified', parent_id: pId, decision: 'approved' });
  }

  // Month 1 Deliverables: 5/5 Threads + 25/25 Comments
  for (let i = 1; i <= 5; i++) {
    await createDeliverable({ title: `M1 Thread #${i}`, deliverable: 'Reddit Threads', qty: 1, period: '2026-10-01', due: '2026-10-20', owner: redditExec1, outcome: 'approved_accepted' });
  }
  for (let i = 1; i <= 25; i++) {
    await createDeliverable({ title: `M1 Comment #${i}`, deliverable: 'Reddit Comments', qty: 1, period: '2026-10-01', due: '2026-10-25', owner: i % 2 ? redditExec1 : redditExec2, outcome: 'approved_accepted' });
  }

  // Month 1 Monthly Report + Meeting MOM
  await as(admin);
  const today = (await rpc('view')).today;
  await rpc('report', { from: '2026-10-01', to: today });
  await command('work', projectId, {
    kind: 'report', title: 'Month 1 Monthly Report & Meeting MOM (Synthetic)', period_start: '2026-10-01', due_on: '2026-10-31',
    state: 'published', details: { mom: 'Reviewed 5/5 threads and 25/25 comments; approved Month 2 roadmap.', synthetic: true },
  });

  // ---------------- MONTH 2 (2026-11): ONGOING (86.67% = 26/30) ----------------
  // Threads: 4/5 delivered, 1 pending client approval
  for (let i = 1; i <= 4; i++) {
    await createDeliverable({ title: `M2 Thread #${i}`, deliverable: 'Reddit Threads', qty: 1, period: '2026-11-01', due: '2026-11-20', owner: redditExec1, outcome: 'approved_accepted' });
  }
  await createDeliverable({ title: 'M2 Thread #5 (Pending Client Approval)', deliverable: 'Reddit Threads', qty: 1, period: '2026-11-01', due: '2026-11-22', owner: redditExec1, outcome: 'approved_pending_client' });

  // Comments: 22/25 delivered, 1 pending revision (rework), 1 pending QA, 1 pending execution
  for (let i = 1; i <= 22; i++) {
    await createDeliverable({ title: `M2 Comment #${i}`, deliverable: 'Reddit Comments', qty: 1, period: '2026-11-01', due: '2026-11-24', owner: i % 2 ? redditExec1 : redditExec2, outcome: 'approved_accepted' });
  }
  await createDeliverable({ title: 'M2 Comment #23 (Pending Revision)', deliverable: 'Reddit Comments', qty: 1, period: '2026-11-01', due: '2026-11-25', owner: redditExec2, outcome: 'rework' });
  await createDeliverable({ title: 'M2 Comment #24 (Pending QA)', deliverable: 'Reddit Comments', qty: 1, period: '2026-11-01', due: '2026-11-26', owner: redditExec2, outcome: 'pending_qa' });
  await createDeliverable({ title: 'M2 Comment #25 (Pending Execution)', deliverable: 'Reddit Comments', qty: 1, period: '2026-11-01', due: '2026-11-28', owner: redditExec2, outcome: 'open' });

  // ---------------- FINANCE: SETUP, MONTH 1 & MONTH 2 ----------------
  // Setup: ₹35,400 (30,000 + 18% GST) -> Paid ₹35,400 -> Outstanding ₹0
  // Month 1: ₹76,700 (65,000 + 18% GST) -> Paid ₹40,000 -> Outstanding ₹36,700
  // Month 2: ₹76,700 (65,000 + 18% GST) -> Draft (Paid ₹0)
  await run(`reset role;
    insert into op_schedules(agency_id,project_id,contract_id,service_on,bill_on,phase,base_minor,gst_bps,tds_bps,credit_days,currency) values
      ('${agencyId}','${projectId}','${contractId}','2026-10-01','2026-10-01','setup',3000000,1800,0,15,'INR'),
      ('${agencyId}','${projectId}','${contractId}','2026-10-01','2026-10-01','pre',6500000,1800,0,15,'INR'),
      ('${agencyId}','${projectId}','${contractId}','2026-11-01','2026-11-01','pre',6500000,1800,0,15,'INR');
  `);
  await as(financeLead);
  await rpc('drafts'); // generates Setup, M1, M2 drafts

  const allInvoices = (await rpc('view')).invoices;
  assert.equal(allInvoices.length, 3);
  const preInvs = allInvoices.filter((i: any) => i.phase === 'pre').sort((a: any, b: any) => String(a.due_on).localeCompare(String(b.due_on)));
  const setupInv = allInvoices.find((i: any) => i.phase === 'setup');
  const m1Inv = preInvs[0];
  const m2Inv = preInvs[1];
  assert.equal(setupInv.gross_minor, 3540000);
  assert.equal(m1Inv.gross_minor, 7670000);
  assert.equal(m2Inv.gross_minor, 7670000);

  // Issue Setup + Month 1 (keep Month 2 as Draft)
  const setupPdf = await upload('invoice');
  await rpc('issue', { id: setupInv.id, file: setupPdf, number: 'SYN-SETUP-001' });
  const m1Pdf = await upload('invoice');
  await rpc('issue', { id: m1Inv.id, file: m1Pdf, number: 'SYN-M1-001' });

  // Pay Setup ₹35,400 (submitted by Client, verified by Finance Lead) & Month 1 ₹40,000
  await as(clientUser);
  const rSetup = await upload('receipt');
  const pSetup = await command('payment', projectId, { invoice_id: setupInv.id, file_id: rSetup, reference: 'SYN-UTR-SETUP', paid_on: today, cash_minor: 3540000, tds_minor: 0 });
  const rM1 = await upload('receipt');
  const pM1 = await command('payment', projectId, { invoice_id: m1Inv.id, file_id: rM1, reference: 'SYN-UTR-M1', paid_on: today, cash_minor: 4000000, tds_minor: 0 });

  await as(financeLead);
  await command('verify_payment', projectId, { id: pSetup });
  await command('verify_payment', projectId, { id: pM1 });

  // ---------------- VERIFY ALL VIEWS & METRICS ----------------
  await as(admin);
  const finalView = await rpc('view');
  const m1Delivery = finalView.delivery.filter((d: any) => d.due.startsWith('2026-10'));
  const m2Delivery = finalView.delivery.filter((d: any) => d.due.startsWith('2026-11'));

  assert.equal(m1Delivery.length, 30);
  assert.equal(m1Delivery.filter((d: any) => d.verified).length, 30); // 100%

  assert.equal(m2Delivery.length, 30);
  const m2Verified = m2Delivery.filter((d: any) => d.verified).length;
  const m2Accepted = m2Delivery.filter((d: any) => d.accepted).length;
  assert.equal(m2Verified, 27); // 26 delivered + 1 pending client approval (QA approved)
  assert.equal(m2Accepted, 26); // 4 threads + 22 comments = 26/30 = 86.67%
  assert.equal(((m2Accepted / m2Delivery.length) * 100).toFixed(2), '86.67');

  // Verify Month 2 pending states
  const m2Work = finalView.work.filter((w: any) => w.kind === 'task' && w.due?.startsWith('2026-11'));
  assert.equal(m2Work.filter((w: any) => w.state === 'rework').length, 1);
  assert.equal(m2Work.filter((w: any) => w.state === 'complete').length, 1);
  assert.equal(m2Work.filter((w: any) => w.state === 'open').length, 1);

  // Verify Finance balances
  const invAfter = finalView.invoices;
  const setupAfter = invAfter.find((i: any) => i.id === setupInv.id);
  const m1After = invAfter.find((i: any) => i.id === m1Inv.id);
  const m2After = invAfter.find((i: any) => i.state === 'draft');
  assert.equal(setupAfter.balance, 0);
  assert.equal(m1After.balance, 3670000); // ₹36,700
  assert.equal(m2After.gross_minor, 7670000); // ₹76,700 Draft

  // Verify Agency Pulse / Portfolio Metrics & Delivery Pulse & Ask Sutram
  const portfolioSummary = summarize([{ id: projectId, name: 'Reddit Marketing', status: 'active', view: finalView }], '2026-10-01', today, today);
  assert.equal(portfolioSummary.period.contracted, 60);
  assert.equal(portfolioSummary.period.verified, 57);
  const pulseRows = deliveryPulse(finalView.work, finalView.delivery, '2026-11-01', '2026-11-30');
  assert.ok(pulseRows.length > 0);
  assert.match(askWorkspace(finalView, 'What is outstanding?'), /36700\.00/);

  // Verify Client Portal isolation
  await as(clientUser);
  const portalView = await rpc('view');
  assert.equal(portalView.staff, undefined);
  assert.equal(portalView.invoices.length, 2); // Only issued invoices (Setup + M1), NOT M2 Draft!
  assert.equal(portalView.delivery.length, 57); // Verified items only (30 M1 + 27 M2)
});
