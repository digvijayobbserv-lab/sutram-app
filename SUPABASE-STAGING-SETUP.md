# Sutram: Supabase staging setup (Phase A)

This connects Sutram's secure account foundation to a **new, separate Supabase staging project**.
It covers agency registration, Super Admin sign-in, the Employee Master, employee and client
invitations, and client login. Use **test data only** until every check in step 4 and step 9 passes.

Nothing here deploys Sutram or sends email to real employees. The local rehearsal workspace
(including the Opositive presentation workspace in your browser) is not read, changed or migrated.

---

## 1. Create the staging project (Supabase dashboard)

1. Sign in at <https://supabase.com/dashboard> and choose **New project**.
2. **Name:** `sutram-staging`. **Region:** the one closest to your team (for India, *South Asia (Mumbai)*).
3. **Database password:** generate a strong one and save it in your password manager. Sutram doesn't need it.
4. Wait until the project shows as healthy (about 2 minutes).

Do not reuse an existing project and do not load real employee, client or contract data into it.

## 2. Apply the schema (SQL Editor)

In **SQL Editor → New query**, run each file **in this order**. Paste the whole file, choose **Run**, and confirm it reports success before you go on.

| Order | File | What it does |
|---|---|---|
| 1 | `supabase/production_migrations/001_saas_accounts.sql` | Agencies, memberships, clients, Employee Master, invitations, platform subscription tables, row-level security (RLS) |
| 2 | `supabase/production_migrations/002_phase_a_auth_isolation.sql` | Default-deny privileges, invitation acceptance, registration expiry and verification, last-Super-Admin guard, audit log |
| 3 | `supabase/production_migrations/003_server_role_grants.sql` | Least-privilege access for the server secret key: only the reads, inserts and column updates the account API uses; no delete or truncate |

Never run anything from `supabase/legacy_drafts/`. Those files aren't tenant-safe.

If any file fails, stop and send me the exact error message. Don't edit the SQL in the dashboard.

## 3. Check the security advisor

Open **Advisors → Security Advisor** and choose **Refresh**. You should see **no "RLS disabled" errors** for
`agencies`, `account_profiles`, `agency_memberships`, `clients`, `client_memberships`,
`employee_directory`, `employee_client_access`, `agency_registration_requests`, `account_invitations`,
`platform_owners`, `platform_subscriptions`, `platform_subscription_payments` or `account_audit_events`.

## 4. Run the isolation tests (SQL Editor)

Paste `supabase/tests/phase_a_isolation_test.sql` into a new query and choose **Run**.

- **Pass:** the result is one row: `Sutram Phase A isolation tests: all checks passed; test data rolled back`.
- **Fail:** an error that starts with `FAIL:` names the rule that broke. Send it to me.

The script creates two fictional agencies, three clients and nine fictional users on the reserved
`.test` domain. It checks that:

- agencies, clients, employees, invitations, subscriptions and audit records of one agency are invisible to the other;
- each client user sees only their own company;
- employees can't read invitations or other employees' directory rows;
- anonymous visitors can't read anything;
- browser sessions can't change a tenant ID, link a login, grant themselves a membership or activate a registration;
- invitations are accepted only by the invited, verified email, and expire;
- the last active Super Admin can't be suspended;
- the server secret key can do only what the account API needs, and can't delete or truncate anything or read payment records;
- anonymous visitors still have no table access, and every table keeps row-level security on.

Everything is rolled back, so no test data remains. You can run it as often as you like.

## 5. Configure Authentication (dashboard)

**Authentication → URL Configuration**
- **Site URL:** `http://localhost:5173`
- **Redirect URLs:** add `http://localhost:5173/**` and `http://127.0.0.1:5173/**`

**Authentication → Sign In / Providers → Email**
- Enable the Email provider; **Confirm email: ON**; **Secure email change: ON**.
- **Minimum password length:** 10. **Password requirements:** letters and digits.
- **Email OTP expiration:** `3600` seconds. It must not be more than 86400, because Sutram invitations expire after 24 hours.
- **Allow new users to sign up: ON.** Agency registration needs it. A new sign-up gets no access until the Product Owner activates the agency or an agency sends an invitation.

**Authentication → Emails (SMTP)**
- Supabase's built-in email service sends only to the email addresses of your Supabase organisation's team members, and only a few emails per hour. That's a useful safety net for staging.
- To test with several inboxes (for example two agency admins, an employee and a client), set up **custom SMTP** with a provider such as Resend, Brevo or Postmark, using a sending domain you control.
- The default templates work as they are. They must keep `{{ .ConfirmationURL }}`.

## 6. Copy the keys into `.env` (your computer only)

In **Project Settings → API Keys**:
- copy the **Project URL**;
- copy the **anon / publishable** key (public);
- copy the **service_role / secret** key (secret: keep it only in `.env`).

Both the **Legacy API keys** tab (JWT keys) and the new `sb_publishable_…`/`sb_secret_…` keys are supported.

In the project folder, copy `.env.example` to **`.env`**. It's git-ignored and never served to browsers. Then set:

