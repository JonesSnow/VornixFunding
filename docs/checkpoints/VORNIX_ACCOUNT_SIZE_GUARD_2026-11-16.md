# VORNIX checkpoint — account-size recheck before assignment

**Date:** 2026-11-16  
**Workspace:** `D:\VORNIX`  
**Database:** Neon `development` (read-only verification; no business data changed)

## Completed

- Account assignment now requires a fresh MT5 snapshot whose balance matches the advertised account size.
- Admin activation repeats the same check, so a balance change after reservation cannot activate a mismatched demo account.
- Both failures leave the account unassigned or the evaluation inactive and return a clear admin-facing message.
- The existing PC operations guide now states plainly that the website and MT5 monitor run on the PC, while the current database remains online in Neon. It covers startup order, health checks, shutdown, restart recovery, and the boundary between local testing and a public customer launch.

## Verification

- Added one regression test for a balance mismatch during assignment and one for a mismatch before activation. Each was run red before the guard was implemented.
- Unit/API tests: **410 passed, 3 skipped**.
- Browser tests: **69/69 passed** across desktop Chromium, mobile Chrome, and Firefox.
- MT5-agent tests: **19/19 passed**.
- TypeScript check and lint passed.
- Production build passed and generated **79 routes**.
- Neon migration status: **13/13 current**; no migration was applied.
- Live PC check at 10:46 UTC: app healthy, database connected, monitor healthy with 3 accounts and 0 errors; stock showed one available Beginner account each at `$5K`, `$10K`, and `$50K`.

## Still needed for a customer-facing business

- `NOWPAYMENTS_API_KEY` remains blank, so no provider-backed checkout, real order, customer assignment, or purchase email was verified.
- The local app is bound to `127.0.0.1`; it serves this PC only. External customers and provider callbacks cannot reach it until a secured public server and HTTPS callback are configured.
- No real customer trades, live capital, or automated rewards/payout transfers were tested or enabled.

No order, payment, account assignment, email, migration, or GitHub push was performed during this checkpoint.
