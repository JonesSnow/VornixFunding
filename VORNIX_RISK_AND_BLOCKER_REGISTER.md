# VORNIX Risk and Blocker Register

**Updated:** 2026-11-01  
**Status:** Critical blockers identified

---

## 1. BLOCKING ISSUES (Prevent Development/Launch)

| ID | Risk/BT | Category | Severity | Blocking Entity | Status | Mitigation |
|---|---|---|---|---|---|---|
| BT-01 | No codebase exists | Infrastructure | CRITICAL | Development | ✗ Open | Create project |
| BT-02 | No Git repository | Infrastructure | CRITICAL | Development | ✗ Open | Initialize repo |
| BT-03 | NOWPayments unverified | Payments | CRITICAL | Revenue | ✗ Open | Verify approval |
| BT-04 | MT5 broker EA permission | MT5 | CRITICAL | Operations | ✗ Open | Contact broker |
| BT-05 | Legal review not done | Compliance | CRITICAL | Launch | ✗ Open | Engage lawyer |
| BT-06 | Financial model errors | Finance | CRITICAL | Business | ✗ Open | Fix calculations |

---

## 2. HIGH RISK ITEMS

| ID | Risk | Category | Impact | Likelihood | Mitigation |
|---|---|---|---|---|---|
| R-H1 | Node 26 / Prisma 6 compatibility | Technical | Development delays | Medium | Test compatibility before setup |
| R-H2 | Reward liability exceeds revenue | Finance | Business failure | Medium-High | Reduce reward share or increase fees |
| R-H3 | EA tampering by traders | MT5 | Rule evasion | Medium | Server-side monitoring + audit |
| R-H4 | Payment webhook spoofing | Security | Fraud | Low | HMAC verification + idempotency |
| R-H5 | Daily loss formula ambiguity | Trading | Unfair risk | High | Founder approval on formula |

---

## 3. MEDIUM RISK ITEMS

| ID | Risk | Category | Impact | Likelihood | Mitigation |
|---|---|---|---|---|---|
| R-M1 | Pass rate assumptions wrong | Finance | Liability undershoot | Medium | Conservative assumptions |
| R-M2 | Refund rate higher than expected | Finance | Reduced margin | Medium | Build refund reserve |
| R-M3 | Customer acquisition cost high | Marketing | Unprofitable growth | Medium | Validate CAC before scaling |
| R-M4 | Churn rate higher than expected | Operations | Revenue loss | Medium | Improve retention |
| R-M5 | Email deliverability issues | Operations | Notifications fail | Low | Use reputable provider |
| R-M6 | Database scaling costs | Infrastructure | High OpEx | Medium | Monitor usage |

---

## 4. LOW RISK ITEMS

| ID | Risk | Category | Impact | Likelihood | Mitigation |
|---|---|---|---|---|---|
| R-L1 | Playwright MCP availability | Testing | Minor delays | Low | Use standard Playwright |
| R-L2 | Chart.js / data viz | Frontend | Non-critical | Low | Use library or skip |
| R-L3 | Mobile app not planned | Frontend | Market gap | Low | Web responsive first |

---

## 5. TECHNICAL RISKS FROM ROADMAP

| ID | Risk | Likelihood | Impact | Source |
|---|---|---|---|---|
| R1 | Payment provider unverified | High | Blocks revenue | Roadmap §R1 |
| R2 | MT5 broker EA permission unconfirmed | High | Blocks monitoring | Roadmap §R2 |
| R3 | Legal/compliance position unclear | Medium | Blocks launch | Roadmap §R3 |
| R4 | Daily loss formula ambiguity | Medium | Rule fairness | Roadmap §R4 |
| R5 | Direct Funded rules unspecified | Medium | Product completeness | Roadmap §R5 |
| R6 | Reward liability exceeds revenue | Medium | Financial sustainability | Roadmap §R6 |
| R7 | EA reliability / data loss | Medium | Monitoring gaps | Roadmap §R7 |
| R8 | Trader tampering with EA | Low | Rule evasion | Roadmap §R8 |
| R9 | Scope creep / endless polish | Medium | Schedule slippage | Roadmap §R9 |

