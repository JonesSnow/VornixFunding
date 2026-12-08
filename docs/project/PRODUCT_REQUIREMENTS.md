# VORNIX Product Requirements

**Version:** 1.0  
**Status:** Historical proposal — commercial terms and rules are not approved  
**Date:** 2026-11-02

> **Current source:** the user-provided master requirements are preserved in [the specification source](../specification/VORNIX_MASTER_SPECIFICATION_SOURCE_2026-11-13.txt). This earlier requirements draft contains payment and reward items that are deferred. Do not treat proposed values below as approved or publishable.

---

## 1. VISION & GOALS

### Vision
VORNIX is a simulated proprietary trading evaluation platform that enables traders to prove their skills on MT5 demo accounts and earn profit shares based on performance.

### Goals
- Provide a fair, transparent evaluation process
- Enable traders to progress from beginner to funded trader
- Maintain professional, secure customer experience
- Build scalable infrastructure for multiple product tiers

---

## 2. USER PERSONAS

### 2.1 Customer (Trader)
- **Goal**: Pass evaluation and earn funded profit
- **Needs**: Track progress, view results, request rewards
- **Frustrations**: Complex rules, poor progress visibility
- **Tech level**: Intermediate trading knowledge

### 2.2 Admin
- **Goal**: Manage platform, monitor risk, process rewards
- **Needs**: User management, evaluation oversight, system configuration
- **Frustrations**: Manual processes, poor tooling
- **Tech level**: Professional administrative use

---

## 3. CORE FEATURES

### 3.1 Public Website (Must Have)
- Homepage with hero, features, product preview
- Product catalog with account sizes and rules
- Pricing page with transparent fee structure
- How It Works page explaining the process
- FAQ with common questions
- About/Contact pages

### 3.2 Authentication (Must Have)
- Email/password registration
- Email format validation
- Password strength validation (8+ characters)
- Role-based access control (SUPER_ADMIN, ADMIN, SUPPORT, RISK_ANALYST, VIEWER, CUSTOMER)
- JWT session management
- Secure password hashing (bcrypt)

### 3.3 Customer Dashboard (Must Have)
- Active evaluation display with progress tracking
- Account balance and P/L overview
- Trade activity timeline
- Rule violation warnings
- Reward request functionality
- Profile management

### 3.4 Admin Dashboard (Must Have)
- User management (list, view, suspend)
- Product catalog management
- Evaluation oversight
- Violation detection and resolution
- Reward approval workflow
- System monitoring

### 3.5 Trading Evaluation System (Must Have)
- Multiple product tiers (Beginner, Pro, Expert, Direct Funded)
- Configurable stages (1-4 steps)
- Profit target enforcement (4-10%)
- Daily loss limit (4-5%)
- Overall loss limit (6-10%, trailing for Expert/Direct Funded)
- Trade event tracking

### 3.6 Crypto Purchase System (Owner-approved direct-wallet design)
- Crypto is the only approved payment method for initial purchases. Customers send native USDC directly to the owner's public EVM wallet address on Polygon PoS, Base, or Arbitrum One. VORNIX stores no wallet private key or seed phrase and adds no payment provider fee; network gas still applies.
- Checkout is available for a published USD offer after the receiving wallet is configured and two chain readers for the selected network respond. The customer enters the public self-custody wallet address they will send from. Published offers remain purchasable without ready demo stock; a paid order then waits for preparation.
- The backend creates an idempotent order with a one-hour exact USDC quote. Customer-supplied payment status is never trusted. The server verifies the native USDC contract, source and receiving addresses, amount, successful receipt, block identity and 64 confirmations through two independent RPC endpoints.
- Account assignment occurs only after verified payment and matching initially verified demo stock. If no stock is ready, the oldest matching paid order is fulfilled when stock passes its first verification. Monitoring begins at assignment; a fresh post-assignment snapshot activates the evaluation automatically when checks pass.
- Unpaid quotes release account and discount reservations only after confirmed blocks beyond expiry have been scanned. Late verified transfers need manual review and cannot assign automatically. Wrong-token, wrong-sender and partial transfers require support and manual tracing.
- Real payment acceptance remains unverified until the owner public address is configured, a controlled funded transfer is tested, and public access plus legal/compliance reviews are complete.
- Refund execution, payout transfers, brokerage and live trading capital are not included.

