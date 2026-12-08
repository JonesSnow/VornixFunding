# VORNIX ARCHITECTURE

> **Superseded proposal.** This draft includes Neon and MT5 Expert Advisor assumptions. Current implementation follows the local-first Windows PostgreSQL and local MT5 desktop-monitor architecture in [the master specification](docs/specification/VORNIX_MASTER_SPECIFICATION_SOURCE_2026-11-13.txt).

**Status:** Proposed — awaiting approval
**Date:** 2026-11-01

---

## 1. System Overview

VORNIX is a single Next.js application with a modular backend, a PostgreSQL database, and external integrations (payment provider, MT5 broker, email service).

```
┌─────────────┐     ┌──────────────────────────────┐
│   Browser   │────▶│  Next.js App (frontend + API) │
└─────────────┘     └──────────┬───────────────────┘
                               │
              ┌────────────────┼────────────────┐
              ▼                ▼                ▼
        PostgreSQL        Payment Provider    MT5 Broker
        (Prisma)         (webhooks)          (EA push)
```

## 2. Technology Stack

| Layer | Technology | Justification |
|---|---|---|
| Frontend | Next.js (App Router), React, TypeScript | Server-side rendering, strong ecosystem, type safety |
| Styling | Tailwind CSS + shadcn/ui | Design system, component reuse |
| Backend | Next.js API routes | Same language, simpler deployment than separate services |
| Database | PostgreSQL 17 via Prisma 6 | Strong relational integrity, migrations, Neon compatibility |
| Package manager | pnpm | Deterministic, fast |
| Payments | Crypto provider (NOWPayments) | Proposed; unverified — gated |
| MT5 | Custom Expert Advisor + collector service | Only viable architecture (see MT5 doc) |
| Email | Transactional email service (SendGrid/Postmark) | Notifications |
| Background jobs | BullMQ / cron (Redis) or in-app scheduler | Delayed notifications, reconciliation |
| Testing | Playwright, Vitest, Prisma test DB | E2E + unit + integration |
| Lint/format | ESLint, Prettier, Oxlint | Code quality |
| Security scan | Semgrep, Gitleaks | Static analysis + secret scanning |
| Repo | Private GitHub | Version control |

## 3. Module Structure

```
src/
├── app/                    # Next.js app (pages + API routes)
│   ├── (public)/           # Public marketing pages
│   ├── (customer)/         # Customer dashboard
│   ├── (admin)/            # Admin dashboard
│   ├── api/                # API routes
│   │   ├── auth/
│   │   ├── products/
│   │   ├── orders/
│   │   ├── payments/
│   │   ├── accounts/
│   │   ├── trading/
│   │   ├── rewards/
│   │   └── admin/
│   └── globals.css
├── components/             # Reusable UI components
├── lib/                    # Business logic
│   ├── auth.ts
│   ├── prisma.ts
│   ├── rules/              # Risk calculation engine
│   ├── payments/           # Payment state machine
│   ├── mt5/                # MT5 adapter (mock + real)
│   └── notifications.ts
├── prisma/                 # Schema + migrations
├── scripts/                # Seed, migration helpers
└── tests/                  # Playwright + Vitest
```

## 4. Key Architectural Decisions

### 4.1 Single Next.js app, not microservices
Start modular within one app. Introduce separate services only when a concrete need arises (e.g., a standalone MT5 collector if scale demands it).

### 4.2 Server-side authority
No trading rule or payment logic in the browser. The server is the single source of truth.

### 4.3 MT5 push model (not API polling)
MT5 terminals do not offer a general remote API for arbitrary accounts. The only viable architecture is an Expert Advisor (EA) running inside each trader's connected MT5 terminal that **pushes** data to our collector. See `VORNIX_MT5_INTEGRATION.md`.

### 4.4 Mock MT5 adapter
A clearly separated mock adapter (`lib/mt5/mock.ts`) enables development and testing without a broker connection.

## 5. External Integrations

| Integration | Status | Gate |
|---|---|---|
| Payment provider | Unverified | Sandbox test + founder approval |
| MT5 broker | Unverified | Broker permission + EA test on real demo account |
| Email service | Configurable | API key |
| Background jobs | Optional | Redis or in-app |

## 6. Non-Goals

- Real-money brokerage execution.
- Guaranteed profits or payouts.
- Copy-trading without explicit authorization.
- Unnecessary 3D effects or animations.
