# Sutram V5.0 private staging access

Verified on 13 December 2026 for the synthetic **Sutram Test Studio** workspace. The web server listens on this Windows PC only. Authenticated changes persist in the existing sutram-staging database. Internet access is required. Use only synthetic information and test PDFs. Keep the separate hackathon showcase isolated.

## Customer experience activation · 14 December 2026

Use the [unified login](http://127.0.0.1:5220/tool.html#/login) for existing regular accounts. The [registration screen](http://127.0.0.1:5220/tool.html#/register) is available locally. **Do not submit a new signup without signup and email authorization.** It can send a real verification email. Staging has 001 through 007 and 009 through 015. Scheduled billing remains disabled. The owner route remains separate.

A standard applicant creates an account, verifies email, signs in, checks the agency website, reviews the basic profile and selects services. Use Sources for evidence. A restricted website still needs review. A standard trial allows one active client and a separately configured project capacity, initially three. Standard activation is automatic after verified email and complete eligible onboarding. Expiry is exactly 336 hours from activation at the current default. The Product Owner can open Agency Master and expand Standard trial to configure future activations only. A new sign-in does not renew the trial.

An active login alone cannot grant project access. If operational access is missing, check the current membership, subscription, enrollment, modules and dates before requesting support. Do not recreate the account or agency. Opositive remains on hold pending independent client verification and a separate repair decision. Preserve the current client. The retained test workspace's pilot allowance is separate.

See the [verification report and screenshot index](docs/CX15-PREFLIGHT.md). The recorded dashboard screenshots use local responses. Authenticated hosted acceptance remains pending.

## Start or reopen the workspace

If the server is already running, open [Sutram](http://127.0.0.1:5220/) in Edge. To check it in PowerShell, run

```powershell
Set-Location -LiteralPath 'D:\Hackathon Project\Sutram_V4_Local_Rehearsal_VSCode'
Invoke-RestMethod -Uri 'http://127.0.0.1:5220/api/accounts/config' |
  Select-Object mode,environment,operations
```

The expected values are `production` for Supabase authentication mode, `staging` for the project environment and `True` for operations. Stop if the environment differs. If the server is offline and port 5220 is free, start it with

```powershell
Set-Location -LiteralPath 'D:\Hackathon Project\Sutram_V4_Local_Rehearsal_VSCode'
npm.cmd run workspace
```

Keep that terminal open. Press Ctrl+C in that terminal to stop a foreground server. Use the same 127.0.0.1 address throughout a session. Do not start another instance on an occupied port.

## Sign in

Use the [unified login](http://127.0.0.1:5220/tool.html#/login) for all regular users. Use the [private Product Owner login](http://127.0.0.1:5220/tool.html#/product-owner/login) only for the owner. Dashboard selection follows the authenticated membership.

| Verified login ID | Landing and responsibility |
|---|---|
| sutram-test-owner@example.invalid | Private Agency Master. Platform-wide authority. Use only for authorized staging administration. |
| sutram-test-admin@example.invalid | Agency Overview. Manage teams, clients, approved projects, reports, proof sharing and amendments. |
| sutram-test-reddit-cod@example.invalid | Department dashboard. Review Community validation evidence through My Tasks. |
| sutram-test-search-cod@example.invalid | Department dashboard. Review Search validation work for SEO and GEO. |
| sutram-test-manager@example.invalid | Client management. Review delivery and maintain growth proposals across both assigned projects. |
| sutram-test-employee@example.invalid | My Tasks. Submit evidence on assigned work and respond to rework. |
| sutram-test-finance-lead@example.invalid | Finance dashboard. Review eligibility and approve a synthetic draft with its private PDF. |
| sutram-test-finance-exec@example.invalid | Billing and reconciliation. Check receipts independently. Invoice approval is restricted to Finance Lead. |
| sutram-test-client-poc@example.invalid | Client portal for Synthetic Community only. Review shared evidence, accept delivery, read reports and submit receipts. |

### Private password setup

Each preconfirmed account has a separate generated password. They are protected using Windows DPAPI for the Windows user who performed setup. Use a private screen and a second PowerShell window on that computer. Run

```powershell
powershell.exe -NoProfile -STA -ExecutionPolicy RemoteSigned -File "$env:LOCALAPPDATA\SutramRecovery\Open-SutramTestAccess.ps1"
```

Select one login ID. Hold **Hold to view locally** to read its password, then release to clear the field. The viewer closes after two minutes. Type the password into the corresponding sign-in form. This command uses a process-only policy setting. Never paste a password into a shell, chat or document. Keep the local protected store and recovery folder private. The synthetic addresses cannot receive recovery emails. If the Windows profile or store becomes unavailable, use separately authorized administrator recovery. The viewer cannot track password changes made elsewhere.

Use separate Edge profiles for simultaneous roles. Multiple InPrivate windows can share a session. Leave Remember me unchecked for testing. Sign out before changing identities.

## Rehearse the workflow

1. **Agency Super Admin** — Open Overview and select Community validation or Search validation. Use Team for employee records and My Tasks for dedicated assignments. Team and workload contains skills, working minutes, reporting manager and leave exceptions. Zero minutes records leave.
2. **Employee and COD** — Use the remaining Search validation tasks for a new exercise. Submit a synthetic PDF, PNG or JPEG from My Tasks. Sign in as the Search COD to review evidence independently and approve or return it. The Community client cannot see the Search project.
3. **Delivery and client** — For Community validation, review the two accepted deliverables and published report. Share only approved proofs intended for this client. Compare contracted quantities with verified delivery by period. Internal work is excluded.
4. **Finance** — Inspect the existing synthetic Community invoice. The test gross was INR 118.00. Verified cash of INR 50.00 and TDS of INR 5.00 left INR 63.00 outstanding. Inputs marked minor units use paise for INR. A receipt alone does not reduce a balance. A different authorized person must verify it. Do not reissue the test invoice or submit real payments.
5. **Growth** — Inspect the won proposal as Account Manager. The admin approved a separate synthetic amendment effective 14 December 2026. A won proposal alone leaves contractual terms unchanged. Use Projects for signed amendment review.
6. **Ask Sutram** — Select the project and ask “Outstanding invoices”, “Delivery” or “Employee workload”. Answers are limited to supported questions and visible records. Refresh after changes from another session.

## Acceptance boundary

Edge verified all nine logins and role destinations, new client creation, scoped questions and client persistence across sign-out and a fresh session. Other workflow transitions were exercised using authenticated staging APIs and real private Storage. The exercise used a reduced synthetic service cycle. It did not test every form or the future effective-date rollover. The secondary agency used for isolation testing was rolled back.

No live payment gateway, scheduled billing, public deployment or outbound messaging was activated. Do not send invitations, use real client information or treat any test PDF as a commercial document. The retained trial was configured for three active clients and an independent three-project limit.
