# VORNIX PRODUCT AND TRADING RULES

> **Superseded historical draft.** Do not use these proposed values as current product terms. The user's finalized 2026-11-14 rulebook is in `src/lib/products/rulebook-catalogue.json` and [docs/project/PRODUCT_REQUIREMENTS.md](docs/project/PRODUCT_REQUIREMENTS.md). This file is retained only for project history.

**Status:** Superseded — see the finalized rulebook above.
**Date:** 2026-11-01 (historical)

---

## 1. Products

### 1.1 Beginner
- Sizes: $5,000 / $10,000 / $25,000 / $50,000 / $60,000
- Structures: 3-step challenge, 4-step challenge
- Daily loss: 5% | Overall loss: 10% static
- Trading days per stage: 3

### 1.2 Pro
- Sizes: $10,000 / $25,000 / $50,000 / $60,000
- Structure: 2-step challenge
- Daily loss: 5% | Overall loss: 10% static
- Trading days per stage: 3

### 1.3 Expert
- Sizes: $10,000 / $25,000 / $50,000 / $60,000 / $100,000
- Structure: 1-step challenge
- Daily loss: 4% | Overall loss: 8% trailing
- Trading days: 3

### 1.4 Direct Funded
- Sizes: $10,000 / $25,000 / $50,000 / $100,000
- Structure: No conventional evaluation. Separate ruleset. See `VORNIX_DECISION_REGISTER.md` — **awaiting approval**.
- Daily loss: 4% | Overall loss: 6% trailing
- Trading days: 5 before first reward

## 2. Profit Targets (Proposed)

| Product | Stage | Target |
|---|---|---|
| Beginner 3-step | 1 / 2 / 3 | 5% / 4% / 3% |
| Beginner 4-step | 1 / 2 / 3 / 4 | 4% / 3% / 3% / 2% |
| Pro | 1 / 2 | 8% / 5% |
| Expert | Single | 10% |
| Direct Funded | N/A | N/A |

## 3. Daily Loss Calculation — Proposed, Awaiting Approval

The master specification requires each rule's exact formula and reset boundary to be defined and approved before enforcement. It does not approve a specific daily-loss formula. The following is VORNIX's current proposal, not an active customer rule:

> Daily floor = opening equity for the configured trading day − (original starting balance × daily loss %)

This proposal fixes the daily floor at the start of the trading day. The daily loss amount remains a percentage of the original starting balance. The reset timezone and trading-day boundary still require approval; the UTC example below is illustrative.

### Example of the proposal

For a $10,000 starting balance and a 5% daily limit, the fixed daily loss amount is $500:

| Trading day | Opening equity | Proposed floor | Maximum daily loss |
|---|---:|---:|---:|
| 1 | $10,000 | $9,500 | $500 |
| 2 | $12,000 | $11,500 | $500 |
| 3 | $14,000 | $13,500 | $500 |

### Decision required before enforcement

The founder must approve the reference equity, percentage basis, reset timezone and time, floating-profit treatment, commissions/swaps, breach threshold, warning behavior, and whether a breach is immediate or reviewed. Until those terms are approved and connected to verified MT5 data, risk decisions and progression remain disabled.

## 4. Overall Loss

- **Static** (Beginner, Pro): Floor = starting balance − (starting balance × overall loss %). Fixed forever.
- **Trailing** (Expert, Direct Funded): Floor = (highest verified equity since activation) − (starting balance × overall loss %). Rises with equity, **never falls**.

## 5. Trading Days

A qualifying trading day = a UTC calendar day with at least one completed valid trade lasting ≥ 60 seconds. Requirements: Beginner/Pro/Expert 3 per stage; Direct Funded 5 before first reward. Inactivity flag after 30 days. All configurable.

## 6. Prohibited Behavior

Account sharing, identity abuse, latency arbitrage, price-feed manipulation, exploitative execution, coordinated hedging, abusive martingale/grid, extreme all-in risk, falsified activity, monitoring tampering, suspension circumvention.

**Policy:** News trading, weekend holding, VPS usage, and ordinary EAs are permitted. Copy trading requires explicit authorization. No auto-bans on weak signals — evidence, configurable rules, audit trails, and admin review govern ambiguous violations.
