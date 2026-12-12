> Historical Step 3 interface notes. Use the [V5.0 staging gates and migration order](SUTRAM-MASTER-ROADMAP.md) for all new work.

# Step 3 operational storage

## Current boundary

Prepared locally on feature/agency-pilot. No existing Supabase project was contacted for testing. The production account API and account pages keep their previous behavior unless SUTRAM_OPERATIONS is set to enabled in production account mode. The switch controls the app and API. Once installed, the database grants independently allow authenticated calls through PostgREST and Storage, subject to the policies and command checks. Switching the app off alone does not revoke database access.

The local rehearsal stays in its existing store. No automatic upload, seed or browser-data migration exists. Ask Sutram, Gemini, Brevo and the original operational modules are unchanged. This milestone prepares storage and service access. The secure account screens add project creation and activation plus list views for projects, assigned tasks, invoices and reports. Other writes are repository operations pending workflow-specific editors. No automatic sending, issuance or AI processing occurs.

## Approval gates and rollout

1. Obtain explicit approval naming the existing Supabase environment. Confirm backups, the migration ledger for 001 through 003, PostgreSQL 15 or later, Storage RLS and the absence of a bucket named sutram-operations. Inspect existing policies, grants and any custom default privileges. Do not rerun the baseline. Test on an isolated staging copy with synthetic users before changing a live environment.
2. Apply the four transactional scripts in supabase/production_migrations in numeric order. Stop on the first failure. 004 adds project relationships, work, history, audit and project-scoped client reads. 005 adds the finance ledger and worker. 006 creates a private bucket and policies on storage.objects. 007 exposes the checked command. Use a migration role permitted to manage Storage policies. Keep app outside the exposed API schemas.
3. Check the existing account isolation suite in supabase/tests, then verify the matrix below with real staging JWTs and private Storage objects. Use separate simultaneous sessions for the competing activation and billing tests. Test the original invitation flow with a mock transport. Do not send emails or use real records.
4. After validation, enable SUTRAM_OPERATIONS=enabled on the staging account server and restart it. Leave SUTRAM_AUTH_MODE and all other existing credentials and integrations unchanged. Verify the eight-section navigation and empty agency. The new operational API is available via the existing accounts wildcard route on both server adapters.
5. With separate scheduler approval, verify pg_cron availability and job-owner permissions. Apply supabase/optional/008_billing_cron.sql once. It schedules an internal draft check every 15 minutes. Inspect cron.job and cron.job_run_details and alert on errors. Repeated checks are safe. No worker sends outbox events.
6. If validation fails, disable the feature flag and pause the specific cron job. To disable direct API access as well, revoke authenticated EXECUTE on public.op_command and SELECT on operational tables and the balance view, and restrict operations bucket reads/writes with a reviewed corrective migration. Preserve rows and files. Do not drop schemas, revert unrelated policies or restore a backup over new records without a reviewed recovery plan.

## Repository and permissions

Use operationalRepository(agencyId) in src/data/operations.ts. list accepts collection, project, kind, mine and offset options. Page size is 100. write accepts command, data and project ID. Commands return the saved UUID. The server validates the Supabase session and passes the user JWT and public API key to the allowlisted PostgREST destination. No operational request uses service-role authorization.

| Action | Data and rules |
| --- | --- |
| Clients | Existing account client APIs and public.clients remain the source of truth. |
| project, status | Super Admin. Supply client_id and name, then status draft, active, hold or archived. app.project_limits is DBA-managed, keyed by agencies.plan. Trial defaults to three. Other plans have no limit until configured. Existing active work is preserved when a cap is lowered. |
| assign | Super Admin. Supply user_id, assignment and optional active. Assignment labels do not grant roles. Only the existing active membership can confer permissions. |
| work | Managers or administrators add sow, monthly_plan, task, dependency, backlog, report or historical records with title, optional parent_id, assignee, due_on and details. Monthly plans, reports and weekly_history/monthly_history require period_start. Administrator-attested history needs details.source. A new row preserves each snapshot. Only the administrator can publish a report. |
| evidence, QA | Use work with kind evidence, task parent_id and private file_id as the assignee. An independent QA user or administrator adds kind qa with the evidence parent_id and decision approved or rework. Only one decision per submission. |
| complete | Supply id for a dependency or backlog item. Manager completion of an attached dependency rechecks the project in the same transaction. |
| reserve | Use repository upload and download with contract, evidence, invoice or receipt. Authenticated private requests use an opaque object key and no upsert. PDF, PNG and JPEG up to 25 MB. A reservation alone cannot serve as a file. Review orphan reservations separately. |
| contract | Finance or Super Admin. Supply file_id, effective_on, optional ends_on and terms. Amendments must name the latest supersedes UUID and advance effective_on. Versions are immutable. Later versions supersede earlier ones by service date. Affected drafts enter review. |
| schedule | Finance or Super Admin. Supply contract_id, service_on, bill_on, phase (pre, post, setup, combined or milestone), optional installment, base_minor, gst_bps, tds_bps, credit_days and optional dependencies array. Enter one confirmed installment per row. Use a stable service date, phase and installment number across retries. No inference from unrelated operational tasks. |
| historical_invoice | Administrator-only import of a verified existing invoice. Same fields as a schedule, plus external_no, invoice file_id and verified=true. Historical invoices are client-visible. Never use this operation to issue a draft. |
| payment, verify_payment | Client Admin or Finance submits invoice_id, reference, paid_on, cash_minor, tds_minor and receipt file_id. A different Finance user or administrator reconciles by id. Pending payments do not reduce balances. Overpayment is rejected. |

Assigned employees see their own relevant work plus project scope and plans. Project managers, account managers and QA have wider project work access. Finance requires assignment or Super Admin authority. Clients see their own projects, published reports, historical invoices and authorized payment data. Agency audit access is limited to Super Admin. No operational data is included in server error responses.

Amounts use integer minor units. GST and expected TDS use independently supplied basis points on the base, rounded half up. Gross equals base plus GST. Outstanding equals historical gross less verified cash and verified TDS. Dates use agency local time. The initial configuration assumes two decimal currency units. No default tax rate or legal interpretation is inferred. New drafts are excluded from receivables. The outbox has one row per invoice and event. A future delivery worker must implement provider-side retry reconciliation before sends are permitted.

## Local verification and staging matrix

Run npm test and npm run build. Node tests run 001 through 007 in a disposable PGlite instance with pgcrypto, mocked auth identities and a minimal Storage catalog. API tests use synthetic fetch responses. The tests require no secrets or live Supabase connection.

- Confirm a new agency has no operational rows. As two agencies and two clients, verify cross-tenant filters, suspended users, revoked project assignments, unpublished reports and direct object access.
- Race two activations at two active projects. Only one can take the last slot. Check holds, resumes and a configured plan change.
- Race the scheduled check with completion of the final contractual dependency. Verify a single draft and Finance event. Confirm advances do not depend on other work. Review superseded drafts before any later issuance.
- Test authenticated MIME/size rejection, reading a private object, denied public access, overwrite and delete protection, and disabled account behavior through the real Storage gateway.
- Verify API schema cache, account role grants, project reads and private file transfer using real staging sessions. Check payment replay, TDS and history comparisons against synthetic expected data.

PGlite is single-session. It does not prove concurrent transaction behavior, hosted PostgREST, Storage HTTP enforcement, pg_cron execution or compatibility with uninspected changes in the existing Supabase environment.
