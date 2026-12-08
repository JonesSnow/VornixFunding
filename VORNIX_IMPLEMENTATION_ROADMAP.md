# VORNIX Implementation Roadmap

> **Historical roadmap (2026-11-01).** It includes a Neon setup phase that is not part of the current local-first architecture. Current implementation progress and blockers are tracked in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [the dated checkpoint](docs/checkpoints/VORNIX_LOCAL_APP_CHECKPOINT_2026-11-13.md).
**Version:** 1.1  
**Date:** 2026-11-01  
**Status:** Pending founder approval  

---

## PHASE 0: FOUNDATION & INFRASTRUCTURE
**Duration:** 2-3 weeks  
**Blockers:** Node 26/Prisma 6 compatibility  

### Tasks

| # | Task | Owner | Dependencies |
|---|---|---|---|
| 0.1 | Initialize Git repository with README | Dev | None |
| 0.2 | Create Next.js project (`pnpm create next-app`) | Dev | Git, Node |
| 0.3 | Configure TypeScript, ESLint, Prettier | Dev | 0.2 |
| 0.4 | Verify/create Neon PostgreSQL project | Dev | None |
| 0.5 | Create `.env.example` with all variables | Dev | 0.2 |
| 0.6 | Build initial Prisma schema | Dev | 0.2 |
| 0.7 | Run initial migrations | Dev | 0.6 |
| 0.8 | Set up CI/CD pipeline | Dev | 0.1 |
| 0.9 | Test Node 26 / Prisma 6 compatibility | Dev | 0.2, 0.6 |

**Deliverables:** Git repo, Next.js scaffold, DB connection, TypeScript setup, CI/CD

---

## PHASE 1: DESIGN SYSTEM & UI FOUNDATION
**Duration:** 1-2 weeks  
**Blockers:** None  

### Tasks

| # | Task |
|---|---|
| 1.1 | Create design tokens (colors, typography) |
| 1.2 | Configure Tailwind CSS |
| 1.3 | Install and configure shadcn/ui |
| 1.4 | Build core component library |
| 1.5 | Create responsive layout system |
| 1.6 | Implement dark/light mode toggle |

**Deliverables:** 30+ reusable components, responsive system, accessibility compliant

---

## PHASE 2: PUBLIC WEBSITE
**Duration:** 2 weeks  
**Blockers:** None  

### Files: `src/app/(public)/`

| # | Page |
|---|---|
| 2.1 | Homepage |
| 2.2 | Products & comparison |
| 2.3 | Pricing |
| 2.4 | Trading rules |
| 2.5 | How it works |
| 2.6 | FAQ |
| 2.7 | About |
| 2.8 | Contact |
| 2.9 | Legal pages (Privacy, Terms, Refund) |
| 2.10 | Login |
| 2.11 | Registration |

---

## PHASE 3: CUSTOMER DASHBOARD
**Duration:** 2-3 weeks  
**Blockers:** None  

### Files: `src/app/(customer)/`

| # | Feature |
|---|---|
| 3.1 | Account overview |
| 3.2 | Active challenges tracker |
| 3.3 | MT5 account details |
| 3.4 | Trading statistics |
| 3.5 | Equity curve visualization |
| 3.6 | Drawdown monitoring |
| 3.7 | Stage progress indicator |
| 3.8 | Trade history |
| 3.9 | Notifications center |
| 3.10 | Reward requests |
| 3.11 | Payment history |
| 3.12 | Profile & security |
| 3.13 | Support tickets |

---

## PHASE 4: ADMIN DASHBOARD
**Duration:** 2-3 weeks  
**Blockers:** None  

### Files: `src/app/(admin)/`

| # | Feature | Permissions |
|---|---|---|
| 4.1 | User/customer management | ADMIN/SUPER |
| 4.2 | Product & pricing | ADMIN/SUPER |
| 4.3 | Ruleset configuration | ADMIN/SUPER |
| 4.4 | Order & payment views | ADMIN/SUPPORT |
| 4.5 | MT5 account inventory | ADMIN/SUPER |
| 4.6 | Manual allocation | ADMIN/SUPER |
| 4.7 | Violation queue | RISK/ADMIN |
| 4.8 | Reward review | ADMIN/SUPER |
| 4.9 | Support ticket system | SUPPORT/ADMIN |
| 4.10 | Notification templates | ADMIN/SUPER |
| 4.11 | Audit log viewer | VIEWER+ |
| 4.12 | Role management | SUPER only |
| 4.13 | System health | ADMIN/SUPER |

---

## PHASE 5: BACKEND CORE
**Duration:** 2-3 weeks  
**Blockers:** None  

### Files: `src/app/api/`, `src/lib/`

| # | Module | Dependencies |
|---|---|---|
| 5.1 | Authentication (bcrypt/argon2) | Phase 0 |
| 5.2 | Authorization middleware (RBAC) | 5.1 |
| 5.3 | User CRUD & auth routes | 5.1 |
| 5.4 | Product & catalog API | Phase 2, 3 |
| 5.5 | Account allocation service | 5.4 |
| 5.6 | Trading rules engine | Phase 2 |
| 5.7 | Risk calculation engine | 5.6 |
| 5.8 | Violation detection | 5.7 |
| 5.9 | Notification service | Phase 1 |

