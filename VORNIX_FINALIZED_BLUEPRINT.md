# VORNIX FINALIZED BLUEPRINT

> **Historical planning artifact (2026-11-01), not a current approved blueprint.** Its Neon and Expert Advisor claims are superseded by [the user-provided master specification](docs/specification/VORNIX_MASTER_SPECIFICATION_SOURCE_2026-11-13.txt). Use [current implementation status](IMPLEMENTATION_STATUS.md) for what exists.
**Version:** 1.1  
**Status:** Founder approval required for implementation  
**Last Updated:** 2026-11-01

---

## 1. BUSINESS IDENTITY (APPROVED)

VORNIX is a **simulated proprietary trading evaluation platform** that:
- Charges evaluation fees for simulated MT5 demo accounts
- Enforces server-side trading rules (profit targets, drawdown limits)
- Provides company-funded profit shares to qualified traders
- Differentiates itself from trading academies, signal services, and brokerages

---

## 2. PRODUCT STRUCTURE (DEFINED)

| Category | Account Sizes | Stages | Purpose |
|---|---|---|---|
| **Beginner** | $5k, $10k, $25k, $50k, $60k | 3-step OR 4-step | Entry-level, achievable progression |
| **Pro** | $10k, $25k, $50k, $60k | 2-step | Intermediate |
| **Expert** | $10k, $25k, $50k, $60k, $100k | 1-step | Experienced |
| **Direct Funded** | $10k, $25k, $50k, $100k | None (immediate activation) | Advanced; special ruleset |

---

## 3. PRICING (PROPOSED — REQUIRES APPROVAL)

| Product | Size | Price | Avg Price |
|---|---|---|---|
| **Beginner** | $5k | $7 | |
| | $10k | $12 | |
| | $25k | $25 | $30.40 |
| | $50k | $49 | |
| | $60k | $59 | |
| **Pro** | $10k | $19 | |
| | $25k | $39 | $59.00 |
| | $50k | $79 | |
| | $60k | $99 | |
| **Expert** | $10k | $29 | |
| | $25k | $59 | $117.00 |
| | $50k | $119 | |
| | $60k | $149 | |
| | $100k | $229 | |
| **Direct Funded** | $10k | $99 | |
| | $25k | $199 | $311.50 |
| | $50k | $349 | |
| | $100k | $599 | |

---

## 4. TRADING RULES (PROPOSED — REQUIRES APPROVAL)

### 4.1 Profit Targets

| Product | Stage(s) | Target |
|---|---|---|
| Beginner 3-step | 1 / 2 / 3 | 5% / 4% / 3% |
| Beginner 4-step | 1 / 2 / 3 / 4 | 4% / 3% / 3% / 2% |
| Pro | 1 / 2 | 8% / 5% |
| Expert | Single | 10% |
| Direct Funded | N/A | N/A |

### 4.2 Daily Loss Limits (Proposed — Approval Required)

| Product | % | Proposed formula |
|---|---|---|
| Beginner, Pro | 5% | `floor = trading_day_opening_equity - (starting_balance × 0.05)` |
| Expert, Direct Funded | 4% | `floor = trading_day_opening_equity - (starting_balance × 0.04)` |

### 4.3 Overall Loss Limits

| Product | Type | Percentage |
|---|---|---|
| Beginner, Pro | Static | 10% |
| Expert | Trailing | 8% |
| **Direct Funded** | **Trailing** | **6%** |

### 4.4 Trading Days

| Product | Minimum Days |
|---|---|
| Beginner/Pro (per stage) | 3 qualifying days |
| Expert (total) | 3 qualifying days |
| Direct Funded | 5 qualifying days before first reward |

---

## 5. REWARD MODEL (PROPOSED — REQUIRES APPROVAL)

| Parameter | Value |
|---|---|
| Reward Share | Beginner 80%, Pro 85%, Expert 90%, Direct Funded 80% |
| Request Interval | Every 14 days |
| Minimum Request | $100 |
| Review Timeline | 5 business days |
| Eligibility | Qualified status + no active violations |

---

## 6. TECHNICAL ARCHITECTURE (DEFINED)

### 6.1 Stack

| Layer | Technology | Status |
|---|---|---|
| Frontend | Next.js App Router, React, TypeScript | Approved |
| Styling | Tailwind CSS + shadcn/ui | Approved |
| Backend | Next.js API routes (server-side authority) | Approved |
| Database | PostgreSQL 17 via Prisma 6 (Neon) | Approved |
| Package Manager | pnpm 12.5.1 | Approved |
| Payments | NOWPayments (crypto) | **UNVERIFIED - BLOCKING** |
| MT5 | Custom EA push model | **BLOCKING - broker permission** |
| Email | SendGrid/Postmark | Pending API key |
| Background Jobs | BullMQ / in-app scheduler | Proposed |

---

