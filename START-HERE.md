# Start here — Sutram validated demo baseline

1. Install Node.js 24 (or the repository's stated minimum Node 22.18+).
2. Unzip and open a terminal inside `sutram`.
3. Run `npm test`, then `npm start` (core demo works without npm install).
4. Open http://localhost:5173 and sign in to Agency with `admin@sutram.demo` / `Demo@123`.
5. For real AI calls install dependencies with `npm ci`, set ANTHROPIC_API_KEY in your server environment, and restart. Confirm the provider model and API parameters are supported by your account. Do not use sensitive client data or publicly expose a funded key in this unauthenticated demo.
6. Read README.md for functionality and PROJECT-ROADMAP.md for remaining production work.

Validation: 41/41 automated tests pass with fake AI clients; 38 frontend modules build; import consistency checks pass. Real provider calls, database migrations and browser E2E are not verified. The package is a demo baseline, not final commercial production software.
