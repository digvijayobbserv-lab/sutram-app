# Sutram implementation backlog

[Master roadmap and staging readiness](docs/SUTRAM-MASTER-ROADMAP.md) governs priorities. Earlier checklists below are historical context.

- [x] A. Inspect local checkpoint and staging API metadata. Add and test local 009 and 010 foundations. Keep hosted changes on hold.
- [x] A. Read-only hosted catalog and grant checks passed. Manual staging backup, checksums and isolated PostgreSQL 17 restore verified. See the [Milestone A recovery report](docs/MILESTONE-A-RECOVERY.md) for coverage, limitations and the approval gate.
- [x] B. Installed 004?007, 009 and 010 on staging in one transaction and verified tenant security, live gateway behavior, capacity races and financial reconciliation. [Hosted evidence](docs/MILESTONE-B-STAGING.md). Keep 008 and the application switch off pending separate approval.
- [x] C. Staging onboarding, trial and pilot entitlements, catalogue, contract review, research priorities and workflow approval. [Acceptance and limitations](docs/MILESTONE-C-STAGING.md).
- [ ] D. Connect employee capacity, recurring tasks, dependencies and approvals.
- [ ] E. Complete delivery metrics, finance automation and verified payment portal.
- [ ] F. Demonstrate one evidence-backed growth proposal without changing confirmed revenue.
- [x] G. Browser-test both isolated presentation scenarios and create the rehearsal restore tag.
- [ ] H. Keep later commercial and meeting capabilities deferred.

Hackathon-critical D/E/F workflows are demonstrated in the synthetic presentation; the broader milestone requirements remain in progress. See the [seven-minute walkthrough](docs/SUTRAM-V5-HACKATHON-WALKTHROUGH.md) and [acceptance record](docs/SPRINT-RECOVERY.md).

## Archived planning notes

# Sutram 2.0 — implementation backlog (use in VS Code Copilot / Antigravity)
Status: V4 is a local rehearsal only. All phases below are target requirements unless explicitly noted. Start from your actual latest Git branch; do not overwrite unshared website-autofill changes. Preserve official logo, red/black/white/silver theme, public pages, existing nine-step workflow. Implement one phase at a time, inspect actual code, show plan, test and commit; no fake success, no secret or private data in public assets. Stop if a dependency or security gate fails.

## Agency pilot priorities (12 December 2026)

These priorities supersede earlier showcase milestones. Preserve the previous simulation separately.

