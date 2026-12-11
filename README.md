# Sutram — Independent Agency Operations Platform

*Sutram* (सूत्रम्) is Sanskrit for "thread" and "formula": the one thread that runs from a client's Scope of Work through tasks, QA and month-end closure to the invoice.

Sutram runs a digital-marketing agency's monthly delivery cycle end to end. Projects are onboarded with a versioned Scope of Work (SOW). Each month is deployed and split into tasks for Team Leaders and Executives. Evidence is required before QA approval, and month-end closure carries unfinished work forward as backlog. Clients follow their projects in their own portal, and finance tracks agency-to-client invoices and payments.

> **The regular local workspace starts with zero agencies and zero operational records.** An optional local-only demo initializer creates a separate Opositive showcase store after an authorized presenter selects the private pilot and employee files. Demo data is never added to the regular workspace automatically.

---

## 1. Quick start

Requires **Node.js 22.18 or newer** (it runs TypeScript natively). The browser app has no npm dependencies. The AI endpoints (SOW extraction and AI QA Gate) use the Anthropic SDK, so run `npm install` once.

```bash
npm install                      # Anthropic SDK for the AI endpoints
export ANTHROPIC_API_KEY=sk-...   # or `ant auth login`; without it the rest of the app still works
npm start            # builds to dist/ and serves http://localhost:5173
# or
node scripts/build.mjs && node scripts/serve.mjs
```

| Command | What it does |
|---|---|
| `npm run build` | Compiles `src/**/*.ts` to `dist/js` (type stripping) and copies `index.html` and `styles.css` |
| `npm run serve` | Static server for `dist/` with security headers (CSP, nosniff). Port comes from `PORT` or the first argument, defaulting to 5173 |
| `npm test` | Runs the unit and integration tests (`node --test`) |
| `npm run seed:check` | Validates the fictional test fixture; it does not seed the application |
| `node scripts/check-imports.mjs` | Checks that every named import matches an export (a stand-in for a type checker) |
| `node scripts/gen-permissions-sql.ts` | Regenerates the legacy `supabase/legacy_drafts/002_role_permissions.sql` from the permission matrix |

**Deploying:** `dist/` is a static site. Upload it to any static host (Netlify, Vercel static, S3 + CloudFront, nginx). The app uses hash routing, so no rewrite rules are needed.

**Netlify (drag and drop):** run `npm run build`, open https://app.netlify.com/drop, sign in, and drag the `dist` folder onto the page. The build copies a `_headers` file into `dist/`, so Netlify sends the same security headers as `scripts/serve.mjs` (CSP, nosniff, no framing) plus `X-Robots-Tag: noindex` to keep the demo out of search engines. To publish an update, open the site in Netlify, go to **Deploys**, and drag the new `dist` folder onto it. The link stays the same.

**Netlify (from Git):** `netlify.toml` sets the build command (`npm run build`), the publish folder (`dist`) and Node 24, so connecting the repository is enough.

Local rehearsal data lives in that browser's `localStorage`; it is not shared, backed up, or safe for real employee, client, contract, or billing data.

## 2. Local rehearsal and optional simulation

The regular workspace still starts blank. In local development, open `#/product-owner/login` to create the Sutram Product Owner account once, using a test email and unique test password. This does not create an agency. The Product Owner can register agencies from **Agency Master**; each registration creates an empty agency workspace and an agency-scoped Super Admin account. Agency Super Admins and employees use the same public **Agency Login**.

On `http://localhost` or `http://127.0.0.1`, the separate local presentation environment is available at `#/presentation`. Select authorized private pilot and roster JSON files there; it is not linked from public login. The initializer stores presentation data under `sutram.local.demo.v1`, separately from the regular workspace. The imported roster is directory staging only and never creates employee login accounts. Client aliases are taken from the pilot `brand` field; legal company names from its `name` field are not retained in the presentation store.

