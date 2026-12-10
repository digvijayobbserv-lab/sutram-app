# Sutram — Red / Black / White edition

## Quick setup
- Static ZIP: extract, upload folder containing index.html to https://app.netlify.com/drop. Open generated HTTPS link. Static demo has no live AI backend.
- Full ZIP: extract, open sutram folder in VS Code, install Node 24, run `npm start`, open http://localhost:5173/. Run `npm test` to verify. See WEBSITE-SETUP.md for forms, Git deployment, domain and production requirements.
- Agency demo: admin@sutram.demo / Demo@123; client demo: client@autonova.demo / Demo@123. Fictional information only.

## CRM UI UX.pdf alignment
Page 1: powered-by brand; agency/client login; username email, password, existing demo reset flow; Current Clients and Onboard Project on dashboard for authorized users. Existing 9-step wizard retained rather than removing approval and validation. New optional persisted fields in basic information: target age, target gender, SEO COD (text reference, exact role unspecified), TL name of AM, client finance POC. Account details use non-sensitive commercial notes; contract upload remains Documents step. Client POC, competitor names, retainer, billing and actual team selections are in the existing steps.
Page 2: Onboarding > Scope of Work > Load CRM UI/UX sample adds seven positive-count deliverables (80 total): Content Writing 10, Content Strategy 10, Backlink 10, Outreach 10, Tech Recommendation 10, Reddit Thread 10, Reddit Comment 20. Zero-count Tech Implementation omitted because active SOW requires positive counts. Scrub Team mapped to existing Outreach role pending dedicated team design; content writing uses Content team and Client ownership. Ownership is not identical to a linked dependency: raise actual blockers in Dependencies. Review sample and confirm only authorized, platform-compliant work. Existing month selection, draft, backlog and lead selection retained; Deploy Now requires existing approval gates. Dedicated Scrub roles and a two-step wizard are not implemented. New fields are in browser storage only; production migration is pending.

## Brand and competitor inspiration
Opositive site could not be accessed; red #c81020, black #111111 and white #ffffff chosen from requested palette, not extracted brand guidelines. Semantic status colors preserved. Website and login/dashboard share the palette.
Teamwork: role-based solutions and product tour (https://www.teamwork.com/).
Productive: dedicated AI section and integrations roadmap (https://productive.io/).
Scoro: scope-to-billing workflow and role-oriented value (https://www.scoro.com/).
ManyRequests: agency/client demo and portal visibility (https://manyrequests.com/).
Accelo: demo enquiry CTA and delivery-risk positioning (https://www.accelo.com/uk).
Screendragon: scope, approvals and workflow positioning (https://www.screendragon.com/).
Kantata: resource and forecast capability inspiration, not a claim of implemented forecasting (https://www.kantata.com/).
New public platform page, feature availability table, homepage process/AI/roles/integrations/FAQ sections and pricing comparison. No copied assets, customer logos, fabricated testimonials or performance claims.

## Limitations
Existing demo login and storage are browser-only. No live database, payment checkout, hosted AI security, or production deployment. Contact form requires Netlify configuration. Noindex retained for demo. See REDESIGN-TESTS.txt for regression tests. Browser rendering/interaction not verified in this revision.
