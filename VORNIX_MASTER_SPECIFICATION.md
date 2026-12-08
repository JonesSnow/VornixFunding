# VORNIX MASTER SPECIFICATION

> **Superseded planning draft.** The governing architecture and build requirements are in [the uploaded master specification](docs/specification/VORNIX_MASTER_SPECIFICATION_SOURCE_2026-11-13.txt); the user's finalized product values and trading rules are in `src/lib/products/rulebook-catalogue.json` and [docs/project/PRODUCT_REQUIREMENTS.md](docs/project/PRODUCT_REQUIREMENTS.md). This older draft contains conflicting proposals; follow the canonical sources and current implementation status.

**Status:** Draft — awaiting founder approval
**Version:** 0.1.0
**Date:** 2026-11-01

---

## 1. What VORNIX Is

VORNIX is a proprietary trading evaluation firm. Customers pay an evaluation fee to receive a **simulated** MT5 demo account, trade under server-enforced rules, progress through evaluation stages, and — if they qualify — become eligible for company-funded profit-share rewards.

VORNIX is **not** a trading course, a signal service, or a real-money brokerage. Every account is a broker demo account. Profits are simulated. Rewards are company-funded obligations, not brokerage payouts.

## 2. Core Business Model

### Revenue
- Evaluation fees (the primary revenue).
- Potential premium features and partnerships (future).

### Costs
- Broker infrastructure, hosting, database, payment processing, refunds, fraud prevention, support, marketing, legal/compliance, staff, reward obligations, operational reserves.

### Risk profile
- Most customers fail the evaluation and never request rewards.
- Reward liability is bounded by the ruleset (drawdown limits, profit targets).
- The business is fee-driven, not payout-driven.

## 3. Product Structure

| Category | Account Sizes | Stages | Purpose |
|---|---|---|---|
| Beginner | $5k, $10k, $25k, $50k, $60k | 3-step / 4-step | Entry-level, achievable progression |
| Pro | $10k, $25k, $50k, $60k | 2-step | Intermediate |
| Expert | $10k, $25k, $50k, $60k, $100k | 1-step | Experienced |
| Direct Funded | $10k, $25k, $50k, $100k | No conventional evaluation | Advanced, separate ruleset |

All products are database-driven. No hardcoded catalog. A product is not purchasable until all its stages, rulesets, pricing, and configuration are valid.

## 4. Pricing (Proposed — NOT Approved)

| Product | Size | Price |
|---|---|---|
| Beginner | $5k / $10k / $25k / $50k / $60k | $7 / $12 / $25 / $49 / $59 |
| Pro | $10k / $25k / $50k / $60k | $19 / $39 / $79 / $99 |
| Expert | $10k / $25k / $50k / $60k / $100k | $29 / $59 / $119 / $149 / $229 |
| Direct Funded | $10k / $25k / $50k / $100k | $99 / $199 / $349 / $599 |

**These are initial assumptions requiring financial validation.** See `VORNIX_DECISION_REGISTER.md`.

## 5. Trading Rules (Proposed — NOT Approved)

Profit targets, daily loss limits, overall loss limits, trading-day requirements, and prohibited behaviors are all **proposed** and configurable through the admin panel. See `VORNIX_PRODUCT_AND_TRADING_RULES.md`.

## 6. Reward Model (Proposed — NOT Approved)

Reward shares: Beginner 80%, Pro 85%, Expert 90%, Direct Funded 80%. Requests every 14 days, minimum $100, target review 5 business days.

## 7. Architecture Summary

- **Frontend:** Next.js + React + TypeScript + Tailwind CSS + shadcn/ui.
- **Backend:** Next.js API routes (server-side authoritative).
- **Database:** PostgreSQL via Prisma ORM.
- **Payments:** Crypto provider (NOWPayments) — unverified, gated.
- **MT5:** Expert Advisor push model (see `VORNIX_MT5_INTEGRATION.md`).
- **Testing:** Playwright + unit/integration tests.

See `VORNIX_ARCHITECTURE.md`.

## 8. Status

**Nothing is built.** This document is the **blueprint awaiting founder approval**. Implementation begins only after explicit founder sign-off.