### 3.7 Reward System (Proposed, not operational)
- Profit shares, request intervals, minimum amounts, review times, eligibility and transfer processes remain unapproved.
- Reward requests and transfers are unavailable until those terms and the funding model are separately approved.

---

## 4. PRODUCT REQUIREMENTS

### 4.1 Beginner Product
- **Stages**: 3 or 4 steps
- **Account Sizes**: $5k, $10k, $25k, $50k, $60k
- **Profit Target**: 5% (Stage 1), 4% (Stage 2), 3% (Stage 3), 2% (Stage 4)
- **Daily Loss**: 5% (opening equity based)
- **Overall Loss**: 10% static
- **Trading Days**: 3 per stage
- **Reward Share**: 80%

### 4.2 Pro Product
- **Stages**: 2 steps
- **Account Sizes**: $10k, $25k, $50k, $60k
- **Profit Target**: 8% (Stage 1), 5% (Stage 2)
- **Daily Loss**: 5% (opening equity based)
- **Overall Loss**: 10% static
- **Trading Days**: 3 per stage
- **Reward Share**: 85%

### 4.3 Expert Product
- **Stages**: 1 step
- **Account Sizes**: $10k, $25k, $50k, $60k, $100k
- **Profit Target**: 10%
- **Daily Loss**: 4% (opening equity based)
- **Overall Loss**: 8% trailing
- **Trading Days**: 3 total
- **Reward Share**: 90%

### 4.4 Direct Funded Product
- **Stages**: None (immediate activation)
- **Account Sizes**: $10k, $25k, $50k, $100k
- **Profit Target**: N/A
- **Daily Loss**: 4% (opening equity based)
- **Overall Loss**: 6% trailing
- **Trading Days**: 5 before first reward
- **Reward Share**: 80%
- **Prohibited Behavior**: Same base list + stricter enforcement on hedging/martingale

---

## 5. TRADING RULES

### 5.1 Profit Target Formula
```
Target = Starting Balance × Profit Percentage
```

### 5.2 Daily Loss Floor Formula (Proposal — Not Approved)
```
Floor = Trading-Day Opening Equity − (Original Starting Balance × Daily Loss %)
```

The reset timezone, trading-day boundary, equity/balance reference, floating P/L, commissions, and breach behavior still require explicit approval. Enforcement remains disabled until these decisions are recorded and verified with MT5 data.

### 5.3 Overall Loss Calculation (Proposals — Not Approved)
- **Static**: `floor = Starting Balance − (Starting Balance × Overall Loss %)`
- **Trailing**: `floor = Highest Verified Equity − (Starting Balance × Overall Loss %)`

Compare the verified account equity against the configured floor. Equity/balance treatment, fees, freshness, threshold and action remain subject to final approval.

### 5.4 Violation Types
- DAILY_LOSS: Exceeded daily loss limit
- OVERALL_LOSS: Exceeded overall loss limit
- PROFIT_TARGET: Achieved profit target
- POLICY_REVIEW: Evidence-based review against the finally approved product rules; no automatic outcome from an unapproved policy
- INACTIVITY: 30+ days without trades
- TAMPERING: System manipulation attempts

### 5.5 Historical Prohibited-Activity Examples (Not Approved)

The examples below are retained from this older proposal and do not define active customer restrictions. Use the current policy proposal in `VORNIX_PRODUCT_AND_TRADING_RULES.md`; final terms require approval and evidence-based review.

- Martingale/hedging/grid strategies
- News/event trading
- Copy trading without explicit authorization
- Account sharing
- Multiple accounts per trader

---

## 6. DATA REQUIREMENTS

### 6.1 Customer Data
- Registration timestamp
- Contact information
- Evaluation activity
- Trade history
- Reward requests

### 6.2 Trading Data (MT5 Integration)
- Account equity
- Balance
- Floating P/L
- Open/closed trades
- Trade history

