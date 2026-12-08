# VORNIX monitoring freshness checkpoint

**Date:** 2026-11-13

**State:** Implemented and locally verified; real MT5 account proof remains blocked.

## What changed

- Added one shared 90-second freshness rule for MT5 reports.
- Rejects reports whose MT5 source timestamp is old or ahead of the local machine clock, before account lookup or database writes.
- Uses the source snapshot timestamp for account status, customer/admin monitoring views, and evaluation activation.
- Requires a recent source snapshot before an evaluation can activate.
- The admin monitoring page refreshes every 30 seconds while visible.
- Monitoring outages only produce a stale/operations state; they do not create a trader rule breach.

## Verification

- TypeScript, ESLint, full unit/API suite (**125 tests across 24 files**), Prisma validation, and production build (**71 routes**) passed.
- Playwright passed **27 browser checks** across desktop Chrome, mobile Chrome, and desktop Firefox. E2E was forced to local database mode and had email credentials blanked by the Playwright configuration.
- The local MT5-agent Python suite passed **2 tests**; it validates retry/auth behavior only and does not prove a live terminal connection.
- Read-only Neon status: **5 migrations, 0 pending**. No migration or Neon write was made for this checkpoint.
- Local app remained available at `http://127.0.0.1:3000`; home, products, and inventory returned HTTP 200.
- The homepage is open in the user's Opera window. Its page content and disclosures were confirmed; screenshot capture timed out, so a pixel-level Opera review is still open.
- Monitoring currently reports `STALE` and HTTP 503 because its last heartbeat was an empty-queue check from 16,583 seconds earlier.
- MetaTrader 5 desktop is installed and opens, but it currently shows “Open an Account.” No demo account is connected, so identity matching, credential delivery, real snapshots, and outage recovery have not been proven.

## Changed files in this checkpoint

- `src/lib/monitoring/freshness.ts`
- `src/app/api/monitoring/ingest/route.ts`
- `src/app/api/monitoring/route.ts`
- `src/app/api/admin/accounts/route.ts`
- `src/app/api/admin/evaluations/route.ts`
- `src/app/api/admin/monitoring/route.ts`
- `src/app/customer/dashboard/page.tsx`
- `src/app/customer/(routes)/account/page.tsx`
- `src/lib/evaluations/activation.ts`
- `tests/lib/monitoring/freshness.test.ts`
- `tests/api/monitoring-ingest.test.ts`
- `docs/project/QA_REPORT.md`
- `docs/checkpoints/VORNIX_MONITORING_FRESHNESS_CHECKPOINT_2026-11-13.md`
- `IMPLEMENTATION_STATUS.md`

## Still blocked before business operation

- Connect an authorized MT5 demo account and run the real desktop verification flow.
- Approve trading-day timezone/reset, formulas, progression/review policy, and all public fees and terms.
- Complete legal, compliance, security, privacy, and operations review.
- Payment processing and live funding remain outside the approved initial scope.

No database migration or GitHub push was made.
