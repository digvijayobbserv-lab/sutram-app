# V3 import guidance — superseded

This note described an older customer-specific local prototype. The current Sutram V4 flow starts without any agency. Create the Platform Super Admin, register Opositive through **Agency Master**, sign in to that selected **Agency Login**, then use **Administration → Employees → Employee Master** for the separate private roster file.

Do not import the Opositive employee roster or pilot-client JSON into any other agency. Keep both files out of source, `dist`, public hosting and Git. Local staging does not create login accounts or verify work-email ownership. This browser-only build is not suitable for real employee/client data and does not provide secure tenant isolation.

For current instructions, see [OPOSITIVE-START-HERE.md](./OPOSITIVE-START-HERE.md) and [OPOSITIVE-EMPLOYEE-IMPORT.md](./OPOSITIVE-EMPLOYEE-IMPORT.md).
