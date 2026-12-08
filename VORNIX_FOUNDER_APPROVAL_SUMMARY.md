# VORNIX Founder Approval Summary

> **Historical pre-development checklist (2026-11-01).** Its Neon and MT5 Expert Advisor entries are superseded by [the current master specification](docs/specification/VORNIX_MASTER_SPECIFICATION_SOURCE_2026-11-13.txt) and [current business decisions](docs/project/BUSINESS_DECISIONS.md). Do not treat this summary's “finalized” list as current approval.
**Generated:** 2026-11-01  
**Purpose:** Clear checklist for founder to approve before development begins

---

## 1. WHAT IS FINALIZED (No Further Approval Needed)

These elements are fully specified and ready for implementation:

### Business Model
- VORNIX is a simulated prop-firm evaluation platform
- Revenue from fees, not trading profits
- Rewards are company-funded obligations

### Product Structure
- **4 Categories:** Beginner, Pro, Expert, Direct Funded
- **All 15 account sizes defined** (5+4+5+4 = 18 total products)

### Technical Stack
- Next.js App Router, React, TypeScript
- Tailwind CSS + shadcn/ui
- PostgreSQL 17 via Prisma 6 (Neon)
- pnpm 12.5.1 package manager

### Architecture Decisions
- Single Next.js application (no microservices initially)
- Server-side authority (all rules enforced server-side)
- MT5 push model via EA (only viable architecture)
- Payment state machine (10 states defined)

### Trading Rules Structure
- Profit target framework (3-10% depending on stage)
- Daily loss limit framework (4-5%)
- Overall loss limit categories (static vs trailing)
- Trading day requirements (3-5 days)
- Prohibited behaviors list

### Reward Model Framework
- 14-day request interval
- $100 minimum request
- 5-day review timeline
- Eligibility requirements

---

## 2. WHAT REMAINS PROPOSED (Implementation will use these default assumptions until changed)

### Pricing (18 values)
All prices marked "PROPOSED" in Master Specification §4

| Product | Sizes | Prices |
|---|---|---|
| Beginner | $5k, $10k, $25k, $50k, $60k | $7, $12, $25, $49, $59 |
| Pro | $10k, $25k, $50k, $60k | $19, $39, $79, $99 |
| Expert | $10k, $25k, $50k, $60k, $100k | $29, $59, $119, $149, $229 |
| Direct Funded | $10k, $25k, $50k, $100k | $99, $199, $349, $599 |

### Profit Targets (8 values)
| Product/Stage | Target |
|---|---|
| Beginner 3-step | 5% / 4% / 3% |
| Beginner 4-step | 4% / 3% / 3% / 2% |
| Pro | 8% / 5% |
| Expert | 10% |
| Direct Funded | N/A |

### Daily Loss Percentages
| Product | % |
|---|---|
| Beginner, Pro | 5% |
| Expert, Direct Funded | 4% |

### Overall Loss Limits
| Product | Type | % |
|---|---|---|---|
| Beginner, Pro | Static | 10% |
| Expert | Trailing | 8% |
| **Direct Funded** | **Trailing** | **6%** |

### Reward Shares
| Category | % |
|---|---|
| Beginner | 80% |
| Pro | 85% |
| Expert | 90% |
| Direct Funded | 80% |

---

## 3. WHAT REQUIRES YOUR APPROVAL

### A. Critical Formula Approvals

| # | Decision | Why It Matters | My Recommendation |
|---|---|---|---|
| A1 | **Daily loss formula** | Trading fairness, account protection | **Approve opening equity formula** (protects accounts consistently) |
| A2 | **Direct Funded overall loss: 6% trailing** | Risk management | Confirm 6% as specified in Decision Register §C6 |

### B. Business Economics Approvals

| # | Decision | Why It Matters |
|---|---|---|
| B1 | All 18 pricing values | Revenue model, customer perception |
| B2 | All profit targets | Reward liability, competitive position |
| B3 | Reward shares (80/85/90/80%) | Payout costs, customer retention |
| B4 | Daily loss percentages | Risk exposure |
| B5 | Overall loss types/formulas | Risk exposure |
| B6 | Direct Funded ruleset | Product completeness |

