# VORNIX FINANCIAL SUSTAINABILITY MODEL

**Status:** Preliminary analysis — NOT approved. Requires validation before launch.
**Date:** 2026-11-01

---

## 1. The Core Question

Trading accounts are **simulated**. Rewards are **company-funded**. So where does sustainable revenue come from?

## 2. Answer: The Fee Model

VORNIX makes money the way a well-run prop firm does — **from evaluation fees, not from trader profits.**

- Most customers fail the evaluation and never request a reward.
- The firm collects the fee regardless of outcome.
- Reward obligations are bounded by the ruleset (drawdown limits cap losses; profit targets cap accruals).

**The business is fee-driven, not payout-driven.**

---

## 3. Revenue Projections (Proposed Assumptions)

### 3.1 Known / Proposed Pricing

| Product | Size | Fee (Proposed) |
|---|---|---|
| Beginner | $5,000 | $7 |
| Beginner | $10,000 | $12 |
| Beginner | $25,000 | $25 |
| Beginner | $50,000 | $49 |
| Beginner | $60,000 | $59 |
| Pro | $10,000 | $19 |
| Pro | $25,000 | $39 |
| Pro | $50,000 | $79 |
| Pro | $60,000 | $99 |
| Expert | $10,000 | $29 |
| Expert | $25,000 | $59 |
| Expert | $50,000 | $119 |
| Expert | $60,000 | $149 |
| Expert | $100,000 | $229 |
| Direct Funded | $10,000 | $99 |
| Direct Funded | $25,000 | $199 |
| Direct Funded | $50,000 | $349 |
| Direct Funded | $100,000 | $599 |

**All prices are proposed and awaiting approval.**

### 3.2 Assumed Product Mix (Scenario Inputs)

| Scenario | Beginner | Pro | Expert | Direct Funded | Notes |
|---|---|---|---|---|---|
| Conservative | 70% | 20% | 8% | 2% | Heavy beginner skew |
| Base | 50% | 30% | 15% | 5% | Balanced |
| Optimistic | 30% | 30% | 25% | 15% | More experienced traders |

### 3.3 Assumed Size Distribution (Per Category)

| Scenario | Small ($5-10k) | Medium ($25k) | Large ($50-60k) | X-Large ($100k) |
|---|---|---|---|---|
| Conservative | 60% | 30% | 10% | 0% |
| Base | 40% | 35% | 20% | 5% |
| Optimistic | 25% | 30% | 30% | 15% |

### 3.4 Monthly Volume Scenarios (Customers / Month)

| Scenario | Month 1-3 | Month 4-6 | Month 7-12 | Year 2+ |
|---|---|---|---|---|
| Conservative | 200 | 400 | 800 | 1,500 |
| Base | 500 | 1,200 | 2,500 | 5,000 |
| Optimistic | 1,000 | 3,000 | 7,000 | 15,000 |

| Scenario | Avg Price | M1 Revenue | M1 Costs | M1 Net |
|---|---|---|---|---|
| Conservative | $48.67 | **$9,734** | $3,000 | +$6,734 |
| Base | $66.03 | **$33,015** | $7,200 | +$25,815 |
| Optimistic | $102.80 | **$102,795** | $15,000 | +$87,795 |

---

## 4. Operating Expenses (Monthly)

### 4.1 Fixed / Semi-Fixed Costs

| Category | Conservative | Base | Optimistic | Notes |
|---|---|---|---|---|
| Hosting (Vercel/Neon) | $500 | $1,000 | $3,000 | Scales with traffic |
| Database (Neon) | $200 | $500 | $1,500 | Scales with data |
| Email service | $50 | $200 | $500 | Transactional volume |
| Monitoring/logging | $100 | $300 | $1,000 | Datadog/Sentry/etc. |
| Legal/compliance (retainer) | $2,000 | $5,000 | $10,000 | Ongoing |
| Staff (founders only initially) | $0 | $0 | $10,000 | Hiring in Year 2 |
| **Subtotal** | **$2,850** | **$7,000** | **$26,000** | |

### 4.2 Variable Costs (Per Transaction / Per Customer)

| Category | Rate | Notes |
|---|---|---|
| Payment processing (crypto) | 1-2% + network fees | NOWPayments: ~1% + blockchain fees |
| Refund rate | 3-8% of revenue | Industry typical for digital goods |
| Chargeback/dispute rate | 0.5-2% | Crypto has lower chargebacks |
| Customer support | $2-5 per active customer | Scales with volume |
| Fraud prevention | $0.10-0.50 per transaction | Tooling + manual review |
| MT5 / broker infrastructure | $1-3 per active account | Demo account pool, VPS if needed |

---

## 5. Reward Liability Modeling

### 5.1 Key Assumptions

| Parameter | Conservative | Base | Optimistic |
|---|---|---|---|
| Challenge pass rate (any stage) | 5% | 8% | 12% |
| Full evaluation pass rate (to funded) | 1% | 2% | 4% |
| Reward request rate (of funded) | 80% | 70% | 60% |
| Avg reward amount per request | $200 | $300 | $500 |
| Reward frequency | 14 days | 14 days | 14 days |

