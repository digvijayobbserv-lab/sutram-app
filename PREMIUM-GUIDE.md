# Sutram Premium Website

Public website refresh: responsive navigation, interactive sample dashboard, step-by-step workflow explorer, role selector, pricing plan finder, FAQ, clearer CTAs and redesigned footer. Existing application and its PDF-based onboarding are unchanged.

## Run locally
Use Node.js 24. Extract the complete ZIP, open the sutram directory, run `npm start`, then visit http://localhost:5173. Use `npm test` for regression tests. Edit website/index.html, website/site.css, website/site.js or the individual page folders. Run npm run build after edits.

## Host the demo
Extract the hosting ZIP and upload the directory containing index.html to https://app.netlify.com/drop. Enable Netlify Forms and redeploy to receive enquiries. The static build cannot execute live AI APIs. Existing demo login and browser-local storage are not production authentication or shared data. Pricing suggestions are informational, not checkout.

## Validation
38 modules built; 41 existing regression tests passed. Public website JavaScript syntax and internal links checked. Browser navigation was blocked by the environment; new interactions and responsive layout require browser testing on your machine. No public deployment performed.