The supplied pilot schema contains each client's service and task names/teams/quantities, but no contract ID, signed dates, currency or fees. No separate contract-mapping file was present in the named private or planning folders. Missing contract details are not invented; historical references remain unverified. Simulated billing stays separate from agency-to-client operational invoices, and no invoice is sent or payment collection initiated. Artoreal is a separate optional one-client import; its JSON must use the same schema with `brand` set to `Artoreal`.

Once initialized, the presentation route opens the saved workspace. The profile menu offers a local simulation role switcher and **Reset local simulation** with confirmation; reset clears only the separate presentation storage key, not the regular workspace. Changes persist across refreshes. Local test accounts use `demo1234` for presentation only; never use it for production or a real account.

Presentation controls require an HTTP localhost host and are unavailable on a public host. This is a user-interface/runtime gate in a browser-only prototype, not a production security boundary. Do not load private data into a public browser, hosted site, build artifact or repository. Browser storage is unencrypted and accessible to the user of that browser.

The public login page has exactly two entry points: **Agency Login** and **Client Login**. Sutram Product Owner login and first-time setup are separate at `#/product-owner/login`, available only on local development hosts, and are not linked from public login. Local passwords are stored in browser data and are not production credentials. The browser application still uses local rehearsal authentication and storage. A server-side Supabase account API and a standalone tenant-scoped schema baseline are under development, but production login, account-management UI, and persistence for the operational modules are not connected. Do not treat the API foundation as a launch-ready SaaS system.

### Versioned local data migration

The regular workspace storage schema is version 3. Opening version-2 data first writes an untouched backup to `sutram.local.v5.backup.v2` (a numeric suffix is used if that key already exists), then migrates roles, adds stable employee IDs, and removes recognized fictional accounts, directory rows, projects and dependent simulation records from the regular workspace. User-created records not identified as fixtures are retained. The separate presentation store is not cleaned by this migration. Corrupt, incomplete, unsupported or un-backupable data is surfaced and left unchanged; the app does not silently replace it with an empty seed.

For rollback, stop using the migrated workspace and preserve a copy of the active storage and backup. Restore the exact raw backup value to `sutram.local.v5` only while running a compatible pre-migration application build; opening the restored version-2 data in this build will migrate it again. The migration does not delete the backup. Do not apply this browser-storage procedure to production data.

## Local roster import, research and task recommendations

- **Employee Master:** In the selected Opositive local workspace, an authorized manager can import the private roster as CSV, XLSX or JSON into separate employee-directory staging. Parsing stays in the browser. The screen detects likely headers, lets the manager remap columns and review/edit rows, and identifies duplicates before import. Existing login accounts are not created, activated or changed by roster import. Other agency workspaces do not receive the private Opositive roster. Do not upload employee records to an AI service.
- **Agency and client research:** On local development, a user can request research from an agency or client website URL. The server endpoint fetches public pages and sends the page content for structured extraction to the configured AI provider. Suggestions include source quotes/evidence, remain editable, and must be reviewed before saving; unsupported information stays missing rather than being invented. A research or logo failure is shown to the user, and manual entry remains available. The feature requires the server endpoint and `ANTHROPIC_API_KEY`; static hosting without the endpoint cannot perform research.
- **Contract extraction:** Contract contents are sent to the configured AI provider only after the user explicitly accepts the per-operation consent prompt. Extracted commercial terms are historical, unverified references, not confirmation of current agreements. Review source quotes and edit values before saving. Extracted client currency is not yet used by the local invoice workflow, which still uses agency currency.
- **Task allocation:** Recommendations are deterministic and calculated locally from active eligible accounts, department/role, declared skills, current open workload, deadlines and available capacity. They are suggestions for a manager to review or change, not automatic assignments or generative AI decisions. Unknown skills/capacity are identified as unknown. Imports do not provision accounts.

These are local rehearsal capabilities, not production services. Browser storage and browser-side authorization remain user-controlled; they do not provide durable storage or secure tenant isolation. Website research and contract extraction must not be used with confidential material unless the user has reviewed and accepted the configured provider's data terms.

## AI QA Gate

