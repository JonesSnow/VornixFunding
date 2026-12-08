# VORNIX discount codes implementation plan

> **For agentic workers:** Use the existing inline implementation workflow and complete each task with a failing test, a passing test, and a fresh verification run. Preserve the owner’s local changes; do not commit or push.

**Goal:** Add audited admin discount-code management and safe redemption on unpaid simulated-evaluation orders.

**Architecture:** Store codes and one redemption record per order in Prisma/PostgreSQL. Validate and reserve a use inside the existing order/evaluation transaction, then expose the fee breakdown to admin and customer screens. Codes start inactive and no payment behavior is added.

**Tech Stack:** Next.js 15, TypeScript, Prisma 6, PostgreSQL, Vitest, Playwright, Tailwind.

**Spec:** [Discount-code design](../specs/2026-11-14-discount-code-design.md)

## Global Constraints

- Preserve the existing Windows local-first Next.js/TypeScript/Tailwind/Prisma/PostgreSQL architecture.
- Keep checkout, payment processing, and live-capital claims out of scope.
- New codes default to inactive; do not change finalized base fees.
- Validate untrusted input, enforce use limits transactionally, and audit admin changes.
- Apply migrations only to local PostgreSQL and Neon `development`; never reset or migrate Neon `production`.
- Preserve local changes and credentials; do not print, commit, or push secrets.

## Review Focus

- Concurrent redemption at the final available use never exceeds the configured limit.
- Invalid, expired, inactive, exhausted, and category-mismatched codes do not create partial orders or evaluations.
- Repeated use by one customer respects that code’s per-customer limit.
- Fixed and percentage discounts round to cents and never create a negative order amount.
- Admin code mutations require an admin role and leave an audit record.

---

### Task 1: Discount calculation and validation

**Files:**
- Create: `src/lib/discounts/rules.ts`
- Test: `tests/lib/discounts/rules.test.ts`

**Interfaces:**
- Produce `normalizeDiscountCode(value: unknown): string | null`.
- Produce `calculateDiscount(input): { baseAmount: string; discountAmount: string; finalAmount: string } | error` for percentage or fixed-USD discounts.
- Produce `validateDiscountCodeInput(input): { valid: true; value } | { valid: false; error }`.

- [ ] Write failing tests for normalization, percentage/fixed calculation, cent rounding, no-negative totals, bounds, and invalid input.
- [ ] Run the focused test and confirm it fails on the missing functions.
- [ ] Implement the smallest pure helpers using the existing `decimal.js` dependency.
- [ ] Run focused tests and the existing product/risk test suites.

### Task 2: Schema and transactional redemption

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_discount_codes/migration.sql`
- Modify: `src/lib/evaluations/activation.ts`
- Create: `src/lib/evaluations/discount-redemption.ts`
- Test: `tests/integration/evaluation-order-flow.integration.test.ts`

**Interfaces:**
- Add `DiscountCode` and `DiscountRedemption`; relate redemptions to a code, customer, and unique order.
- Extend evaluation-request input with optional `discountCode`.
- Keep the original product fee and final discounted order amount in a linked redemption record.

- [ ] Extend the local PostgreSQL integration test to request with a valid code and assert the order amount, redemption, and customer-safe result.
- [ ] Run the integration test and observe it fail before implementation.
- [ ] Add additive models and a transaction-safe code-use claim that checks active state, dates, product category, total uses, and per-customer uses.
- [ ] Apply the migration to the local database after creating a new backup; run schema validation and local migration status.
- [ ] Run the integration test for success, exhausted limit, duplicate user use, and rollback; remove only test-owned fixture rows.

### Task 3: Admin management API and page

**Files:**
- Create: `src/app/api/admin/discount-codes/route.ts`
- Create: `src/app/admin/(routes)/discount-codes/page.tsx`
- Create: `src/components/admin/DiscountCodeManager.tsx`
- Modify: `src/app/admin/layout.tsx`
- Tests: `tests/api/admin-discount-codes.test.ts`, `tests/e2e/admin-discount-codes.spec.ts`

- [ ] Write failing API tests for anonymous/customer access, valid creation, invalid fields, activation, deactivation, and audit log writes.
- [ ] Run the focused API test and observe expected failures.
- [ ] Implement role-checked, audited create/list/update endpoints; keep codes non-deletable and inactive on create.
- [ ] Build the admin table/form with active state, usage limits, and redeemed count; add accessible loading, empty, and error states.
- [ ] Run focused tests, typecheck, lint, and build.

### Task 4: Customer redemption and fee breakdown

**Files:**
- Modify: `src/app/api/v1/evaluations/route.ts`
- Modify: `src/lib/evaluations/activation.ts`
- Modify: `src/components/products/RequestEvaluationButton.tsx`
- Modify: `src/app/customer/(routes)/evaluations/page.tsx`
- Modify: `src/app/api/customer/evaluations/route.ts`
- Test: `tests/api/evaluation-discount.test.ts`, `tests/e2e/public-program-flow.spec.ts`

- [ ] Add failing tests for valid redemption, invalid code, no payment creation, and customer-visible fee breakdown.
- [ ] Implement optional code input at request time and a neutral invalid-code response that does not disclose code existence.
- [ ] Show base fee, discount, final unpaid amount, and redeemed code in customer request history.
- [ ] Run the full unit/API and browser suites at desktop and mobile sizes.

### Task 5: Safe migrations, docs, and final audit

**Files:**
- Update: `IMPLEMENTATION_STATUS.md`
- Update: `docs/project/QA_REPORT.md`
- Update: `docs/project/KNOWN_ISSUES.md`
- Update: `docs/project/CHANGELOG.md`

- [ ] Back up local PostgreSQL; apply the additive migration locally and to Neon `development` only.
- [ ] Verify both development databases have current migrations and a read-only rulebook dry-run remains unchanged.
- [ ] Run unit/API tests, the opt-in local integration test, Playwright, typecheck, lint, Prisma validation, dependency audit, and production build.
- [ ] Record exact results, limitations, current product publication state, and the fact that order amounts remain unpaid.
