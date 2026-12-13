# Opositive trial repair plan

**Status: not approved; no hosted changes made.** `supabase/repairs/opositive_trial.sql` is a read-only preflight. It does not repair or enroll the agency.

## Required evidence

Before any repair, confirm the Opositive agency ID, active Super Admin membership, single existing client, `trialing` subscription, missing subscription dates, and absent operational enrollment using authorized read-only access. The agency creation timestamp is not proof of the contractual trial start date. Obtain the actual start date and trial duration from an authoritative business record or an explicit Product Owner decision. If the original trial has expired or its start cannot be established, leave the subscription unenrolled; do not restart it.

## Controlled sequence

1. Review `015_self_service.sql` and validate its exact checksum and prerequisites against a fresh isolated staging restore. Migrations 013 and 014 must remain intact and in the approved order.
2. Obtain explicit migration approval, a fresh verified backup and a tested recovery point. Apply 015 transactionally only through the authorized migration process; never run it from the application service key.
3. Re-read the live ledger and compare the agency, subscription, memberships, client count, capacity, RLS and Storage policies before repair. Stop if anything differs from the preflight.
4. Prepare a separate transaction for the existing agency using only the verified original `trial_started_at` and approved term. It must lock and recheck the agency, subscription and owner; refuse any pre-existing period, enrollment, pilot flag, expired term or changed client count; preserve the agency, users, client and files; and write one audit event.
5. Obtain separate approval for that repair. Afterward, verify the existing client and accounts remain unchanged, the commercial client cap is one, project capacity remains separate, and expired access is denied. No invitations or outbound messages are part of this procedure.

The 14-day value in the local 015 candidate is a proposed self-service default, not evidence of Opositive's historical trial duration. Confirm that product policy before applying 015. Migration 008, scheduled billing, and outbound delivery remain disabled.
