> Historical plan. [Sutram V5.0](docs/SUTRAM-MASTER-ROADMAP.md) supersedes this document.

# Sutram — zero-to-commercial release plan

## Baseline and decision
Use Sutram (the latest supplied code) as the implementation foundation; Growthocity product strategy as the product scope; ScopeGuard as optional feature research. Do not discard the working prototype. This package is a validated demo baseline, not production SaaS.

## End-to-end lifecycle
Lead capture → qualification → discovery → quote/proposal → contract approval → onboarding → SOW version approval → monthly deployment → resource assignment → execution → evidence → AI-assisted QA → human QA → client approval where required → authorized delivery → report → contract-based invoice → payment → renewal.

## Release backlog and acceptance gates
| Phase | Deliverables | Release acceptance |
|---|---|---|
| 0 Discovery | Interview agency roles; map current SOPs; benchmark time and defects; confirm billing/approval policies | Leadership signs off workflow and KPI baselines |
| 1 Demo | Existing onboarding, SOW, deployment, task/evidence, QA, dependencies, backlog, closure, finance, reporting, client portal; AI SOW and QA | Demo on synthetic data; 41 tests pass; live AI tested separately |
| 2 Production foundation | Shared Postgres, tenant membership, Supabase Auth, scoped RLS, private storage, server-side transactional commands, audit events, staging | Two separate agencies and clients cannot access each other's records; simultaneous edits safe; backup restore tested |
| 3 Delivery pilot | Migrate verified business rules; approvals linked to evidence revisions; scheduled jobs; client reporting; permission tests; Opositive pilot | 2–3 consented client projects, complete monthly cycle, measure baseline vs pilot |
| 4 Full lifecycle | CRM leads/deals/proposals, signed agreement handoff; scope change orders, approved extra work, time/cost capture; renewals | Won deal creates approved onboarding draft; out-of-scope work requires authorized change order; contract terms control billing |
| 5 AI intelligence | Workflow Auditor, scope sentinel, risk alerts, report drafts, resource suggestions, owner copilot | Human confirmation; grounded source references; evaluation set, AI usage limits and error handling |
| 6 Integrations | GA4, Search Console, email, Drive, accounting/payment providers; optional SEO data tools | OAuth tenant isolation, retries/idempotency, consent, reconciliation, no fabricated metrics |
| 7 Commercial SaaS | Tenant onboarding, subscriptions, entitlement and usage tracking, support/admin, legal/privacy, monitoring, accessibility | Security review, load and browser tests, incident and rollback playbooks, customer pilot acceptance |

## Production architecture (proposal)
Browser/Next.js UI → authenticated server/API → transaction services → tenant-scoped PostgreSQL; private evidence storage and short-lived download URLs. Separate AI worker/API receives only authorized minimum data. Queue/scheduler handles notifications and recurring plans. Server validates roles, project membership, tenant ID and state transitions on every operation. Existing SQL migrations must be reviewed and tested before use; do not expose service-role secrets. Never migrate the entire browser JSON into a shared publicly readable record.

## Roles
Owner/management: portfolio, risk and approvals. BDE: lead and proposal. AM: client, onboarding, SOW and requests. PM: plans, resources, blockers. Team lead: allocation. Executive: assigned work and evidence. QA: independent review. Finance: invoice and payment. Client admin: scoped approval and invoice access. Client viewer: scoped read-only. Admin: user and permission management. Enforce all permissions server-side.

## Required invariants
- Approved scope is versioned by effective period; past periods retain history.
- A monthly deployment is unique per project/month; quantities cannot be overallocated.
- Evidence is required before QA; rejected work is not counted; prohibit self-approval by default.
- Client acceptance and external release are distinct from internal QA completion. Require the contractual approval gate before publishing/delivery.
- Backlog carries remaining quantities once, preserving original period; closing locks the period; reopening is audited and cannot invalidate approved downstream work.
- Prepaid retainers follow agreed cycle; postpaid follow closure; milestone/T&M/change work requires contractual eligibility. Finance authorizes invoice issuance; no duplicate invoice/payment; use exact monetary arithmetic in production.
- AI drafts and flags; it does not approve scope, publish, or issue invoices.

## Proposed API boundaries
/auth and /memberships; /clients and /projects; /leads and /proposals; /sow versions and approvals; /deployments and allocations; /tasks and evidence; /qa and client approvals; /dependencies; /closures and backlog; /reports; /invoices and payments; /renewals; /ai jobs and evaluations. For state-changing calls use authorization, validation, idempotency where appropriate, and audit events.

## AI priorities
Existing demo: SOW extraction with source quote and confidence, blog QA with client-specific rules. Next: contract-aware scope requests (matching clauses and uncertainty), workflow audit (measured activity, not invented savings), verified report drafts, dependency follow-ups and workload recommendations. Later: client health, profitability forecasts and renewal intelligence. Do not expose funded demo AI endpoints to the public before authentication and quotas are implemented.

## Demo scenario
Synthetic client with 10 blogs, 50 backlinks, 20 technical recommendations and INR 150,000 retainer. Approve extracted SOW, deploy, assign one task, attach evidence, run QA, fix/review, demonstrate client approval and a dependency, reconcile remaining work, draft invoice and record synthetic payment. Demonstrate using different demo accounts; data remains local to one browser.

## Success metrics (targets, not results)
100% scope mapping/evidence completeness/backlog reconciliation/billing coverage for eligible work; 95%+ on-time delivery; measure QA effort, report prep, approval cycle and repeated rework against a pre-pilot baseline. Pricing hypotheses: INR 4,999 Starter (10 clients), INR 14,999 Growth (30 clients), Enterprise custom; QA and Workflow Auditor add-ons. Validate willingness to pay before launch.

## Known blockers
No deployed shared backend or real authentication; no real API credentials; SDK not installed in the validation environment (mocked AI tests passed); no live provider test, database migration test, browser E2E test or external deployment performed. CRM, renewals, workflow auditor and full commercial operations remain implementation work. Current demo accounts and data are fictional and insecure for real client use.
