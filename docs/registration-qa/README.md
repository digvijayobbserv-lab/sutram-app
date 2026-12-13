# Sutram V5.0 registration acceptance

Baseline `0faf047` on `feature/agency-pilot`. The local checkpoint containing this report includes the changes and captures. Use `git log -1 --format=%h -- docs/registration-qa/README.md` to locate it.

[Open the local registration page](http://127.0.0.1:5220/tool.html#/register) or run `npm.cmd run workspace` from the repository root if the server has stopped. [Compare all 24 screenshots](gallery.html) by opening the gallery locally.

The current responsive browser acceptance captures login, signup, simulated email verification, website research, profile, agency details, and dashboard at 1366×768, 1920×1080, 768×1024, and 390×844. It writes only to `docs/registration-qa/fast-track/`; the earlier before/after captures are preserved. Run it with `SUTRAM_REGISTRATION_QA_DIR=docs/registration-qa/fast-track node scripts/registration-visual.mjs`, then reopen the gallery to review the new captures. Signup, authentication, trial activation, account data, and research responses are synthetic and intercepted locally.

## Findings and changes

The public trial handler previously read homepage metadata and a short text fragment. It assigned one confidence label to regex matches, searched for the first industry keyword, and deduplicated literal strings. The administrator form could skip website checks. The replacement validates on the server even at submission. Website changes discard the draft. A restricted site enters a separate manual domain review handled by the Product Owner. Email verification and owner approval remain required. Neither an HTTPS response nor a website claim proves legal identity or agency ownership.

Registration now progresses from website to editable business profile to agency and administrator details to verification. The profile separates official claims, activity classifications, AI suggestions, conflicts and missing information. The original evidence and the applicant’s values are stored separately in the existing registration JSON fields. The existing activation process carries the reviewed public information into the agency. The commercial limit remains one active client. Project capacity remains independently configurable. No sample records are inserted.

### Public research results

The Techmagnate capture covered 11 public pages, including the [homepage](https://www.techmagnate.com/), [About](https://www.techmagnate.com/about-us.html), [FAQ](https://www.techmagnate.com/faqs.html), [Contact](https://www.techmagnate.com/contact-us.html), [SEO](https://www.techmagnate.com/seo-services.html), [AI SEO](https://www.techmagnate.com/ai-seo-services/), privacy, portfolio and additional service pages. These are first-party sources. Nothing was marked independently cross-verified.

| Field | Observed result | Basis |
| --- | --- | --- |
| Brand and overview | Techmagnate provides performance marketing, creative and AI services | [Homepage](https://www.techmagnate.com/) |
| Primary activity | Digital marketing and advertising, flagged for review | [Company description](https://www.techmagnate.com/) |
| Founded | 2006 | [About](https://www.techmagnate.com/about-us.html) |
| Headquarters | New Delhi, India | [Homepage FAQ](https://www.techmagnate.com/) |
| Offices | New Delhi, Mumbai, Pune, Bengaluru, Chennai | [Contact](https://www.techmagnate.com/contact-us.html) |
| Business contact | enquiry@techmagnate.com and +91 9910308266 | [Contact](https://www.techmagnate.com/contact-us.html) |
| Team size and credential | 300+ and Google Premier Partner, both company-reported | [Homepage](https://www.techmagnate.com/) |
| Services | SEO, digital marketing, email, content, PPC, social advertising and marketing, app store optimization, conversion optimization and web design | [Service navigation](https://www.techmagnate.com/contact-us.html) |
| Specialties | Enterprise, AI, technical and local SEO remain distinct. AEO and GEO are separate | [SEO](https://www.techmagnate.com/seo-services.html) and [AI SEO](https://www.techmagnate.com/ai-seo-services/) |
| Sectors served | BFSI, education, healthcare and ecommerce | [Industry navigation](https://www.techmagnate.com/contact-us.html) |
| Audience | Large enterprises, AI inferred from a public excerpt | [Homepage](https://www.techmagnate.com/) |
| Legal entity | No sufficiently supported legal name in the captured evidence. Left blank for confirmation | No registry integration available |

The same pipeline classified [Shopify](https://www.shopify.com/) as e-commerce software and [Patagonia](https://www.patagonia.com/) as outdoor apparel and equipment. These checks demonstrate three examples, not universal accuracy. Deterministic extraction underlies the screenshots. A separate live Gemini pass on public excerpts produced the audience suggestion. The output may vary with site content and model availability.

### Controls and limitations

- Shared homepage validation normalizes HTTPS and checks syntax, public suffix, DNS answers, pinned connections, TLS, redirects, status, media type and business content. Only the same domain and its www variant are eligible. Robots rules apply. Login, API, private paths and arbitrary query strings are excluded. Only bounded PNG and JPEG logos are accepted. No browser execution of crawled scripts.
- One research run allows up to 11 HTML pages, 18 network requests, two page workers, 4.5 MB of response content and a 56-second crawl deadline. The shorter manual path checks the site without AI. Results are cached for 15 minutes across up to 32 hostnames. Partial content and access restrictions are surfaced.
- Public research allows three attempts per minute and 12 per rolling day per IP, 15 per domain per day, 100 daily total and two concurrent operations. Final registration checks also have a concurrency limit and hourly budgets. Gemini is server-only with at most one bounded call per uncached research run, two calls a minute and 20 a day. Only literal spans from selected excerpts can fill a limited set of fields. AI cannot supply legal identity or numerical claims.
- Budgets and cache are process-local. Distributed deployment would require shared enforcement. Site checks are heuristic and English-oriented. JavaScript-only sites, blocking, redirects to other domains, sparse evidence and unsupported logos can limit results. No paid search, reputation feed or registry lookup was assumed. Account approval is still a human decision.

### Verification

- `npm.cmd run build` built 83 modules. `npm.cmd test` passed 197 tests with zero failed or skipped. Synthetic tests include malformed inputs, mixed and rebound DNS, missing domains, certificate and connection failures, parked pages, redirects, robots rules, conflicting dates, unsupported legal names, prompt injection, model quotas, duplicate agencies, stale evidence and manual owner review.
- `node scripts/registration-check.mjs` used fresh Edge sessions with real public research and intercepted authentication and account writes. Research, manual entry, pending denial, simulated verification callback, private owner approval, unified login, empty workspace, anonymous private API denial and quota enforcement passed.
- `node scripts/registration-visual.mjs` exercised six screens at 1440×960, 1280×800, 768×1024 and 390×844 with no horizontal overflow or uncaught browser errors. Changing the domain removed prior suggestions. Account responses were local fixtures. The former combined review and details screen appears twice in the baseline. The local workspace page also passed a keyboard invalid-address check.
- No hosted account creation, hosted writes, migrations, invitations, live verification email, billing or public deployment. Hosted end-to-end approval was not exercised. The hackathon restore tag remains at `fc70c55`.

### Changed files

- Research and server integration in `server/businessCrawl.ts`, `server/businessProfile.ts`, `server/registrationResearch.ts`, `server/websiteResearch.ts`, `server/aiProvider.ts`, `server/accounts.ts`, `server/pilot.ts`, `server/onboardAnalyze.ts` and `scripts/serve.mjs`.
- Shared contracts and UI in `src/core/businessWebsite.ts`, `src/core/clientProfile.ts`, `src/core/research.ts`, `src/data/websiteResearch.ts`, `src/pages/account.ts`, `src/pages/pilot.ts`, `src/ui/research.ts` and `styles.css`.
- Dependencies in `package.json` and `package-lock.json`. Tests in `tests/accounts.test.ts`, `tests/businessResearch.test.ts`, `tests/registrationResearch.test.ts`, `scripts/registration-check.mjs` and `scripts/registration-visual.mjs`. Captures, gallery and report in `docs/registration-qa/`.
