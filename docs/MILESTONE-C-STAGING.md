# Milestone C — staging acceptance

## Activation

Staging only. Restore point `staging-2026-12-13T01-35-11-783Z` resides in the restricted local SutramRecovery folder outside Git. The roles and database dump passed SHA-256, archive inventory, isolated PostgreSQL restore, row-count comparison and a rollback rehearsal of 011. Coverage and separate Storage byte recovery follow the [recovery report](MILESTONE-A-RECOVERY.md).

Only `supabase/production_migrations/011_onboarding.sql` was committed to the staging database. Its SHA-256 is `DC452C3ADDA900BE029A0D9099D31C45333EA25D5C191FBD60D6EF84211F02A5`. The installation checked the prior ledger, locked account tables, wrapped the existing command implementation in a checked public function and checked grants before committing. Read-only metadata confirmed one 011 entry, no 008, no cron relation and no anonymous pilot RPC access. Do not rerun 011. No production change, remote deployment or subscription change.

## Operation

The temporary localhost server used production Auth mode with staging environment, operations enabled and server-only SUTRAM_PILOT_USERS containing the generated test UUIDs. SUTRAM_SYNTHETIC_RUN=1 suppressed expiry writes to unrelated registration requests during tests. It does not authorize access. The server has stopped. Persistent environment settings remain unchanged.

An active Product Owner configures access under Agency Master. A trial allows one active client or three with pilot authorization. Project limits remain independent. The optional inclusive trial end uses the agency time zone. A blank end means no expiry. Agency super admins publish packages in Projects, add clients, create drafts and open Review scope. Use Save progress before leaving. Publishing a new version preserves purchased snapshots. A signed amendment needs a later effective date and a new review. Reviewers can edit tasks and prerequisites before activation. Employee assignment and repeat execution remain separate roadmap work.

Private signed files stay in Supabase Storage. PDF text and local English OCR run on the application server. The reader limits PDFs to 40 pages and uses OCR for pages with little embedded text. Tables, mixed scans, annexures, conflicting dates and handwritten text require human comparison with originals. Clause excerpts and missing-field checks are suggestions. Only fetch authorized public websites. Verified findings are linked to reviewed evidence. Gemini receives predefined service and industry categories and predefined research choices. It ranks options. Invalid results select the labelled template fallback. No uploaded document, staff record, URL or arbitrary draft text is sent to Gemini by this workflow. Competitor activity and sentiment remain unavailable without sources.

Schedules cover confirmed first-cycle terms. Fees use currency minor units. GST, TDS and split use basis points. No universal withholding rate applies. Finance confirmation is an explicit reviewer attestation, without a separate finance login in this wizard. The existing event handler can create internal drafts for due schedules. No issuance, scheduler or dispatch was enabled.

## Verification

- The temporary Edge harness submitted synthetic registrations with preconfirmed Auth identities. Signup email delivery was intercepted. Registration claims, owner activation and entitlement configuration used authenticated APIs. The Product Owner form itself was not exercised end to end.
- The initial fixture lacked an active owner profile. A subsequent editor run timed out. Both cleaned up. After fixing the fixture and isolating draft refreshes the full rerun passed.
- Commercial client two and pilot client four were rejected. Cross-agency access failed as intended. A commercial project and three pilot projects activated with live Gemini priority selection, private synthetic PDF uploads, refresh and fresh sign-in checks. The pilot covered Reddit 3/40 split, Reddit 5/25 combined with conflicting dates, and SEO plus GEO split. Future billing dates produced zero hosted invoice rows. Temporary test files, application records and Auth identities were removed.
- Local synthetic checks covered text PDF and image OCR, conflicting dates, stale revisions, rollback, expiry, isolation, invalid AI output, six billing models, configurable taxes, signed amendments and combined search dependencies. Public research was not performed against real clients.
- Final local results were 151 tests passed and 64 modules built. After hosted checks, package editing was simplified and shared search dependencies were merged. These refinements were tested locally. Run `npm test`, `npm run build` and `node scripts/onboarding-smoke.mjs` with Edge installed for the local regression and mocked browser check.

The application remains gated. The staging user list controls server access. Database RPCs independently enforce user roles and agency enrolment. Existing Milestone B APIs for unenrolled agencies retain their earlier permissions. No new milestone was started.
