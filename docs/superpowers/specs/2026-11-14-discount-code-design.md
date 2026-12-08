# VORNIX discount-code design

**Status:** Authorized for implementation by the owner’s standing instruction to complete the VORNIX project and make reasonable small decisions.

## Intent

Give administrators an auditable way to create, limit, activate, and retire discount codes. Let a verified customer apply an active code when requesting an unpaid simulated MT5 evaluation, and show the saved amount on the resulting order. No payment is collected.

## Approaches

1. **Database-backed codes applied inside the order transaction — chosen.** This gives admins real controls and makes redemption limits safe under concurrent requests. It fits the existing Prisma/PostgreSQL order flow.
2. **A display-only code checker — rejected.** It could show a discount without recording or reserving its use, so order records and usage limits could disagree.
3. **Attach codes to checkout or payment processing — out of scope.** The initial VORNIX operating model records unpaid demo requests and does not integrate payment processing.

## Behavior and data

- Codes are normalized to uppercase and are unique. A code can apply either a percentage or a fixed USD amount, with optional start/end times, a total-use limit, a per-customer-use limit, and an optional product-category restriction.
- New codes are inactive. This preserves the finalized rulebook statement that no discount is active unless an administrator explicitly creates and activates one.
- A verified customer may submit a code with a request for a published program. The service checks availability and limits in the same transaction that creates the unpaid order and evaluation. An invalid code creates no order and no evaluation.
- The order stores the final amount. A linked redemption record preserves the original fee, discount amount, final amount, code, customer, and timestamp. The resulting amount is informational and unpaid; VORNIX does not charge a card, wallet, or bank account.
- A redemption is consumed when the request transaction succeeds. Codes are never deleted through the admin interface; administrators can deactivate them. Every create, update, activation, and deactivation writes an audit record.
- Administrators can see code limits, redeemed count, state, and redemption records. Customers see the applied code and fee breakdown in their evaluation request history.

## Security and correctness

- Only authenticated administrators can manage codes. Only verified customers can redeem them.
- Do not reveal whether a guessed code exists through different API errors. Reject invalid, inactive, expired, out-of-scope, exhausted, or already-used codes with the same customer-facing message.
- Serialize competing redemptions against a code and enforce limits in the database transaction. A failed request must roll back both the use count and order/evaluation records.
- Monetary values use USD decimal arithmetic, are rounded to cents, and cannot reduce an order below zero.
- Keep checkout, payment processing, refunds, and live-capital behavior outside this feature.

## Verification

Unit tests cover normalization, discounts, expiry, scope, limits, rounding, and invalid input. API tests cover authorization and audit records. A disposable local-PostgreSQL integration test covers an applied code, saved fee breakdown, limit enforcement, and rollback. Playwright checks admin and customer layout/interaction where the existing test harness allows it. Migrations are additive and run only against local PostgreSQL and Neon `development` after a fresh local backup; Neon `production` is not accessed.
