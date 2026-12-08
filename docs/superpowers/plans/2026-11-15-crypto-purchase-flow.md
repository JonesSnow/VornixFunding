# Crypto Purchase Flow Implementation Plan

> Implement inline in the authorized D:\VORNIX checkout. Preserve unrelated work. Do not push to GitHub.

**Goal:** Replace the unpaid request CTA with crypto purchase, verified payment and reserved MT5 account fulfillment.

**Architecture:** Use NOWPayments server-to-server API and signed IPNs; authenticated polling supports localhost. Reserve verified matching demo stock and fulfill only after a verified completed payment. Sandbox is the default.

**Tech Stack:** Next.js 15, TypeScript, Tailwind, Prisma 6, PostgreSQL, NOWPayments Payments API, Vitest and Playwright.

**Spec:** docs/superpowers/specs/2026-11-15-crypto-purchase-flow-design.md

## Global Constraints

- Preserve local-first Windows, Next.js, TypeScript, Tailwind, Prisma and PostgreSQL.
- Keep provider secrets server-only; wallet private keys remain outside VORNIX.
- Do not fulfill before server-verified finished payment matching order and price.
- Do not create payment if no verified, healthy, fresh matching demo stock exists.
- Use published product price/rules and server-side discount validation.
- Do not reset databases or push changes.

## Review Focus

- Duplicate checkout and IPNs cannot double-charge or double-assign.
- Forged signatures, wrong order, wrong amount/currency and stale inventory cannot fulfill.
- Failed/expired payments release stock reservation and discount capacity.
- Localhost polling works without exposing provider secrets or requiring a public callback.
- Mobile checkout shows coin/network, exact amount, address, expiry and recovery states without overflow.

---

### Task 1: Payment and reservation schema

**Files:** prisma/schema.prisma, new migration, tests/lib/payments/purchase-reservation.test.ts.

Add order idempotency and reserved-stock fields; unique provider payment IDs and crypto amount/currency/address/network/expiry. Test constraints, inspect the additive migration and local rows, create and verify a local backup, apply locally, and confirm Prisma diff is empty.

### Task 2: NOWPayments adapter

**Files:** src/lib/payments/nowpayments.ts, src/lib/payments/nowpayments-signature.ts, tests/lib/payments/nowpayments.test.ts, env.example, .env.example.

Test supported currencies, API errors, status mapping and SHA-512 HMAC signatures. Implement server-only requests and sandbox-by-default configuration. Ensure errors never expose credentials.

### Task 3: Checkout and fulfillment

**Files:** src/lib/payments/purchase.ts, src/lib/evaluations/activation.ts, checkout/status/webhook API routes, tests/integration/crypto-purchase-flow.integration.test.ts.

Test no-stock rejection with no leftover rows, pending reservation without evaluation, verified payment creating one evaluation/assignment, duplicate confirmation, tampering, partial/overpayment, expiry and provider failure. Fulfillment, audit and email queueing happen transactionally.

### Task 4: Customer purchase UI

**Files:** catalogue CTA, authenticated checkout/order pages, customer payments API/page, tests/e2e/crypto-purchase-flow.spec.ts.

Build Buy account → selected offer review → discount → crypto selection → exact payment instructions → status polling → payment history. Test guest sign-in return, mock provider, missing stock/credentials, desktop, mobile and Firefox. Run the design detector.

### Task 5: Admin and documentation

**Files:** admin payment UI/API, PRODUCT.md, business/decision logs, implementation and QA reports.

Show provider/coin/amount/order/customer/status to admins; keep status changes provider-authoritative. Run full unit/API, integration, typecheck, lint, Prisma, build and browser verification. Report sandbox coverage and remaining live credentials/provider test.

