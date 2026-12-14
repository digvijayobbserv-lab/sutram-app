# Customer experience staging preflight · 14 December 2026

**Historical preflight only.** See [the revised 015 activation](CX15-ACTIVATION.md) for current status. This earlier candidate and its timing rules are superseded. Baseline `af9fbc6`. No hosted migrations, permissions, enrollment, client records or accounts changed. No production deployment, invoice issuance, real email or scheduler activation. The staging project passed identity and TLS verify-full checks. The CLI completed OAuth but the active MCP session still required reconnection. Verification used the existing protected PostgreSQL connection with read-only transactions confirmed by the server.

## Hosted migration evidence

Exactly 13 ledger entries were present in the required order. The ledger includes 012, 013 and 014. The workspace discovery and command functions are present. Migration 015, its trial settings table and activation RPC were absent. Migration 008 and the cron job catalog were absent. Leave scheduled billing disabled.

SHA-256 was computed over each single stored SQL statement as UTF-8 with LF line endings. This compares installation sources, not a complete diff of every live database object. In the restored ledger, 001 and 002 matched the repository exactly after trimming outer whitespace. Do not rewrite the ledger or replay either migration.

| Migration | Hosted statement SHA-256 | Comparison |
|---|---|---|
| 001_saas_accounts | `f7b40581ac3db4508ae64e487b74c87c8488d3d91c239071cd45c0a1cded23ed` | Outer whitespace only |
| 002_phase_a_auth_isolation | `0622c4f71f100dc49e46406575a9a5297031d713e6eac4ff78224757157832b3` | Outer whitespace only |
| 003_server_role_grants | `a612916b0fd30076ee25b6443b8f58ac0ae6968d59b0e66581055b61038ac307` | Match |
| 004_project_operations | `332859c842789d107809064d4d8c933d7fc6f77bca2a6b7e082e9009296f3097` | Match |
| 005_billing_ledger | `9fcc905d55603ccd423e1cce3dc2a70020e88f2ba28cecd13cb7c4dafddec6e8` | Match |
| 006_private_files | `d639d16869b9d516545cd846814639bed07cc3f55db173ff7eb885ec6532ce05` | Match |
| 007_operational_commands | `624cc634f8a0b95cb36d789a0d53337eecb95cdb6b0629c66cf8b2f818ad4a27` | Match |
| 009_independent_capacity | `34a655a19b4a7d5b4e9c307699ac6237d70d15d2aa363824b539391ddc264b96` | Match |
| 010_workflow_foundation | `2de649d858c7ed11758c82a684511ec6e57aee4f526a81f42d84de00f5288306` | Match |
| 011_onboarding | `dc452c3adda900be029a0d9099d31c45333ea25d5c191fbd60d6ef84211f02a5` | Match |
| 012_task_assignment | `bbd7eed0317b75b361fcf383d424f92f7f1862286ef2b6fe63263710a532f7e5` | Match |
| 013_workspace_access | `49d7381c341292be1b7d7195f5258dcea632cc0e4a92ff86fb90d20ea6b9b1ff` | Match |
| 014_workspace_operations | `47fe7fb1a359231761b9f16f5088e713be3f2068e465e376bc71ba62d1943c8b` | Match |

## Candidate reviewed locally

[015_self_service.sql](../supabase/production_migrations/015_self_service.sql) · SHA-256 `d93bb0e21fc361ed22c27f062f4457ff94ffb2493383d006bfcfdf7aaf7046e1`. This supersedes the candidate from the starting checkpoint. Do not use earlier helper hashes or activation bundles.

The first restore reproduced continued access when only the subscription status or end date was changed. The revised function checks subscription status and plan alignment and enforces trial dates alongside the existing operational window. An explicit owner change of trial end synchronizes the dated subscription without resetting the start. Owner-enrolled legacy pilots are distinct from standard trial enrollments. Decisions for the existing enrolled modules and counts of public and Storage policies were unchanged on the restore.

The proposed default is 14 local calendar days including activation day. The exclusive end is local midnight after day 14. Confirm this policy independently of Opositive. Commercial capacity is one active client, with an independently configurable project cap initially three. Service-only activation checks the verified email and locks the account and domain. Restricted sites require review. Login does not restart the trial.

## Backup and rehearsal

The protected recovery point is `%LOCALAPPDATA%\SutramRecovery\staging-2026-12-14T04-15-59-924Z`. The custom PostgreSQL archive covers public, app, auth, storage and migration schemas. The roles export excludes role passwords. The two files passed an independent SHA-256 recheck and NTFS checks for current-user-only access. No archive or account data belongs in Git.

