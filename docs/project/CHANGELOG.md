# VORNIX Changelog

## 2026-11-24 — Brand rollout

- Replaced the remaining plain wordmarks in trader and admin headers with the approved candlestick/VX logo. Updated the app icon, Apple icon, install manifest, website link preview, and email template to use the same identity. Email sends embed the logo PNG by CID so recipients do not need access to a local website.
- Exported a square social avatar and updated the live Instagram Business profile `@vornixfunding`; verified the new mark on the refreshed profile. Existing published posts keep their original artwork. Metricool currently has Instagram as its only connected social network.
- Added a reproducible `pnpm brand:export` command and brand usage notes. TypeScript and six focused tests passed. No database change, GitHub push, or deployment.

## 2026-11-23 — Public offers and community announcements

- Added a homepage news strip for published announcements and the enabled signup referral programme, plus a bounded offer display with gently drifting code tickets when public offers exist. The motion stops for reduced-motion visitors and on compact screens. Added an Offers & community page and navigation entry.
- Discount codes now have an independent, administrator-controlled **Show on website** state. Existing and newly created codes default to private, including test codes. An inactive or archived code cannot be published; deactivation and archiving remove website visibility. Public queries include only active, explicitly public, in-date codes with remaining uses. No existing code was made public.
- Applied additive migration `20261123190000_public_discount_visibility` to local PostgreSQL and Neon development after creating fresh backups of both; 27 migrations are current. TypeScript and 12 focused tests passed. Checked the running homepage at 390 px and 1440 px and the Offers page at 390 px: no horizontal overflow; browser console had no errors. No GitHub push or deployment.

## 2026-11-23 — Discount-code deactivation and removal

- Admin Discount codes now shows clear Current and Archived registers and a Remove action. An unused code is deleted with an audit record; a code linked to an order is deactivated and archived so the order and redemption history remain intact. Archived codes cannot be reactivated or accepted at checkout. The existing Deactivate action now updates the visible state immediately and preserves the list if a refresh fails.
- Added additive migration `20261123170000_discount_code_archive` to local PostgreSQL and Neon development after an archive-checked local backup and a ready Neon development backup branch. Both databases now have 26 migrations applied. No existing code or order was removed by the migration.
- Focused unit/API checks passed 18/18, TypeScript passed, and the local Admin browser flow passed 1/1: create, activate, redeem a 100% code, deactivate, archive while retaining the redemption, and delete a separate unused code. The development homepage returned HTTP 200. Live changes to the owner's existing promo codes were not made; no GitHub push or deployment.

## 2026-11-23 — Opening screen, referral groundwork and announcements

- Added a homepage opening sequence that covers the page before hydration, lasts about 2.3 seconds on the first tab visit, and respects reduced motion.
- Added email-verified signup referral attribution, trader links and counts, admin campaign controls, Telegram bot invite and local membership worker, plus draft/scheduled audience-specific announcements. Added two additive database migrations on local PostgreSQL and Neon development; no data reset.
- Telegram rewards are recorded as eligible after verified joins, but free-account fulfillment remains inactive while payment/complimentary-order work is paused. Real Telegram integration awaits a bot token and group setup. See `docs/project/COMMUNITY_AND_ANNOUNCEMENTS.md`.
- TypeScript, Prisma schema validation, syntax checks and the full Vitest suite passed: 509 tests passed, 6 skipped. Neon development reports 25 migrations current. The local homepage returned HTTP 200; the opening markup precedes the hero, and a 390 px browser viewport had no horizontal overflow. Telegram bot configuration is absent, so no live group join or account reward delivery was verified. No GitHub push or deployment.

## 2026-11-17 — Support replies and restart diagnosis

- Added private Support conversations for ticket owners and staff. Staff replies queue email and create a customer notification. Customer replies return a ticket to the review queue. Reply history and audit records persist in PostgreSQL.
- Applied additive migration `20261117143000_support_conversations` to local PostgreSQL and Neon development. Both migration checks found 18 current. Removed four superseded smoke-test files and fixed the health script's handling of an HTTP 503 monitoring response.
- The new Support flow passed in three browsers. Unit/API checks passed 446 with 4 skipped, MT5 agent tests passed 21/21, and lint, typecheck and production build passed. A controlled stale-heartbeat response confirmed the health script identifies a healthy web connection and stale MT5 monitor separately.

## 2026-11-17 — Store customer account updates

- Connected payment, account assignment, evaluation/risk, support and reward changes to in-app customer Notifications. Records are written with their business transaction and unique event keys; page links lead to the relevant customer area. No MT5 password is included. Later evaluation stages now get their own activation and assignment email/notification keys.
- Added additive notification migration `20261117140000_customer_notifications` to local PostgreSQL and Neon `development` after a verified local backup. Both now report 17/17 migrations current. Local purchase/risk integration 3/3, unit/API 446 passed with 4 skipped, MT5-agent 21/21, lint, TypeScript and optimized 80-page build passed. Full browser suite 84/84 passed, followed by a new notification UI check 3/3 on desktop Chrome, mobile Chrome and Firefox. Restart health found the app, database and MT5 agent healthy with three verified idle accounts. No funded transfer, live customer assignment or GitHub push.

