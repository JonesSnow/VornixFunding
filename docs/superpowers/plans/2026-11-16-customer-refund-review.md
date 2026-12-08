# Customer Refund Review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let customers submit a refund review request for a settled crypto payment and let administrators approve or reject it with an audit trail, without pretending to transfer funds.

**Architecture:** Reuse Prisma's existing `Refund` model. Add a customer request API, an admin list/review API, a request form/status in purchase history, and a review queue on the existing payment operations page.

**Tech Stack:** Next.js App Router, TypeScript, Prisma, Vitest, React Testing Library, existing email outbox.

**Spec:** `docs/superpowers/specs/2026-11-16-customer-refund-review-design.md`

## Global Constraints

- Only `COMPLETED` and `OVERPAID` payments can enter review.
- The server derives customer ownership and the full request amount from persisted payment/order data.
- Reuse the existing unique refund-per-payment relation; no migration.
- Approving a request never changes payment state, sends money, or marks it processed.
- Admin role checks use the current database role helper.

## Review Focus

- A customer attempts to request a refund for another customer's payment: return 404 and create no row.
- Two requests race for one payment: at most one `Refund` row is created; the other receives 409.
- A customer requests an unpaid or disputed payment: reject without creating a row.
- An administrator attempts to review a non-pending record: return 409.
- A reject decision without a useful reason: return 400 and leave the request pending.

---

### Task 1: Customer request and purchase-history status

**Files:**
- Create: `src/app/api/customer/refunds/route.ts`
- Create: `tests/api/customer-refunds.test.ts`
- Modify: `src/app/api/customer/payments/route.ts`
- Modify: `src/components/customer/PaymentHistory.tsx`
- Test: `tests/components/customer/payment-history-refund.test.tsx`

**Interfaces:**
- `POST /api/customer/refunds` accepts `{ paymentId: string, reason: string }` and returns `{ refund }` with HTTP 201.
- `GET /api/customer/payments` adds the latest refund status and ID to the displayed payment.

- [ ] Write route tests for auth, role, validation, ownership, settled status, duplicate request, transaction/audit/outbox, and server-derived amount.
- [ ] Run `pnpm.cmd exec vitest run tests/api/customer-refunds.test.ts`; expect failures because the route is absent.
- [ ] Implement the route with a serializable transaction; translate unique conflicts into 409.
- [ ] Add a compact request form and status display to each eligible purchase. The copy must state that a review request is not a transfer.
- [ ] Test loading, pending status, request submission, and API error display with mocked fetch.
- [ ] Run both focused test files and confirm they pass.

### Task 2: Admin review queue

**Files:**
- Create: `src/app/api/admin/refunds/route.ts`
- Modify: `src/app/admin/(routes)/payments/page.tsx`
- Test: `tests/api/admin-refunds.test.ts`

**Interfaces:**
- `GET /api/admin/refunds?status=PENDING` returns up to 100 requests with payment, order, product, and customer summary.
- `POST /api/admin/refunds` accepts `{ refundId, status: 'APPROVED' | 'REJECTED', reason? }` and returns `{ refund }`.

- [ ] Write tests for admin authorization, status filtering, pending-only review, required rejection reason, audit details, customer email, and the absence of any processed state.
- [ ] Run `pnpm.cmd exec vitest run tests/api/admin-refunds.test.ts`; expect failures because the route is absent.
- [ ] Implement list/review transactions and status email through the outbox.
- [ ] Add the review section to `/admin/payments`, including empty/loading/error states and a clear no-transfer notice.
- [ ] Run focused route tests, customer history tests, typecheck, lint, and the full unit suite.

### Task 3: Documentation and verification

**Files:**
- Modify: `docs/project/QA_REPORT.md`
- Modify: `IMPLEMENTATION_STATUS.md`
- Modify: `docs/project/DEVELOPMENT_ROADMAP.md`

- [ ] Record the request/review behavior and explicitly state that crypto transfers remain unimplemented.
- [ ] Run `pnpm.cmd test`, `pnpm.cmd typecheck`, `pnpm.cmd lint`, and `pnpm.cmd exec prisma validate`.
- [ ] Inspect the working diff and confirm no migration, database mutation, provider call, or live email was performed.
