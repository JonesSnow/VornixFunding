# PC restart runbook and admin requeue checkpoint — 2026-11-16

## Owner runbook

- The detailed restart guide is [LOCAL_PC_OPERATIONS_GUIDE.md](../LOCAL_PC_OPERATIONS_GUIDE.md).
- After each Windows restart, open MT5 and confirm the demo terminal is connected, start the website in PowerShell window 1, then start the Python MT5 monitor in window 2.
- The project does not register a Windows startup task or service. Keep both windows open while VORNIX is in use.
- Website/backend and the MT5 monitor run on this PC. The active database is Neon `development` online; Neon does not need a local start command.
- Email outbox, user/admin pages, order and inventory routes, and risk processing run inside the website. Only the MT5 monitor is a separate VORNIX process.
- The site binds to loopback and is available only on this PC. Public customers and NOWPayments callbacks cannot reach it; this PC setup is for owner operation and controlled development checks, not public customer payments.

## Verification

- After the Windows restart on 2026-11-16, manually restarted the website and agent. Neon development reported **13/13 migrations current**. At 11:51 UTC, a read-only account check confirmed all three real MT5 records remained `AVAILABLE`, `DEMO`, and `HEALTHY`, with fresh connected snapshots matching $5K/$10K/$50K, USD, and 1:1000 leverage. The completed heartbeat reported **3 monitored, 0 errors**. No stock, order, or payment data was changed.
- On 2026-11-16 at 11:13 UTC, the local website returned a healthy monitoring response with Neon connected, MT5 agent `HEALTHY`, three accounts monitored, and zero errors. Aggregate inventory showed one available account at each of $5K, $10K, and $50K.
- Added a disposable local browser flow for `UNHEALTHY` → `PENDING_VERIFICATION`. It confirms the page notice, database status, unverified/starting monitor state, verification note, and `QUEUE_MT5_ACCOUNT_VERIFICATION` audit record.
- Added a local PostgreSQL integration flow for a mismatched balance causing `UNHEALTHY`, admin requeue, and a later valid demo report restoring the test record to `AVAILABLE`. It checks the alert, snapshot, and service/admin audit events using synthetic MT5 reports.
- Focused inventory browser run: **3/3 passed** in desktop Chromium.
- Full Playwright suite: **72/72 passed** across desktop Chromium, mobile Chrome, and desktop Firefox.
- All three opt-in local PostgreSQL integration files: **4/4 passed**; regular unit/API suite: **410 passed, 4 skipped**; typecheck and lint passed.
- `pnpm.cmd audit --audit-level=high`: passed; no known vulnerabilities.
- The browser test runner used local PostgreSQL and cleaned its temporary account/user/audit rows. No Neon business data, payment, migration, or real MT5 account was changed.

## Remaining checks

- Verify failure → admin requeue → successful recovery with a dedicated real MT5 demo account, leaving the three sale-ready records untouched. The server-side lifecycle is integration-tested with synthetic reports only.
- NOWPayments sandbox checkout remains unverified because the sandbox API key is not configured.
- Public launch remains unavailable from this loopback-only PC setup; public hosting and HTTPS are required before customer access or provider callbacks.
