# MT5 Inventory Verification Alerts Implementation Plan

> **For agentic workers:** Implement inline using the existing project patterns. Follow test-first steps. Preserve all unrelated staged and unstaged changes; do not commit or push.

**Goal:** Mark definite MT5 verification failures clearly and email administrators once per new failure state.

**Architecture:** The local MT5 agent remains responsible for desktop login and reading account details. The authenticated VORNIX monitoring routes validate those details, update inventory and audit records, and queue redacted administrator emails through the existing outbox.

**Tech Stack:** Next.js 15, TypeScript, Prisma, PostgreSQL, Vitest, existing Gmail SMTP outbox.

**Spec:** `docs/superpowers/specs/2026-11-16-mt5-verification-alerts-design.md`

## Global Constraints

- Keep VORNIX local-first on Windows with MT5 desktop interaction.
- Never include MT5 password, login number, or server name in notifications.
- Preserve database rows and avoid schema migrations.
- Never claim a failed or unverified demo account is available.
- Do not commit or push existing workspace changes.

## Review Focus

- Definitive login/identity failure: status becomes unhealthy, is audited, and sends one administrator alert.
- Temporary terminal/IPC failure: status remains retryable, shows an error, and does not spam on repeated heartbeats.
- Corrected retry: a later error can notify again after a new verification attempt.
- Size/currency/leverage/demo mismatch: stays unavailable, is audited, and sends the same redacted alert.
- Successful verification: account becomes available and does not produce a failure alert.

---

### Task 1: Shared redacted administrator alert

**Files:**
- Create: `src/lib/monitoring/verification-alerts.ts`
- Create: `tests/lib/monitoring/verification-alerts.test.ts`

**Interfaces:**
- Consumes: Prisma transaction user lookup and the existing `queueCustomerEmail` helper.
- Produces: `queueAdminMt5VerificationAlert(tx, input)` returning queued outbox IDs.

- [ ] Write tests for eligible administrator recipients, redacted message content, and zero-recipient behavior.
- [ ] Run `pnpm.cmd test -- tests/lib/monitoring/verification-alerts.test.ts`; confirm the missing helper fails the assertions.
- [ ] Implement the helper with a stable event key provided by the caller and no MT5 secrets or broker identifiers in the body.
- [ ] Run the focused test and confirm it passes.

### Task 2: Apply verification outcomes and alerts

**Files:**
- Modify: `src/app/api/monitoring/agent/route.ts`
- Modify: `src/app/api/monitoring/ingest/route.ts`
- Modify: `tests/api/monitoring-agent-heartbeat.test.ts`
- Modify: `tests/api/monitoring-ingest.test.ts`

**Interfaces:**
- Consumes: Task 1 alert helper; existing agent queue, inventory, audit log, and email delivery flows.
- Produces: permanent login/identity failures marked unhealthy; temporary transport errors retryable; mismatch alerts delivered through the outbox.

- [ ] Add failing route tests for permanent login failure, retryable IPC failure, duplicate heartbeat suppression, and starting-balance mismatch notification.
- [ ] Run the focused route tests and confirm they fail because the status/notification behavior is missing.
- [ ] Update the heartbeat route to recheck account state transactionally, audit only state transitions, suppress duplicate alerts, and email only verified administrators.
- [ ] Update the ingest mismatch path to queue and attempt delivery of the same redacted alert after the transaction commits.
- [ ] Clear a transient monitoring note when a later valid snapshot is accepted.
- [ ] Run focused tests, then the full Vitest suite, typecheck, and lint.
- [ ] Review the final diff and report any external blocker to real MT5 verification.