## 2026-11-17 — Preserve completed purchases when immediate email delivery fails

- Kept committed paid-order fulfillment, account assignment, evaluation activation and late-transfer review successful when an immediate outbox delivery attempt fails. Email remains queued for retry; abandoned sending claims return to the queue after ten minutes.
- An accepted SMTP message is no longer mislabeled as an SMTP failure if saving its `SENT` status fails; the worker waits for the abandoned claim lease before retrying. Four regressions first reproduced the failures, then passed. Focused tests 41/41, full unit/API 446 passed with 4 skipped, local PostgreSQL purchase integration 2/2, MT5-agent 21/21, lint, TypeScript and optimized 80-page build passed. Restart health showed the site, database and agent healthy with three verified idle demo accounts. No migration, funded payment or GitHub push.

## 2026-11-17 — Give new payments priority over expired wallet quotes

- Split direct-wallet reconciliation into a full bounded batch for active customer payments and one rotating review slot for expired quotes. Old payment history no longer consumes the confirmation capacity for a new order; late transfers continue to be checked and sent to manual review.
- The regression first showed an old quote selected before a new payment, then passed. Focused queue tests 2/2, local PostgreSQL purchase flow 2/2, full unit/API 442 passed with 4 skipped, MT5-agent 21/21, lint, TypeScript and optimized 80-page build passed. The previous browser suite passed 84/84; no UI changed. No migration, funded transfer, Neon business-data write or GitHub push.

## 2026-11-17 — Keep expired wallet quotes in the review scan

- A closed direct-wallet quote no longer disappears from chain reconciliation when its reserved demo account is released. A later independently verified transfer becomes a disputed payment with an audit trail and separate customer/administrator review notices; the order stays failed and no demo account is assigned automatically.
- Admin Payments displays a clear late-transfer reason and on-chain transfer ID. The API exposes only the reason, never the stored provider payload.
- The local PostgreSQL purchase integration passed 2/2, including expiration, continued scanning, late-transfer review and the new customer notice. The focused admin API test passed 1/1; full unit/API passed 440 with 4 skipped; full browser E2E passed 84/84 before the notice change and the affected browser flow passed 3/3 afterward across desktop Chrome, mobile Chrome and Firefox. MT5-agent tests passed 21/21 before the notice change; final lint, TypeScript and optimized 80-page build passed afterward. No live customer email, migration, funded transfer or GitHub push.

## 2026-11-17 — Explain evaluation activation readiness in Admin

- Used the activation service's paid-order and clean-MT5 checks to show why each pending evaluation cannot start. The list now exposes assignment for an existing paid customer after an offer is unpublished and hides activation when the assigned account has an open position or other blocking condition.
- The Assign action also requires the API's confirmed-payment flag, so a fulfilled order without a completed payment cannot present a misleading allocation action.
- Focused unit/API tests passed 27/27; the local PostgreSQL risk lifecycle test passed 1/1; all unit/API tests passed 439 with 4 skipped; MT5-agent tests passed 21/21; TypeScript, lint and the optimized 80-page build passed. Full browser regression passed 81/81 before the final payment-button guard; the affected browser flow passed 3/3 afterward across desktop Chrome, mobile Chrome and Firefox. The restart health check found the site, database and agent healthy, with three verified idle stock accounts. No migration, funded customer order or GitHub push.

## 2026-11-17 — Protect paid evaluations across offer unpublishing

- Required a fulfilled order and completed crypto payment for the same customer and product before account assignment or activation, including the admin service path.
- Removed public publication status from already purchased evaluations' later-stage allocation. Unpublishing an offer still closes new sales but no longer strands a paying trader mid-evaluation.
- Two new unit regressions reproduced the unpaid access gap; an existing allocation test reproduced the unpublished-product block. A local PostgreSQL lifecycle test confirmed progression after unpublishing and automatic activation after a clean report. Full unit/API passed 428 with 4 skipped; focused local integrations 3/3; agent tests 21/21; TypeScript, lint and 80-page build passed. No migration, real transfer or GitHub push.

## 2026-11-17 — Require a clean MT5 account at assignment and activation

- Blocked manual/later-stage assignment of verified stock with stored open positions or trading deals. Blocked activation after a fresh assigned-account report if equity differs from the starting size or positions/trading history exist. The oldest pending allocator now stops trying the same unsuitable account for every customer.
- Five new unit regressions failed on the previous behavior and passed after the guards. A local PostgreSQL lifecycle test confirmed that a post-assignment open position prevents activation and a later clean report allows it. Full unit/API passed 426 with 4 skipped; agent tests 21/21; TypeScript, lint and 80-page production build passed. No migration, live transfer, customer assignment or GitHub push.

## 2026-11-17 — Keep invalid starting balances out of MT5 risk decisions

- Guarded the stored evaluation starting balance before open-position risk assessment. Invalid values now produce a recorded `RULES_UNAVAILABLE` result without changing the evaluation or interrupting MT5 report processing.
- The regression failed before the fix and passed afterward. Focused risk tests passed 32/32; full unit/API passed 421 with 4 skipped; TypeScript, lint and the 80-page optimized build passed. Live website, database and MT5 monitor remained healthy. No migration, funded payment or GitHub push.