- [x] Preserve branding at sutram-pre-pilot-v1 and work locally on feature/agency-pilot.
- [x] Free Trial registration, empty agency, eight Super Admin sections and a configurable three-active-project cap in local operations. Secure accounts retain email verification and platform approval.
- [x] Step 3 local storage package prepared. See docs/STEP-3-OPERATIONS.md for the API, migration order, test coverage and review gates. Secure project creation and lists are behind the operations switch.
- [ ] Obtain separate approval for staging installation, run hosted access, concurrent activation, billing and Storage tests, then review scheduler enablement. Complete workflow-specific secure editors incrementally.
- [ ] Verify in staging the local Supabase migrations and isolation tests for clients, contracts, SOW, monthly plans, teams, tasks, dependencies, QA, evidence, billing schedules, invoices, payments, delivery history and client reports. Enforce the cap transactionally on activation and resumption. Test concurrent requests and agency/client boundaries. Obtain approval before applying migrations.
- [ ] Prioritize finance. Validate pre/post, split, setup, combined, milestone and amended billing on the backend. Run scheduled and dependency-triggered checks with duplicate protection. Keep advances independent of unrelated work. Draft, notify Finance, require approval or explicit auto-issue authority, number PDFs, publish to the correct portal and send authorized Brevo notices and reminders only.
- [ ] Verify anonymized INR billing cases with synthetic tests. Split 100000 equally at advance and service day 30 with 15 days credit and renewal review. Combine 30000 setup and 65000 recurring plus applicable taxes, resolve commencement conflicts, then bill after each 30 days with 15 days credit. Split 120000 plus 18% GST equally with 7 days credit, confirm the post date and exclude unapproved extras.
- [ ] Build ledger-based Finance filters by client, month and custom dates. Cover retainers, expected, pre/post, unbilled, blocked dependencies, invoiced, received, overdue, outstanding, TDS and renewals. Fix Send Payment with service period, dependencies, taxable amount, GST, TDS, payable, received, due date, balance, PDF and UTR/date/amount/receipt submission. Require verified reconciliation.
- [ ] Extract website and signed contract data only through authorized private processing. Include scans, tables, annexures, page evidence, missing terms and conflicts. Review client and legal details, dates, POCs, deliverables, quantities, costs, taxes, credit and approvals before generating SOW, weekly/monthly plans, teams and schedules. Never send private contracts or employee data to free-tier Gemini.
- [ ] Add reusable Reddit and SEO/GEO teams with strategy/COD, channel executives, writing, account management and lead, operations, client primary POC and finance lead/executive. Include outreach, backlinks and technical POC for SEO/GEO. Reuse identities and match approved staff by role, skills, availability and workload.
- [ ] Owner and authorized COD views need weekly, monthly and custom historical comparisons, verified imports, date-adjusted targets vs QA-approved work, overdue tasks, client/agency blockers, rework, backlog, workload and On Track / At Risk / Off Track status.
- [ ] Reuse Gemini with rules fallback for permitted research, planning, matching, dependencies, recovery, exceptions, summaries and reporting. Keep permissions, metrics, triggers and amounts deterministic. Follow the core pilot with GA4 and GSC.

No real onboarding, imports, outbound invitations, invoice sends, public deployment or remote pushes during this review.

## Current architecture checkpoint (2026-12)
- [x] Sutram is the independent product; Opositive is shown only in its separately initialized local simulation workspace, not in public/login branding or a fresh regular workspace.
- [x] Regular local workspace starts with zero agencies and no fictional operational data. First-run creates only a local Sutram Product Owner.
- [x] Optional local-only simulation store initializes Opositive from explicitly selected private JSON; includes five client aliases, simulated delivery/QA/finance records, fictional role/client accounts, sample-workspace access, local role switcher, and confirmed simulation-only reset.
- [x] Public login has Agency and Client entry points only; Product Owner setup/login uses a separate local-only route. Agency Super Admin and employees share Agency Login. Agency Master creates an empty agency and agency-scoped Super Admin.
- [x] Local agency/client IDs and normal UI scoping are rehearsal metadata only. Browser storage and JavaScript checks are user-controlled and do not provide secure tenant isolation.
- [x] Version 2-to-3 local storage migration backs up raw data before role conversion and regular-workspace fixture cleanup; corrupt or unsupported data is surfaced rather than overwritten.
- [x] Employee directory rows, account links and task assignments use stable employee IDs. Imports do not activate accounts; HR simulation excludes linked real directory accounts.
- [x] The selected Opositive local workspace can import its private roster as JSON, CSV or XLSX, with header mapping, editable preview and duplicate review; other agencies do not receive that private roster. Imports stay in browser-only directory staging and do not create login accounts or employee performance records.
- [x] Agency/client website research is an optional server-side local-rehearsal feature. Extracted suggestions include source evidence, are editable, and leave unsupported values blank. Employee directory data is not sent to the model.
- [x] Contract extraction requires per-operation consent; commercial values remain unverified references with source quotes. Task allocation suggestions are calculated locally and require manager review.
- [x] HR performance preview calculates only from fictional simulation accounts; the private employee directory is excluded. Sample identities no longer use "Demo" as their visible names.
- [x] Draft finance examples and payment examples stay in the local simulation store, are labelled simulated, and have no send or collection side effects.
- [ ] Contract source gap: supplied pilot JSON contains client alias/service/task name/team/quantity fields only. No contract-mapping file was present in the named private/planning folders; missing legal terms, dates, amounts and currency remain unpopulated.
- [ ] Production backend remains a separate unverified phase: Supabase Auth, server authorization, tenant-scoped schema, database-enforced default-deny policies/storage, and two-agency/two-client negative tests must all pass before importing real data.
- [ ] Platform subscription billing must remain a separate ledger from agency-to-client invoicing; no platform billing is implemented in rehearsal.
- [ ] Product Owner agency plan/status management is local metadata only; production subscription billing and platform settings are not implemented.
- [ ] HR is a local fictional preview only; production HR, integrations, and some agency modules remain roadmap items. Do not represent them as operationally complete until implemented and tested.