---

## 6. BLOCKER DETAIL ANALYSIS

### BT-01: No Codebase Exists

**Description:** The VORNIX directory contains only documentation markdown files. There is no functional codebase, no package.json, no source code.

**Evidence:** 
- Directory listing shows only .md files
- No node_modules, .next, prisma, or src directories

**Impact:** Cannot begin any development work.

**Action Required:** Create Next.js project with Prisma schema.

---

### BT-02: No Git Repository

**Description:** Not a git repository - no .git directory exists.

**Evidence:** `git status` returns "not a git repository"

**Impact:** Cannot track changes, cannot implement security practices, cannot deploy.

**Action Required:** Initialize git repository with proper branching model.

---

### BT-03: NOWPayments Unverified

**Description:** Payment provider commercial eligibility and approval not obtained.

**Evidence:** Decision Register C2: "Provider eligibility unverified"

**Impact:** Cannot process payments, cannot generate revenue, cannot allocate accounts.

**Action Required:** 
1. Apply for NOWPayments business account
2. Complete KYB verification
3. Test sandbox integration
4. Obtain founder approval for live payments

---

### BT-04: MT5 Broker Permission Unverified

**Description:** XM has not confirmed EA usage is permitted on demo accounts.

**Evidence:** Decision Register C3, MT5 Integration §13-14

**Impact:** Cannot deploy MT5 monitoring, cannot verify trading accounts, cannot enforce rules.

**Action Required:**
1. Contact XM business development
2. Obtain written permission for EA usage
3. Request sandbox/test demo accounts
4. Verify `WebRequest` function availability

---

### BT-05: Legal Review Not Done

**Description:** No legal/compliance review performed.

**Evidence:** Decision Register C4: "Legal/compliance review: Not performed"

**Impact:** Potential regulatory violations, launch blocked.

**Action Required:**
1. Engage legal counsel familiar with prop firm regulations
2. Review business model in target jurisdictions
3. Prepare consumer protection disclosures
4. Draft refund/cancellation policies
5. Review advertising/marketing claims

---

### BT-06: Financial Model Contains Errors

**Description:** Revenue projections have calculation errors making them unreliable.

**Evidence:** VORNIX_FINANCIAL_VERIFICATION_REPORT - Base Month 1: Document says $15,000, calculation gives $33,012

**Impact:** Cannot make informed business decisions, investor concerns.

**Action Required:**
1. Recalculate all projections using consistent pricing
2. Validate pass rate assumptions with real data
3. Obtain legal review of financial assumptions
4. Get founder approval on corrected model

---

## 7. RESOLVED RISKS

None - this is a pre-development audit, no risks have been resolved yet.

---

## 8. RISK MONITORING PLAN

| Risk Category | Monitoring Method | Frequency |
|---|---|---|
| Blockers | Weekly tracker review | Weekly |
| Financial | Model update | Bi-weekly |
| Technical | Code review | On completion |
| Compliance | Legal check-in | Monthly |
| Operations | Support ticket volume | Weekly |

---

## 9. RISK OWNERSHIP

| Role | Responsibilities |
|---|---|
| Founder | Business model, pricing, legal |
| Lead Developer | Technical blockers, compatibility |
| Operations Lead | MT5 setup, support processes |
| Finance | Reward calculations, reserves |
| Legal | Compliance, consumer protection |

---

## 10. RISK SEVERITY MATRIX

```
IMPACT
  HIGH  | Critical blockers, Financial ruin
        |
  MED   | Revenue issues, Operational delays
        |
  LOW   | Minor polish, optional features
        |
        +--------------------------> LIKELIHOOD
           LOW    MED    HIGH
```

**Current Position:**
- All critical blockers rated HIGH likelihood + HIGH impact
- 2 medium risks in financial domain
- 3 low risks in non-critical areas