## 2026-11-17 — Fail closed on invalid evaluation stage rules

- Prevented missing, mismatched or malformed evaluation-stage rules from producing an automatic breach or stage pass. Invalid open-position risk caps now produce `RULES_UNAVAILABLE` instead of interrupting MT5 report processing.
- Seven regressions failed on the old behavior and passed after the fixes. Focused risk tests passed 31/31, full unit/API passed 420 with 4 skipped, MT5-agent tests passed 21/21, and TypeScript, lint and the 80-page optimized build passed. The website, database and MT5 agent were healthy after the PC restart. No migration, live payment, customer assignment or GitHub push.

## 2026-11-17 — Make public programme fees locale stable

- Fixed the catalogue purchase-action fee so server and browser render the same currency text. A live browser session had shown a React hydration error when the browser used `US$` while the server used `$`.
- Added a browser regression under `en-GB`; it failed before the fix and passed afterward. Full browser E2E passed 78/78 across desktop Chrome, mobile Chrome and Firefox; full unit/API passed 414 with 4 skipped; TypeScript, lint and the 80-page optimized production build passed. No database migration or GitHub push.

## 2026-11-17 — Retry paid orders in the local maintenance cycle

- Added a bounded, rotating retry of orders with completed payments to the authenticated MT5 agent maintenance call. It can recover an order left paid after a transient assignment failure, including one with already verified idle stock. It also recovers a payment recorded immediately before a process interruption left the order pending; no new MT5 login is required for idle verified stock.
- The local PostgreSQL purchase integration passed 2/2. Full unit/API checks passed 414 with 4 skipped; agent tests passed 21/21; TypeScript and lint passed. No migration, funded payment or GitHub push.

## 2026-11-17 — Recover a paid order when reserved stock fails

- A paid order no longer remains attached to a demo account that fails the final stock check. The account is quarantined when still reserved and unassigned, and the order remains paid in the preparation queue so later verified matching stock can be allocated.
- A local PostgreSQL integration test covered rejected stock, later re-verification, and automatic assignment. Full unit/API checks passed 413 with 4 skipped; the focused integration file passed 2/2; TypeScript and lint passed. The live website, database and MT5 monitor were healthy after the PC restart. No migration, funded transfer or GitHub push.

## 2026-11-17 — Recover local services after Windows restart

- Restarted the website and MT5 monitoring process after the owner's PC reboot. The initial Neon connection was temporarily unavailable, then the migration status succeeded with 16 current migrations and the website became ready. Live health returned database connected, agent healthy, zero errors, and three verified idle stock accounts.
- Added a read-only one-command local health check covering website, database, agent heartbeat and stock counts. Verified both its healthy result and its unavailable-port error result. Updated the Windows runbook to use commands that work when direct PowerShell script execution is blocked, and corrected outdated payment wording. No GitHub push.

## 2026-11-16 — Surface paid orders waiting for MT5 stock

- The admin operations overview now counts confirmed paid orders that still need matching verified demo inventory, marks inventory readiness as needing action, and links to the payment preparation queue. This mirrors the existing payment-ledger count and makes a customer delivery backlog visible from the main admin screen.
- Replaced the outdated current requirements matrix with the direct-wallet, 16-migration status and updated the current limits report. Focused dashboard tests passed 8/8; the full unit/API suite passed 411 with 4 skipped; the admin browser walkthrough passed 3/3 across desktop Chrome, mobile Chrome and Firefox; TypeScript, lint and the optimized production build passed. No Neon data write or GitHub push.

## 2026-11-16 — Close the refund workflow and keep programme fees final

- The owner chose final programme fees and asked to defer visual redesign. Customer refund submissions, administrator refund decisions and wallet settlement writes now return HTTP 410. The customer refund form and administrator refund queue were removed. Support remains available for payment errors and applicable rights; complete customer terms still need review before public launch.
- Preserved historical database records and the already-applied additive refund-proof migration. Local PostgreSQL and Neon `development` each have 16 migrations; production was untouched. Kept a payment-settlement guard so a payment that is no longer completed cannot create an evaluation.
- Chose MetaMask as the recommended free owner wallet to create personally. Only its public EVM address belongs in `DIRECT_WALLET_ADDRESS`; no recovery phrase or private key belongs in the app. The receiving address is still blank, so no real payment quote or funded test was performed.
- Verification: 410 unit/API tests passed, 4 skipped; local PostgreSQL purchase/inventory integration 2/2; MT5-agent tests 21/21; browser E2E 75/75 across desktop Chrome, mobile Chrome, and Firefox; TypeScript, lint and optimized production build passed. No GitHub push.

## 2026-11-16 — Stop polling idle stock; start monitoring on assignment

