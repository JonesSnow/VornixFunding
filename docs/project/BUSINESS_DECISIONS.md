# VORNIX Business Decisions Log

**Last Updated:** 2026-11-16  
**Document Version:** 1.0

---

## Founder-Approved Decisions

These are confirmed founder decisions that cannot be changed without explicit approval.

| ID | Decision | Date | Rationale | Status |
|----|----------|------|-----------|--------|
| FD-001 | VORNIX is a prop-firm evaluation platform, not a trading course or brokerage | 2026-11-01 | Core business identity | ✅ Approved |
| FD-002 | Project location is D:\VORNIX | 2026-11-01 | Project directory | ✅ Approved |
| FD-003 | The old Funded Experts project must never be accessed or modified | 2026-11-01 | Legal/IP protection | ✅ Approved |
| FD-004 | VORNIX maintains its own admin-managed inventory of pre-created MT5 demo accounts | 2026-11-01 | Control over evaluation environment | ✅ Approved |
| FD-005 | A Local Monitoring Service will manage authorized MT5 sessions and report trading info | 2026-11-01 | Architecture constraint - no broker API required | ✅ Approved |
| FD-006 | Server-side risk calculations are essential | 2026-11-01 | Risk management | ✅ Approved |
| FD-007 | Payment integration was postponed in the original demo-only scope | 2026-11-01 | Historical decision; superseded by FD-013 | Superseded |
| FD-008 | Customer and admin experiences must be professional, secure, production-quality | 2026-11-01 | Brand positioning | ✅ Approved |
| FD-009 | Public launch requires explicit founder approval | 2026-11-01 | Control over release | ✅ Approved |
| FD-010 | Security, customer privacy, credential protection cannot be sacrificed for convenience | 2026-11-01 | Core principle | ✅ Approved |
| FD-011 | Returning customers sign in with email and password; OTP is reserved for signup verification, recovery, and sensitive MT5 credential reveal | 2026-11-14 | Keep sign-in direct while protecting account creation, recovery and credentials | ✅ Approved |
| FD-012 | The user's finalized rulebook in `src/lib/products/rulebook-catalogue.json` governs the 17 current offer prices, sizes, stage targets, loss limits, rewards and payout terms | 2026-11-14 | Supersedes older proposed examples in planning documents | ✅ Approved |
| FD-013 | Customer purchases use crypto only through NOWPayments; payout destination is configured in the provider account | 2026-11-15 | Earlier crypto-only provider choice, superseded by the owner's direct-wallet, zero-provider-fee choice in FD-014 | Superseded |
| FD-014 | New purchases use the owner's public EVM receiving wallet directly, with verified USDC/USDT token-network options; BNB Smart Chain USDT is Binance-Peg BSC-USD and is labeled as such. Native ETH/BNB remain disabled until USD conversion is implemented. No payment provider percentage fee. | 2026-11-28 | Owner requested USDT on BNB Smart Chain and checkout limited to combinations the app can verify. Network gas still applies. No private key or seed phrase is stored. Funded payment acceptance remains unverified until EV-005 is completed. | ✅ Approved |
| FD-015 | Programme fees are intended to be final after payment; no self-service or administrator refund workflow is offered | 2026-11-16 | Owner explicitly rejected the proposed refund procedures. Payment errors and rights under applicable law remain matters for Support and legal review before launch. Historical refund records are preserved. | ✅ Approved |

---

## Technical Architecture Decisions

| ID | Decision | Date | Rationale | Status |
|----|----------|------|-----------|--------|
| TD-001 | Single Next.js app, modular backend | 2026-11-01 | Simpler deployment, shared codebase | ✅ Approved |
| TD-002 | Next.js 15 App Router, React 19, TypeScript 5, Tailwind CSS, Prisma 6 | 2026-11-01 | Modern stack | ✅ Approved |
| TD-003 | Keep the application local-first on Windows. The default local app uses project-owned PostgreSQL; Neon `development` is a separately guarded development/review database. Neon production and hosted deployment remain separate decisions. | 2026-11-15 | Preserve the Windows MT5 desktop architecture while using Neon development only for explicitly selected development work | ✅ Approved |
| TD-004 | Server-side authority; no trading or payment logic in browser | 2026-11-01 | Security | ✅ Approved |
| TD-005 | Admin-managed MT5 inventory via Local Monitoring Service (not broker push) | 2026-11-01 | Founder-approved architecture - no broker API required | ✅ Approved |
| TD-006 | JWT session strategy with NextAuth | 2026-11-01 | Stateless sessions | ✅ Approved |
| TD-007 | bcryptjs for password hashing (10 rounds) | 2026-11-01 | Security requirement | ✅ Approved |
| TD-008 | Role-based access control with 6 roles: SUPER_ADMIN, ADMIN, SUPPORT, RISK_ANALYST, VIEWER, CUSTOMER | 2026-11-01 | Security requirement | ✅ Approved |