## Phase A: secure Supabase accounts (implemented 2026-12-10; staging verification pending)
- [x] Backup copy of the project and a git baseline taken before changes. The legacy unsafe SQL was moved to `supabase/legacy_drafts/` so `db push` cannot apply it.
- [x] Fixed a blocking defect in `001_saas_accounts.sql`: the tenant FK in `employee_client_access` had no matching unique key.
- [x] `002_phase_a_auth_isolation.sql`: default-deny column grants, invitation acceptance for new and existing users, registration expiry and claim, last-Super-Admin guard, account audit log.
- [x] `003_server_role_grants.sql`: newer Supabase projects give the server secret key no table access by default. Grants only the reads, inserts and column updates `server/accounts.ts` performs; no DELETE/TRUNCATE; no access to payments or `employee_client_access`.
- [x] SQL isolation test suite: two agencies and three clients, run in a rolled-back transaction.
- [x] Account API: `/me`, registration claim and reject, accept, Employee Master list, staging invite allowlist, sign-in links for existing users, client listing for employees, audit events, support for new-format Supabase keys.
- [x] Production account screens: Agency and Client sign-in, separate Product Owner route, password reset, agency registration with AI website research, Agency Master review, Employee Master import, invitations, client invitations.
- [x] Removed obsolete fictional defaults: no shared `demo1234` password for new local accounts; new local employee codes use `EMP-`. Existing stored records and the Opositive presentation store are unchanged.
- [x] Tests: account API, auth client and account screen render tests added; full suite passes.
- [ ] **Run `supabase/tests/phase_a_isolation_test.sql` on the staging project.** Record date and project ref here.
- [ ] **Complete the two-agency walkthrough** in SUPABASE-STAGING-SETUP.md step 9 with test inboxes only.
- [ ] Phase B: MFA for privileged roles, an audit viewer, login for the AI endpoints. Phase C: move operational modules to tenant-scoped tables.

## Phase 1 — Core Architecture and Data Cleanup
- [x] Public sign-in is limited to Agency Login and Client Login. Agency Super Admin is agency-scoped; the Product Owner route is separate and not linked from public login.
- [x] Fresh regular workspace stays empty; local first-time setup creates only a Product Owner. The optional Opositive presentation store remains separate.
- [x] Schema v2 → v3 backs up the raw storage value before migration, converts legacy roles, assigns stable employee IDs, removes recognized fictional regular-workspace accounts/directory rows/projects and linked simulation records, and preserves unrelated user-created records.
- [x] The synthetic operational seed is isolated under `tests/fixtures` and is no longer included in the frontend build; regular startup uses only the blank database factory.
- [x] Employee Master IDs link explicitly to accounts and task assignments; roster imports do not create accounts. Actual private roster contents were not loaded or added to source/build assets.
- [ ] Production authentication, server authorization, durable database, and database-enforced tenant isolation are not part of this phase and remain unverified. Browser-side filtering is not security.
- [ ] Legacy SQL drafts still contain obsolete role names and unsafe global Super Admin assumptions. Do not execute them; redesign and verify them as part of the production backend phase.
- Rollback: preserve both the active value and `sutram.local.v5.backup.v2`; restore the raw backup only while running a compatible pre-v3 app, because this app will migrate v2 again on load.