### C. Financial Model Validation

| # | Item | Status | Action Required |
|---|---|---|---|
| C1 | Corrected revenue projections | $9,734-$33,015 Month 1 (vs doc $5K-$15K) | Review + approval |
| C2 | Annual projection | Conservative: -$24,400 post-rewards | Review + adjust pricing/rewards |
| C3 | Break-even analysis | 114-578 customers needed | Validate assumptions |

**⚠️ Critical Finding:** Conservative business model may be unprofitable after reward liabilities. You may want to:
- Increase prices
- Decrease reward share percentages
- Increase pass rate assumptions
- Adjust Direct Funded terms

### D. External Service Approvals

| # | Item | Verification Needed |
|---|---|---|
| D1 | NOWPayments business eligibility | Apply for account, verify KYB, test sandbox |
| D2 | XM/EA broker permission | Written confirmation for demo EA usage |
| D3 | Legal/compliance review | Jurisdiction scope, disclosures, tax |

---

## 4. INDEPENDENTLY VERIFIED (Completed by Auditor)

| Category | Verification | Status |
|---|---|---|
| **Environment** | Node v26.13.0, pnpm 12.5.1, Python 3.13.16 | ✅ Available |
| **Documentation** | 15 planning docs reviewed | ✅ Complete |
| **Audit Reports** | 6 reports created | ✅ Complete |
| **Codebase** | No code exists | ⚠️ Not created |
| **Git** | Not initialized | ⚠️ Not created |
| **Database** | PostgreSQL not installed | ⚠️ Not set up |
| **External Services** | NOWPayments, XM untested | ⚠️ Unverified |

---

## 5. EXTERNALLY UNVERIFIED (Requires External Action)

| Item | Owner | Status | Blocking |
|---|---|---|---|
| NOWPayments business account | NOWPayments | Not verified | Payments |
| XM EA usage permission | XM Broker | Not verified | MT5 |
| Node 26 / Prisma 6 compatibility | Dev team | Not verified | Technical |
| Email service (SendGrid/Postmark) | Provider | Not verified | Notifications |
| Legal/compliance jurisdiction review | Counsel | Not performed | Launch |

---

## 6. IMPLEMENTATION SEQUENCE

```
Phase 0: Foundation (2-3 weeks)
    ↓
Phase 1: Design System (1-2 weeks)
    ↓
Phase 2-4: Public/Customer/Admin (Parallel, 2-3 weeks each)
    ↓
Phase 5: Backend Core (2-3 weeks)
    ↓
Phase 6: Payments (1-2 weeks) → Requires D1 approved
    ↓
Phase 7: MT5 Integration (1-2 weeks) → Requires D2 approved
    ↓
Phase 8: Testing & Quality (2 weeks)
    ↓
Phase 9: Production Readiness (1 week)
    ↓
Phase 10: Controlled Launch (1 week)
```

**Timeline:** 24 weeks (~6 months) from Phase 0 start

---

## 7. SIGN-OFF CHECKLIST

Please check items below as you review:

### Critical Approvals Required

- [ ] **A1** Daily loss formula (opening equity recommended)
- [ ] **A2** Direct Funded 6% trailing overall loss
- [ ] **B1** All 18 pricing values
- [ ] **B2** All profit targets confirmed
- [ ] **B3** Reward shares confirmed
- [ ] **C1** Financial model reviewed and accepted
- [ ] **C2** Unprofitability acknowledged or pricing adjusted

### External Verifications Required From You

- [ ] **D1** NOWPayments approval obtained
- [ ] **D2** XM EA permission obtained
- [ ] **D3** Legal review completed

---

## NEXT STEPS AFTER YOUR APPROVAL

1. Founder signs all items in checklist above
2. Initialize Git repository: `git init && git add . && git commit -m "Initial commit"`
3. Begin Phase 0 tasks
4. Use parallel agents for frontend/backend modules after Phase 0
5. Proceed phase-by-phase through roadmap

---

**The blueprint is ready. Implementation waits for your signature on all approvals above.**
