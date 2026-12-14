# Staging activation of 015 on 14 December 2026

Only `015_self_service.sql` was installed. The post-commit ledger matched the 13 expected predecessor hashes including 013 and 014 plus one new statement with SHA-256 `8525d62d26813c1e5cc4aa73b546433a5f2f3833dc7fbc7992147c519d067891`. No 008 or cron catalog. No hosted repair, new identity, email or deployment.

## Recovery evidence

The staging endpoint matched the configured project over verified TLS. The protected local recovery directory is `%LOCALAPPDATA%\SutramRecovery\staging-2026-12-14T04-40-44-576Z`. The SHA-256 manifest, archive catalog, isolated PostgreSQL 17 restore, restored table counts, transaction rollback, isolated commit and final freshness checks passed. Backup contents stay outside Git. This database archive covers Storage metadata, not object bytes. Recheck hashes and rehearse on a disconnected disposable cluster before considering recovery. Stop writes and seek explicit approval before any hosted restore. Do not reuse the activation helper.

Within the transaction, guards checked the ledger, RLS, private bucket, execution privileges, absence of visible operational rows for an unrelated principal and denial of owner controls. Fingerprints for existing public and app tables, auth users and identities, Storage buckets and objects matched before and after installation. Post-commit checks confirmed the ledger, permissions, defaults and preservation.

## Acceptance boundaries

The restored copy passed two simultaneous registration attempts with one success, exact 336-hour duration, default capacity, enrollment, verified-email rejection for an unconfirmed identity, restart rejection, disabled user, suspended agency and subscription, expiry and unrelated user denial. These scenarios were not repeated with hosted trial writes. One active client is independent of the default three-project capacity. Owner changes apply to future trials.

Nine retained accounts passed separate Edge login and routing checks against staging. Owner policy read 14. Admin overview fit 1366 by 768 and 1920 by 1080. The existing client appeared across sessions and its workspace reopened after refresh. Website and contract inputs, employee import, Projects, Growth and Ask controls rendered. The employee had neither finance nor growth panels. The lead had finance, the manager had growth and the client had the invoice panel. These checks did not submit data, run a new Ask query or reconcile a payment.

Local checks passed 199 tests, 85 built modules, 140 import checks and four responsive layouts. [Empty laptop dashboard](registration-qa/fast-track/desktop-1366-dashboard.png) uses a local fixture. Both Techmagnate hosts completed TLS but timed out waiting for robots.txt. No access rules were bypassed.

Full signup, verified email, new trial enrollment and subsequent onboarding writes still require an eligible authorized test identity and permission for the necessary writes. Keep Opositive separate and on hold.
