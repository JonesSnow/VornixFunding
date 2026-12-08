# VORNIX Decision Log

> **Historical record:** This log contains decisions and assumptions from earlier planning. For current approved constraints, product decisions, and verified project state, see [BUSINESS_DECISIONS.md](BUSINESS_DECISIONS.md), [IMPLEMENTATION_STATUS.md](../../IMPLEMENTATION_STATUS.md), and [QA_REPORT.md](QA_REPORT.md). Do not treat historical mock-payment or remote-database notes as current implementation.

**Purpose:** Track all important decisions with context and rationale

---

## 2026-11-02 — Project Documentation Setup

| Decision ID | Topic | Decision | Reasoning | Impact |
|-------------|-------|----------|-----------|--------|
| DOC-001 | Documentation location | Create `docs/project/` directory | Centralized source of truth per directive | All project docs in one place |
| DOC-002 | Master project plan | Create MASTER_PROJECT_PLAN.md | Essential foundation document | Reference for all development |
| DOC-003 | Product requirements | Create PRODUCT_REQUIREMENTS.md | Business feature definitions | Feature implementation guide |
| DOC-004 | Business decisions | Create BUSINESS_DECISIONS.md | Track approved vs pending decisions | Decision coordination |

---

## 2026-11-02 — Technical Architecture (Review from IMPLEMENTATION_STATUS.md)

| Decision ID | Topic | Decision | Reasoning | Impact |
|-------------|-------|----------|-----------|--------|
| TECH-001 | API route structure | Adopt Next.js App Router file-system based routing | Matches Next.js 15 best practices, automatic code splitting | All API routes follow convention |
| TECH-002 | Authentication provider | Credentials provider with email/password | No OAuth integration planned, simple user experience | Users register/login with email |
| TECH-003 | Session storage | Database-backed Sessions model | Enables server-side session revocation, audit trail | Session table in Prisma schema |
| TECH-004 | Password hashing | bcrypt with 10 rounds | Industry standard, good security/performance balance | bcryptjs dependency |
| TECH-005 | Role model | 6 roles: SUPER_ADMIN, ADMIN, SUPPORT, RISK_ANALYST, VIEWER, CUSTOMER | Fine-grained permissions for admin functions | Middleware checks roles |

---

## 2026-11-02 — Risk Engine (from VORNIX_ARCHITECTURE.md)

| Decision ID | Topic | Decision | Reasoning | Impact |
|-------------|-------|----------|-----------|--------|
| RISK-001 | Daily loss formula | Opening equity based (`opening - (original × %)`) | Prevents "double-dipping" from profits | Requires tracking opening equity daily |
| RISK-002 | Overall loss type | Trailing for Expert/Direct Funded | Aligns with industry standards | Must track highest equity |
| RISK-003 | Violation handling | Auto-suspend evaluation | Risk management | System must detect and suspend |

---

## 2026-11-02 — Payment System (from IMPLEMENTATION_STATUS.md)

| Decision ID | Topic | Decision | Reasoning | Impact |
|-------------|-------|----------|-----------|--------|
| PAY-001 | Payment states | 10-state machine | Covers all payment lifecycle scenarios | PaymentStatus enum |
| PAY-002 | Mock adapter | Active during development | Enables development without payment provider | MockPaymentAdapter service |

---

## 2026-11-02 — MT5 Integration (from TECHNICAL_ARCHITECTURE.md)

| Decision ID | Topic | Decision | Reasoning | Impact |
|-------------|-------|----------|-----------|--------|
| MT5-001 | Inventory-based model | Admin MT5 Stock List → Local Monitoring Service | No broker API required; founder controls demo accounts | Admin UI to manage MT5Account records |
| MT5-002 | HMAC authentication | HMAC signature verification | Ensures data integrity | Requires shared secret |
| MT5-003 | Mock adapter | Active during development | Enables development without broker | MockMT5Adapter service |

**CORRECTED:** Founder-approved architecture does NOT require broker EA push model. Instead, admin manages pre-created MT5 demo accounts via local monitoring service.

---

## 2026-11-02 — Database Design (from prisma/schema.prisma)

| Decision ID | Topic | Decision | Reasoning | Impact |
|-------------|-------|----------|-----------|--------|
| DB-001 | Decimal type | `@db.Decimal(12, 2)` for monetary values | Precision for financial calculations | Prisma schema, client types |
| DB-002 | Enums for status | EvaluationStatus, PaymentStatus, etc. | Type safety, UI grouping | Multiple enums in schema |
| DB-003 | Nullable relationships | accountId nullable on Evaluation | Evaluation starts before account assigned | Prisma relations |
| DB-004 | AuditLog without FK | userId nullable, actorType enum | Preserve log when user deleted | Maintains audit trail |

---

## 2026-11-02 — UI/UX (from audit checkpoint)

| Decision ID | Topic | Decision | Reasoning | Impact |
|-------------|-------|----------|-----------|--------|
| UI-001 | Dark mode primary | Midnight (#0B1117) background | Brand aesthetic | Tailwind config |
| UI-002 | No glass/morphism | Avoid blur effects | Performance, professional look | Plain card styles |
| UI-003 | No 3D effects | Flat design system | Brand guidelines | No Three.js dependency |
| UI-004 | shadcn/ui components | Replace custom components | Accessibility, maintainability | Button, Card, Badge used |
| UI-005 | Product cards | Card-based grid (not dropdown) | Better UX per audit | Replace select on homepage |

---

## 2026-11-02 — Development Approach

| Decision ID | Topic | Decision | Reasoning | Impact |
|-------------|-------|----------|-----------|--------|
| DEV-001 | Implement Admin CRUD | Connect API routes to Prisma client | Current state: all admin pages are placeholders | Priority fix before launch |
| DEV-002 | Update navigation | Add mobile menu, active state highlighting | Audit identified missing mobile nav | Better mobile UX |
| DEV-003 | Design tokens | Update Tailwind config with brand colors | Audit: colors don't match spec | Consistent branding |

---

## 2026-11-03 — Security Fixes

| Decision ID | Topic | Decision | Reasoning | Impact |
|-------------|-------|----------|-----------|--------|
| SEC-001 | Mock credential disclosure | Remove credentials from auth code | Prevent accidental exposure in production | Mock mode returns null, requires DATABASE_URL config |
| SEC-002 | Credential display in UI | Remove development mock credential display | Security compliance for production | Users see login form only, no credential hints |

---

## Rejected Decisions

| Decision ID | Topic | Rejected Option | Reason |
|-------------|-------|-----------------|--------|
| REJ-001 | Frontend framework | SvelteKit | Team expertise, ecosystem | Next.js chosen |
| REJ-002 | ORM | Sequelize | Prisma better DX, type safety | Prisma 6 |
| REJ-003 | CSS framework | Bootstrap | Tailwind more customizable | Tailwind CSS |
| REJ-004 | Database | MySQL | PostgreSQL better for financial data | PostgreSQL |

---

## Superseded Decisions

| Decision ID | Superseded | New Decision | Reason |
|-------------|------------|--------------|--------|
| - | - | - | None yet |