- The agent queue now includes pending first-time verification and assigned accounts; it excludes verified idle stock and unassigned payment reservations. The Python agent independently skips any unexpected account status before contacting MT5.
- Stock eligibility reads the saved exact starting balance from the successful initial MT5 verification. Idle inventory no longer needs repeated terminal logins or a fresh monitoring heartbeat.
- Confirmed payment assigns the already verified account and starts recurring MT5 monitoring. Admin activation waits for the first fresh assigned-account snapshot. Admin stock rows and customer purchase information explain when monitoring starts.
- Verification: focused queue/payment/UI regressions **23/23**; unit/API tests **410 passed, 4 skipped**; local PostgreSQL integrations **4/4**; MT5-agent tests **21/21**; browser E2E **75/75**; TypeScript, lint, production build (**79 routes**) and dependency audit passed. Live health showed a healthy agent with 0 assigned accounts monitored; a catalogue-wide check found verified stock for 3 of 17 offers (Beginner $5K, $10K, $50K). Neon remained **13/13 migrations current**.
- No provider payment, customer assignment, real assignment email, Neon migration or MT5 trade was created. Integration fixtures were removed from local PostgreSQL and the service was stopped with its data preserved.

## 2026-11-16 — Document PC restart operations and verify admin requeue

- Clarified that after a Windows restart the owner manually starts the website and MT5 monitor in separate PowerShell windows; email, admin/customer operations, and risk processing run in the website process, while Neon remains online.
- Added a browser and database-backed admin test for requeuing an unhealthy demo account. It confirms the account returns to pending verification and records the admin audit action.
- Added a local PostgreSQL integration of verification failure → admin requeue → fresh matching MT5 report; it persists the unhealthy, queued, and verified audit events and returns only the disposable account to available stock.
- Verification: focused inventory flow **3/3 passed**; full E2E suite **72/72 passed** across desktop Chromium, mobile Chrome, and Firefox; integration files **4/4 passed**; unit/API suite **410 passed, 4 opt-in integration tests skipped**; typecheck, lint, and high-severity dependency audit passed, with no known vulnerabilities. The live local/Neon setup reported a healthy agent with three monitored accounts and zero errors.
- The test used only disposable local PostgreSQL data. No live inventory changes, migration, or GitHub push occurred.

## 2026-11-16 — Recheck demo account size before assignment and activation

- Fixed a stock lifecycle gap: the final assignment step now rechecks the latest fresh MT5 balance against the programme size, even if stock changed after catalogue selection. Admin activation repeats the check so an assigned account that drifted before start cannot become active.
- Added regression coverage for mismatched balances at both checkpoints.
- Verification: **410 unit/API tests passed, 3 skipped**; **69/69 browser tests** across desktop Chromium, mobile Chrome and Firefox; **19/19 MT5-agent tests**; typecheck, lint, optimized build (**79 routes**), and Neon read-only migration status (**13/13 current**) passed. The live app and MT5 monitor were healthy with three monitored accounts and zero errors.
- No migration or Neon business-data write was made. No customer payment/order was created and no GitHub push occurred.

## 2026-11-16 — Gate catalogue purchases on verified stock and crypto readiness

- The public catalogue counts exact-size sale-eligible demo accounts using the same freshness and health check as checkout. Sizes, fees, and finalized rules stay visible, while purchase links are shown only when stock and NOWPayments setup are ready.
- Added explicit catalogue states for no verified stock, unavailable inventory status, and missing crypto configuration. Provider quotes and actual-paid amounts must be finite, positive, and satisfy the saved quote before fulfillment.
- Verification: public/customer purchase browser journeys **39/39** across desktop Chrome, mobile Chrome, and Firefox; focused catalogue/payment checks passed; full unit/API suite **386 passed, 2 skipped**; MT5-agent suite **15/15**; typecheck, lint, Prisma validation, optimized production build (**78 static pages**), and dependency audit passed.
- No migration or database write was made. The live read-only catalogue shows the finalized offers and rules but no buy link while matching verified stock is absent and sandbox credentials are unset. No real crypto payment, stock assignment, or GitHub push occurred.

## 2026-11-16 — Reject malformed crypto payment amounts

- Provider transfer instructions now require a finite, positive crypto quote. A completed payment only fulfills when the actual-paid amount is finite, positive, and meets the saved crypto quote; invalid values are disputed without assigning an account.
- Added regressions for `NaN`, infinite, malformed, zero, and negative provider amounts. The new tests first reproduced the incorrect acceptance and then passed after the validation fix.
- Verification: focused payment checks **21/21**; full unit/API suite **382 passed, 2 skipped**; MT5-agent suite **15/15**; typecheck, lint, Prisma validation, optimized build (**78 static pages**), and high-severity dependency audit passed. The audit found no known vulnerabilities.
- No migration or database write was made. No real provider payment, crypto transfer, MT5 verification, or GitHub push occurred.

## 2026-11-16 — Make crypto checkout readiness match account reservation

- Fixed-rate NOWPayments currency discovery and payment creation now check the provider's current estimate against its minimum before creating an address. Below-minimum requests return a clear retryable response and safely release the stock and discount reservation.
- The checkout readiness screen now counts only fresh, exact-starting-balance demo accounts with no open positions or trading history, matching the final reservation gates.
- Verification: **355 unit/API tests passed, 2 skipped**; **69/69** browser runs passed across desktop Chrome, mobile Chrome and Firefox; the disposable local database integration confirmed the readiness count changes from zero before verification to one after a matching MT5 snapshot, then the purchase flow assigns that account (**2/2**); typecheck, lint and optimized build passed (**76 static pages**). Payment/email adapters were mocked; no real crypto transfer or MT5 stock verification was performed.

