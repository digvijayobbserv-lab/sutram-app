# Testing checklist

## Automated (`npm test`)

29 tests: 11 unit tests (`tests/calc.test.ts`) and 18 integration tests (`tests/workflow.test.ts`). The integration tests drive the real services on an in-memory copy of the demo data. They cover:

- [x] Demo seed volumes; every record fictional (`.demo` emails, `.example` sites, demo flag); no over-approval or over-allocation; unique invoice numbers; one deployment per project per month
- [x] Login: demo credentials, agency/client portal separation, wrong password, deactivated user
- [x] Admin creates a user; non-admin refused; duplicate email refused
- [x] Onboarding steps 1–8 → submit (blocked while incomplete) → AM cannot approve → Management approves → SOW v1 approved
- [x] Deployment: duplicate month refused; another AM refused; tasks blocked until deployed
- [x] Team Leader allocation 4 × 5 = 20; over-allocation refused atomically; executives cannot allocate; owner required
- [x] Evidence: required before QA; URL deliverable rejects file-only evidence; disallowed file type; same URL on two tasks refused; only the assignee submits
- [x] QA: executives cannot review; reject requires a reason; rework → resubmit → approve requires criteria; review rounds recorded
- [x] Self-approval refused; enabling the exception requires a documented policy; reviewer must record a reason
- [x] Client isolation: projects, tasks (none), search, dependencies (client-visible only), cross-company response refused
- [x] Month-end closure: permission, comments required, totals 24 / 16 / 8, backlog keeps original month, open task follows backlog, no double close, no tasks on closed month
- [x] Reopen: Management only, reason required, re-close creates no duplicate backlog, one closure record with reopen log
- [x] Next month: workload = 20 planned + 5 backlog = 25; clearing backlog keeps original month; reopen refused after carried work approved
- [x] Backlog adjustment: permission, reason, cannot exceed remaining, never negative
- [x] Billing: permission, totals with 18% tax, duplicate month or number refused, discount cap, no payment on draft, partial payment, overpayment and duplicate reference refused, cannot cancel a paid invoice, outstanding reaches 0
- [x] Invoice visibility per role (Client Admin own company only, Client Viewer none, Executive none)
- [x] Notifications de-duplicated and respect preferences
- [x] Unit: workload 20 + 5 − 18 = 7 then 27; zero-workload %; never negative; invoice maths and status; dependency delay and ageing; evidence rules; date rollover; 16-role matrix

## Manual browser walkthrough (performed for this build)

| # | Check | Result |
|---|---|---|
| 1 | Sign in via demo account buttons (agency and client) | Pass |
| 2 | All 28 agency routes render as Super Admin with no console errors | Pass |
| 3 | 168 project-tab, closure, deployment and task pages render | Pass |
| 4 | Route guards per role: Super Admin, Account Manager, SEO TL, SEO Exec, QA Exec, Finance Exec, Client Admin, Client Viewer | Pass |
| 5 | Executive opens own task; another person's task shows "Task not found" | Pass |
| 6 | Submit for QA disabled until evidence; add URL evidence → submit with confirmation | Pass |
| 7 | QA review modal: rework without comment shows field error; with comment returns task | Pass |
| 8 | Allocation dialog (TL): pre-filled 4-way split, over-allocation refused with nothing created, valid split creates 4 tasks | Pass |
| 9 | Client approvals: "Request changes" needs a comment; Approve records the response | Pass |
| 10 | Global search (Ctrl K) groups projects, people, companies and tasks | Pass |
| 11 | Reset demo data (Super Admin) restores the seed | Pass |
| 12 | Dashboard shows 12 KPIs, 7 charts, 6 tables at 1440 × 900 | Pass |

## Suggested manual checks before a demo

- [ ] Create a project through the wizard as `rohan.am@sutram.demo`, then approve it as `director@sutram.demo`
- [ ] Deploy AutoNova Motors for the current month (left as a draft in the seed) and allocate as `ananya.seo@sutram.demo`
- [ ] Close the previous month for a project from **Month-End Closure**, then reopen it as Director
- [ ] Generate next month's invoices as `pooja.finance@sutram.demo`, mark one as sent and record a part payment
- [ ] Upload a PDF as evidence (≤ 10 MB) and open it from the task
- [ ] Check the client portal as `client@autonova.demo` and `viewer@autonova.demo` (no invoices)
- [ ] Resize to a phone width and use the navigation drawer
