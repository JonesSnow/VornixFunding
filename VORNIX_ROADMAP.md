# VORNIX ROADMAP

**Status:** Proposed — phases execute after blueprint approval
**Date:** 2026-11-01

---

## Phase Sequence (per master directive)

| Phase | Name | Dependencies | Exit criteria |
|---|---|---|---|
| 0 | Understanding & Blueprint | — | Blueprint **approved by founder** |
| 1 | UI/UX & Design Foundation | Phase 0 approved | Design system, brand, components, layouts documented and implemented in code |
| 2 | Complete Frontend | Phase 1 | All public pages, customer dashboard, admin dashboard, checkout built with realistic mock data |
| 3 | Frontend Quality Review | Phase 2 | Playwright passes; layouts, mobile, navigation, accessibility fixed |
| 4 | Backend & Database | Phase 3 | Auth, products, rulesets, orders, payments, accounts, trading, risk, rewards, notifications, admin, audit — all implemented with migrations |
| 5 | Frontend-Backend Integration | Phase 4 | Dashboards reflect real system state; mock data removed |
| 6 | External Integrations | Phase 5 | Payment provider, MT5, email, notifications, background jobs connected and tested |
| 7 | Complete Operational System | Phase 6 | Rewards, refunds, support, admin ops, communications, financial reporting, monitoring, audit complete |
| 8 | Testing & Security | Phase 7 | Unit, integration, E2E, browser, DB, payment, risk, security scans, performance, failure recovery all pass |
| 9 | Production Readiness | Phase 8 | Config, DB isolation, migrations, backups, deployment, secrets, monitoring, legal/provider approvals, policies verified |
| 10 | Controlled Launch | Phase 9 | Only after all technical, legal, payment, broker, and operational conditions satisfied |

## Task Board

| Task | Status |
|---|---|
| Blueprint & docs | ⬜ **Awaiting founder approval** |
| Phase 1 Design Foundation | ⬜ Not started |
| Phase 2 Frontend | ⬜ Not started |
| Phase 3 Quality Review | ⬜ Not started |
| Phase 4 Backend & DB | ⬜ Not started |
| Phase 5 Integration | ⬜ Not started |
| Phase 6 External Integrations | ⬜ Not started |
| Phase 7 Operational System | ⬜ Not started |
| Phase 8 Testing & Security | ⬜ Not started |
| Phase 9 Production Readiness | ⬜ Not started |
| Phase 10 Controlled Launch | ⬜ Not started |

## Risk Register

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | Payment provider unverified | High | Blocks revenue | Design for provider-agnostic interface; verify sandbox before enabling |
| R2 | MT5 broker EA permission unconfirmed | High | Blocks account monitoring | Mock adapter for dev; verify before describing as operational |
| R3 | Legal/compliance position unclear | Medium | Blocks launch | Legal review before public launch; clear simulated-trading disclosures |
| R4 | Daily loss formula ambiguity | Medium | Rule fairness | Recommended formula proposed; awaiting approval |
| R5 | Direct Funded rules unspecified | Medium | Product completeness | Proposed ruleset awaiting approval |
| R6 | Reward liability exceeds revenue | Medium | Financial sustainability | Financial model before launch; fee-driven economics |
| R7 | EA reliability / data loss | Medium | Monitoring gaps | Heartbeat + offline detection + alerting |
| R8 | Trader tampering with EA | Low | Rule evasion | Server-side cross-checks + admin review |
| R9 | Scope creep / endless polish | Medium | Schedule slippage | Definition of Done per phase; stop when met |