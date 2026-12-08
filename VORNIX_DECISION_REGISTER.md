# VORNIX DECISION REGISTER

> **Historical pre-development register (2026-11-01).** It records stale Neon hosting and Expert Advisor decisions. The current governing architecture and business boundaries are in [the master specification](docs/specification/VORNIX_MASTER_SPECIFICATION_SOURCE_2026-11-13.txt) and [business decisions](docs/project/BUSINESS_DECISIONS.md).

**Date:** 2026-11-01

Legend: ✅ Founder-approved · 🔶 Proposal awaiting founder approval · ⬜ Unresolved / Requires external verification

---

## A. FOUNDER-APPROVED DECISIONS

| # | Decision | Basis |
|---|---|---|
| A1 | VORNIX is a prop-firm evaluation platform, not a trading course or brokerage | Spec Part 2 |
| A2 | Next.js + React + TypeScript + Tailwind + shadcn/ui + Prisma + PostgreSQL + pnpm | Spec Part 11 |
| A3 | Single Next.js app, modular (no microservices initially) | Spec Part 11 |
| A4 | Neon PostgreSQL with production/development/test branching | Spec Part 12 |
| A5 | All products database-driven; no hardcoded catalog | Spec Part 3 |

## B. PROPOSALS AWAITING FOUNDER APPROVAL

| # | Proposal | Why it matters | Recommendation |
|---|---|---|---|
| B1 | **Daily loss formula and reset boundary** | Determines how drawdown limits protect accounts | Proposal: trading-day opening equity − (original starting balance × loss %); formula details and reset boundary await approval. See `VORNIX_PRODUCT_AND_TRADING_RULES.md` §3. |
| B2 | **All proposed prices** | Revenue model | Keep as initial assumptions; validate financially before launch |
| B3 | **All proposed profit targets and loss limits** | Rule fairness and firm liability | Keep as initial assumptions; configurable via admin |
| B4 | **Reward shares (80/85/90/80%)** | Payout economics | Keep as initial assumptions |
| B5 | **Reward terms (14 days, $100 min, 5-day review)** | Customer expectations | Keep as initial assumptions |
| B6 | **Direct Funded ruleset** | Separate product; rules unspecified in spec | See §C6 below |
| B7 | **Payment provider (NOWPayments)** | Live payments depend on it | Verify before enabling |
| B8 | **Broker (XM)** | MT5 integration depends on it | Verify permission before enabling |
| B9 | **Brand palette and design direction** | Brand identity | Adopt as specified |
| B10 | **MT5 push model via Expert Advisor** | Architecture choice — no broker API polling exists | Accept as technical necessity; no alternative |

## C. UNRESOLVED / REQUIRES EXTERNAL VERIFICATION

| # | Item | Status | Blocking |
|---|---|---|---|
| C1 | Direct Funded ruleset design | Proposed in §C6, awaiting approval | Product completeness |
| C2 | Payment provider eligibility | **Unverified** — NOWPayments business terms, KYB, API access | Live payments |
| C3 | Broker EA permission | **Unverified** — XM (or alternative) must confirm EA usage on demo accounts | MT5 monitoring |
| C4 | Legal/compliance review | **Not performed** — business model, jurisdictions, consumer protection, advertising, tax | Launch |
| C5 | Financial sustainability model | **Not performed** — full scenario analysis pending | Pricing & launch |
| C6 | Node.js 26 / Prisma 6 compatibility | **Unverified** — needs confirmation before development | Technical setup |
| C7 | NOWPayments sandbox/test mode | **Unverified** — availability and limits | Payment integration |
| C8 | Email service availability | **Unverified** — SendGrid/Postmark API access | Notifications |

## C6. Direct Funded Ruleset Proposal

Direct Funded is a separate advanced category with **no conventional evaluation**. Proposed design:

- **Activation:** Purchase activates the account immediately (no staged targets).
- **Daily loss limit:** 4% (measured against opening equity each UTC day). **Matches Expert product ruleset.**
- **Overall loss limit:** 6% trailing (highest verified equity since activation).
- **Trading days before first reward:** 5 qualifying days.
- **Reward share:** 80%.
- **Reward frequency:** Every 14 days, minimum $100.
- **Prohibited behavior:** Same base list as other products, plus stricter enforcement on coordinated hedging and martingale/grid.
- **Inactivity flag:** 30 days.

**This is a proposal, not an approved ruleset.** The spec does not specify Direct Funded rules; this is my recommendation and awaits your approval.

## D. TECHNICAL ASSUMPTIONS (Not Yet Verified)

| # | Assumption |
|---|---|
| D1 | Neon PostgreSQL is available and branching works as documented |
| D2 | NOWPayments provides sandbox/test mode |
| D3 | A broker permits EAs on demo accounts |
| D4 | Email service (SendGrid/Postmark) is available |
| D5 | Node.js 26 is compatible with Prisma 6 |

## E. RISKS

See `VORNIX_ROADMAP.md` risk register.
