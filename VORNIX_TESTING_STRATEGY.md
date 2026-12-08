# VORNIX TESTING STRATEGY

**Status:** Proposed
**Date:** 2026-11-01

---

## 1. Test Pyramid

| Layer | Tool | Target | Environment |
|---|---|---|---|
| Unit | Vitest | Pure functions, rules engine, payment state machine | In-memory, no DB |
| Integration | Vitest + Prisma | API handlers, service layers | Isolated test DB |
| E2E | Playwright | Full customer and admin journeys | Test build against test DB |
| Security | Semgrep, Gitleaks | Static analysis, secret scanning | CI |
| Performance | Playwright + Lighthouse | Load, responsiveness | Staging |

## 2. What Gets Tested

### 2.1 Risk calculations
- Daily loss floor (both formulas, if approved).
- Overall loss floor (static and trailing).
- Profit target detection.
- Trading day counting.
- Edge cases: deposits, withdrawals, swap/commission, market closure, stale prices, duplicate events.

### 2.2 Payment state machine
- All states and transitions.
- Webhook signature verification.
- Idempotency.
- Underpaid/overpaid/expired handling.
- Duplicate webhook handling.

### 2.3 Customer journeys (Playwright)
- Registration, login, product selection, checkout, dashboard, admin workflows, forms, error states, responsive behavior.

### 2.4 Database
- Migration correctness.
- Referential integrity.
- Transaction safety.
- No accidental modification of production or shared dev data.

## 3. Environment Rules

- Automated tests **must** use an isolated test target.
- Before running destructive tests, verify the database target and ensure it is disposable.
- Prefer database-free unit tests where possible.
- Never let unit or integration tests modify production or shared development data.

## 4. Definition of Done for Testing

A phase is complete only when:
- Unit tests pass.
- Integration tests pass.
- E2E tests pass on desktop, tablet, and mobile.
- Security scans are clean (or findings are triaged and accepted).
- Performance checks meet thresholds.
- Failure recovery tests pass.