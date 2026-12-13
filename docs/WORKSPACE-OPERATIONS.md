# Authenticated project operations

Local continuation of e304a4a on feature/agency-pilot. The hackathon environment and the master roadmap are unchanged.

## Activation boundary

The last verified staging ledger ended at 012 with 008 absent. Neither 013 nor 014 has been deployed by this work. Keep the scheduled billing migration and outbound delivery disabled. A local checkpoint does not grant deployment approval.

1. Obtain explicit approval for both staging migrations. Confirm the ledger, absence of schema drift, fresh backup hashes and isolated recovery before any hosted writes.
2. Rehearse 013_workspace_access.sql followed by 014_workspace_operations.sql against the restored database. Compare existing role constraints, grants, RLS and Storage object metadata. Confirm both agency membership and employee invitation constraints include cod and finance_lead. Confirm client roles remain unchanged. Use separate migration credentials and preserve read-only MCP.
3. Keep users out until installation and validation finish. Stop on any failure. Do not replay earlier migrations or restore without authorization.
4. Start the staging workspace server with `npm.cmd run workspace` only after installation. Use synthetic identities to verify actual Supabase JWT, PostgREST, private PDF metadata, role changes, expired access, concurrent allocations, replay protection, reload and independent sessions. Confirm cleanup. No real documents, email, payments or external invoice delivery.

## Operating guide

- Use Employee Master for directory and department records. Link activated accounts to the dedicated project team through My Tasks. Set reporting manager, comma-separated skills, daily minutes and ISO weekdays in Team and workload. A dated exception replaces daily availability. Zero minutes records leave. Review assigned work after changing leave.
- The scheduling action creates approved occurrences through the selected horizon, capped at one year ahead. Monthly and quarterly deadlines use the original date as anchor. Event repeats use a stable reference. Run allocation after schedule changes and prerequisite approval. It orders tasks by deadline and ID, then chooses the eligible active team member with the most available minutes on the deadline, breaking ties by user ID. Effort must fit that day. Work is not split across days. Internal ad hoc tasks do not count as contractual delivery.
- COD reviews assigned project evidence in My Tasks. Independent QA and an actual evidence file are required. Only contracted workflow occurrences enter the delivery comparison. Sharing an approved proof is a separate administrator decision. Client administrators can accept verified delivery. Published client reports are snapshots.
- Finance uses approved installment rows and contract taxes. Manual draft checks call the existing eligibility function. A dedicated Finance Lead supplies the approved private PDF using the displayed invoice number. The ledger reuses the existing published state named historical. The application does not certify PDF content, connect a payment gateway or send invoices. Amount inputs are minor currency units. Receipt submission has no effect on balances until independent reconciliation.
- Record a dated source against verified work. The proposed service must exist in the agency catalogue. Pitch readiness checks current-day capacity for the service skill. The AI opening uses only the generic expansion type. Evidence, estimates and editable pitch text stay local to the authenticated application and its database. A won stage never edits a contract. Use the existing signed amendment review with a new file and effective date.
- Ask Sutram matches supported topics against the selected project's role-filtered records. It does not query external data or answer arbitrary analytics questions. Refresh after changes from another session.

## Local verification

Run `npm.cmd test`, `npm.cmd run build`, and `node scripts/unified-check.mjs`. The database tests use PGlite with synthetic identities and Storage metadata. Edge uses simulated account and workspace responses. The presentation check uses the separate loopback servers on ports 5210 and 5211. These checks cannot certify hosted multi-session behavior, actual Storage transfers or provider delivery.
