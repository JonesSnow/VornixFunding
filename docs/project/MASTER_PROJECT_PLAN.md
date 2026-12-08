# VORNIX — MASTER PROJECT PLAN

> **Historical baseline (2026-11-02): the rest of this file is not a live task list.** Its phase statuses, mock-data assumptions, old product prices/rules, and payment notes are superseded. Use [current implementation status](../../IMPLEMENTATION_STATUS.md), the [current requirements matrix](../../VORNIX_REQUIREMENT_TRACEABILITY_MATRIX.md), [technical architecture](TECHNICAL_ARCHITECTURE.md), and [QA report](QA_REPORT.md).

**Status:** `0.2.0-dev` — Phase 3-4 Implementation Complete  
**Last Updated:** 2026-11-02  
**Project Location:** D:\VORNIX

---

## 1. PROJECT OVERVIEW

VORNIX is a **simulated proprietary trading evaluation platform** that:
- Charges evaluation fees for simulated MT5 demo accounts
- Enforces server-side trading rules (profit targets, drawdown limits)
- Provides company-funded profit shares to qualified traders

**Value Proposition:** Traders can prove their skills on demo accounts and earn real money based on performance.

---

## 2. CURRENT STATUS

### Implementation Phase: 3-4 Complete
| Phase | Status | Details |
|-------|--------|---------|
| Phase 0: Foundation | ✅ COMPLETE | Git, Next.js 15, TS, Tailwind, Prisma 6, Auth infrastructure |
| Phase 1: Design System | ✅ COMPLETE | shadcn/ui components, Tailwind theme |
| Phase 2: Public Website | ✅ COMPLETE | Homepage, Products, Pricing pages |
| Phase 3: Customer Dashboard | ✅ IMPLEMENTED | Dashboard, Evaluations, Rewards pages (mock data) |
| Phase 4: Admin Dashboard | ✅ IMPLEMENTED | Admin dashboard, settings page (mock data) |
| Phase 5: Risk Engine | ✅ TESTED | All calculation functions, 9 tests passing |
| Phase 6: Payment System | ✅ TESTED | 10-state payment machine, 13 tests passing |
| Phase 7: MT5 Integration | ⚠️ MOCK ONLY | Adapter exists, no live broker connection |
| Phase 8: Testing | ⚠️ PENDING | Unit tests pass, E2E not configured |
| Phase 9: Production Readiness | ⚠️ BLOCKED | Database not configured, payments not live |

### Critical Blockers
| Issue | Severity | Required For | Status |
|-------|----------|---------------|--------|
| Database URL not configured | CRITICAL | Real data persistence | Pending env setup |
| Session secret missing | CRITICAL | Authentication | Pending secure generation |
| Legal/compliance not reviewed | HIGH | Production launch | External review pending |

**Security Fixes Completed:** All 6 audit vulnerabilities resolved (see IMPLEMENTATION_STATUS.md)

**Note:** NOWPayments verification and XM/EA broker permission are NOT BLOCKING:
- FD-007: Payment integration POSTPONED - platform launches with mock payments
- FD-004/FD-005: MT5 uses admin-managed inventory via Local Monitoring Service - no broker API required

---

## 3. TECHNOLOGY STACK

| Layer | Technology | Version |
|-------|------------|---------|
| Frontend | Next.js App Router | 15.0.0 |
| Runtime | React | 19.0.0 |
| Language | TypeScript | 5.6.0 |
| Styling | Tailwind CSS | 3.4.0 |
| Components | shadcn/ui | Latest |
| Database | PostgreSQL | 17 (via Prisma 6) |
| ORM | Prisma | 6.0.0 |
| Auth | NextAuth.js | 4.24.15 |
| Package Manager | pnpm | 12.5.1 |
| Hosting | Neon Serverless PostgreSQL | Branch TTL: 7 days |

---

## 4. MODULE STRUCTURE

```
src/
├── app/
│   ├── (public)/           # Public marketing pages
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   ├── products/
│   │   ├── pricing/
│   │   ├── how-it-works/
│   │   ├── faq/
│   │   └── contact/
│   ├── (customer)/         # Customer dashboard
│   │   ├── layout.tsx
│   │   ├── dashboard/
│   │   └── (routes)/account, evaluations, rewards, payments, profile, support
│   ├── (admin)/            # Admin dashboard
│   │   ├── layout.tsx
│   │   ├── dashboard/
│   │   └── (routes)/users, products, accounts, evaluations, rewards, payments, violations, logs, settings, support
│   ├── api/
│   │   ├── auth/         # register, login
│   │   └── (planned)/    # customer, admin, products, orders, payments, mt5, rewards
│   └── globals.css
├── components/
│   ├── layout/           # Container, Navbar, Grid, Section
│   ├── sections/         # Hero, Features, FAQ
│   └── ui/               # shadcn/ui components
├── lib/
│   ├── auth/             # NextAuth configuration
│   ├── services/
│   │   ├── risk.ts       # Risk engine
│   │   ├── payment.ts    # Payment state machine
│   │   ├── reward.ts     # Reward calculations
│   │   └── mt5.ts        # MT5 adapter (mock)
│   ├── utils.ts
│   ├── prisma.ts
│   └── generated/        # Prisma client (auto-generated)
├── types/                # TypeScript types
├── styles/
│   ├── globals.css
│   ├── design-tokens.css
│   └── vornix-design.css
├── tests/
│   ├── services/risk.test.ts
│   └── services/payment.test.ts
└── prisma/
    └── schema.prisma
```

---

## 5. PRODUCT CATALOG

