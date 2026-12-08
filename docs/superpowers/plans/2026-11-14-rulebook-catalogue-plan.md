# VORNIX rulebook catalogue implementation plan

> **For agentic workers:** Execute tasks in order in the existing `D:\VORNIX` checkout. Do not stage or commit changes; preserve the user's working tree.

**Goal:** Reconcile the current draft catalogue to the exact 17 products in the 2026-11-14 rulebook, display the same database-backed terms to admins and visitors, and preserve the unpublished/legal-review gate.

**Architecture:** Extend the existing Prisma Product/Stage model to represent archived drafts and no-target/no-stage Direct-Funded products. Use an idempotent development-only reconciliation service to update the 17 canonical records and archive legacy rows. Render public planning terms from the database, separate from published offers and enrollment.

**Tech stack:** Next.js 15 App Router, TypeScript, Prisma 6, PostgreSQL, Tailwind, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-14-rulebook-catalogue-design.md`

## Global constraints

- Keep every product unpublished; no checkout, payment, live account, or customer order is enabled by this plan.
- Run database writes only against local PostgreSQL or the Neon `development` branch; never access Neon `production`.
- Archive legacy drafts; do not delete rows or rewrite customer history.
- Keep credentials out of source, output, logs, and docs.
- Preserve the local Windows architecture and existing visual direction.

## Review focus

- A Direct-Funded product must have no evaluation stage or profit target; it must never pass through the evaluation-stage allocator.
- An archived draft must not appear as active/public or match a new request, but must remain available in the admin archive view.
- A rerun of reconciliation must not duplicate products, stage rows, or audit records.
- A rulebook reconciliation must abort if orders/evaluations exist or the Neon branch is not `development`.
- Published products and old request snapshots must not change when draft terms are edited.

---

### Task 1: Model archived and no-target product terms

**Files:**
- Modify: `prisma/schema.prisma`
- Create: additive migration under `prisma/migrations/`
- Modify: `src/types/index.ts`
- Test: `tests/lib/products/management.test.ts`

**Interfaces:**
- `Product.profitTarget` becomes nullable for no-target products.
- `Product.archivedAt` marks a legacy draft as archived; null means active.
- `Product` API serialization preserves `null` and exposes archive state.

- [ ] Write a failing test for a Direct-Funded draft with null target and zero stages.
- [ ] Run the focused test and confirm it fails on current validation/serialization.
- [ ] Add nullable target and archive timestamp with an additive migration; update types and serialization.
- [ ] Run the focused test, Prisma validation, and local migration status.

### Task 2: Enforce rulebook category and stage shapes

**Files:**
- Modify: `src/lib/products/management.ts`
- Modify: `src/components/admin/ProductManager.tsx`
- Test: `tests/lib/products/management.test.ts`, `tests/api/admin-products.test.ts`

**Interfaces:**
- Beginner: sizes K5/K10/K25/K50/K60; 3 stages at 5/4/3%, each 5% daily, 10% static overall, 3 minimum days.
- Pro: sizes K10/K25/K50/K60; 2 stages at 8/5%, each 5% daily, 10% static overall, 3 minimum days.
- Expert: sizes K10/K25/K50/K100; 1 stage at 10%, 5% daily, 10% static overall, 5 minimum days.
- Direct-Funded: sizes K10/K25/K50/K100; no stages and no target; 4% daily, 6% static overall, reward split 70%; retain other required terms for its separate lifecycle.

- [ ] Add failing validation tests for every category size/stage contract and direct-funded no-stage rules.
- [ ] Confirm the tests fail before changing production logic.
- [ ] Implement shared category definitions and make the admin form match them; keep publication restricted by terms approval.
- [ ] Run focused unit/API tests and typecheck.

### Task 3: Reconcile the Neon development draft catalogue safely

**Files:**
- Create: `scripts/reconcile-rulebook-products.mjs`
- Create: `tests/scripts/reconcile-rulebook-products.test.ts`
- Modify: `scripts/package.json` or root `package.json` only if a script entry is required.

**Interfaces:**
- Reconcile by category and size, update exact rulebook values/stages, create any missing canonical product, and soft-archive obsolete unmatched drafts.
- Abort unless the database is local or `VORNIX_DATABASE_MODE=neon` with `NEON_BRANCH=development`.
- Abort before writes if any target product has order/evaluation history.

- [ ] Test matching, no-op repeat, obsolete archival, history abort, and wrong-branch abort using mocked database calls.
- [ ] Run focused tests and review emitted summary shape (counts only).
- [ ] Apply schema migration to Neon `development` only after read-only status and branch-guard verification.
- [ ] Run reconciliation in a single transaction; verify 17 active drafts, 27 evaluation stages, four stage-free Direct-Funded rows, nine archived drafts, zero published offers.

### Task 4: Database-backed public planning preview

**Files:**
- Modify: `src/lib/products/management.ts`
- Modify: `src/app/public/products/page.tsx`
- Modify: `src/components/products/ProgramExplorer.tsx`
- Modify: `src/app/public/pricing/page.tsx`
- Modify: `tests/e2e/public-program-flow.spec.ts`

- [ ] Add tests proving the preview reads active database drafts only when no published products exist; published offers remain the only requestable products.
- [ ] Render all sizes/fees/stage rules, with distinct Direct-Funded “no evaluation target” copy and planning-status disclosure.
- [ ] Remove obsolete hard-coded sizes, 4-stage Beginner, trailing Expert values, and stale pricing from the visitor flow.
- [ ] Run desktop/mobile E2E; verify no horizontal overflow and no request/checkout CTA on drafts.

### Task 5: Verify and document

**Files:**
- Modify: `docs/project/QA_REPORT.md`
- Modify: `docs/project/KNOWN_ISSUES.md`
- Modify: `docs/project/PRODUCT_REQUIREMENTS.md`
- Modify: `docs/project/BUSINESS_DECISIONS.md`
- Create: a dated checkpoint under `docs/checkpoints/`

- [ ] Run unit/API tests, typecheck, lint, Prisma validation, local migration status, Neon development migration status, E2E and isolated production build.
- [ ] Recheck Neon aggregate counts and live app responses without exposing account credentials.
- [ ] Record what is verified and keep publication, actual MT5 stock verification, risk enforcement and legal review as explicit remaining gates.