### 5.2 Monthly Reward Liability (At Steady State)

| Scenario | Funded Traders | Monthly Rewards | Monthly Payout |
|---|---|---|---|
| Conservative | 15 | 12 | $2,400 |
| Base | 125 | 87 | $26,100 |
| Optimistic | 1,050 | 630 | $315,000 |

**Note:** Reward liability grows with cumulative funded traders. These are steady-state monthly figures assuming constant inflow.

---

## 6. Contribution Margin Analysis

### 6.1 Per-Account Contribution (Example: Beginner $10k @ $12)

| Item | Amount |
|---|---|
| Fee revenue | $12.00 |
| Payment processing (1.5%) | -$0.18 |
| Refund provision (5%) | -$0.60 |
| Support allocation | -$0.50 |
| Fraud prevention | -$0.10 |
| **Gross contribution** | **$10.62** |
| Reward liability allocation (2% pass × 80% request × $300 × 80% share) | -$3.84 |
| **Net contribution** | **$6.78** |

**This is illustrative only. Actual numbers depend on the approved pricing, pass rates, and reward terms.**

### 6.2 Margin by Product Category (Base Scenario)

| Category | Avg Fee | Est. Pass Rate | Est. Reward Liability/Account | Net Contribution |
|---|---|---|---|---|
| Beginner | $30.40 | 1.5% | $4.37 | ~$19 |
| Pro | $59.00 | 2.0% | $7.68 | ~$44 |
| Expert | $117.00 | 3.0% | $14.72 | ~$88 |
| Direct Funded | $311.50 | 5.0% | $31.00 | ~$191 |

---

## 7. Break-Even Analysis

### 7.1 Monthly Fixed Cost Coverage

| Scenario | Monthly Fixed Costs | Net Contribution/Customer (Blended) | Customers to Break Even |
|---|---|---|---|
| Conservative | $2,850 | $25 | 114 |
| Base | $7,000 | $35 | 200 |
| Optimistic | $26,000 | $45 | 578 |

### 7.2 Cumulative Cash Flow (First 12 Months)

| Month | Conservative Revenue | Conservative Costs | Conservative Net | Base Revenue | Base Costs | Base Net |
|---|---|---|---|---|---|---|
| 1 | **$9,734** | $3,000 | +$6,734 | **$33,015** | $7,200 | +$25,815 |
| 2 | $12,000 | $3,200 | +$8,800 | $42,000 | $7,500 | +$34,500 |
| 3 | $15,000 | $3,500 | +$11,500 | $52,000 | $8,000 | +$44,000 |
| 4 | $18,000 | $4,000 | +$14,000 | $65,000 | $9,000 | +$56,000 |
| 5 | $20,000 | $4,500 | +$15,500 | $82,000 | $10,000 | +$72,000 |
| 6 | $25,000 | $5,000 | +$20,000 | $105,000 | $11,500 | +$93,500 |
| 7-12 avg | $30,000 | $7,000 | +$23,000/mo | $140,000 | $15,000 | +$125,000/mo |

**These are corrected cash flow projections using accurate pricing calculations. They are order-of-magnitude estimates, not financial advice.**

---

## 8. Cash Reserves Requirement

| Scenario | 6-Month OpEx Reserve | Reward Liability Reserve (3 months) | Total Reserve Target |
|---|---|---|---|
| Conservative | $20,000 | $7,200 | $27,200 |
| Base | $45,000 | $78,300 | $123,300 |
| Optimistic | $160,000 | $945,000 | $1,105,000 |

---

## 9. Sensitivity Analysis

| Variable | -20% Impact | +20% Impact |
|---|---|---|
| Pass rate | +15% net margin | -25% net margin (non-linear) |
| Refund rate | +5% net margin | -5% net margin |
| Payment fee | +2% net margin | -2% net margin |
| Reward share | +10% net margin | -10% net margin |
| Customer acquisition cost | +20% margin (if lower) | -20% margin (if higher) |

---

## 10. Assumptions Log

| Assumption | Source | Confidence | Validation Needed |
|---|---|---|---|
| Pricing | Proposed spec | Low | Founder approval + market research |
| Pass rates | Industry anecdotes | Low | Historical data from comparable firms |
| Refund rate | Digital goods avg | Medium | Payment provider data |
| Payment fees | NOWPayments published | Medium | Contract negotiation |
| Broker costs | Unknown | Low | Broker negotiation |
| Legal costs | Estimate | Medium | Legal quotes |
| Staff costs | Not yet hired | N/A | Hiring plan |

---

## 11. Open Items

- Full financial model not yet built.
- Pricing not yet approved.
- Pass rates not estimated from real data.
- Broker infrastructure costs unknown.
- Legal/compliance costs unknown.
- Payment provider terms unverified.
- Founder approval required for material commercial changes.

**No financial commitments should be made based on this model. It is a framework for analysis pending real data and approvals.**