## 2026-11-15 — Verify the installed MT5 demo terminal read-only

- Attached through the project's isolated `agent/.venv` to the installed MT5 desktop terminal. The configured demo identity and server matched; the terminal reported demo mode.
- Read-only position and five-year deal-history queries succeeded (**0 open positions, 2 deals**). No trade was placed, credentials were not printed, and no data was sent to VORNIX.
- VORNIX still has no inventory record for the account, so app-agent authentication, stock verification, database snapshot ingestion, and customer assignment remain unverified.

## 2026-11-15 — Apply reviewed purchase and risk migrations to Neon development

- Verified the linked Neon project and branch (`development`); confirmed its direct endpoint matched the configured development database. Production is a separate branch and was not accessed.
- Read-only pre-migration checks found zero orders, payments, MT5 accounts, evaluations, or monitoring snapshots and zero duplicate provider payment IDs. Reviewed both SQL files: they add risk-audit tables/indexes and crypto-checkout fields/indexes/relationship, with no table or row deletion.
- Applied `20261115130000_restore_risk_schema_and_calculation_audit` and `20261115195000_crypto_purchase_checkout` to Neon development. `pnpm.cmd db:neon:status` and `pnpm.cmd db:local:status` both report **13/13 migrations current**.
- No payment, customer, account, product, or other business data was changed. No GitHub push was made.

## 2026-11-15 — Complete the crypto account purchase path

- Replaced the retired unpaid “request demo” action with **Buy this account** and routed the selected offer through password sign-in or email-verified registration into a real crypto checkout.
- Added NOWPayments-backed payment creation, exact asset/network/amount instructions, discounts, provider verification, payment status/history, reservation expiry, payment/assignment notices, and an admin payment ledger. Orders only fulfill after the provider confirms the exact order/payment and matching fresh MT5 demo stock passes a second monitoring check.
- Account assignment creates a pending evaluation for administrator activation. The account notice can include broker/server/login; MT5 passwords stay out of email and require a fresh code in the signed-in account.
- Kept sandbox as the default and blanked provider credentials in browser tests. No live crypto transaction, payout, or MT5 customer assignment was performed. Live setup requires the provider API key, webhook secret, public HTTPS app URL and a receiving wallet configured with the provider; a fresh matching demo account is also required.
- Replaced stale browser assertions for unpaid requests with purchase-flow checks. Added a local PostgreSQL integration path for reservation, synthetic provider confirmation, monitoring and assignment. All test fixtures were cleaned up; the pre-existing QA customer record was left untouched.
- Verification: unit/API **291 passed, 2 skipped**; integration-enabled suite **293 passed**; Playwright **54/54** across desktop Chromium, mobile Chrome and Firefox; MT5 agent **14/14**; TypeScript, lint, Prisma validation and dependency audit passed; local PostgreSQL **13/13 migrations current**; optimized production build generated **76 static pages**. No remote database writes or GitHub push.

## 2026-11-15 — Make monitoring status understandable to customers

- Added a customer-facing evaluation status derived from the latest connected MT5 snapshot and the risk calculation tied to that exact snapshot. Stale, future-dated, disconnected and missing data are shown as monitoring attention, never as a clean risk result.
- The dashboard and evaluation page show the applicable ruleset version and last risk-check time.
- Restored the local risk-event and risk-calculation tables and aligned MT5 position commission nullability with the Prisma schema. Applied migration `20261115130000_restore_risk_schema_and_calculation_audit` to local PostgreSQL after creating an archive-checked backup; Neon was not migrated.
- Verification: **277 unit/API tests passed, 2 skipped; 54/54 browser tests** across desktop Chromium, mobile Chrome and Firefox; TypeScript, lint, Prisma validation, schema diff and optimized 71-route build passed. Local PostgreSQL reports **12/12 migrations current**.
- Live business setup remains incomplete: the local database has no Super Admin or MT5 stock, and its monitoring heartbeat is stale. A real customer assignment, live MT5 stream and assigned-account email were not verified.

## 2026-11-15 — Surface stale assigned feeds in the admin overview

- Added a live Operations Overview count for assigned MT5 feeds needing attention. It uses the shared 90-second snapshot-freshness rule and includes stale, disconnected, error, and terminal-disconnected states.
- Added an active-evaluation count that has fresh, connected MT5 data.
- The risk banner now distinguishes no assigned account, no fresh feed for an active evaluation, and active risk checks.
- Verified the dashboard output with **4/4** focused unit checks and **3/3** admin-browser runs across desktop Chrome, mobile Chrome, and Firefox. Typecheck and lint passed.

## 2026-11-15 — Clarify the demo account request action

