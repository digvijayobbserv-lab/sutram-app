# Sutram multi-agency local rehearsal and demo

Sutram is the independent product. The regular workspace remains blank; Opositive is available only in the separate local demo store after initialization. This prototype is not a production system. Local browser storage is unencrypted and does not provide secure tenant isolation.

## Windows / VS Code
1. Keep the existing project and browser data untouched. Open this project folder in VS Code.
2. Run `npm.cmd start` and open `http://localhost:5173/tool.html#/login`.
3. Use **Initialize local demo** only on localhost. Select the authorized `Opositive_V4_Private_Pilot.json` and `Opositive_V4_Private_Roster.json` once; this creates a distinct demo workspace and does not change `sutram.local.v5`.
4. The pilot's `brand` aliases become client names. Scope comes from the pilot task names, departments and quantities only. The supplied files contain no signed contract IDs, terms, dates, fees or currencies; no missing contract data is inferred.
5. **Explore Demo** launches the saved Opositive workspace. Sign in uses local fictional accounts with `demo1234`; the profile menu includes **Switch demo role**, **Exit demo**, and a confirmed **Reset Demo Workspace** action.
6. Import Artoreal separately from the Clients page using a one-record pilot JSON with the brand alias `Artoreal`.
7. The private roster remains a directory snapshot: its 88 people, original designations and available work emails do not become login users. All task owners and client contacts are fictional local accounts.
8. The demo uses a separate `sutram.local.demo.v1` browser key. Reset removes only this key; it does not clear regular local workspace data. Browser data is not encrypted or safe for a public/shared computer.
9. Run `npm.cmd test` and `npm.cmd run build` after edits.

## Production acceptance gates
- Implement verified Auth invitations, email ownership, password reset/MFA, server-side authorization and session revocation.
- Implement tenant-scoped database foreign keys and default-deny policies for data, storage, search, exports and AI calls. Prove two-agency and two-client isolation with direct API/database tests.
- Keep platform subscription billing separate from agency-to-client invoicing.
- Verify backup/restore, audit, retention, role grants and import preview before loading real agency data.

The demo launch and role switcher are enabled only on local HTTP development hosts. This browser-side gate is not production authentication or secure tenant isolation. No private data is bundled into `src`, `dist`, or website assets.
