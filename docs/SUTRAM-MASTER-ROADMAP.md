# Sutram V5.0 master roadmap

13 December 2026 · Authoritative product direction and Milestone A readiness record

Sutram helps agencies run delivery, automate operations and grow revenue. One product serves commercial trials, authorized pilots and paid accounts. This document supersedes earlier plans where they disagree. The implementation backlog tracks execution. The Step 3 document describes the earlier repository and API interface. Its original four-script rollout predates this readiness review.

## Milestone A decision

**Hold hosted changes.** The local baseline was a clean feature/agency-pilot at 79b0a52. All four prior restore tags were present. This review adds migration candidates 009 and 010 without editing 001–008. No new configuration, hosted writes, cron jobs or real agency imports.

### Staging evidence

Read-only HTTPS requests used the locally configured staging project. PostgREST requests selected zero rows. No identities, row data, credentials or project identifiers were recorded.

| Observation | Interpretation |
| --- | --- |
| Agencies including plan, clients, agency memberships and registration requests including reviewed_at returned 200 | Consistent with portions of 001 and 002. This does not prove the full installed schema. |
| Reading the account audit relation returned 403 / 42501 | Consistent with the insert-only service grant in 003. No writes were attempted. |
| supabase_migrations profile returned 406 / PGRST106 | The API does not expose the migration ledger. Installed versions and checksums remain unverified. |
| op_projects, op_invoices and op_files returned 404 / PGRST205 | Absent from the current REST schema cache. Check the catalog before assuming missing tables. |
| Direct bucket metadata returned 400. Authorized bucket listing returned 200 and no matching bucket. | The proposed bucket name was available at inspection time. Existing object policies and grants remain unknown. |
| No configured database connection, linked CLI project or management access available in this session | PostgreSQL version, extension and role ownership, RLS definitions, cron, backups and restore readiness remain unverified. |

The existing REST credentials are sufficient for these limited checks. Do not expose internal schemas through PostgREST to expand them. Use a read-only database connection and Dashboard or management access through approved secure tooling. No secrets in chat, source or reports.

### Compatibility and execution gates

1. Confirm the target is staging. Compare the installed ledger and actual catalog to 001–003 including manually applied SQL. Check PostgreSQL 15+ for the invoker balance view, pgcrypto, composite foreign keys, trigger ownership, RLS, grants and API schema exposure. Confirm app is private. Review the existing platform-owner management policies and service-role client paths before accepting access to confidential profiles. Existing broad client reads change in 004.
2. Check the last successful backup, retention, recovery point and recovery time objectives. Validate an isolated restore and separately verify private object recovery. Record who can restore. Do not proceed with missing recovery evidence. Inspect existing active client/project counts and subscription state. Never automatically grandfather a tenant into a pilot or delete over-cap records.
3. Obtain explicit staging migration approval. Verify each script against the catalog. Skip installed versions. Use an explicit allowlist of 004 → 005 → 006 → 007 → 009 → 010, with 001–003 verified prerequisites. Never apply legacy drafts or run a wildcard that includes 008. Keep operational access disabled during installation. Account for direct authenticated RPC grants in 007 even when the app switch is off. Use an isolated maintenance window and prevent user traffic until the cap migration and permissions are validated.
4. In staging, test two agencies and clients, disabled profiles, revoked roles and project assignments, unauthorized writes, direct RPCs and actual Storage policies with synthetic accounts. Race concurrent client creation, activation, holds, bulk imports and reactivation against the last available slot. Verify capacity controls are restricted to the Product Owner. Confirm schema cache refresh and server responses. Verify concurrent billing checks and dependency events create a single draft and notification. Verify taxes and payment replay. Run staging tests before enabling the account feature switch.
5. Stop on any failure. Roll back the failing open transaction. Keep completed migrations and data intact, restrict direct access if required and review a forward repair or tested recovery. No automatic rollback of existing records. The app switch alone is insufficient to revoke database permissions.
6. Optional 008 requires independent authorization, pg_cron checks, job owner review, monitoring and an explicit stop procedure. It schedules draft checks only. No automatic sending, issuing, publishing, payments or deployment.

### Architecture and readiness

| Reusable capability | Local preparation and remaining work |
| --- | --- |
| Supabase Auth, agency memberships, employee directory, client accounts, RLS, private Storage and operational API | Retain user-scoped RPCs, tenant foreign keys, private files and audit. Verify actual hosted roles. Keep simulation storage separate. |
| 004 project slots and existing trial UI | 009 adds transactionally serialized client and project capacity. Commercial Trial allows one active client. An active Product Owner with an active profile can authorize a pilot of up to three. Projects retain their separate plan default of three on Trial, with per-agency overrides. Paid client limits are optional. Downgrades preserve records and block new starts at capacity. No assumption that the local demo enforces hosted client limits. |
| 005 ledger, 006 file policies, 007 commands and optional 008 | Preserve effective-dated terms, private evidence and receipts, draft uniqueness, reconciliation and outbox. The ledger handles explicit confirmed installments. Automatic contract interpretation, final issuance, delivery workers and live scheduling remain pending. |
| Research, website analysis, contract intelligence, execution planning, allocation, QA, calculations, report drafts and Ask Sutram | Reuse existing modules through authorized service adapters. Do not treat browser data as production records. Keep Gemini and Brevo settings unchanged. Never submit confidential contracts or employee data to unapproved services. Clearly distinguish offline rules from live AI. |
| 010 private foundations | Versioned service packages and ordered stage graphs, project-specific purchased scope tied to a contract, recurring occurrence identities, dated skills and capacity, research and KPI observations, evidence references and opportunity estimates. No browser grants or feature endpoints. These structures do not implement a scheduler, approval flow, evidence verification or AI workflows. |

