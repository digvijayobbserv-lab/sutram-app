# Milestone B · Controlled staging activation

13 December 2026 · sutram-staging · Free Plan · implementation baseline cfc708a

**The six approved migrations are installed on staging.** The scheduler and application operations switch were left off. No production deployment, invitation, invoice issuance, payment, client onboarding or external notification was performed. This record updates the historical readiness decisions without changing the V5.0 roadmap.

## Preflight and transaction

The previous backup was accessible with matching SHA-256 hashes. The hosted migration ledger, public columns, policies and security-definer function fingerprints matched the preflight baseline. No over-cap Trial agencies or unexpected subscription states were detected by the checks. A new backup was taken immediately before activation and independently restored on a loopback-only PostgreSQL 17 instance. Its normalized SQL and role exports matched the previous capture. Both archive hashes and user-only permissions were rechecked after activation. The isolated instance stopped.

The recovery directory is `%LOCALAPPDATA%\SutramRecovery\staging-2026-12-12T19-34-37-010Z`. See [recovery coverage](MILESTONE-A-RECOVERY.md). This is a pre-activation snapshot. It is not a backup of subsequent changes.

The Codex Supabase MCP connection remained read-only. A separate masked local login used the staging PostgreSQL endpoint with verify-full TLS. The allowlist was pinned to SHA-256 hashes and rehearsed on an isolated restore. One outer transaction replaced the six individual transaction boundaries, with schema ledger entries and rollback-only synthetic validation inside it. Existing account writes on the affected core tables were locked during installation. PostgreSQL transactional visibility prevented API users and direct sessions from using partially installed operational tables or grants. No existing account sessions were terminated.

| Hosted ledger version (UTC) | File |
| --- | --- |
| 20261212193513 | 004_project_operations.sql |
| 20261212193514 | 005_billing_ledger.sql |
| 20261212193515 | 006_private_files.sql |
| 20261212193516 | 007_operational_commands.sql |
| 20261212193517 | 009_independent_capacity.sql |
| 20261212193518 | 010_workflow_foundation.sql |

Versions are ordered identifiers generated from the transaction start. All six hosted source fingerprints matched the local files after line-ending normalization. The original three entries remained intact. No 008 entry, cron extension or cron schema was present. Do not rerun these migrations or use a wildcard migration command.

## Verification evidence

- The [transactional security checks](../supabase/tests/milestone_b_security.sql) exercised two agencies, two clients, an employee, an agency administrator, an independent Product Owner and a disabled profile under authenticated database roles. They verified tenant and client boundaries, published report visibility, team assignment and revocation, owner-only pilot authorization, capacity limits and file permissions. All synthetic SQL changes rolled back to a savepoint before commit.
- Independent catalog checks found RLS on all 11 operational tables, no direct authenticated table writes and no anonymous operational table access. All 26 security-definer functions checked in public and app had pinned search paths and denied anonymous execution. Eight private app tables had no tested client grants. There were 36 public policies and seven Storage policies.
- PostgREST recognized the new resources and denied anonymous reads with HTTP 401 and PostgreSQL 42501. Authenticated API calls using temporary test identities succeeded in their own agency. A second agency could neither read nor change the first agency's projects. An existing token lost project, write and file access when its account profile was disabled.
- Storage reported a private sutram-operations bucket with a 25 MiB limit and three allowed MIME types. The authorized upload and download matched byte for byte. The same existing object was denied to another tenant, an anonymous request and the public endpoint.
- Two competing trial client inserts resulted in one success and one capacity rejection. Competing starts at two active projects yielded exactly three active projects. One client owned multiple projects. These were concurrent requests, not a sustained load test.
- A synthetic advance drafted independently of a pending dependency. A project-scoped worker call, completion event and retry yielded exactly two drafts and two Finance events across the pre and post installments. Each gross amount was 7,080,000 minor units from 6,000,000 plus 18% GST. No cron job ran.
- A separate synthetic historical record and receipt exercised payment reconciliation. Pending submission left the full gross outstanding. Self-verification failed. Only one of two competing independent verifications succeeded. Cash of 6,480,000 and TDS of 600,000 minor units reconciled the balance to zero. No real funds moved.
- The gateway test removed only its generated files, fixture data, tenants and test identities. Independent read-only checks confirmed no matching test accounts or agencies and empty operational projects, invoices, payments, outbox, audit and private bucket. Provider-level security and request logs may remain.
- Local regression suite passed 146 of 146 with zero skips. The build produced 62 modules.

## Operating boundaries

The database is active on staging. Direct authenticated access is governed by grants, RLS and checked commands even while the application switch is off. Client and employee checks used authenticated SQL role contexts, while cross-tenant, disabled-profile, finance and file checks also exercised live HTTP requests. No full browser workflow with hosted operational data was enabled. Before real onboarding, review legacy platform-owner client management access, finish workflow authorization and UI integration, and arrange an updated recovery point. Do not restore over staging or activate 008 without separate approval.

For a future authorized staging retest, execute the SQL security test inside an explicit outer transaction with stop-on-error, ending with ROLLBACK. It uses a savepoint and requires staging fixture privileges. Never run it in autocommit mode. The historical Phase A fixture assumes multiple Trial clients and predates the new capacity rules.