---

## Historical Product Proposals — Superseded

> PD-001 through PD-011 below are retained only as an audit trail. They are not current product requirements. The user-provided rulebook dated 2026-11-14 is canonical and is implemented in [PRODUCT_REQUIREMENTS.md](PRODUCT_REQUIREMENTS.md) and `src/lib/products/rulebook-catalogue.json`; all 17 offers are published to development. FD-014 governs new direct-wallet crypto checkout. It does not enable live capital, reward transfers or public launch.

Do not use the following superseded proposals as active requirements.

| ID | Proposal | Why It Matters | Recommendation |
|----|----------|----------------|----------------|
| PD-001 | Daily loss formula and reset boundary | Trading fairness and account protection | Proposal: `Floor = trading-day opening equity − (original starting balance × loss %)`; the reset boundary and all formula details remain pending approval |
| PD-002 | Expert overall loss: 8% trailing | Risk management | Matches audit checkpoint findings |
| PD-003 | Direct Funded overall loss: 6% trailing | Risk management | Recommended per decision register |
| PD-004 | All 18 pricing values | Revenue model | Initial assumptions; validate before launch |
| PD-005 | Beginner reward share: 80% | Payout economics | Initial assumption |
| PD-006 | Pro reward share: 85% | Payout economics | Initial assumption |
| PD-007 | Expert reward share: 90% | Payout economics | Initial assumption |
| PD-008 | Direct Funded reward share: 80% | Payout economics | Initial assumption |
| PD-009 | Reward request interval: Every 14 days | Customer expectations | Initial assumption |
| PD-010 | Minimum reward: $100 | Business model | Initial assumption |
| PD-011 | Reward review timeline: 5 business days | Customer expectations | Initial assumption |

---

## External Dependencies (Requires Verification)

| ID | Item | Verification Needed | Blocks |
|----|------|---------------------|--------|
| EV-003 | Gmail inbox delivery | Verified signup, password-recovery, and sign-in OTP with a real Gmail-backed QA flow on 2026-11-13; monitor expiry, resend, and abuse behavior before launch | Remaining email reliability review |
| EV-004 | Legal/compliance review | Business model, crypto collection, jurisdictions, customer disclosures | Production launch |
| EV-005 | Direct-wallet operating proof | Add the public owner receiving address privately; complete a controlled transfer for each enabled token/network combination and verify receipt matching, order assignment, and customer email before collecting customer funds | Real crypto payment acceptance |

**Current payment scope:** Direct-wallet checkout is approved under FD-014 and implemented, with collection unavailable while `DIRECT_WALLET_ADDRESS` is blank. Live payment acceptance remains unverified until EV-005 is completed. FD-015 closes the refund request and settlement workflow; Support remains available for payment errors and applicable rights. No automatic reward transfers or live trading capital are included.
- FD-007 records the original deferral and FD-013 the earlier provider choice; both are superseded by FD-014.
- FD-004/FD-005: MT5 uses admin-managed demo inventory and a local monitoring service; a live demo-session connection still needs verification on the target Windows machine.

---

## Rejected/Removed Decisions

| ID | Decision | Date | Reason for Rejection |
|----|----------|------|---------------------|
| RD-001 | Payment integration during Phase 1-4 | 2026-11-01 | Moved to Phase 6 |
| RD-002 | MT5 broker API integration | 2026-11-01 | Founder decided: admin-managed inventory via Local Monitoring Service |

---

## Decision Conflicts

| Conflict | Proposed Change | Current Decision | Rationale |
|----------|-----------------|------------------|-----------|
| None identified | | | |

---

## Notes

1. **DO NOT** collect customer crypto or promise automatic payouts until the owner address, controlled on-chain test, and legal/compliance review are complete. VORNIX stores no wallet signing key.
2. **DO NOT** substitute a broker API for the approved local MT5 monitoring architecture.
3. **DO NOT** launch publicly without legal/compliance review.
4. The historical proposals above must not replace the finalized user-provided rulebook; remaining launch/legal and real-MT5 operational checks are recorded separately.
