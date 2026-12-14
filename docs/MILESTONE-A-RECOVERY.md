# Milestone A · Manual backup and recovery

13 December 2026 · sutram-staging · Free Plan

This operational report supplements the V5.0 roadmap without changing its scope. Staging authorization for schema changes is separate. Never run a restore against the source.

## Current readiness decision

**Backup gate passed for controlled staging. Explicit migration approval is still required.** This report updates the earlier Milestone A recovery assessment. The verified preflight baseline is PostgreSQL 17.12 with pgcrypto 1.3 and migrations 001–003. The staging certificate passed verify-full. Both synthetic and staging exports were restored successfully into separate local PostgreSQL instances. No data was restored to Supabase.

| Staging check | Result |
| --- | --- |
| Recovery folder | `%LOCALAPPDATA%\SutramRecovery\staging-2026-12-12T19-27-27-081Z` (UTC start, 13 December 2026 at 00:57 IST) |
| Integrity and access | Independent SHA-256 recheck passed for database.dump and roles.sql. Both files had only the current Windows user on the access list. |
| Archive inventory | Auth users and identities, Auth trigger, Storage metadata, migration history, app functions, grants, default ACLs, RLS and all 23 expected public policies present. |
| Isolated restore | Transaction committed. Restored table counts matched every archived COPY stream. This compares against the snapshot, not a separate live scan. |
| Restored baseline | All 13 public tables had RLS enabled, 23 public policies were present, migration history had at least three entries and the service role retained insert-only audit access in the tested read/write check. |
| Shutdown | Rehearsal instance stopped. No active postmaster PID file remained. Restored data directories are sensitive and remain access-restricted. |

Refresh this snapshot before activation if records, roles, schema or configuration change. Record any writes after capture. This Free Plan snapshot offers no continuous recovery or off-device protection. It supports a controlled staging test only. Full managed-service recovery has not been exercised.

## Tools and custody

The initial Windows inventory found no Supabase CLI, Docker or PostgreSQL utilities on PATH or in the checked installation locations. Native Windows PostgreSQL 17.12 portable utilities were downloaded from EDB and verified against its published SHA-256. No Windows database service, PATH change, hosted configuration change or MCP permission change was required.

The backup root is `%LOCALAPPDATA%\SutramRecovery`, outside Git, protected by a non-inherited current-user NTFS access rule. This is access control, not encryption. Protect the Windows account and device. Treat all contents, including archives, roles, table lists and stopped data directories, as sensitive. Do not sync, attach, commit or send these files to an AI provider. One local copy is vulnerable to device loss. An independently protected second copy requires separate handling.

## Recovery point

The local launcher checks the directory ACL and accepts the existing password through a masked prompt. It uses a private process pipe and short-lived PostgreSQL child process environment, never command-line passwords. Only the verified direct staging endpoint is configured. Connections use SSL verify-full and the Dashboard CA. The source check requires PostgreSQL major 17 and read-only transactions.

Each run has a UTC timestamp. Only a staging folder with a complete status and matching hashes is a candidate recovery point. A synthetic folder proves only the mechanics. Never use partial outputs. Quiesce application and administrative writes before the final pre-migration capture. Roles are exported separately and can change independently of the database snapshot.

- `database.dump` is a PostgreSQL custom archive scoped to public, app, auth, storage and supabase_migrations. It requests schema, table data, sequence state, functions, grants, policies, triggers and history. It contains sensitive authentication information. This is a logical export, not a complete Supabase project image.
- `roles.sql` contains cluster role definitions and memberships without role password verifiers. Never execute it wholesale against managed Supabase. Identify the custom roles, compare managed roles and plan credential provisioning separately with approval.
- `sha256.json` detects changes to both files. It is not an independent signature. `status.json` contains only operational progress and validation flags.
- External Storage payloads are outside a SQL dump. The read-only check found no buckets or object entries. Recheck before cutover. Future object copies need separate authorized export, access controls and digest verification.
- Managed Realtime and Vault schemas exist. Their service state, secrets, extension configuration, platform roles, project keys, OAuth/SMTP settings, auth URLs and templates, network controls, Edge Functions, publications, replication slots and other project settings require separate verification or reprovisioning. No key or secret export was attempted. No other non-system table schemas outside the checked application and known platform list were detected.

## Isolated rehearsal procedure

1. Work from a trusted snapshot on an access-controlled machine. Review the dump source and roles before executing any restored code. Preserve original files and verify manifests independently. Use a new recovery directory on each attempt.
2. In PowerShell, set `$r = Join-Path $env:LOCALAPPDATA 'SutramRecovery'`. For an existing verified staging archive, the offline command is `node "$r\recovery.cjs" rehearse "staging-<UTC-run-id>"`. Substitute the folder name. It takes no hosted destination. Run only for an authorized recovery test.
3. The utility checks archive membership and hashes, starts a new PostgreSQL 17 cluster on a random loopback port using SCRAM and a disposable local password, and creates a separate rehearsal database. It maps role names to local NOLOGIN placeholders and preloads required extensions. It skips creating the built-in public schema a second time.
4. The transactional restore uses error-stop and suppresses owner replay. Compare per-table row counts from the archive COPY streams in memory. Verify migration history, RLS and grants. Stop the isolated instance and retain only restricted artifacts pending a retention decision. Local validation does not prove login flows, original ownership, managed admin privileges, platform hooks or object retrieval.
5. For an actual disaster, recover into a fresh compatible isolated Supabase environment under separate authorization. Reconcile platform schema versions, extensions and custom roles first. Apply only reviewed application DDL and compatible data, merging managed Auth and Storage data using supported procedures. Validate ownership, foreign keys, role membership, grants, RLS, functions, triggers, sequences, history and synthetic user access before any cutover. Keep outbound integrations disabled. Never overwrite the current staging project.

## Activation boundary

This is the historical Milestone A snapshot. The [14 December staging preflight](CX15-PREFLIGHT.md) supersedes its ledger, backup freshness and activation advice. Migrations 001–007 and 009–014 are installed. Never replay them. Only 015 is under consideration. Keep 008 and scheduled billing disabled.

References: [Supabase backups](https://supabase.com/docs/guides/platform/backups), [Supabase migration guidance](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore), [PostgreSQL 17 pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html), [pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html).
