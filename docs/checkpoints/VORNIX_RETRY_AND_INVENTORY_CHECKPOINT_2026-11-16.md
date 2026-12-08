# VORNIX checkout retry and inventory checkpoint — 2026-11-16

## Latest update — 2026-11-16, 11:50 IST

The pending-verification inventory described below was the state before the latest retry. A fresh read-only MT5 agent sweep has since verified all three registered demo accounts and ingested new snapshots:

- $5K: `AVAILABLE`, `DEMO`, healthy monitoring, USD 5,000 balance, connected terminal.
- $10K: `AVAILABLE`, `DEMO`, healthy monitoring, USD 10,000 balance, connected terminal.
- $50K: `AVAILABLE`, `DEMO`, healthy monitoring, USD 50,000 balance, connected terminal.
- Each reports 1:1000 leverage. No credentials were printed, no orders were placed, and no database rows were edited manually.
- The local monitoring agent is running against `http://127.0.0.1:3002`; repeat snapshots continued arriving through 06:20 UTC, with zero reported errors during the latest sweep.
- The public catalogue now reflects verified stock and shows the finalized per-trade and combined-open-risk limits from the rulebook.
- Checkout remains closed because `NOWPAYMENTS_API_KEY` is blank. No purchase, payment, account assignment, or customer email was fabricated.

Latest checks: `pnpm.cmd test` **392 passed, 2 skipped**; `pnpm.cmd typecheck` passed; `pnpm.cmd test:agent` **16 passed**. The focused catalogue risk test also passes **4/4**.

## Completed

- Checked the public buyer path in the running app: selecting Beginner $10K updated the fee and rules, and the sign-in and registration links retained the selected product. Routine sign-in correctly asks for email and password only.
- Fixed checkout recovery after an HTTP server failure. The browser now discards the failed idempotency key so a customer can start a new attempt; fetch/network failures retain the key so a retry can recover an already-created order.
- Added a browser regression case that simulates a failed provider setup followed by a successful retry and checks the second attempt uses a new key.
- Read Neon development inventory without reading credential fields: one each at $5K, $10K, and $50K; all are Beginner, `PENDING_VERIFICATION`, disconnected, and have no account snapshot. No database records were changed.
- Reconciled the current implementation status, QA report, known limits, and development roadmap with the verified flow and remaining steps.

## Verification

- `pnpm.cmd test`: **301 passed, 2 skipped**.
- `pnpm.cmd typecheck`: passed.
- `pnpm.cmd lint`: passed; Next.js prints its existing `next lint` deprecation notice.
- Focused Playwright retry case reported **1/1 passed** in Development Chromium. The Playwright runner did not exit after reporting the pass and was stopped manually; the isolated local PostgreSQL server was then stopped with data preserved. The full browser suite was not rerun after this change.
- Running Neon development catalogue remains available at `http://127.0.0.1:3002/public/products`; the public selection → sign-in → registration handoff was checked in the isolated browser.
- No migration, Neon write, real crypto payment, account assignment, or GitHub push occurred.

## Remaining next steps

1. Keep the local MT5 agent and terminal available while testing; the three stock records are now verified, and the agent must continue producing fresh snapshots for checkout eligibility.
2. Add the NOWPayments sandbox API key privately and run one sandbox payment through provider confirmation, assignment, admin activation, customer notification, and history.
3. Validate real MT5 risk/progression behavior and complete backup, security, and launch-readiness checks.

The earlier launch rejection was superseded by a successful foreground start of the existing local agent during the latest retry. No GitHub push or database migration was made.