- Renamed the signed-in catalogue action to “Request demo account” and the signed-out action to “Sign in to request this account.” This matches the unpaid request and inventory-allocation behavior; it does not imply checkout.
- Verified password-only sign-in, dashboard-to-catalogue, and unpaid request submission across desktop Chrome, mobile Chrome and Firefox (**9/9 passed**); full catalogue journey (**15/15 passed**); offer-action copy tests (**2/2 passed**); typecheck and lint.
- One Firefox homepage-to-catalogue URL wait timed out in a combined run; that test passed alone, and the full catalogue file passed on rerun. No repeat failure was observed.

## 2026-11-15 — Clarify unpaid request pricing

- Rewrote the request disclosure to state the listed programme fee, confirm that demo requests are unpaid, and explain when a matching account is assigned or the request waits for stock.
- Re-ran focused customer-flow checks: **2/2 copy tests**, **6/6 browser tests**, and the local PostgreSQL allocation-to-monitoring integration **2/2**. The full unit/API suite, typecheck, lint, Prisma validation and optimized **71-route** production build also passed.
- Opera launched, but its screen could not be captured after two attempts; its rendering remains unverified. No database migrations or Neon writes were made.

## 2026-11-15 — Preserve the chosen offer through signup

- Fixed the new-customer route: the chosen account now survives catalogue → register → email verification → password sign-in, including when a visitor switches between sign-in and account creation.
- Restricted callback destinations to local paths to prevent an external redirect from being carried through signup.
- Initially changed the signed-in action to “Start demo evaluation” and the guest action to “Sign in to start evaluation”; the 2026-11-15 entry above records the clearer current wording. The flow remains unpaid and collects no payment.
- Verified signup handoff, all 14 admin operations screens, admin inventory creation and discount-code create/activate across desktop Chrome, mobile Chrome and Firefox; signup callbacks use stubbed verification and admins use disposable credentials. Current full checks: **48/48 browser, 260 passed and 2 skipped unit/API, 2/2 local order-to-monitoring integration, 14/14 MT5-agent; typecheck, lint, Prisma validation and 71-route production build passed; dependency audit found no known vulnerabilities.**

## 2026-11-15 — Make the evaluation action unmistakable

- Changed the catalogue action to a filled primary control with direct wording for signed-out and signed-in customers; kept the selected size through password sign-in.
- Clarified that verified matching demo stock is assigned when available and an unpaid request waits when stock is unavailable. No payment is collected.
- Verified **18/18 focused browser checks** and **39/39 full browser checks** across desktop Chromium, mobile Chrome and Firefox; **2/2 local database integration checks**; **259 unit/API tests passed, 2 skipped**; TypeScript, lint, optimized build, and the UI detector passed.

## 2026-11-15 — Fix safe first-administrator setup

- Fixed the bootstrap/login mismatch: bootstrap no longer creates an unverified account that the password sign-in correctly rejects.
- The one-time command now promotes an already email-verified account only after validating its current password, and records the role change in the audit log. It does not change the password or create a second user.
- Added tests for verified promotion, unverified accounts, incorrect passwords, and an already-existing Super Admin; updated setup and current-status documentation.
- Verification after the change: **259 unit/API tests passed, 2 skipped; 36/36 browser tests; 14/14 agent tests; TypeScript and lint passed.** Local PostgreSQL remains at 11/11 migrations current.

## 2026-11-15 — Preserve customer offer selection and verify the end-to-end request

- Kept the selected account size through password sign-in and renamed the customer action to “Request demo account”; the public copy states that the request is unpaid and does not collect payment.
- Clarified that normal sign-in needs a password, not another email code. Signup verification, recovery and secure MT5 credential reveal still use email codes.
- Made the admin stock reference optional with automatic generation and showed the exact starting balance required for the chosen account size.
- Verified **255 unit/API tests passed, 2 skipped; 36/36 Playwright checks across Desktop Chrome, Mobile Chrome and Firefox; 14/14 MT5 agent tests; typecheck, lint, and 71-route production build**. Gmail SMTP authentication verification passed without sending an email.
- Local app is running at `http://127.0.0.1:3000`; local monitoring agent is HEALTHY but idle. Local PostgreSQL has 17 offers, 27 stages, 0 admins and 0 MT5 stock accounts. Neon development status returned P1001; no database migration or Neon data change was made.
- No GitHub push was made.

## 2026-11-14 — Clearer customer start action

- Changed the public catalogue actions to “Sign in to start” for guests and “Start evaluation” for signed-in customers. The nearby disclosure continues to say requests are unpaid and checkout is not enabled.
- Verified the catalogue and assigned-demo request journey across desktop Chrome, mobile Chrome and Firefox (**15/15**), the full unit/API suite (**252 passed, 2 skipped**), TypeScript, and ESLint.
- Read-only counts on local PostgreSQL and Neon development: **17 published offers, 0 MT5 stock accounts, 0 orders**. No account, order, migration, payment, or production data was changed.

## 2026-11-14 — Isolated Windows development servers

- Confirmed the local PostgreSQL and Neon development servers both used Next's default `.next-dev` folder. Added per-mode/per-port output folders while preserving explicit `NEXT_DIST_DIR` overrides used by isolated checks.
- Added regression coverage; the test failed before the launcher change and now passes. Restarted both servers with separate folders and confirmed Neon monitoring reconnected.
- Verification after the change: **254 unit/API passed, 2 skipped; 33/33 Playwright; 14/14 MT5-agent; typecheck, lint, and optimized 71-route build passed.** No migration or persistent business data changed.

