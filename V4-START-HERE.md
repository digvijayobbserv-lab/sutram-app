# Sutram V4 — independent multi-agency rehearsal

1. Stop any previous server with Ctrl+C. Open the project folder containing `package.json` in VS Code. Run `npm.cmd start` and open `http://127.0.0.1:5173/tool.html#/login`.
2. First-time setup creates only a local Platform Super Admin. The new browser storage key is `sutram.local.v5`; existing browser data is not deleted or migrated.
3. Use **Platform Super Admin Login → Agency Master → Register agency** to create a customer agency in the regular local workspace, which starts empty. To launch the separate presentation demo, use **Explore Demo** and select the authorized local files; that initializes the Opositive demo agency in its isolated store.
4. Sign out and choose **Agency Login** using the newly registered agency administrator. The workspace is empty until this agency adds or imports its own data.
5. Keep the Opositive employee roster JSON and pilot-client JSON as separate private files. Import either only after registering Opositive and signing in to its selected workspace. The pilot import generates synthetic rehearsal tasks; it is not operational client data and billing is blocked.
6. Use **Client Login** only for accounts created for a client company in the chosen agency workspace.
7. Local authentication and browser-side workspace filters are rehearsal-only, user-editable, and do not provide secure tenant isolation. Never use real employee/client data or production credentials.
8. Run `npm.cmd test` and `npm.cmd run build` after edits. Preserve the existing source and browser data; no migration/deletion is performed by setup.

## Production limitations

The Supabase migrations are legacy, unexecuted drafts and do not establish verified tenant isolation. Production requires verified Auth, server-side authorization, agency/client scoped database keys, default-deny policies for every table/storage object, and successful two-agency/two-client direct-access tests. Platform subscription billing is not implemented and must remain a separate ledger from agency-to-client invoices.