| Category | Account Sizes | Stages | Price Range | Profit Target | Daily Loss | Overall Loss | Reward Share |
|----------|---------------|--------|-------------|---------------|------------|--------------|--------------|
| Beginner | $5k-$60k | 3-4 step | $7-$59 | 3-5% | 5% | 10% static | 80% |
| Pro | $10k-$60k | 2 step | $19-$99 | 5-8% | 5% | 10% static | 85% |
| Expert | $10k-$100k | 1 step | $29-$229 | 10% | 4% | 8% trailing | 90% |
| Direct Funded | $10k-$100k | None (immediate) | $99-$599 | N/A | 4% | 6% trailing | 80% |

---

## 6. DATABASE MODELS (Prisma Schema)

### Authentication
- **User**: id, email, name, image, emailVerified, password, role
- **Session**: id, expiresAt, accessToken, userId
- **Account**: OAuth/account provider links

### Core Business
- **Product**: id, name, category, size, price
- **Ruleset**: productId, stage, profitTarget, dailyLoss, overallLoss, tradingDays
- **Evaluation**: customerId, productId, accountId, status, startingBalance, currentBalance, dailyLossFloor, overallLossFloor
- **MT5Account**: accountId, broker, server, login, encrypted password, status, customerId

### Trading & Risk
- **Event**: evaluationId, type, equity, balance, profitLoss, timestamp
- **Violation**: evaluationId, type, severity, resolved, reason

### Payments
- **Order**: customerId, productId, amount, currency, status
- **Payment**: orderId, provider, status, amount, currency, network, address
- **Refund**: paymentId, orderId, amount, reason, status

### Rewards
- **Reward**: customerId, evaluationId, amount, status

### Operations
- **Notification**: userId, type, title, content, read
- **SupportTicket**: customerId, subject, description, status, priority
- **AuditLog**: userId, actorType, action, resource, resourceId, details

---

## 7. API ENDPOINTS (Implemented)

| Method | Path | Purpose | Status |
|--------|------|---------|--------|
| POST | /api/auth/register | User registration | ✅ Complete |
| POST | /api/auth/login | User authentication | ✅ Via NextAuth |
| GET | /api/health | Health check | Planned |

---

## 8. DEPLOYMENT & INFRASTRUCTURE

### Neon Configuration
- **Project ID**: org-crimson-queen-92891596
- **Branch TTL**: 7 days (auto-expire for dev branches)
- **Config file**: neon.ts

### Environment Variables (Required)
```
DATABASE_URL          # Neon PostgreSQL connection
NEXTAUTH_SECRET       # Session encryption key
NEXTAUTH_URL          # Base URL for auth callbacks
```

---

## 9. DECISIONS & APPROVALS

### Founder-Approved Decisions
- A1: VORNIX is a prop-firm evaluation platform, not a trading course or brokerage
- A2: Next.js + React + TypeScript + Tailwind + shadcn/ui + Prisma + PostgreSQL + pnpm
- A3: Single Next.js app, modular (no microservices initially)
- A4: Neon PostgreSQL with production/development/test branching
- A5: All products database-driven; no hardcoded catalog

### Open for Approval
- B1: Daily loss formula (opening equity based)
- B2-B5: All proposed prices, profit targets, loss limits, reward terms
- B6: Direct Funded ruleset (6% trailing overall loss)
- B7: Email service availability (SendGrid/Postmark)

---

## 10. NEXT STEPS

1. **Configure Environment**: Set `DATABASE_URL` and `NEXTAUTH_SECRET`, run migrations
2. **Connect Database**: Verify Prisma client queries work
3. **Implement Admin CRUD**: Use Prisma client for all admin pages
4. **Product Catalog**: Implement database-driven product catalog (already defined in schema)
5. **Admin Inventory UI**: Build MT5 account inventory management interface
6. **Production Readiness**: Security review, legal compliance, final testing

---

## 11. KEY DOCUMENTS

| Document | Purpose | Location |
|----------|---------|----------|
| PRODUCT_REQUIREMENTS.md | Detailed feature requirements | docs/project/PRODUCT_REQUIREMENTS.md |
| TECHNICAL_ARCHITECTURE.md | Stack and architecture decisions | docs/project/TECHNICAL_ARCHITECTURE.md |
| BUSINESS_DECISIONS.md | Founder decisions log | docs/project/BUSINESS_DECISIONS.md |
| DEVELOPMENT_ROADMAP.md | Phased implementation plan | docs/project/DEVELOPMENT_ROADMAP.md |
| AGENT_COORDINATION.md | Multi-agent task tracking | docs/project/AGENT_COORDINATION.md |
| DECISION_LOG.md | Decision tracking with rationale | docs/project/DECISION_LOG.md |
| CHANGELOG.md | Version history | docs/project/CHANGELOG.md |
| OPEN_QUESTIONS.md | Unresolved questions | docs/project/OPEN_QUESTIONS.md |
| KNOWN_ISSUES.md | Current blockers | docs/project/KNOWN_ISSUES.md |

---

## 12. REPOSITORY CHECKPOINT

**Audit Date**: 2026-11-02  
**Key Findings**:
- Build passes (35 static pages verified)
- All unit tests pass (22 tests: 9 risk + 13 payment)
- TypeScript compiles without errors
- Database not connected (DATABASE_URL not set) - mock mode active
- Admin pages have API endpoints with mock fallbacks
- Customer dashboard fully implemented with API integration
- E2E tests not configured

**Status:** Phase 3-4 Implementation Complete, ready for Terminal 3 verification of build
