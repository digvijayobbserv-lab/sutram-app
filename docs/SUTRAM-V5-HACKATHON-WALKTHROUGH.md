# Sutram V5.0 hackathon walkthrough

**Duration:** 7 minutes
**Environment:** localhost presentation harness; synthetic scenarios only. No live accounts, client data, email, payments or invoice dispatch.

Open the public website at `http://127.0.0.1:5210/`. The isolated rehearsal runs at `http://127.0.0.1:5211/show`; append `?trial` for the one-client commercial trial. Keep the two scenarios separate.

| Time | Demo |
| --- | --- |
| 0:00–0:45 | Show the Sutram website and Agency/Client entry points. Open the separate localhost Product Owner sign-in route, then explain that this rehearsal uses synthetic role switching and is not production authentication. |
| 0:45–1:30 | Open `/show?trial`. Review a synthetic agreement, its generated scope and missing-term review, confirm activation, then attempt a second client and show the one-client restriction. Reset the trial. |
| 1:30–2:20 | Open `/show`. Show the authorized pilot's two synthetic Reddit clients and `2 / 3` capacity. Onboard the SEO/GEO client in the third slot; review the AI priorities or labelled template fallback before confirming. |
| 2:20–3:30 | In Execution, run automatic allocation. Switch to Employee, submit synthetic evidence, switch to COD for independent QC, then Client to approve. Show the delivery report's verified work, backlog, and dependency state. |
| 3:30–4:00 | Return to Owner → Delivery. Compare selected dates, last/prior week and current/prior month. Apply a custom historical range and point out that unverified work is not counted. |
| 4:00–5:10 | Open Finance as Finance. Advance the synthetic clock to create eligible drafts, approve a draft, and show its simulated invoice PDF. Switch to Client, submit only the sample receipt, then Finance independently matches the synthetic statement. Explain that no money or notification is sent. |
| 5:10–6:15 | As Owner, open Growth. Review the cited research and measured result, editable estimate/cost/margin and capacity warning. Draft the AI pitch (or use the labelled fallback); record Won, then confirm only with synthetic acceptance and amendment references. |
| 6:15–6:45 | Ask Sutram a finance question as Finance, then switch to Manager and show finance access is restricted. Point out that the assistant answers from scoped synthetic records. |
| 6:45–7:00 | Reset the pilot scenario. Close by distinguishing the local showcase from hosted staging and noting migration 012 remains unverified until authorized read-only access is available. |

## Presenter safeguards

- Use only the built-in synthetic contracts, histories, identities and receipts.
- Do not select private files or enter real URLs, employee data, contract terms or credentials.
- Keep any Gemini result within the approved synthetic prompts. If a provider is unavailable, show the explicitly labelled template fallback.
- Reset with the on-screen control; do not clear browser storage or change hosted data.

## Acceptance automation

Run `node scripts/presentation-check.mjs` with the local preview and presentation services available on ports 5210 and 5211 and Microsoft Edge installed. It exercises the public route separation, both client caps, third-slot SEO/GEO onboarding, allocation, evidence, QC, client approval, delivery comparisons, synthetic billing/receipt reconciliation, growth amendment, scoped Ask Sutram, reset, and contract fallback.