PostgreSQL 17 restored locally on loopback with non-login role placeholders. All archived COPY counts matched. The revised 015 ran inside a transaction and rolled back. Checks confirmed rollback, restored ledger and counts, default settings, RPC permissions and protected helper access. A disposable second run committed 015 locally. Two concurrent PostgreSQL sessions contending for one synthetic registration produced one success and one duplicate. A single subscription, enrollment and independent capacity limits were verified. Using the authenticated database role with synthetic JWT claims, disabled profiles, suspended agencies, expired operational enrollment, suspended subscriptions and expired subscription periods all denied access. Rehearsal servers stopped. Protect stopped database directories and archive copies like the original backup.

The archive does not include Storage object bytes, managed service configuration, external provider credentials or point-in-time recovery. Never restore over the source without separate approval. A new recovery point is required if the source has changed. Before any approved execution, recheck the project, ledger, candidate bytes, backups, drift and active writers. Run only 015 with its ledger insert in one controlled transaction and verify the receipt, grants, access and existing record preservation. On failure stop, inspect transaction state and avoid automatic retries or restoration.

[Opositive repair](OPOSITIVE-TRIAL-REPAIR-PLAN.md) remains separate. The held script was tested only in an isolated transaction with rollback. The existing client identity still needs private confirmation.

## Local checks and browser evidence

198 automated tests passed, 85 modules built and 140 files passed import checks. The isolated presentation suite passed access routes, capacity, allocation, proof, QC, delivery, approval, billing simulation, reconciliation, growth, Ask Sutram and fallback tests. Registration with real public Shopify research and manually supplied missing country passed the simulated signup, verification callback, activation, refresh and independent login journey. The unchanged Techmagnate test timed out at the profile step on both runs. The diagnostic retry reported a secure reachability failure. The Shopify variant was run separately with the same account interceptions. The validation rules were preserved.

The [workspace login](http://127.0.0.1:5220/tool.html#/login), [registration](http://127.0.0.1:5220/tool.html#/register) and private owner login rendered in Edge. Local browser captures used simulated account responses. All 32 images reproduced the checked-in files byte for byte. No horizontal overflow was detected. Short onboarding pages fit at both desktop sizes. The empty dashboard measured 819 px high at 1366×768, requiring 51 px of vertical scroll. No hosted dashboard acceptance is claimed.

| Screen | 1366×768 | 1920×1080 | Tablet | Mobile |
|---|---|---|---|---|
| login | [View](registration-qa/fast-track/desktop-1366-login.png) | [View](registration-qa/fast-track/desktop-1920-login.png) | [View](registration-qa/fast-track/tablet-login.png) | [View](registration-qa/fast-track/mobile-login.png) |
| signup | [View](registration-qa/fast-track/desktop-1366-signup.png) | [View](registration-qa/fast-track/desktop-1920-signup.png) | [View](registration-qa/fast-track/tablet-signup.png) | [View](registration-qa/fast-track/mobile-signup.png) |
| verification | [View](registration-qa/fast-track/desktop-1366-verification.png) | [View](registration-qa/fast-track/desktop-1920-verification.png) | [View](registration-qa/fast-track/tablet-verification.png) | [View](registration-qa/fast-track/mobile-verification.png) |
| website | [View](registration-qa/fast-track/desktop-1366-website.png) | [View](registration-qa/fast-track/desktop-1920-website.png) | [View](registration-qa/fast-track/tablet-website.png) | [View](registration-qa/fast-track/mobile-website.png) |
| loading | [View](registration-qa/fast-track/desktop-1366-loading.png) | [View](registration-qa/fast-track/desktop-1920-loading.png) | [View](registration-qa/fast-track/tablet-loading.png) | [View](registration-qa/fast-track/mobile-loading.png) |
| profile | [View](registration-qa/fast-track/desktop-1366-profile.png) | [View](registration-qa/fast-track/desktop-1920-profile.png) | [View](registration-qa/fast-track/tablet-profile.png) | [View](registration-qa/fast-track/mobile-profile.png) |
| agency | [View](registration-qa/fast-track/desktop-1366-agency.png) | [View](registration-qa/fast-track/desktop-1920-agency.png) | [View](registration-qa/fast-track/tablet-agency.png) | [View](registration-qa/fast-track/mobile-agency.png) |
| dashboard | [View](registration-qa/fast-track/desktop-1366-dashboard.png) | [View](registration-qa/fast-track/desktop-1920-dashboard.png) | [View](registration-qa/fast-track/tablet-dashboard.png) | [View](registration-qa/fast-track/mobile-dashboard.png) |

After authorization, verify registration and confirmation using an approved synthetic method, refresh, logout and independent sessions against actual Supabase. Check portfolio, both onboarding paths, draft preservation, client access, employee management, task execution, evidence, approval, delivery, finance, growth and Ask Sutram. Keep real communications, billing schedules and confidential imports off. Rehearsal and simulated authentication cannot establish hosted acceptance.
