# V5 sprint recovery

Base c8fab78. Milestone C accepted. No hosted migration approval beyond 011. Leave 008, real issuance and delivery off.

- D checkpoint includes presentation assignment and execution engines and the staging project capacity field fix. Hosted assignment changes to existing tasks require a separately approved RPC.
- Hackathon-critical delivery, finance and growth workflows and G browser acceptance are complete. Broader D/E/F roadmap requirements remain in progress; see the implementation backlog and acceptance record below.

## Hackathon acceptance continuation

The interrupted Codex changes were preserved. `npm.cmd test` passed all 172 tests; `npm.cmd run build` built 77 modules. The synthetic browser acceptance harness passed the website/login-route separation, commercial trial cap/reset, authorized pilot cap/third SEO-GEO client, dynamic onboarding, automatic allocation, employee evidence, COD QC, client approval, synthetic invoice PDF and receipt reconciliation, growth pitch/amendment, scoped Ask Sutram, recurrence/billing clock, and labelled fallback paths. An added browser assertion checks last/prior week, month-to-date/previous-month comparisons and a custom historical date range.

The seven-minute presenter sequence is in [SUTRAM-V5-HACKATHON-WALKTHROUGH.md](SUTRAM-V5-HACKATHON-WALKTHROUGH.md). All financial and onboarding actions in the presentation harness are synthetic and local; no real messages, invoices, payments or hosted writes are enabled.

## Workspace readiness update, 13 December 2026

The read-only staging ledger now confirms 11 migrations through 012. Assignment migration 012 is tracked and installed. Do not replay it. Migration 008 and scheduled billing remain disabled. The restore tag `sutram-v5-hackathon-ready` stays at `fc70c55`.

Migration `013_workspace_access.sql` is local only. It adds membership discovery, owner subscription configuration and restrictive operational read and private file policies. Before staging activation, obtain explicit approval, create a fresh verified backup, rehearse recovery and 013 in isolation, and check the staging ledger again. Apply only 013 transactionally through a separate authorized connection. Stop on any error. Keep MCP read-only.

Local checks passed with 177 automated tests and an 80-module build. Edge covered nine routing cases with simulated memberships. Session renewal and onboarding used test responses. Presentation acceptance covered delivery, finance, growth and Ask Sutram in the isolated showcase. These checks do not establish hosted workspace persistence.

After activation, start a fresh server with `npm.cmd run workspace` and open `http://127.0.0.1:5220/`. Use synthetic accounts to verify trial registration, confirmation and owner approval before entering through Login. In the private owner dashboard, enable Projects and the intended modules. Verify one trial client, three authorized pilot clients and independent project capacity. Test simultaneous activation, suspension, expired access, cross-tenant rejection and private files. Check approved scope and task changes after refresh, logout, sign-in and a separate browser session. Verify cleanup before using real data. Keep external delivery off during synthetic checks.

The current schema uses project managers and team leads for department views and finance executive permissions for finance staff. Designation affects presentation only. Dedicated COD and Finance Lead grants have not been introduced. Showcase automation remains separate from hosted operations.
