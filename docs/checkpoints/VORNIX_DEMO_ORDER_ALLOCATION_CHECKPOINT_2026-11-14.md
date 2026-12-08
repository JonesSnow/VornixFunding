# VORNIX demo order and allocation checkpoint

**Date:** 2026-11-14  
**Workspace:** `D:\VORNIX`  
**Application:** `http://127.0.0.1:3000`  
**Database:** Neon `development` (production untouched)

## Verified flow

```text
Verified customer
  → request a published program
  → unpaid Order + PENDING Evaluation
  → match category, size, currency and fresh healthy DEMO stock
  → atomically reserve the MT5 account
  → queue a customer notice without the password
  → expose assigned credentials to the authenticated local MT5 agent
```

The local PostgreSQL integration check exercised the signed-in customer API, database writes, email-outbox call (mocked), account assignment and MT5 agent queue with disposable synthetic fixtures. It passed **1/1**. A separate regression check verified the account compatibility filters are included in the atomic stock claim. No real customer, credential, payment, or trade was used in this integration check.

## Evidence

- Unit/API: **169 passed**; the opt-in integration test is skipped by the standard suite and was run separately (**1 passed**).
- Browser: **30/30** across desktop Chrome, mobile Chrome and desktop Firefox.
- TypeScript, lint, Prisma schema validation, dependency audit: passed.
- Production build: passed; **71 routes** generated.
- Local PostgreSQL: **7 migrations current**.
- Neon `development`: additive migration `20261114130000_order_evaluation_link` applied; **7 migrations current**.
- Live smoke: home and public catalogue returned HTTP 200; Neon database and MT5 agent reported healthy.
- Neon development data: **26 draft programs, 41 stages, 0 published programs, 0 MT5 stock accounts, 0 orders, 0 evaluations**.
- The app remains running against Neon development at port 3000. The separate Opera window could not be captured because the Windows browser bridge timed out twice; browser E2E is the UI evidence for this checkpoint.

## Next steps

1. Reconcile the 26 existing draft records to the user's 17-product rulebook and retain the unpublished state.
2. Register the authorized MT5 demo account through Admin → Accounts, then verify identity, DEMO mode, snapshot ingestion and outage handling through the local agent.
3. Complete legal/compliance review before publishing any program.
4. Once an approved program and compatible verified stock exist, place a real customer request and confirm the real outbox email and customer view.
5. Keep activation and automated risk progression closed until rule formulas, UTC reset and trading-day rules are approved and enforced.

Checkout, payment processing, payout transfer and live-capital operation remain outside the initial simulated-demo model. No GitHub push or production database change was made.