## V4 local onboarding automation update
- [x] Employee file parsing and preview are browser-local; imported data is separate from authentication and employee login activation.
- [x] Website research and contract extraction return evidence-backed suggestions for human review; no missing facts are fabricated. Contract data sharing requires explicit per-operation consent.
- [x] Allocation recommendations use department/role eligibility, declared skills, current workload, deadlines and available capacity; recommendations are not automatic assignments.
- [x] User-facing sample identities and simulation notices are distinct from real employee performance records. "Demo" is removed from regular page headings, dashboard copy and visible employee names.
- [x] Phase 1 verification: 67 tests, build, import consistency and synthetic seed checks pass. Browser checks verified the public two-choice login, separate Product Owner setup, zero agencies after setup, empty agency registration and agency-branded dashboard using synthetic data.
- [x] Prior local onboarding checks also verified Opositive-only CSV/XLSX preview, duplicate detection, CSV save/persistence without account creation, and narrow-screen table scrolling.
- [ ] Production identity, persistence, authorization and tenant isolation remain unimplemented; do not use browser storage or client-side filtering as a security boundary.

## P0 — Rehearsal and data hygiene [partial V4 implementation]
- [x] New blank browser namespace; no automatic old demo seed. Prior workspace preserved. Keep seed in tests only.
- [x] Private five-client local initialization with task-derived simulated SOW, deployment, task states, dependencies, QA/evidence, reports, approvals, backlog, draft invoices and fictional client logins.
- [x] Optional one-client Artoreal import; duplicate client alias is rejected.
- [x] Preserve the 88 roster records and 18 original department labels in local directory staging only. Task owners are fictional test users; imported employees receive no accounts or performance outcomes.
- [ ] Review email ownership, employee IDs, reporting lines, BGC/CAT/SGV responsibilities and role grants; no automatic identity provisioning. Remove all demo-only buttons from production build. Separate sandbox and live environments; audited export and explicit reset only for sandbox.
- Acceptance: regular startup remains zero records; demo initialization is separate, one-time and persistent; repeated initialization never overwrites; each client test account sees only its own project; demo invoices stay Draft; private roster is never promoted into accounts or HR metrics.

## P1 — Secure production multi-tenant foundation (not implemented)
- Agency table, memberships, departments, role templates, permission grants, employee and client profiles, client-project and staff assignment links. All business records carry agency_id, scoped foreign keys. Platform admin separate from agency owner; no broad default data access; audited support access.
- Supabase Auth invitations, verification, reset, MFA for privileged roles, disabled users/session revocation; explicit client admin/viewer roles. RLS default deny on every table and private storage, server-side authorization and restricted columns; no service keys in browser. Separate confidential contracts, HR data, and finance fields. Validate API and AI tool calls too. Agency switcher only for actual memberships.
- Database migrations, transactional API/repository, audit trail, backups/restore, retention, export/delete, access review, privacy/security agreement, approved AI subprocessors. Stage migration from browser with validation and rollback.
- Acceptance: test two agencies, two clients, department-specific CRUD, unauthorized direct URL/API/storage/AI queries all denied; persistence across browsers; no local demo password or state in production.
- Current local `agencyId`/`clientId` fields and browser-side filters are not database controls and do not satisfy this phase.

## P2 — Employee and client master / role workspaces
- One agency directory, 18 Opositive teams configurable for any agency; department/designation/system role separate; verified emails, approved reporting manager, skills, capacity, leave, work schedule, client mapping. HR and Finance least privilege. Client invite/link with own brand(s), approved reports/tasks/evidence/dependencies/invoices according to client role. New agency blank, not Opositive by default. Agency admin sets branding.
- CRM lead pipeline, proposal/SOW, sales handover, client renewal, intake request and change request. Multi-brand/multi-site support (Novo, Tempsens).
- Acceptance: company with several projects appears once in Client Master; client users cannot see another company; actual staff import idempotent with preview/review, no credentials invented.