Local verification used synthetic PGlite fixtures including the existing migrations, mocked Auth and Storage, API tests and an isolated Edge rehearsal. Single-session tests cannot certify concurrent behavior. Stage ordering requires prerequisites to precede consumers. Recurrence keys must be deterministic across retries and shared services. Future commands must validate task kind, template version immutability, reviewer authority, uploaded evidence provenance and cross-project scope before enabling access.

## Delivery sequence

### B · Controlled staging activation

Use the gates above. No production activation. Require a separate decision before any scheduler activation.

### C · Entitlements and AI onboarding

Extend private Product Owner controls with explicit audited authorization, trial dates and extensions, module and AI allowances, paid capacities and monthly, annual and enterprise options. No hardcoded prices or gateway. Keep subscription charges separate from client billing. Expired accounts retain authorized read-only access and scoped export, with mutations and new automation paused. Suspended or revoked accounts must not regain access through export. Resolve subscription state and plan precedence before enforcement.

Retain Overview, Projects, Team, My Tasks, Finance, Reports, Integrations and Settings. Keep client intelligence and opportunities inside existing detail screens. Maintain one employee identity across projects. Use website and private signed documents for onboarding. Provide approved private extraction for scans, tables and annexures, redaction, page references, conflicting terms and manual review. Never activate unconfirmed scope or expired rates.

Start with Reddit Marketing, SEO, GEO and AEO. Separate editable service packages, add-ons, skills, KPIs and workflow templates from purchased contract snapshots. Generate reviewable strategies from confirmed scope, approved SOPs and evidence. Include discovery, strategy, creation, QC, required approvals, authorized publishing, monitoring and reporting. Respect community rules and disclosure. No deceptive participation. Merge shared search work and exclude unapproved services.

Centralize observations by client through its projects. Record source, observed and recorded times, evidence, review, confidence and freshness. Cache approved findings with access-aware refresh and trace versions. Separate interpretations from measurements. Missing observations stay missing. Treat retrieved content as untrusted input. Validate provider output, measure usage and cost, and preserve deterministic fallback.

### D · Team and execution

Add authorized skills, hours, leave and review authority. Recommend only active assigned staff within available capacity. Support strategy/COD, channel executives, writers, account management, operations, client POCs and finance. Add outreach, backlinks and technical POCs where purchased scope requires them. Require review before activating a generated workflow. Support deterministic one-time, daily, weekly, monthly, quarterly, event and ad hoc work. Validate dependencies, block only affected tasks, retain rework and original backlog dates, and keep execution, QA and financial authority separate.

### E · Delivery and finance

Finance is the primary business priority. Keep date-adjusted internal work, QA-approved contractual delivery, measured KPI achievement and invoice eligibility distinct. Provide owner, COD, manager and employee views with weekly, monthly and custom comparisons, workloads, dependency ownership and recovery suggestions. Import only verified history.

Support advance, post, split, setup, combined, milestone, recurring and amended billing. Apply contractual dependencies only. Show confirmed retainers, expected and unbilled amounts, blocked drafts, renewals, issued invoices, collections, outstanding, overdue and TDS by client and period. Calculate in exact units. Require authorized approval or explicit policy before numbered PDFs, private portal publication and approved notifications. Replace misleading payment actions with receipt, reference, date and amount submission. Only independent verified reconciliation reduces balances.

### F · Basic Growth Intelligence

Deliver one evidence-backed upsell before the hackathon. Compare purchased scope with proposed upsell, cross-sell or renewal scope. Use reviewed observations, competitor gaps, timing, capacity and approved prices or clearly editable estimates. Track uncertainty, monthly incremental revenue, cost, contribution, margin and annual potential. Avoid invented metrics, probabilities or guaranteed outcomes. Support identified, review, pitch ready, pitched, negotiation, won, lost and hold. Draft a pitch for authorized review only. A won opportunity is not confirmed revenue. Require documented acceptance and an effective amendment before changing delivery or future billing.

### G · Presentation

Demonstrate the one-client commercial restriction and a separately authorized three-client pilot in the same app. Prepare two distinct synthetic Reddit histories and leave the third slot for live synthetic SEO/GEO onboarding. Exercise split, combined and post billing, conflicting dates and renewal checks without hardcoded customer data. Include assignment, QC, approval, historical comparisons, finance, portal, Ask Sutram and one growth pitch. Provide isolated role switching, resettable synthetic data, presentation links, fallback labels, sample documents, a tested 6–8 minute walkthrough and a restore tag.

### H · Later commercial expansion

Keep GA4/GSC, workforce planning, advanced HR, meeting actions, consent-based live assistance, calendar, expanded services and subscription payments in the backlog. No implementation in Milestone A.
