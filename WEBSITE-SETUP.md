# Sutram website + workspace — setup guide

## 1. Run locally (no API key or dependencies for demo)
Install Node.js 24 from https://nodejs.org/ and extract the full ZIP. Open the sutram folder in VS Code. In the terminal run `node -v` then `npm start`. Open http://localhost:5173/ (not the HTML file directly). To use the included build without rebuilding, run `npm run serve`.

Pages: `/platform/`, `/`, `/about/`, `/services/`, `/pricing/`, `/contact/`, `/tool.html#/login`. All are on the same origin. Login as Agency using admin@sutram.demo / Demo@123, or Client using client@autonova.demo / Demo@123. Choose the appropriate portal. These are fictional demo accounts, not secure production authentication.

## 2. Publish a demo with a single URL
Go to https://app.netlify.com/ and sign in. For a static demo, use the manual deploy option and upload the extracted dist folder (or use the separate static ZIP, extracting it first). The platform assigns a public HTTPS URL. All pages and the browser-based workspace will work from that origin. This method does not deploy AI functions. Keep real data out. Preview headers currently discourage search indexing.

## 3. Git-based deployment (recommended for updates)
Create a private GitHub repository; upload the contents of sutram (not the parent folder). Never upload real .env or API credentials. In Netlify import the GitHub repository; build command npm run build, publish directory dist, Node 24; netlify.toml already contains these settings. Deploy. For contact enquiries enable Netlify Forms detection, redeploy, then test a real submission and configure notification recipients under Forms. Local contact submission deliberately returns 503 instead of pretending to send. No notification email has been invented.

## 4. Domain
In Netlify Domain management add your purchased domain, follow the displayed DNS instructions at your registrar, and verify HTTPS. Example only: https://yourdomain.com/ and https://yourdomain.com/tool.html#/login. Do not remove noindex until you are ready for public indexing. The demo is publicly accessible if deployed without access protection.

## 5. Customize
Edit website/index.html and website/about/index.html, services/index.html, pricing/index.html, contact/index.html. Shared styling: website/site.css. Run npm run build after changes. Tool entry: tool.html; existing app source: src/. The displayed prices are proposed, not active subscriptions. No online payment or signup is implemented.

## 6. Optional AI (local only until secured)
Run npm ci to install SDK dependencies. Set ANTHROPIC_API_KEY in your terminal environment (PowerShell: $env:ANTHROPIC_API_KEY='your-key'; macOS/Linux: export ANTHROPIC_API_KEY='your-key'). Run npm start. Never expose the key in browser code. AI endpoints currently lack production authentication: do not configure a live key on an unrestricted public demo. Before enabling hosted AI add server-side authentication, tenant checks, rate limits, usage quotas and validate provider/model configuration. Live API was not tested.

## 7. Production release gate
Deploy and validate Supabase migrations in staging; implement server-side sessions, tenant scoped reads/writes, private storage, transactional business rules, secure API endpoints, audit and backups. Add signup and subscription checkout only after authorization is reliable. Then test across roles and devices, run an internal pilot and deploy production. See PROJECT-ROADMAP.md. Data currently stays in each browser, demo login is not secure, no real client data should be used.

## 8. Validation
38 TypeScript modules rebuilt using Node 24. All 41 existing automated tests passed with simulated AI. HTTP smoke tests for website and workspace assets performed locally. Browser automation was attempted but local navigation was blocked by the environment. Hosted deployment, forms, live AI and real authentication are not verified.