---

## PHASE 6: PAYMENT INTEGRATION
**Duration:** 1-2 weeks  
**Blockers:** NOWPayments verification (B1)  

### Files: `src/app/api/payments/`, `src/lib/payments/`

| # | Component |
|---|---|
| 6.1 | Payment state machine (10 states) |
| 6.2 | NOWPayments webhook handler |
| 6.3 | HMAC signature verification |
| 6.4 | Idempotency key handling |
| 6.5 | Underpaid/overpaid/expired logic |
| 6.6 | Refund processing API |
| 6.7 | Account allocation trigger |

**Gate:** Must test in NOWPayments sandbox before production

---

## PHASE 7: MT5 INTEGRATION
**Duration:** 1-2 weeks  
**Blockers:** Broker EA permission (B2)  

### Files: `src/lib/mt5/`

| # | Component |
|---|---|
| 7.1 | Mock MT5 adapter (dev) | Phase 5 |
| 7.2 | Real collector endpoint | Phase 5 |
| 7.3 | HMAC authentication | Phase 5 |
| 7.4 | Heartbeat monitoring | 7.2 |
| 7.5 | Duplicate event cache | 7.2 |
| 7.6 | Stale data detection | 7.4 |
| 7.7 | EA deployment | Broker permission |
| 7.8 | Live testing | 7.7 |

**Gate:** Must verify with broker before production

---

## PHASE 8: TESTING & QUALITY
**Duration:** 2 weeks  
**Blockers:** None  

| # | Task |
|---|---|
| 8.1 | Unit tests (Vitest) |
| 8.2 | Integration tests |
| 8.3 | E2E tests (Playwright) |
| 8.4 | Security scan (Semgrep) |
| 8.5 | Secret scanning (Gitleaks) |
| 8.6 | Performance checks |
| 8.7 | Mobile responsiveness |
| 8.8 | Accessibility audit (WCAG 2.1 AA) |

**Success Criteria:** 90%+ coverage, all scans clean, performance thresholds met

---

## PHASE 9: PRODUCTION READINESS
**Duration:** 1 week  
**Blockers:** All previous phases  

| # | Task |
|---|---|
| 9.1 | Production database migration |
| 9.2 | Backup verification |
| 9.3 | Monitoring/alerting active |
| 9.4 | Secrets management confirmed |
| 9.5 | Load testing completed |
| 9.6 | Error handling verified |

---

## PHASE 10: CONTROLLED LAUNCH
**Duration:** 1 week  
**Blockers:** Founder approval on all items  

| # | Task |
|---|---|
| 10.1 | Founder approval collected |
| 10.2 | Production deployment |
| 10.3 | Smoke testing |
| 10.4 | First customer onboarding |
| 10.5 | Monitoring active |

---

## PARALLEL AGENT STRATEGY

After Phase 0 completion, spawn parallel agents for:

| Agent | Ownership | Start |
|---|---|---|
| Frontend (Public) | `src/app/(public)/` | After Phase 1 |
| Frontend (Customer) | `src/app/(customer)/` | After Phase 1 |
| Frontend (Admin) | `src/app/(admin)/` | After Phase 1 |
| Backend Core | `src/app/api/`, `src/lib/` | After Phase 0 |
| Payments | `src/lib/payments/` | After B1 approved |
| MT5 | `src/lib/mt5/` | After B2 approved |

**Coordination:** Each agent owns complete module tree, uses feature branches, PR-reviewed merges, integration tests post-merge.

---

## MILESTONE TRACKER

| Milestone | Target | Criteria |
|---|---|---|
| M0: Foundation | Week 3 | Git, Next.js, Prisma, DB, CI/CD |
| M1: Design System | Week 5 | Components, responsive, accessibility |
| M2: Public Website | Week 7 | 11 pages, auth flows |
| M3: Customer Dashboard | Week 10 | 13 sections, charts |
| M4: Admin Dashboard | Week 13 | 14 sections, RBAC |
| M5: Backend Core | Week 16 | Auth, rules, violations |
| M6: Payments | Week 18 | State machine, webhooks |
| M7: MT5 | Week 20 | Collector, mock, integration |
| M8: Testing Complete | Week 22 | Coverage, security, perf |
| M9: Production Ready | Week 23 | Deploy, monitor, backups |
| M10: Launch | Week 24 | Founder approval, live system |

**Total Timeline: 24 weeks (~6 months)**

---

## FOUNDER APPROVAL REQUIRED

Before **Phase 0** begins, founder must explicitly approve:

- [ ] Opening equity-based daily loss formula
- [ ] Direct Funded 6% trailing overall loss
- [ ] All 18 pricing values
- [ ] All profit targets and loss limits
- [ ] All reward shares (80/85/90/80%)
- [ ] NOWPayments business account
- [ ] XM/EA broker permission
- [ ] Corrected financial model
- [ ] Legal/compliance scope

---

**Implementation begins immediately after founder signs all approval items above.**
