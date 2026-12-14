# Opositive trial repair plan

**Do not execute the historical repair draft.** It predates the exact-duration 015 installation. Verify the client and workspace privately, review the effective timestamps against the separate Product Owner decision, rehearse again and obtain independent repair approval. No Opositive repair was included in 015.

**Held for client verification and separate hosted approval.** No hosted records were changed. The original `supabase/repairs/opositive_trial.sql` is a read-only check. The separate [held transaction](../supabase/repairs/opositive_trial_held.sql) fails closed without a scope check and ends in rollback. It is excluded from automatic migrations.

## Evidence and decision on 14 December 2026

The active agency has one active owner Super Admin, one active client, a trialing Trial subscription with both period fields null, no operational enrollment, no pilot flag and no project override. Migration 013 discovers workspaces through enabled enrollment and the Projects module. The original registration activation created membership and subscription without the enrollment that operational access requires. The account itself was not disabled.

The activated registration and subscription share the timestamp 13 December 2026 at 22:59:18.236558 IST. An activation audit followed in the same second. The history checked did not establish an original term. On 14 December the Product Owner chose activation as the start and 14 local calendar days as a new entitlement decision. This means access through 26 December, ending at 00:00 IST on 27 December 2026. Never shift that window to the date of repair or login.

The sole active client's name, legal name and website did not corroborate the expected client, even after normalization. Do not infer identity, rename anything, recreate records or expose the actual values. The Product Owner expressly requested a hold. Confirm the existing scope privately before requesting a separate repair approval. If the term expires first, stop.

A rollback rehearsal against the isolated restore succeeded with the revised 015. The held transaction checks a digest of the original identifiers, dates, activity, owner, subscription, client and membership counts, enrollment and independent limits. It checks the agency, client and membership records for exact preservation and checks the audit increment. Recheck everything on a fresh restore before execution.

## Controlled sequence

1. Review `015_self_service.sql` and validate its exact checksum and prerequisites against a fresh isolated staging restore. Migrations 013 and 014 must remain intact and in the approved order.
2. Obtain explicit migration approval, a fresh verified backup and a tested recovery point. Apply 015 transactionally only through the authorized migration process; never run it from the application service key.
3. Re-read the live ledger and compare the agency, subscription, memberships, client count, capacity, RLS and Storage policies before repair. Stop if anything differs from the preflight.
4. Prepare a separate transaction for the existing agency using only the verified original `trial_started_at` and approved term. It must lock and recheck the agency, subscription and owner; refuse any pre-existing period, enrollment, pilot flag, expired term or changed client count; preserve the agency, users, client and files; and write one audit event.
5. Obtain separate approval for that repair. Afterward, verify the existing client and accounts remain unchanged, the commercial client cap is one, project capacity remains separate, and expired access is denied. No invitations or outbound messages are part of this procedure.

The 14-day value in the local 015 candidate is a proposed self-service default, not evidence of Opositive's historical trial duration. Confirm that product policy before applying 015. Migration 008, scheduled billing, and outbound delivery remain disabled.