## P3 — Contract and website intelligence (PDF opportunities 1–3)
- Secure upload PDF, scans OCR when needed, malicious content as untrusted data, page citations, confidence, review diff and missing fields. Prefill nine-step onboarding, preserve entered values. Parse legal party, term, currency, line items, frequency, quantity ranges/min/max, exclusions, dependencies, evidence criteria, fees, taxes, additional spend, renewal and conflicts. Keep original immutable, versions and amendments. Never infer missing signed quantities or dates. Contract status historical until confirmed.
- Website URL safe research, verify brand/entity, competitor suggestions, target audience, services and proposed SOW separated from signed obligations. SSRF protection, redirect/DNS validation, timeouts, rate limit, no private URLs.
- Acceptance: six supplied contract scenarios represented in private fixtures; missing data remains null; scanned Tempsens review; Sunsure conflicting term flagged; Novo multi-brand/currency; human approves before activation. Current local pilot JSON does not contain these contract fields.

## P4 — Monthly operations and smart capacity allocation (PDF opportunities 4–6)
- Scheduled deployment drafts from approved scope + original-month backlog, idempotent jobs, agency timezone, configurable draft day. Quantity/range/hour/one-time/weekly/quarterly models, no duplicate backlog. Tasks, dependency graph, due dates, time estimates, skills, working hours, holidays, leave, WIP limits, approved client and department membership. Capacity = available hours minus reserved hours. Prefer eligible least-loaded team member with skill fit; explain suggestion, manager approves; no suitable owner -> unassigned queue. Rebalance with approval and record change. No employee ranking from demo or sensitive characteristics.
- AI task brief with approved client guidelines, target keywords and available GSC data; separate evidence/completion criteria.
- Acceptance: insufficient capacity leaves unassigned; concurrent allocations cannot overbook; re-run doesn't duplicate; user may override with reason.

## P5 — QA, dependencies and closure (PDF opportunities 7–12)
- Verify live URL/link/anchor/rel attributes, permitted page inspection; indexed status only when authorized URL Inspection or verified data is available. File/screenshot evidence version and hash; no fake URLs. AI pre-check vs criteria, AI score/rework suggestions; human final decision, reviewer not own assignee except approved documented exception. Least-busy authorized QA queue and SLA reminders.
- Dependency reminders/escalation, draft client follow-up with blocked units/tasks, original ETA and revised ETA, client confirmation, pause clock only for documented approved blocked intervals. Month-end draft comments with planned vs completed, pending QA, backlog/reasons; human reconciliation and closure. Scope Sentinel detects change requests, approved add-on quote before out-of-scope work.
- Acceptance: only human-QA-approved units count; blocked/reopened/rejected work never counted; dependencies not double counted; all outbound messages approved.

## P6 — Financial engine (PDF billing)
- Keep two separate ledgers: platform subscription billing vs agency-client billing. Neither ledger may read/write the other's invoices or transactions. Client billing includes contract-specific currency, fee schedules, prepaid/postpaid, issue/due date, tax, prorating, credits, extra scope, media spend separately classified, approvals, payment reconciliation and aging. Schedule auto drafts, invoice numbering transactional, idempotency per agency/client/project/period/charge; finance reviews/raises, send only authorized. Taxes/e-invoice rules verified by accountant. Do not generate based on expired or simulation records. Configurable reminders and pause flags; human handles disputed or consequential changes.
- Acceptance: duplicate runs don't duplicate invoice; postpaid follows approved contract/closure; Novo NZD, Tempsens fee change, Sunsure adjustment with client-delay exception, Godrej media spend, Artoreal actuals; no unauthorized release.