## 2026-11-14 — Neon development offers and safe publication

- Applied additive migration `20261114190000_discount_codes` to Neon development; verified all **11 migrations current**. Neon production was not accessed.
- Published the 17 finalized offers on Neon development after the linked-branch dry run confirmed exact rulebook terms, no order/evaluation history, and no product updates required. The new `db:publish:rulebook` operation requires `--approve-terms`, checks the linked development endpoint, refuses partial or mismatched catalogues, and records system audit events.
- Added publication-plan tests for exact matches, idempotence, partial publication, and changed terms. The Neon-backed local review server is running at `http://127.0.0.1:3002`; its public catalogue API returns 17 offers.
- Current verification: **243 unit/API tests passed, 1 opt-in DB test skipped; 33/33 Playwright E2E checks passed; local PostgreSQL allocation integration 1/1; MT5 Python agent 12/12; typecheck, lint, Prisma validation, dependency audit, and production build (71 static pages) passed.** Desktop and mobile catalogue review showed no mobile horizontal overflow.
- Neon development and local PostgreSQL both have zero MT5 stock. No real account allocation, monitoring snapshot, or customer order email was verified. Opera launch was blocked by the desktop safety check. No production changes or GitHub push were made.

## 2026-11-14 — Customer catalogue and sign-in flow

- Removed the extra sign-in OTP step. Verified accounts now authenticate with email and password; registration, recovery, and MT5 credential reveal keep their email-code protections. The old sign-in-code route now returns HTTP 410.
- Added a loopback-only, idempotent local catalogue setup using the finalized rulebook: 17 requestable offers and 27 evaluation stages. No Neon or public catalogue data was changed.
- Connected the catalogue CTA to sign-in/registration for signed-out visitors and the unpaid demo-account request API for customers. Updated registration copy to describe verification and the next step.
- Updated implementation, QA, environment, and known-limits documentation to reflect the actual database counts and Neon reachability.
- Verification: 240 unit/API tests passed, 1 opt-in DB test skipped; Playwright E2E 30/30 passed; local order-to-allocation-to-agent-queue integration 1/1 passed with synthetic stock and mocked email; Python agent tests 12/12; typecheck, lint, Prisma validation, dependency audit, and production build (71 static pages) passed.
- At that checkpoint Neon development status returned P1001. Subsequent connectivity and catalogue publication are recorded in the newer checkpoint above. No GitHub push was made.

## 2026-11-14 — Product draft controls and approval guard

- Required an explicit Super Admin approved-terms confirmation at the API and service layers before publishing a proposal.
- Revalidated product completeness, category-specific stages, stage order, loss rules, trading days, and Stage 1 summary consistency at publication time.
- Added private draft editing before evaluations or orders exist; replacement stages and the audit record are committed together.
- Recorded draft updates, publish/unpublish actions, and the terms attestation in the existing audit log. No schema change, migration, product publication, or product edit was made in the database.
- Added service/API regressions; verified 149 unit/API tests, 27 browser E2E checks, typecheck, lint, Prisma validation, local migration status, and a 71-route production build.

## 2026-11-13 — Neon development setup and customer/admin verification

- Configured the local app for the Neon `development` branch with pooled runtime and direct migration connections; added a branch guard and explicit Neon status/migration commands. Local PostgreSQL remains available as a fallback.
- Applied the four pending additive migrations to Neon development after creating a short-lived pre-migration branch. Neon `production` was not changed.
- Installed project-level Neon skills and added the read-only, OAuth-based, project-pinned Neon MCP server configuration without changing global Codex settings or existing `neon.ts` / `.neon` files.
- Isolated Playwright and build output directories to prevent development-server artifact collisions.
- Verified 119 unit tests across 23 files, 27 browser E2E checks, TypeScript, Prisma validation, lint, production build (71 routes), peer dependencies, and dependency audit.
- Completed real Gmail-backed signup verification, password recovery, customer sign-in, and owner Super Admin sign-in. The QA customer and owner admin remain in Neon `development`; two customer lifecycle emails show sent status.
- Added role-aware post-login destinations, fair rotation of queued MT5 monitoring accounts, bounded retries for transient agent requests, complete admin page navigation, and sign-out controls for both workspaces.
- Reviewed the admin operations overview, payment records, reward review, and settings screens in the browser. Offers remain unpublished, and no MT5 demo account is connected.
- See [current implementation status](../../IMPLEMENTATION_STATUS.md), [QA report](QA_REPORT.md), and [Neon checkpoint](../checkpoints/VORNIX_NEON_AND_QA_CHECKPOINT_2026-11-13.md) for evidence and remaining blockers.

## 2026-11-13 — Local application verification and safety follow-up