```env
SUTRAM_AUTH_MODE=production
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_ANON_KEY=<anon or publishable key>
SUPABASE_SERVICE_ROLE_KEY=<service_role or secret key>
APP_BASE_URL=http://localhost:5173
# Only these addresses can receive invitation emails. List your own test inboxes exactly.
SUTRAM_INVITE_ALLOWLIST=you+employee1@yourdomain.com, you+client1@yourdomain.com
```

Optional: set `ANTHROPIC_API_KEY` to enable AI website research during agency registration. Without it, enter the details manually.

Don't paste keys into chat, code, tickets or screenshots. If the service key leaks, rotate it in the dashboard right away.

## 7. Create the Sutram Product Owner (once)

There is deliberately no public Product Owner sign-up.

1. **Authentication → Users → Add user → Create new user**: enter your email and a strong password, and tick **Auto Confirm User**.
2. In the **SQL Editor**, run this with your email in place of the placeholder:

```sql
insert into public.platform_owners (user_id)
select id from auth.users where email = 'your-owner-email@example.com';

insert into public.account_profiles (user_id, name, email)
select id, 'Sutram Product Owner', email from auth.users where email = 'your-owner-email@example.com'
on conflict (user_id) do nothing;
```

The result should say `INSERT 0 1` for the first statement. If it says `INSERT 0 0`, the email didn't match.

## 8. Start Sutram against staging

```powershell
npm.cmd install      # once; needed only for the AI features
npm.cmd start
```

Open `http://localhost:5173/tool.html`. Because of `SUTRAM_AUTH_MODE=production`, the sign-in page is now the Supabase one.
To go back to the local rehearsal, set `SUTRAM_AUTH_MODE=local` (or remove `.env`) and restart. The local workspaces are untouched.

## 9. End-to-end acceptance walkthrough (test data only)

Use test inboxes you control, such as `you+agencyA@…` and `you+agencyB@…`. Write down any step that doesn't behave as described.

1. **Register Agency A:** on the sign-in page choose **Register your agency**. Enter the website (AI research is optional), the details and a test administrator email, then **Create administrator login**.
2. **Verify the email:** open the link in that inbox. The page confirms that the registration is verified and waiting for review.
3. **Activate:** open `http://localhost:5173/tool.html#/product-owner/login`, sign in as the Product Owner, then go to **Agency Master** and **Activate** Agency A.
4. **Super Admin sign-in:** sign out, then sign in with **Agency Login** as Agency A's administrator. Agency A's Employee Master, Invitations and Clients appear.
5. **Employee Master:** edit `supabase/tests/sample-test-employees.csv` so the email addresses are your test inboxes, and list those same addresses exactly in `SUTRAM_INVITE_ALLOWLIST`. Import it with **Preview import**. Check the confirmation panel (target agency, record count, **STAGING, for testing only**), type the agency name, tick the confirmation, then **Import**. Check that no login is created.
   - Staging refuses any file containing rows that are not clearly test records, and saves nothing from it. Never import a real Employee Master into staging.
6. **Employee invitation:** choose **Invite** on a row, then open **Invitations** and choose **Send**. A row whose email isn't in `SUTRAM_INVITE_ALLOWLIST` must be refused with "No email was sent".
7. **Accept:** open the invitation link, set a password, and confirm that the employee signs in with **Agency Login**. The Employee Master row shows **Active**.
8. **Client login:** on **Clients**, add a test client, choose **Invite client user**, send it, accept it, then sign in with **Client Login**. The client sees only its own company.
9. **Second agency isolation:** register and activate **Agency B** the same way. Signed in as Agency B's admin, open `#/agency/<Agency-A-id>/employees`, using the ID from Agency A's address bar. You must see "You do not have Super Admin access to this agency."
10. **Access change:** on **Invitations**, use **Change access** on the accepted employee to set Suspended. That employee's next page load must show no agency access. (The guard that keeps at least one active Super Admin is proven by the SQL test in step 4; the founding administrator has no invitation row, so the screen offers no way to suspend them.)
11. **Password reset:** use **Forgot password?** and complete the reset link.

When steps 4 and 9 both pass, record the date and the Supabase project ref in `IMPLEMENTATION-BACKLOG.md`.

## Rollback

- **App:** set `SUTRAM_AUTH_MODE=local` (or delete `.env`) and restart. Sutram returns to the browser rehearsal with no data changes.
- **Code:** every Phase A change is a separate git commit. The project copy taken before Phase A is in `..\Sutram_V4_Local_Rehearsal_VSCode_BACKUP_2026-12-10_pre-phase-A`.
- **Database:** staging contains only test data, so you can delete the staging project (**Project Settings → General → Delete project**) and start again from step 1. Don't run `DROP` statements against a project that holds data you need.

## Still not covered by Phase A

- Projects, tasks, QA, dependencies, closure, reports and billing still use browser storage. They aren't available in production account mode and move to tenant-scoped tables in Phase C.
- Multi-factor authentication for privileged roles and storage (file) policies are planned for the next phases. Suspension blocks data access immediately, because memberships are checked on every request, but the person's sign-in token isn't revoked until it expires (at most 1 hour).
- The AI endpoints (`/api/ai/*`, `/api/qa-gate`) don't yet require a signed-in user. Don't deploy publicly with a funded `ANTHROPIC_API_KEY`.
