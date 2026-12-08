# VORNIX trailing risk and buyer-flow checkpoint — 2026-11-16

## Completed

- Fixed automatic monitoring decisions to use the active stage's configured overall-loss method (`STATIC` or `TRAILING`). Trailing limits now use the evaluation's persisted equity high-water mark plus the current verified snapshot.
- Persisted risk calculations now record the selected loss method and high-water mark. Breach records use the matching static/trailing event ID, operator-facing label, formula, and reason. Missing or invalid loss-method configuration records `RULES_UNAVAILABLE` and does not update the evaluation.
- Preserved static-floor behavior for the finalized published catalogue. Direct-funded evaluations read the configured overall-loss type from product terms.
- Added regression coverage for trailing breaches, static floors after a higher equity peak, persisted trailing and static breach evidence, direct-funded product-level trailing rules, and fail-closed behavior when a stage's loss method is missing. Recorded percentage formulas now explicitly divide by 100.
- Closed stock eligibility gaps: pre-allocation accounts must keep their exact registered starting balance, have no open positions or actual/unknown trading deals, and pass the same checks again at checkout and paid fulfillment. Known MT5 balance/credit/commission/charge/canceled-order records remain allowed; unknown deal types fail closed. Mismatch marks stock unhealthy and prevents assignment; normal trading remains allowed after assignment.
- Read-only runtime smoke checks returned HTTP 200 for the public catalogue and the products and inventory APIs at port 3002.
- Ran the local checkout browser suite against isolated local PostgreSQL. It covered password sign-in, catalogue-to-checkout handoff, crypto QR rendering, retry after provider setup failure, the empty-dashboard-to-purchase path, and safeguards when provider access or matching stock is absent.
- Started local PostgreSQL only after its start/status scripts were inspected. Its 13 migrations were current; the browser suite completed and the database was stopped again with data preserved.

## Verification

- Full Vitest suite with local PostgreSQL integration enabled: **343 passed, 343 total**.
- Focused monitoring/checkout/classifier tests: **53/53 passed**.
- Focused purchase-to-monitoring integration: **2/2 passed**, including a balance-credit record, using generated local fixtures and mocked provider/email services.
- `pnpm.cmd typecheck`: passed.
- `pnpm.cmd lint`: passed with the existing Next.js `next lint` deprecation notice and no lint findings.
- MT5 agent unit tests: **14/14 passed**.
- `pnpm.cmd test:e2e --project=Development tests/e2e/customer-purchase-flow.spec.ts`: **6/6 passed**.
- Fixed Windows Playwright teardown by starting local PostgreSQL in `scripts/test-e2e-local.mjs` before Playwright creates its managed web-server process. This prevents the database startup subprocess from inheriting the web-server's process pipes.
- `pnpm.cmd test:e2e --project=Development`: **20/20 passed, exit code 0**.
- `pnpm.cmd test:e2e`: **60/60 passed, exit code 0**, across desktop Chromium, mobile Chrome, and desktop Firefox. Playwright printed its final summary and shut down normally.
- `pnpm.cmd build`: passed; generated **76 static pages**. `pnpm.cmd audit --audit-level=high`: **no known vulnerabilities found**.
- Local migration status: **13 migrations found, schema up to date**.
- Local PostgreSQL backup/restore verification: **35 tables restored** in a uniquely named temporary database; that database was dropped afterward and the original local database was preserved.
- Read-only requests to `http://127.0.0.1:3002/public/products`, `/api/v1/products`, and `/api/v1/inventory`: **HTTP 200**.
- Read-only owner-browser inspection on port 3002 confirmed the three demo inventory entries remain pending, with zero available accounts and zero agents reporting; no credential values were opened.
- No schema migration, Neon write, real payment, MT5 account login/verification, or GitHub push occurred.
- After the integration and browser runs, local PostgreSQL was stopped with data preserved; the development app on port 3002 remained available.
- The build automatically appended its temporary type directory to `tsconfig.json`; that one generated include was removed. Windows automatic review rejected deleting the unique build-output directory, so `.next-vornix-review-2026-11-16` remains as a local generated artifact with no `tsconfig.json` reference.

## Remaining operational blockers

1. The local MT5 agent is stopped and the three Neon development inventory accounts still need real desktop verification and fresh snapshots. The agent launch was rejected by Windows automatic approval review in an earlier attempt; do not use an alternate launcher to bypass that review.
2. NOWPayments sandbox credentials remain unconfigured, so a provider-confirmed sandbox invoice and paid purchase-to-assignment flow have not run.
3. Risk calculations and progression pass synthetic tests but have not been validated against live MT5 snapshots and deal history.
4. Test recovery for the intended production environment, then complete security, legal/privacy/compliance, and launch-readiness checks before any public launch.

The development app remains available on port 3002. Local PostgreSQL is stopped after the browser run; its data is preserved. No changes were pushed to GitHub.