- Added a separate account-snapshot table with a safe data copy from legacy monitoring rows, idempotent ingestion, and out-of-order report rejection.
- Added local PostgreSQL backup and isolated restore verification; the latest restore check verified 27 tables without changing the development database.
- Retired unapproved global risk defaults, blocked free evaluation requests while checkout is postponed, and removed unapproved commercial/legal claims from public pages.
- Hardened local database commands and Next.js runtime mode selection; production build was verified with a fake remote URL in the parent environment.
- Installed the pinned local MetaTrader5 Python dependency and verified agent syntax. A real demo login remains outstanding.
- Verified 84 Vitest tests, 15 browser E2E checks across desktop Chromium/mobile Chromium/desktop Firefox, TypeScript, lint, Prisma, build and dependency audit. See [QA_REPORT.md](QA_REPORT.md) for evidence and blockers.

All notable changes to the VORNIX platform will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.3.0-dev] - 2026-11-04

### Added
- Evaluation lifecycle module (`src/lib/evaluations/activation.ts`)
  - `createEvaluation()` - PENDING state creation
  - `activateEvaluation()` - Admin activation workflow
  - `assignAccountToEvaluation()` - MT5 account assignment
  - `getEvaluationById()` - Retrieval with relations
  - `calculateRiskFloors()` - Risk floor calculations
- MT5 Account inventory module (`src/lib/accounts/inventory.ts`)
  - `getAvailableAccounts()` - Filter by category/size
  - `updateAccountStatus()` - State transitions
  - `getAccountById()` - Single account lookup
  - `getAccounts()` - List with filters
  - `getInventoryCounts()` - Aggregate statistics
- Product management module (`src/lib/products/management.ts`)
  - `createProduct()` - Product creation with default ruleset
  - `getProducts()` - List with rulesets
  - `getProductById()` - Single product with rulesets
  - `createRuleset()` - Custom ruleset creation
- V1 API routes for evaluations, products, and inventory
- Automated unit tests for new modules (30 new tests)

### Fixed
- Fixed unused parameter error in prisma.ts mock client (`_args` instead of `args`)
- Fixed duplicate `evaluation` object in mock client (removed duplicate block)
- Fixed enum type usage in products/management.ts (using `EvaluationStage.ONE` instead of `'ONE'`)
- Fixed TypeScript compilation errors - clean build now

### Changed
- Updated IMPLEMENTATION_STATUS.md with current progress

---

## [0.2.0-dev] - 2026-11-02

### Added
- Project documentation system with centralized docs in `docs/project/`
- MASTER_PROJECT_PLAN.md - Central project overview
- PRODUCT_REQUIREMENTS.md - Feature requirements by module
- BUSINESS_DECISIONS.md - Founder-approved decisions log
- TECHNICAL_ARCHITECTURE.md - Architecture documentation with corrected MT5 integration model
- DECISION_LOG.md - Decision tracking with rationale
- DEVELOPMENT_ROADMAP.md - Phased implementation plan with payment postponement
- AGENT_COORDINATION.md - Multi-agent task coordination
- IMPLEMENTATION_STATUS.md - Current implementation status
- Unauthorized access page at `src/app/unauthorized/page.tsx`
- Design tokens CSS file (`src/styles/design-tokens.css`)
- Brand colors: Midnight, Secondary, Surface, Emerald, Teal, Silver, Amber, Red
- Typography scale CSS variables
- Spacing scale CSS variables

### Changed
- Corrected TECHNICAL_ARCHITECTURE.md MT5 section: founder-approved architecture is "Admin MT5 Stock List → Local Monitoring Service", not "Trader's MT5 Terminal → EA push"
- Updated DEVELOPMENT_ROADMAP.md: Payment integration moved to POSTPONED status (FD-007)
- Removed NOWPayments and XM/EA broker permissions from critical blockers per founder decisions
- Updated page count verified: 35 static pages generated
- Updated API route status: accurate per-route analysis
- Corrected BUSINESS_DECISIONS.md: TD-005 now correctly states admin-managed MT5 inventory (not broker push)
- Corrected BUSINESS_DECISIONS.md: TD-008 now correctly lists 6 roles (not 5)

### Fixed
- Fixed Next.js 15 build error: `/public/login` page had `useSearchParams` causing prerender fail in client component
- Fixed duplicate section headers in AGENT_COORDINATION.md

### Security
- Documented authentication security (bcrypt, JWT, role-based access)

---

## [0.1.0] - 2026-11-01

### Added
- Phase 0-1 foundation complete
- Next.js 15 App Router configured
- Prisma 6 schema with 30+ models
- Authentication infrastructure (NextAuth, middleware)
- Risk engine service with daily/overall loss calculations
- Payment state machine (10 states)
- Reward calculation functions
- shadcn/ui component library
- Public website (homepage, products, pricing, FAQ)
- Customer dashboard with mock data
- Admin dashboard foundation

### Changed
- None

### Deprecated
- None

### Removed
- None

### Fixed
- React hydration error (added suppressHydrationWarning)

### Security
- Password hashing with bcrypt (10 rounds)
- Role-based route protection
- Input validation on registration

---

## Release Schedule

- **Unreleased:** Current development (`develop-neon-setup` branch)
- **0.2.0:** Next development milestone
- **0.1.0:** Initial implementation complete (2026-11-01)