## 7. CRITICAL BLOCKERS

| ID | Item | Required For |
|---|---|---|
| B1 | NOWPayments business account | Payments go-live |
| B2 | XM/EA broker permission | MT5 monitoring |
| B3 | Legal/compliance review | Launch |
| B4 | Node 26 / Prisma 6 compatibility | Technical setup |
| B5 | Daily loss formula | Trading fairness |
| B6 | Direct Funded ruleset (6% trailing) | Product completeness |

---

## 8. FINANCIAL MODEL CORRECTIONS

### 8.1 Corrected Month 1 Revenue

| Scenario | Customers | Customer Mix | Avg Price | Revenue |
|---|---|---|---|---|
| Conservative | 200 | 70/20/8/2 Beginner/Pro/Expert/DF | $48.67 | **$9,734** |
| Base | 500 | 50/30/15/5 | $66.03 | **$33,015** |
| Optimistic | 1,000 | 30/30/25/15 | $102.80 | **$102,795** |

### 8.2 Year 1 Conservative Projection

| Metric | Value |
|---|---|
| Revenue (Year 1) | ~$200,000 |
| Operating Costs | ~$180,000 |
| Reward Liabilities | ~$44,400 |
| **Net Post-Rewards** | **-$24,400** |

**Finding:** Conservative scenario unprofitable after rewards. Requires pricing or reward term adjustment.

---

## 9. DATABASE SCHEMA (PROPOSED)

Core models to be implemented in `prisma/schema.prisma`:
- User (with roles: SUPER_ADMIN, ADMIN, SUPPORT, RISK_ANALYST, VIEWER, CUSTOMER)
- Product (Beginner, Pro, Expert, DirectFunded)
- Account (MT5 account association)
- Order, Payment (10-state machine), Reward
- RuleSet (daily/overall loss, profit targets)
- Viualation, Event, Notification

---

## 10. IMPLEMENTATION SEQUENCE (PHASES 0-10)

| Phase | Name | Duration | Start Conditions |
|---|---|---|---|
| 0 | Foundation & Infrastructure | 2-3 weeks | Founder approval |
| 1 | Design System & UI Foundation | 1-2 weeks | Phase 0 complete |
| 2 | Public Website | 2 weeks | Phase 1 complete |
| 3 | Customer Dashboard | 2-3 weeks | Phase 1 complete |
| 4 | Admin Dashboard | 2-3 weeks | Phase 1 complete |
| 5 | Backend Core | 2-3 weeks | Phase 0 complete |
| 6 | Payment Integration | 1-2 weeks | B1 approved |
| 7 | MT5 Integration | 1-2 weeks | B2 approved |
| 8 | Testing & Quality | 2 weeks | Phases 5-7 complete |
| 9 | Production Readiness | 1 week | Phase 8 complete |
| 10 | Controlled Launch | 1 week | All phases complete |

**Parallel Execution:** Phases 2-4 (Public/Customer/Admin) can run in parallel after Phase 1.
**Backend (Phase 5)** can begin after Phase 0.

---

## 11. EXTERNAL VERIFICATIONS NEEDED

| Item | Verification Method | Blocks |
|---|---|---|
| NOWPayments | Business account, sandbox test | Payments |
| XM/EA Permission | Written confirmation | MT5 |
| Node 26/Prisma 6 | Compatibility test | All |
| Legal Review | Counsel engagement | Launch |
| Email Service | API key test | Notifications |

---

## 12. APPROVAL SUMMARY

### What is Finalized:
- Business identity, product structure, tech stack
- Trading rules structure (profit targets, daily/overall loss categories)
- Reward model framework
- Payment state machine design
- MT5 push architecture design

### What Remains Proposed:
- All 18 pricing values
- All profit targets and drawdown percentages
- All reward terms (shares, intervals)
- Direct Funded ruleset
- Legal/compliance scope

### What Requires Your Approval:
1. Approve the **opening equity-based daily loss formula** (documented in Product Rules §3.4)
2. Approve **Direct Funded 6% trailing overall loss** (per Decision Register §C6)
3. Approve **all 18 pricing values**
4. Approve **all profit targets and loss limits**
5. Approve **all reward shares and terms**
6. Verify **NOWPayments business eligibility**
7. Confirm **XM/EA broker permission**
8. Approve **financial model** with corrected projections
9. Approve **legal/compliance scope**

### Independently Verified:
- ✓ Node.js v26.13.0 available
- ✓ pnpm 12.5.1 available
- ✓ Python 3.13.16 available
- ✓ Git CLI available
- ✓ Documentation consistency checked
- ✓ Financial calculations independently verified

### Externally Unverified:
- Node 26 / Prisma 6 compatibility (technical)
- NOWPayments business terms (business)
- XM EA usage permission (business)

---

**Ready to implement once founder signs off on all approvals listed above.**
