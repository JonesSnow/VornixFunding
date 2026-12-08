# Demo order-to-monitoring implementation plan

Design: [Demo evaluation order and allocation](../specs/2026-11-14-demo-order-allocation-design.md)

## Task 1 — Order/evaluation relation

- Test: Prisma schema validation accepts a nullable unique evaluation-to-order relation and preserves current Order and Evaluation records.
- Code: add optional `Evaluation.orderId` and the inverse optional relation on `Order` in `prisma/schema.prisma`.
- Migration: add a nullable column, unique index, and foreign key with `ON DELETE SET NULL`; do not rewrite existing rows.
- Verify: `pnpm.cmd exec prisma validate` and `pnpm.cmd db:local:status` after backup and local migration.

## Task 2 — Evaluation request and immediate allocation

- Test: a verified customer requesting a published product creates one pending Order and one pending Evaluation in a transaction, creates no Payment, and links the records.
- Test: fresh matching demo stock is assigned atomically and queues a password-free assignment email; stale, incompatible, or unavailable stock leaves the evaluation pending without an account.
- Code: update `createEvaluation` in `src/lib/evaluations/activation.ts` and return the order ID plus allocation state.

## Task 3 — Deferred allocation on MT5 verification

- Test: after successful MT5 verification, the oldest compatible pending evaluation receives the account exactly once; unmatched inventory remains available.
- Code: add a shared oldest-compatible allocation helper and invoke it after the ingestion transaction confirms an account is available.

## Task 4 — Authenticated request endpoint and customer interface

- Test: unauthenticated and unverified callers cannot request; unpublished products are rejected; accepted requests return the order and allocation state; no Payment is created.
- Code: connect the existing authenticated evaluations endpoint to the completed service and add a request action for published programs with explicit no-checkout copy.

## Task 5 — End-to-end verification and records

- Verify: local backup, additive migration status, targeted tests, full tests, typecheck, lint, Prisma validation, E2E, and production build.
- Update: QA report, known issues, implementation status, and changelog with tested evidence and any Neon/MT5/SMTP blockers.

## Review focus

- Concurrent orders must never assign one MT5 account twice.
- New inventory availability must not skip older compatible requests.
- A stale MT5 snapshot must never make inventory assignable.
- Email failure must not roll back a committed assignment; the outbox must retain retryable state.
- The request interface must not imply checkout, payment, or activation.

## Execution status — 2026-11-14

- [x] Order/evaluation relation and additive migration. Local and Neon `development` now both report seven migrations current.
- [x] Customer order request, pending evaluation, atomic compatible-stock claim, audit entry, and outbox notice.
- [x] Deferred oldest-request allocation after verified MT5 inventory arrives.
- [x] Authenticated customer API and public request interface; the request is clearly unpaid and does not activate trading.
- [x] Unit/API, local PostgreSQL integration, browser E2E, typecheck, lint, Prisma, dependency audit, production build and current database checks.
- [ ] Real MT5 account registration and agent verification; Neon inventory currently has zero accounts.
- [ ] A real customer request and real order email; Neon has no published offers or accounts, so this cannot be exercised yet.
- [ ] Publish any offer or enable risk decisions only after rulebook reconciliation and legal/compliance review.