### 6.3 Audit Data
- All admin actions
- Reward approvals
- Violation resolutions
- Payment modifications

---

## 7. NON-GOALS

- Real-money brokerage execution
- Guaranteed profits or payouts
- Copy-trading without explicit authorization
- Unnecessary 3D effects or animations
- Overly complex UI patterns
- Hardcoded product catalog

---

## Current user rulebook — 2026-11-14

This section supersedes the historical product and trading-rule examples above for the current catalogue. The 17 finalized offers are published in the development catalogues. Direct-wallet checkout requires a public receiving address; a verified payment assigns matching initially verified MT5 demo stock or waits for stock preparation. This does not enable live capital or payout transfers.

### Catalogue values

| Programme | Size and proposed USD fee | Evaluation targets | Daily / static overall loss | Minimum days | Reward share |
|---|---|---|---|---:|---:|
| Beginner | K5 $7 · K10 $12 · K25 $25 · K50 $45 · K60 $55 | 5% / 4% / 3% across 3 stages | 5% / 10% | 3 per stage | 80% |
| Pro | K10 $19 · K25 $39 · K50 $69 · K60 $79 | 8% / 5% across 2 stages | 5% / 10% | 3 per stage | 80% |
| Expert | K10 $29 · K25 $59 · K50 $99 · K100 $179 | 10% across 1 stage | 5% / 10% | 5 | 80% |
| Direct-Funded | K10 $99 · K25 $199 · K50 $349 · K100 $599 | No evaluation stage or target | 4% / 6% | 10 trading days before first payout eligibility | 70% |

### Rulebook behavior

- Daily loss uses `(startOfDayBalance - currentEquity) / startOfDayBalance × 100`; it includes floating and closed losses, commissions and swaps, with a 00:00 UTC reset. Overall loss is static and does not rise with profit.
- A trading day qualifies when at least one trade opens or closes in the UTC calendar day. There is no maximum evaluation duration. Inactivity after 30 calendar days prompts a warning, not an automatic failure.
- News, overnight/weekend holding, Expert Advisors, scalping, day/swing trading, news trading, same-account hedging, grid and martingale are allowed. Copy trading is limited to the trader's own verified accounts.
- Prohibited conduct includes latency arbitrage, feed or tick manipulation, stale-price/execution-error exploitation, unauthorized high-frequency exploitation, coordinated cross-account hedging, account sharing or unauthorized management, identity fraud, execution manipulation, restriction circumvention and exploitation of technical failures. A breach requires evidence of actual prohibited activity.
- No undisclosed news blackout or automatic Friday closure applies. Missing monitoring data is never a confirmed breach.
- Beginner/Pro/Expert risk limits are 2% per trade and 4% combined open risk; Direct-Funded limits are 1% and 2%. Margin use alone is not trade risk. Positions without stop-loss are not automatically prohibited.
- Standard leverage is Forex 1:100, Metals 1:50, indices/energies 1:20, crypto 1:2. Direct-Funded leverage is Forex 1:50, Metals 1:25, indices/energies 1:10, crypto 1:2.
- After an eligible Beginner, Pro or Expert evaluation fails, one personal 20%–80% return discount is randomly selected, saved for 14 days, and emailed automatically. The trader sees the exact price before checkout. A paid new attempt receives a fresh verified demo account and preserves prior history. Direct-Funded has no automatic return offer.
- Direct-Funded payout eligibility is reviewed after 10 trading days; best profitable day must be at most 30% of net profit for a payout, 14 calendar-day intervals, $50 minimum, and KYC before first payout. Exceeding consistency does not terminate the account; additional qualifying profit can restore eligibility.
- Programme fees are intended to be final after payment. VORNIX has no self-service refund request or discretionary refund process. Support handles payment and delivery errors, and applicable legal rights remain. Complete customer terms require review before public launch.

On each accepted, fresh MT5 snapshot, the server evaluates configured loss/risk limits and stage progression. Missing or stale monitoring data is never treated as a breach. The calculation path and lifecycle are implemented and tested with synthetic data; operation against a real VORNIX stock account has not yet been verified. An unassessed account must not be displayed as failed.
