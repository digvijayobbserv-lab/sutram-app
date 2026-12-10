# Opositive employee directory — private local staging

The Opositive employee roster is a separate private import file. It is not embedded in Sutram source, website assets, or the generated application. Do not copy it into the repository, `dist`, a public demo, or this chat.

## Required import order
1. Start the local rehearsal with `npm.cmd start` and open `http://localhost:5173/tool.html#/login`.
2. On first use, create a local Platform Super Admin. This creates no agency.
3. In **Platform Super Admin Login → Agency Master**, register **Opositive** as a customer agency. Do not select or upload employee data during registration.
4. Sign out and select **Agency Login** using the Opositive administrator account created by registration.
5. In that selected workspace, go to **Administration → Employees → Employee Master** and import the separate Opositive roster JSON. Confirm replacement only after checking the selected agency name.

The directory remains staging data; it does not provision users, verify work email ownership, assign permissions, or create HR performance records. Never use real employee details in this browser-only rehearsal: browser storage and JavaScript checks are not secure tenant isolation. Production import must wait for verified authentication and database-enforced access controls.

The Opositive pilot-client JSON is a different file and a different import flow. Use it only after Opositive has been registered and selected; importing it creates synthetic rehearsal projects and tasks, not client billing.
