# PC restart and MT5 recovery checkpoint — 2026-11-16

## Verified

- Started the local VORNIX app on `127.0.0.1:3002`. Its startup reported all 13 Neon development migrations current; no migration was applied.
- Confirmed the app was restricted to the configured Neon `development` branch before doing a read-only inventory query. The database contains 3 MT5 stock accounts, 2 users, and no orders, payments, or evaluations.
- Recovered the local monitor after a cold MT5 startup. The first 60-second Python attach timed out with MT5 error `-10005` (IPC timeout); a read-only attach succeeded with a 180-second timeout.
- Updated the MT5 agent connection timeout to three minutes. The test first failed against the old 60-second behavior, then passed after the change. `pnpm.cmd test:agent`: **16 passed**.
- Full verification after the change: `pnpm.cmd test` **392 passed, 2 skipped**; `pnpm.cmd test:e2e` **69 passed**; `pnpm.cmd typecheck`, `pnpm.cmd lint`, and `pnpm.cmd exec prisma validate` passed.
- Restarted the updated agent and verified a complete fresh sweep. The three stock records all matched their registered identity and size and produced connected snapshots:

  | Size | Mode | Currency | Leverage | Latest balance | VORNIX status |
  |---|---|---|---:|---:|---|
  | $5K | DEMO | USD | 1:1000 | $5,000 | AVAILABLE / HEALTHY |
  | $10K | DEMO | USD | 1:1000 | $10,000 | AVAILABLE / HEALTHY |
  | $50K | DEMO | USD | 1:1000 | $50,000 | AVAILABLE / HEALTHY |

- `/api/monitoring` returned `healthy`, database `connected`, 3 accounts monitored, and 0 errors. `/api/v1/inventory` returned one available Beginner account at each size.
- No trade was placed. The monitor is running and continues periodic read-only syncs.

## Still incomplete

- No order, payment, evaluation, allocation, or customer account-details email exists in the development database; therefore the complete purchase-to-assignment workflow is not live-tested.
- `NOWPAYMENTS_API_KEY` remains blank, so provider-backed crypto checkout is unavailable until its sandbox key is added privately to `.env.local`.
- The completed browser run used its isolated local PostgreSQL test database. Neon development remained untouched by E2E; no real emails or provider payments were sent.
- Rotate the demo password shared in chat and use a unique password per stock account before customer use.

## PC startup instructions

See [`docs/LOCAL_PC_OPERATIONS_GUIDE.md`](../LOCAL_PC_OPERATIONS_GUIDE.md) for the restart procedure, health checks, troubleshooting, and current launch limits.