**QA → AI QA Gate tab.** Paste a blog post (or upload a `.txt`, `.md` or `.html` file), pick the project and optionally the task, and run the gate. Claude (`claude-opus-5-5`) scores the post out of 100 against:

- the **brief**: client, industry, audience, objectives, the deliverable's completion criteria, task notes and an optional target keyword;
- the client's **brand rules** (new `Project.brandGuidelines` field, seeded for sample clients; the project's Account Manager can save edits from the gate);
- five criteria: brief alignment, brand rules and voice, SEO basics, structure and readability, accuracy and claims risk.

It returns a verdict, a score per criterion, issues quoted from the post with a suggested fix for each, and what works. **A human still decides**: the score is advice, and only the QA reviewer's Approve / Rework / Reject changes the task. The reviewer can open the review with the AI's fixes pre-filled as comments, the review dialog shows the latest AI score, and the queue has an AI score column. Every run is saved (`db.aiQaChecks`) and written to the activity log.

*Load sample draft* fills in a fictional AutoNova post that breaks several of AutoNova's sample brand rules, which makes a useful presentation example.

| Piece | File |
|---|---|
| Prompt, JSON schema, validation, result clean-up (shared) | `src/core/aiQaGate.ts` |
| Claude call (structured output, refusal fallback, error mapping) | `server/qaGate.ts` |
| Endpoint `POST /api/qa-gate` (local, rate-limited to 10 per minute per IP) | `scripts/serve.mjs` |
| Endpoint on Netlify | `netlify/functions/qa-gate.mts` (set `ANTHROPIC_API_KEY` in the site's environment variables) |
| UI | `src/pages/qaGate.ts`, review dialog and queue in `src/pages/qa.ts` |
| Tests (fake Claude client, no key needed) | `tests/aiQaGate.test.ts` |

The API key stays on the server. A static host without the endpoint (for example Netlify drag-and-drop of `dist/`) shows a clear message instead of a result. The endpoint has no login of its own, like the rest of this demo, so don't leave a public deployment with a funded key running unattended.

## AI client onboarding (showdown workflow)

One guided flow from a signed contract to assigned, reviewable work:

**Website URL + signed contract (PDF/DOCX)** → client research → contract analysis → structured SOW → monthly execution plan → recommended owners → admin approval → tasks assigned → employee dashboard → QA → client report.

- **Run it:** `npm run showdown`, then open http://localhost:5174/tool.html. The server runs in local-rehearsal mode on port 5174, and the Supabase setup is not touched.
- **Start:** Dashboard → **Onboard New Client** (or Projects → Onboard New Client). Sample contract: `samples/contracts/brightpaw-signed-seo-agreement.pdf` (or `.docx`). It is fictional; regenerate it with `scripts/make-sample-contract.ps1`.
- **Document reading:** text is extracted on the server (`server/documentText.ts`, no dependencies). Encrypted or scanned PDFs and old `.doc` files are refused with a clear message.
- **No invented facts:** every extracted value carries its source quote and a confidence level. Missing or conflicting terms are listed under "Needs human review", and all fields can be edited before planning.
- **AI on/off:**
  - With `ANTHROPIC_API_KEY` set in `.env` and `@anthropic-ai/sdk` installed (`npm install`), Claude reads the contract, profiles the website and researches competitors with web search. AI answers are kept only if their quote is found in the source, and competitors only if their link appears in the search results.
  - Without both, an evidence-based rules extraction runs. It is labelled as such, and industry, audience and competitors are left for a person to fill in.
- **Allocation:** owners are recommended from Employee Master data: department, designation, skills, industry experience, current workload, weekly capacity, other client assignments and QA-verified history (scored only once a person has 3+ approved tasks). Every pick shows its reasons and can be changed.
- **Approval is atomic:** "Approve & assign work" creates the client, approves the SOW, deploys the month, raises client dependencies, assigns the tasks and stores the signed contract, all in one step. If any step fails, nothing is saved.
- **Sample delivery team:** on a new agency with no staff, "Add sample delivery team" creates 13 fictional people (`@sample-team.sutram.invalid`, password shown once) for rehearsal. No email is sent.
- **Client reporting:** a new weekly or monthly report is drafted from QA-approved tasks and their evidence links, open work and client dependencies (`src/core/reportDraft.ts`). Performance metrics are not invented and stay manual.

## 3. Architecture

```
index.html ─ styles.css ─ dist/js/app/main.js (ES modules, hash router)
src/
  core/      types.ts (agency/client ID metadata) · permissions.ts (local role checks) · calc.ts (business math) · util.ts
  data/      store.ts (browser repository + atomic transactions) · services.ts (local mutations) · queries.ts (local read filters) · empty.ts (blank production store)
  app/       core.ts (UI state, event delegation, toasts) · shell.ts (layout, nav, search) · files.ts (IndexedDB uploads) · main.ts (routing + guards)
  ui/        html.ts (auto-escaping templates) · components.ts · charts.ts (SVG) · icons.ts
  pages/     one module per area (dashboard, projects, onboarding, sow, deployment, tasks, qa, dependencies, backlog,
             closure, reports, finance, admin, clients, clientPortal, hr, login)
supabase/legacy_drafts/   Legacy, unsafe schema drafts; never apply
supabase/production_migrations/   Phase A account schema (apply in order to staging)
supabase/tests/   SQL isolation test suite (rolled back after each run)
tests/                 calc.test.ts (unit) · workflow.test.ts (integration through the services)
```

**Layers**
- **Local rehearsal authorization.** Every normal mutation goes through `src/data/services.ts`, which applies role checks, validation, audit entries, and notifications. Browser code is user-controlled and these checks are not a security boundary.
- **Atomic transactions.** `transact()` runs each operation on a draft copy and commits only if it succeeds, so a failed batch allocation or a month closure that fails halfway changes nothing.
- **Local read filters.** `queries.ts` applies role, agency and client filters to normal UI paths. Browser filtering is not secure tenant isolation and does not replace database row-level security.
- **Storage adapter.** `StorageAdapter` (`LocalStorageAdapter` in the browser, `MemoryAdapter` in tests) is the single seam for swapping in Supabase.
- **Security headers.** The page is served with a strict Content-Security-Policy (`script-src 'self'`, no inline scripts), and every value rendered into HTML is escaped by the `html` tagged template.

### Why not Next.js + Supabase in this build
The local rehearsal is a **zero-dependency TypeScript application**. The Supabase SQL files are legacy, unexecuted drafts and are not a tenant-safe production schema. Do not apply them as-is. The production backend phase must design and verify Supabase Auth, tenant-scoped foreign keys, server-side authorization and database-enforced default-deny policies before real data is loaded.

## 4. Business workflow (walkthrough)

1. **Onboard (Account Manager → Management).** Projects → *New project*. The 9-step wizard covers basic info, contacts, team, services, SOW deliverables, competitors, commercials, review and submit. Management approves, which activates the project and approves SOW v1. Activation is refused while required data is missing (contacts, AM, SOW, a Team Leader for each SOW team, commercials).
2. **SOW versions.** Changes create a draft version (v2, v3 …) with a change note and an *effective from* month. Approval supersedes the previous version without rewriting past months.
3. **Monthly deployment.** Drafts are generated automatically on the configured day (Settings) or manually. **A** = SOW deliverables (planned qty can differ from contract only with a reason), **B** = previous backlog, **C** = ad hoc work with a reason. A month can be deployed only once per project.
4. **Allocation (AM → Team Leader → Executive).** Each deliverable is routed to its team's leader, who splits it among executives (for example 20 backlinks as 4 × 5). The allocation dialog shows each person's current workload. Over-allocation is blocked, and a batch either succeeds whole or not at all.
5. **Execution and evidence.** Executives move tasks through the statuses (In Progress, Blocked, On Hold). Submitting for QA requires evidence that matches the deliverable: a live URL, a document, or a before/after pair. Files up to 10 MB are stored in the browser's IndexedDB. The same URL cannot be counted on two tasks.
6. **QA.** Approve (criteria checkbox required), Reject or Request rework (reason required). Every round is recorded. Reviewing your own work is refused unless Super Admin enables the documented self-approval exception and the reviewer records a reason.
7. **Dependencies.** These can be internal, client, technical, third-party or access dependencies, each with an owner, expected date, impact and ageing. Client-visible ones appear in the client portal, where the Client Admin can respond. Resolving a dependency unblocks its linked tasks.
8. **Month-end closure.** The reconciliation shows Planned + Previous backlog = Total workload; QA-approved; Remaining; and %. Closing freezes a snapshot and creates backlog items that **keep their original month**. Open tasks move onto those items, so no quantity is ever counted twice. Months close in order. **Reopening** is limited to Management or Super Admin, needs a justification, and is refused once work has been approved against the carried backlog.
9. **Backlog.** The backlog list shows original month, ageing and carry history. Cancellation or scope adjustment needs AM or Management approval and a reason, and the remaining quantity can never go below zero.
10. **Reports.** Weekly and monthly reports go from draft to published. Clients see published reports only. A CSV summary can be downloaded.
11. **Billing.** Prepaid projects are invoiced in advance; postpaid projects only after the month is closed. Invoice numbers are unique, with at most one active invoice per project per month. Payments can be partial, outstanding = total − payments (never negative), overpayment and duplicate references are refused, and invoices age into overdue buckets.
12. **Client portal.** Overview, monthly deliverables, completed work (URL evidence only), dependencies, approvals, reports, documents, invoices (Client Admin only), settings and notifications.

## 5. Completed features

| Area | Status |
|---|---|
| Public Agency and Client login; separate local Sutram Product Owner route | Done (local rehearsal only) |
| First-run Product Owner setup; zero agencies or operational data by default | Done |
| Agency Master and Register Agency workflow | Done (browser-local records only) |
| Agency-scoped Super Admin and client portals, local permission checks, route guards | Done (not production authorization) |
| Login with local sample accounts; portal separation; deactivated users blocked | Replaced by explicit local accounts |
| Role-aware dashboard: 12 KPIs, 7 charts, 6 tables; management dashboard | Done |
| Projects (table and card views, filters, CSV), 9-step onboarding, approval | Done |
| Project workspace with 13 tabs | Done |
| Versioned SOW | Done |
| Monthly deployment A/B/C, variance reasons, no duplicate months, auto-draft | Done |
| Tasks: table, grouped, kanban and calendar views; status workflow; bulk allocation; no duplicate allocation | Done |
| Mandatory evidence (URL / file / before-after), upload to IndexedDB | Done |
| QA approve / reject / rework, history, self-approval exception | Done |
| Dependencies with ageing, escalation, client response | Done |
| Backlog with original month, carry history, approved adjustments | Done |
| Month-end closure: reconciliation, snapshot, carry-forward, authorized reopen | Done |
| Weekly and monthly reports, publish, client view | Done |
| Billing: invoices, payments, outstanding and ageing, prepaid/postpaid generation | Done |
| Employees, users, teams, roles matrix, activity log, settings | Done |
| Notifications: de-duplicated, per-type preferences, automated reminders | Done |
| Global search (Ctrl K), CSV export on every data table | Done |
| Reset local simulation data | Available with confirmation; affects the separate local store only |
| Unit and integration tests | Run with `npm test` |
| Tenant IDs in local agency/client data models | Added as metadata; not database enforcement |
| Version 2-to-3 backup-first data migration and fixture cleanup | Implemented; see rollback instructions above |
| Synthetic operational seed fixture | Isolated under `tests/fixtures`; excluded from the frontend build |
| Tenant-scoped Supabase account schema and RLS (Phase A) | Implemented with an SQL isolation test suite; **awaiting a run on the staging project** |
| Supabase Auth sign-in, agency registration, Product Owner review, Employee Master, invitations, client login (Phase A) | Implemented in production account mode; awaiting staging verification |

## 6. Production backend: Phase A (secure accounts), awaiting staging verification

Phase A adds a secure account foundation behind `SUTRAM_AUTH_MODE=production`. **Follow [SUPABASE-STAGING-SETUP.md](./SUPABASE-STAGING-SETUP.md)** to create and connect a staging project. With the default `SUTRAM_AUTH_MODE=local` (or with no account API, as on a static host), the browser rehearsal runs exactly as before and its stored data is not touched.

### What Phase A provides

- **Database** (`supabase/production_migrations/`, applied in order):
  - `001_saas_accounts.sql` creates agencies, agency and client memberships, the Employee Master (kept separate from logins), registration requests, invitations, and the platform subscription ledger.
  - `002_phase_a_auth_isolation.sql` adds:
    - default-deny column grants, so browser sessions can't change tenant keys or login links, and `owner_user_id` isn't readable;
    - invitation acceptance for new and existing users;
    - registration expiry (48 hours) and verification;
    - a guard that keeps at least one active Super Admin;
    - an account audit log.
  - `003_server_role_grants.sql` gives the server secret key only the reads, inserts and column updates the account API performs, with no delete or truncate.
- **Isolation tests** (`supabase/tests/phase_a_isolation_test.sql`): two agencies, three clients and nine fictional users, run in a transaction that is rolled back. They cover cross-tenant reads and writes, privilege escalation, anonymous access, invitation acceptance and expiry, registration claims and the Super Admin guard.
- **Account API** (`server/accounts.ts`, served at `/api/accounts/*` locally and on Netlify):
  - verifies the caller's Supabase token on every request, then checks agency or client membership and that the profile is active;
  - has endpoints for `/me`, registration and claim, Product Owner activation and rejection, Employee Master list and import, invitation draft, send, revoke and accept, role and status changes, and client list and create;
  - uses the service key only on the server.
- **Invitation safety:** creating an invitation only saves a draft. Email is sent only on an explicit **Send**, only to addresses in `SUTRAM_INVITE_ALLOWLIST`, and links expire after 24 hours. People who already have a Sutram login receive a sign-in link instead of a new-account invite.
- **Screens** (`src/pages/account.ts`, `src/data/authClient.ts`):
  - Agency and Client sign-in, a separate Product Owner sign-in route, and password reset;
  - agency registration with optional AI website research, email verification and the email-link landing page;
  - Agency Master review;
  - for each agency Super Admin: Employee Master import (CSV, XLSX or JSON), invitations, and clients and client invitations.
- **Not yet in production mode:** projects, tasks, QA, dependencies, closure, reports and billing still use browser storage, so they are not offered in production account mode. They move to tenant-scoped tables in Phase C.

### Configuration and provisioning

All steps are in [SUPABASE-STAGING-SETUP.md](./SUPABASE-STAGING-SETUP.md): creating the project, SQL order, the isolation test, Auth URL, email and password settings, `.env`, creating the Product Owner, and the end-to-end walkthrough. Never run `supabase/legacy_drafts/`. Those files were moved out of `supabase/migrations/` so `supabase db push` can't apply them. Don't import real employee, client or Opositive data until the isolation tests and the two-agency walkthrough have passed on staging.

The local server loads a root `.env` file. `SUTRAM_AUTH_MODE` defaults to local rehearsal outside a Netlify context. A server in production mode without complete Supabase configuration fails closed and shows sign-in as unavailable, rather than falling back to browser accounts.

### Rollback

Set `SUTRAM_AUTH_MODE=local` (or remove `.env`) and restart; no data is migrated. Each Phase A change is a separate git commit, and the pre-Phase-A copy is in `..\Sutram_V4_Local_Rehearsal_VSCode_BACKUP_2026-12-10_pre-phase-A`. Staging contains only test data and can be deleted and recreated. For a live database, use a reviewed forward migration and the provider's backup and restore, never ad-hoc `DROP` statements.

### Next phases

1. **Phase B:** MFA for privileged roles, an account audit viewer, and login for the AI endpoints.
2. **Phase C:** move every operational table and API to tenant-scoped IDs, default-deny RLS, composite foreign keys, storage policies and server authorization. Stage migration from the browser with validation and rollback.
3. Separate platform subscription billing from agency-to-client invoices. Add payment provider and webhook processing only after finance and security review.
4. Only after independent review, register Opositive through the normal flow and import its data into that agency. Keep the Opositive employee roster and pilot-client files separate.

Environment variables are listed in `.env.example`. **Never** put the Supabase service-role key in frontend code or in any `NEXT_PUBLIC_*` variable.


## AI SOW extraction

Upload a client's Scope of Work (PDF, TXT or MD, or pasted text) and Claude (`claude-opus-5-5`) lists the deliverables. Find it under **Projects → a project → Scope of Work → Propose change → Extract from SOW document**, or in onboarding step 5.

1. The browser sends the file to `POST /api/ai/sow-extract` (`server/sowExtract.ts`). The API key never reaches the browser.
2. Claude returns structured JSON: each deliverable with the quantity *as written*, its period (per week, per month, per quarter, one-time, over the contract), team, evidence type, a verbatim source line and a confidence level, plus open questions for the client.
3. Plain code (`src/core/sowPlan.ts`) converts periods into monthly quantities and builds the monthly plan. Every conversion it guesses is shown as a note under the row.
4. The account manager reviews, unticks anything wrong, previews 6 months of the plan, and loads the rows into the SOW editor. Saving and management approval work as before.

Monthly deployments now respect frequency: quarterly deliverables are planned in the first month of each quarter of the SOW version, one-time deliverables only in its first month.

**Setup:** `npm install`, then `ANTHROPIC_API_KEY=sk-ant-... npm start`. On Netlify, deploy from Git (the function is in `netlify/functions/sow-extract.mts`) and set `ANTHROPIC_API_KEY` in the site's environment variables. Optional: `SUTRAM_AI_EFFORT=high` for long or messy contracts (slower).

## 7. Known limitations

- **Local mode uses browser-only authentication.** In `SUTRAM_AUTH_MODE=local`, passwords are stored in browser data and can be read or changed by the user. Production account mode (Phase A) uses Supabase Auth, but covers only accounts and access: the operational modules are not yet available there.
- **Browser storage.** All data lives in this browser's `localStorage` (files in IndexedDB). It is not shared between users or devices. Two tabs editing at once can overwrite each other (last write wins).
- **No email or SMS.** Notifications are in-app only.
- **Automation runs when the app opens**, not on a server schedule.
- **SQL has not yet run on a live project.** No PostgreSQL was available in the development environment. The Phase A migrations and isolation tests must pass on the staging project (SUPABASE-STAGING-SETUP.md) before any real data is loaded. The legacy drafts in `supabase/legacy_drafts/` must never be applied.
- **Platform subscriptions/settings.** Agency plan and status are local metadata only; subscription billing and platform settings are not implemented. Platform billing must remain separate from agency-to-client invoices.
- **No static type check.** TypeScript is stripped, not compiled with `tsc`. `scripts/check-imports.mjs` and the tests cover import and export consistency and the business rules.
- Report metrics are entered manually and labelled as sample data. There are no live Search Console or analytics integrations.
- Responsive layouts were checked at desktop and narrow widths but have not been tested across many devices or assistive technologies.

## 8. Roadmap

1. Production multi-tenant backend: complete the unfinished schema, Auth integration, account UI, operational persistence, RLS, Storage and server-side authorization (section 6).
2. Next.js App Router frontend reusing `core/` and `calc.ts` unchanged.
3. Email notifications and digests (Resend or Postmark) honouring the existing per-type preferences.
4. Google Search Console, GA4 and rank-tracker integrations for report metrics.
5. PDF invoice and report generation; GST e-invoicing.
6. Real-time updates (Supabase Realtime) for multi-user editing.
7. Time tracking and capacity planning per executive.
8. Playwright end-to-end tests that drive the UI flows in `TESTING.md`.