## P7 — Analytics, task-to-impact evidence, reporting (PDF opportunities 13–16)
- Project Settings > Integrations > GA4 / GSC, read-only OAuth with verified property selection; encrypted tokens server-side per agency/project, revoke/disconnect, scheduled data sync, retries, last sync and data coverage. GA4 property ID and GSC exact site property; never use other clients' property. Add LinkedIn/Ads/CRM later as relevant. No credentials in browser. Use source URLs, query/date filters, aggregation, currency, baseline and after window; retain immutable snapshots.
- Task impact record: task ID, approved evidence, affected URL/query/channel, publish date, hypothesis, KPI, pre/post comparable windows, measured results, changes, confounders, seasonality, attribution confidence. No causal claim from before/after alone; distinguish output, observed outcome, causal evidence. Missing data marked unavailable; no fabricated results. Reports draft weekly/monthly, 6 sections (executive overview, approved delivery, pending/backlog, dependencies, KPI impact, next plan), AM review and publish. Nightly anomaly alerts with thresholds/sample size and action suggestion; AI narratives with citations. Client portal impact timeline and downloads.
- Acceptance: a client can see its approved report and evidence only; baseline zero handled; no attribution without sufficient data; report reproducible from source snapshots. GA4/GSC OAuth test only after user authorizes account.

## P8 — HR performance and recognition (human decision only)
- People & Culture dashboard: task delivery, agreed ETA, on-time rate, missed ETA with reason, QA first-pass rate, workload, task complexity, approved client dependencies, leave, and data completeness. Compare similar work/roles; no raw quantity rankings across roles; show own employee correction/review workflow and restricted access. No sensitive/private traits; no automatic disciplinary, promotion, salary or award decision. Employee of the Month nominations from validated work plus manager/HR review, not AI ranking. Production HR must exclude simulation records.
- Local preview acceptance: fictional employee workload, task completion, ETA, QA and department rollups; human nomination/review/selection workflow; private imported employee directory is excluded. Production acceptance remains unimplemented.

## P9 — AI assistants and executive intelligence (PDF opportunities 17–21 cross-cutting)
- Client assistant answers from approved own-company data only. Ask Sutram natural-language questions via allowlisted scoped read functions, no arbitrary SQL, source records, permission checks at every query; safe prompts, no secret/PII leakage, cost quotas and audit. Project health with explanation/next action, contract risk, scope creep, workload risk, forecast based on verified data. Human action approvals; no automated posting or engagement manipulation.
- Acceptance: hostile prompt and cross-tenant question cannot leak data; missing source -> no answer; assistant not allowed to approve QA/invoices or send messages autonomously.

## P10 — Commercial launch and differentiators
- Subscription plan entitlements, trials, usage metering, payment provider/webhooks with signature validation, agency onboarding, feature flags, private white-label portal/domain, accessible mobile UI, notification preferences, integrations catalog, public security/privacy/terms pages, help centre, SLA support, import/export, dashboard customization. Role-specific shortcuts, command search, in-product onboarding, profitability/time tracking, client health/renewal, capacity forecast, template marketplace (optional), integrations with accounting and collaboration tools.
- Staging/prod separation, CI/CD, security review, tenant isolation integration tests, E2E browser tests, load/restore tests, dependency scanning, alerts, incident response, billing/AI budget caps, pilot feedback, commercial acceptance. Publish only sanitized demonstration; real contracts and employees never public.
- Acceptance: first agency onboarded securely, subscription and entitlements tested, 2nd agency isolated, finance validates invoices, real analytics consent verified, backup restore demonstrated, privacy/security checklist signed off.

## Prompt to use per phase
You are the senior engineer for my existing Sutram project. Read this backlog and the existing source, tests and migrations; implement ONLY phase [PHASE ID] and its acceptance tests. First report the current architecture, already working features, gaps and planned changes. Preserve original Sutram branding, business rules and existing routes. Never overwrite confidential data or invent live outcomes. Keep real data out of dist and Git. Request approval before destructive migration or external action. Use actual test results, build, browser verification if available, and show modified files, configuration, remaining limitations and rollback steps. Do not mark any phase complete unless its acceptance tests pass. Do not move to the next phase without review.
