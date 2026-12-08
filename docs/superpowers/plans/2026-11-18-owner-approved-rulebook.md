# Owner-Approved Rulebook Implementation Plan

> **For agentic workers:** Implement this plan task by task, verify each result, and preserve the current running catalogue until a versioned replacement is ready.

**Goal:** Make the owner-approved trading terms enforceable for new VORNIX demo purchases, keep existing customers' terms intact, and publish a detailed, accurate customer rulebook.

**Architecture:** Version the Product and Stage records used by each Order and Evaluation. Use product-stored terms for monitoring, not a mutable global rule. Publish all 17 replacement offers atomically after the monitor and UI are ready. The Windows MT5 desktop agent remains the sole monitoring source.

**Tech Stack:** Next.js 15, TypeScript, Prisma/PostgreSQL, Python MT5 agent, Vitest, Playwright.

**Spec:** `docs/project/RULEBOOK_CONFLICT_AUDIT_2026-11-18.md` and `docs/specification/VORNIX_MASTER_TRADING_RULEBOOK_PROPOSAL_2026-11-18.md`; owner decisions in chat supersede the pasted document where it marked values proposed or unresolved.

## Global Constraints

- Never change existing Order/Evaluation product rules retroactively.
- Do not claim EA/VPS/copy/grid detection from MT5 deal patterns alone.
- The lower published leverage schedule is not yet matched by the broker's 1:1000 accounts. Treat it as an unresolved enforcement gate, not an accomplished protection.
- No real capital or reward transfer claim. Payment remains direct-wallet USDC; do not introduce a payment provider.
- Never reset Neon or local data. Do not push to GitHub.

## Review Focus

- UTC midnight with open positions and an offline/restarted monitor must not silently produce an incorrect opening-equity floor.
- Multi-deal and partial-close positions must not count a trade day before a verified 60-second completed position.
- Stage consistency should delay a pass without failing or resetting the account.
- Existing paid orders must still resolve their original Product/Stage after a catalogue release.
- A stale MT5 report must not trigger an inactivity failure without a verified current snapshot.

## Tasks

### 1. Verify the redesign and purchase flow

- [x] Run baseline lint, type check, unit and browser tests.
- [x] Restore missing 3D hero and truthful homepage copy; keep mobile layout accessible.
- [ ] Finish browser suite and fix any remaining failures.

### 2. Build and test version-aware risk primitives

- [ ] Add the approved daily-equity floor method without changing historical balance-based calculations.
- [ ] Pair MT5 entry/exit deals for completed trade duration and qualifying UTC days.
- [ ] Add 30% best-day consistency calculation and 30-day inactivity threshold with exact boundary tests.

### 3. Wire new monitoring decisions

- [ ] Read calculation mode and limits from the Evaluation's Product terms and Stage.
- [ ] Save immutable day-opening equity evidence; fail closed when the midnight baseline cannot be verified.
- [ ] Delay passing on insufficient trade days or consistency; fail verified inactivity, notify trader and admin, release account for reset.
- [ ] Keep snapshot IDs, formulas, and evidence in risk logs; leave historical evaluations on their old rules.

### 4. Version and publish the catalogue

- [ ] Create a new canonical rulebook version with all 17 approved offers and programme-specific permissions, fees, risk limits, leverage caps, and rewards.
- [ ] Ensure the public catalogue reads only the current published DB version; use an atomic replacement path that archives old offers without modifying historical references.
- [ ] Verify development DB target, take backup, dry-run publication, then apply and read back exact 17 offers. Do not write to production.

### 5. Publish complete customer explanations

- [ ] Expand the Rules page with programme table, exact formulas, UTC examples, trade-day examples, consistency, permissions, enforcement/evidence, progression, fees and reward limitations.
- [ ] Check all purchase, checkout, account and email copy against the same published version; make gaps explicit.
- [ ] Verify desktop and phone layouts and full visitor-to-purchase navigation.

### 6. Final verification and handoff

- [ ] Run TypeScript, lint, unit, Python agent and browser checks; inspect live app/agent and database state.
- [ ] Document what is implemented, tested, blocked and which exact owner actions remain.
