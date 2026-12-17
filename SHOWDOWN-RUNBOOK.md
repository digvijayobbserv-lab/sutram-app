# Sutram Showdown — Judge Demo Runbook (Friday, Dec 18, 2026)

## 0. Database Seed (Run Once in Supabase SQL Editor)
Execute `supabase/production_migrations/018_showdown_5client_seed.sql` in Supabase SQL Editor to cleanly seed the 7-person team and 5 clients (`Kaveri Mobility`, `Vardaan FinTech`, `Aranya Wellness`, `Zestora Foods`, `Nirmaan Infra`).

---

## 1. Marketing Website & 20s Process Showcase
- Open `/` (`https://sutram-app.vercel.app/`)
- Scroll right below Hero to **How Sutram Works** (5 clickable steps, zero timers, auto-pauses when scrolled out of view).
- Open `/contact/` → submit an enquiry → arrives in Microsoft Teams & Owner email (`RESEND_API_KEY`).

## 2. Rule-Based AI Quality Agent & Explainable 1-Click Client Approval
- Switch Workspace → **Account Manager** → **Approvals**.
- **Kaveri Mobility** has 1 Reddit Thread in **Awaiting Client Approval** (`AI Approved · 94/100` with 4 deterministic rule checks + rationale).
- Click **Generate 1-Click Link** → open `/tool.html#/approve/:token` → show live **AI Quality Score (`94/100`)** & click **Approve Deliverable →** (updates DB + sends Teams alert).

## 3. Live Proof-of-Work URL Verification
- Switch Workspace → **Execution** → open **Kaveri Mobility** deliverables:
  - `https://example.com` → **Verify Live URL** → `Live Verified (200 OK)`.
  - `https://example.com/missing-thread-404` → **Verify Live URL** → `Removed / Broken (404)`.

## 4. Pro Growth Intelligence & Fixed Cross-Sell Playbook + 16:9 PPT Deck
- Switch Workspace → **Account Manager** → **Growth Opportunities**.
- Click **Cross-Sell Pitch: Kaveri Mobility** (Reddit → SEO) or **Cross-Sell Pitch: Zestora Foods** (SEO → Reddit) to view the 7-part structured playbook.
- Click **Scan White-Space Opportunities** → **16:9 Deck** to download the presentation PDF.

## 5. AskSutram Voice Assistant + Female SVG Avatar + PDF & Contract Retrieval
- Open **Ask Sutram** in any workspace (supports **EN-IN**, **EN-US**, **HI-IN**, and **Hinglish**).
- Try:
  - *"Show Kaveri Mobility's onboarding contract and scope."* → Retrieves stored `op_contracts` terms.
  - *"Export a PDF report of client-wise pending invoices."* → Generates a real downloadable PDF button directly inside the chat bubble.
  - *"Which clients are at churn risk?"* → Surfaces **Zestora Foods** with delayed tasks & overdue invoice `INV-ZF-2026-02`.

## 6. Finance 60-Day Cashflow Forecast & Collection Nudge
- Switch Workspace → **Finance Workspace**:
  - **Collections** → click **Draft Reminder** on **Zestora Foods (`INV-ZF-2026-02`)** or **Nirmaan Infra (`INV-NI-2026-02`)**.
  - **Reports & Forecasts → Revenue Forecasts** → click **Run 60-Day Cashflow & TDS Check**.
