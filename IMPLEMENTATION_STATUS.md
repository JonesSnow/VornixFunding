# VORNIX implementation status

## Public stock readiness follows the paid-order queue — 2026-11-17

The public catalogue and inventory endpoint now deduct matching verified MT5 stock already owed to older paid orders, using the same sale-readiness calculation as customer checkout. A local PostgreSQL integration test reproduces the case where one eligible account exists but a paid customer is waiting for it; the public endpoint now reports zero available. The focused integration passed **2/2**, full Vitest **452 passed with 5 skipped**, TypeScript and lint passed, and the optimized **80-page** production build passed. No migration was needed. This changes the displayed readiness, not the ability to buy an offer and wait for stock.

## Final-fee product terms — 2026-11-17

The current rulebook and the 17 published product records now state that programme fees are intended to be final after payment, there is no self-service refund request, and Support handles payment or delivery errors while applicable legal rights remain. Obsolete refund-condition wording and the claim that no discounts are active were removed from current terms. Historical order, evaluation and audit records were not changed. The additive `20261117213000_final_fee_product_terms` migration was applied after an archive-checked local backup and a ready seven-day Neon `development` copy-on-write backup branch (`vornix-development-backup-20261117172238`). Local and Neon `development` both show **22/22 migrations current**; direct reads found **17/17** published offers with the new policy and **0/17** with the obsolete refund keys. Full Vitest passed **452 with 5 skipped**; the live website, database and MT5 monitor remained healthy. Neon production was not touched and nothing was pushed.

The later full lint and optimized **80-page** build passed. `pnpm audit --audit-level=high` found one high-severity `picomatch` advisory in the build/test dependency tree; the upstream advisory currently lists no patched version. The earlier full browser suite passed **96/96** before this terms-only migration; live `/terms` and `/public/trading-rules` returned HTTP 200 afterward. A read-only source-to-database comparison found **0/17** published product-term mismatches. Cleanup review identified old unreferenced root diagnostics, but automatic approval review rejected their removal, so they remain untouched. The legacy NOWPayments code also remains because active routes still reference it for historical payment records.

## Failed-evaluation return offers — 2026-11-17

Eligible failed Beginner, Pro and Expert evaluations now receive a saved random 20%–80% discount on the original programme fee, valid for 14 days. The trader and administrators receive email and in-app notices. The trader can review the failed evaluation, take the personal offer to checkout, and follow the new order through payment, fresh evaluation creation and verified MT5 stock assignment. An existing active return order is resumed rather than charged twice. A failed second attempt uses the original fee as its next offer base. Direct-Funded is excluded.

Additive migrations `20261117190000_failed_evaluation_return_offer` and `20261117200000_return_offer_product_terms` are applied to local PostgreSQL and Neon `development`; both show **21/21 current**. The latter updates the persisted terms of 13 eligible published offers. A ready Neon development backup branch and archive-checked local backup were created first. The disposable PostgreSQL lifecycle test passed **1/1** (including discount bounds, notices, duplicate-order prevention, payment confirmation and fresh assignment). Full Vitest passed **452 with 5 skipped**, Python MT5 tests **27/27**, TypeScript, the optimized **80-page build**, and the full desktop/mobile/Firefox browser suite **96/96** passed. The Windows restart check found the website, database and MT5 monitor healthy with zero agent errors and three verified idle demo accounts. The public receiving wallet address is still absent; a funded transfer and real customer failure/return browser flow remain unverified. Neon production was not migrated and nothing was pushed.

## Separate Windows service consoles — 2026-11-17

`Start-VORNIX.cmd` now opens three independent visible CMD windows: website/backend logs, MT5 account monitoring logs and a read-only live status screen. A single desktop folder contains numbered shortcuts for starting all three or reopening one. The launcher waits for the website and database before starting the monitor, detects an existing stack on repeated runs, and leaves the operational service windows open after its own startup window exits. The website and monitor retain independent retry loops. The agent's single-instance MT5 lock still prevents duplicate terminal control.

The older combined stack was stopped after verifying its process tree, and the new launcher started the website and monitor on port 3002. A live health check found Neon connected, an MT5 heartbeat with zero errors, zero assigned accounts and three verified idle demo accounts. The three visible CMD processes and their child website/monitor/status processes were observed. Running `Start-VORNIX.cmd` a second time opened no duplicate services. Desktop shortcut targets were checked; no credential files were copied to the desktop. No database migration was needed.

## Sequential MT5 monitoring capacity — 2026-11-17

The monitoring queue now shares its eligibility filter with the health and admin capacity checks. The admin monitoring page and `scripts/check-local.ps1` show the queued-account count, configured minimum login gap, minimum round time and 90-second snapshot freshness limit. Ten queued accounts at the default 15-second gap require at least 150 seconds for one round; six already reach the freshness limit before processing delays. The health endpoint reports degraded capacity when the queue's minimum round meets or exceeds that limit. It does not extend the freshness limit or claim that old data is current. Risk rules continue to run when a new verified snapshot arrives; intracycle floating equity is not recoverable from later MT5 history.

The ten-account capacity regression, health and admin API tests, queue-filter check and TypeScript check passed. The live health check showed zero queued accounts, a healthy agent and three idle verified demo accounts. No schema migration or GitHub push was needed.

## Pending stage account recovery — 2026-11-17

After a verified stage pass, VORNIX closes the old demo assignment and immediately tries to assign fresh compatible stock. The monitor's 30-second maintenance pass now also retries a bounded set of paid, pending evaluations that already have allocation history. This recovers a stage handoff when the immediate attempt failed and suitable verified stock becomes available later. The existing atomic allocator still checks payment, product match, account cleanliness and concurrent claims; the first fresh assigned-account MT5 report is required for automatic activation. No new account is assigned to an unpaid evaluation.

The disposable local PostgreSQL lifecycle test held the next account during a stage pass, confirmed that the evaluation stayed pending, released the stock, then verified that maintenance assigned exactly one account and did not assign it twice. The authenticated maintenance API test, TypeScript check and 27 Python agent tests passed. The live website, database and monitor were healthy with three unassigned verified demo accounts. No funded customer order or real post-assignment trade was used in this test. No migration was required.

## Rule closure after an unhealthy MT5 login — 2026-11-17

An administrator-confirmed high-severity finding now closes an account that was already marked unhealthy after an MT5 login or identity error. The account becomes suspended, leaves the monitoring queue, and verified administrators receive the broker-password rotation notice. Trader breach and stage-completion emails now state that the old MT5 assignment has ended. If immediate email delivery fails after a manual decision commits, the operation reports success with pending delivery; the outbox retains the messages for retry. Credential access through VORNIX remains blocked after failure, while broker-side revocation still requires password rotation. Focused manual-review and risk tests passed.

## Windows startup and sequential MT5 rotation — 2026-11-17

`Start-VORNIX.cmd` starts or detects the MT5 terminal, starts the website, waits for the database and launches the monitoring agent in the same console. It leaves existing listeners alone and restarts the website and monitor after a service error. The agent spaces login starts by at least 15 seconds across sweeps, checks the assignment again before login and runs payment maintenance independently of the MT5 queue. The owner needs to run the launcher after Windows sign-in and keep the machine awake.

Verified breaches and administrator-confirmed failures close the active allocation, suspend the old account, block further credential reveal and remove it from monitoring. The trader receives their existing email and in-app update. Verified administrators are emailed to revoke broker access by rotating the MT5 password and then follow the existing reset/re-verification flow. Stage passes close the old allocation and request fresh compatible stock. A final-stage pass uses the simulated funded phase.

The launcher started the local website against Neon development and the MT5 0.2.0 agent on port 3002. The health check showed a connected database, zero monitor errors and three verified idle demo accounts. The 15-second cadence and closure check passed with a simulated clock. PostgreSQL verified the closed assignment and queued admin notice using test data. Real multi-account timing and delivery of a breach email remain unverified. The 90-second monitoring freshness limit is unchanged. No migration was required.

An active MT5 login may take longer than the 90-second health threshold. During a queued account check the agent now refreshes its health heartbeat every 15 seconds until the report or failure finishes. The slow-check regression passed with 27 Python agent tests. This keeps operator health current during a slow terminal response; the account snapshot itself is still dated when MT5 data is captured.

## Atomic MT5 snapshot and risk decision — 2026-11-17

A complete MT5 report and its automated risk decision now commit in the same PostgreSQL transaction. A temporary calculation or outbox write failure rolls back the snapshot, heartbeat and decision, returning HTTP 503 so the agent can retry the same report. Email delivery still runs after commit. The PostgreSQL regression reproduced the old HTTP 201 on a rolled-back $9,000 breach, then confirmed that the repaired route keeps the previous snapshot and heartbeat and records one failure on retry. No migration was required.

## MT5 history recovery after downtime — 2026-11-17

The Windows agent resumes from the last saved MT5 snapshot or the latest account reset, whichever is later. It replays the previous five minutes and uses Unix timestamps for the MT5 history request. On the first verification, it reads up to five years of available history. The agent sends up to 500 deals per request. Interrupted syncs replay from the last saved snapshot and the server deduplicates by deal ticket. Partial batches leave snapshot freshness, inventory verification and automated risk decisions pending until the complete report arrives.

The local PostgreSQL lifecycle test replays a batch, rejects a malformed batch and processes 5,501 deals before creating the final snapshot and advancing the evaluation. Historical recovery on an assigned broker account remains unverified. Recovery also depends on a current MT5 snapshot arriving within the 90-second freshness window. This change required no migration.

## Admin reset and verified MT5 account reuse — 2026-11-17

An administrator can release an account after its current evaluation is closed or its prior stage allocation ended. Release closes the allocation history, clears the fulfilled order's temporary stock hold, and removes the saved trading password. The administrator rotates the demo password in MT5 and enters the replacement in Admin → Accounts → Edit account. The account waits for a fresh local MT5 verification before returning to stock.

The reset timestamp separates prior records from the new inventory check. New reports must be recorded after reset, and positions or trading activity since reset still block sale. Historical allocations, snapshots, orders and trades stay linked to the prior evaluation. A subsequent evaluation calculates its risk from its own activation onward. The additive `20261117180000_mt5_reset_boundary` migration was applied to local PostgreSQL and Neon development after an archive-checked local backup.

## Paid orders get priority for verified MT5 stock — 2026-11-17

Checkout now holds enough matching verified inventory for earlier unassigned orders with confirmed payments. A new checkout can still issue a quote and use any surplus stock. Checkout readiness reports the amount available after the paid backlog. Workers use creation time and order ID to break ties, including when an order is still marked pending after payment confirmation committed before an interruption.

The local PostgreSQL integration verifies that new checkout can issue a quote without taking the only available account from two waiting paid orders. Two concurrent attempts then produce one allocation for the oldest matching paid order. The newer paid order stays in preparation. This test uses controlled payment data. No schema change was needed.

## Concurrent wallet payment checks — 2026-11-17

The checkout status check and background scanner can overlap. Payment confirmation, expiry, and dispute now change only the expected pending record. Status checks read the saved order and payment after a scan so an older scan cannot return an expired outcome for an already fulfilled purchase. Cursor updates compare the recorded block before writing so an older scan cannot overwrite newer progress. A duplicate transfer claim releases reserved stock only if that claim moves the order into review.

The PostgreSQL lifecycle test pauses an older scan until a second check has fulfilled the order, then confirms that both return the fulfilled status and that verification is recorded once. The same test confirms that an older scan finishing late cannot rewind the block cursor. Blockchain responses are controlled fixtures. Owner-funded checkout and real MT5 handoff remain to be verified.

## Wallet checkout retry recovery — 2026-11-17

A direct-wallet request retried with the same key could incorrectly conflict when the original order had no discount. The checkout backend now recognizes an absent discount consistently and returns the original quote and stock reservation. It also looks up the winning quote after a concurrent unique-key conflict and can recover a saved quote independently of the current receiving address setting. A reused key with changed payment details still fails validation.

The local PostgreSQL purchase test now resubmits an undiscounted checkout and verifies the same quote, no second order, and rejection when the sender address changes. The test uses isolated chain responses. A funded transfer and post-assignment MT5 reconciliation remain open. Frontend design work is paused at the owner's request.

## Public redesign and trader MT5 activity — 2026-11-17

The homepage now uses a looping five-plate VORNIX sculpture in an ivory display panel, solid graphite and charcoal surfaces, and brass controls. The primary link opens the program comparison. Its summary uses published offers. The catalogue groups the selected program, size and fee beside its purchase action. The design map records the planned hierarchy for checkout, sign-in, trader and admin screens. The owner's checklist records wallet, demo stock, payment test and launch approvals in order.

An evaluation activity page linked from the trader dashboard and evaluation history shows the assignment timeline, MT5 report freshness, masked login, balance and equity, recorded floating and realized P/L, loss headroom, target remaining, positions, recent deals and recorded rule findings. The risk figures use the calculation for the corresponding report. The database reads are scoped to the trader and assignment window. Stage target progress uses balance, consistent with the risk engine.

Three browser activity checks and the local PostgreSQL historical-assignment test passed. The browser fixture proves rendering and authorization against controlled records. A real post-assignment MT5 reconciliation still requires a controlled order and disposable demo activity. The 3D scene, pause/resume, and reduced-motion fallback were verified in Chromium. No database migration was required.

## Support conversations and project audit — 2026-11-17

Customers can submit and revisit tickets, read staff replies, and respond. Support staff sign in directly to Admin Support, and replies store an audit record. Staff replies generate an in-app update and queue an email. Customer replies return the ticket to the open queue. Closed tickets keep their history and reject new replies. The local PostgreSQL backup was archive-checked before the additive `20261117143000_support_conversations` migration was applied to both development databases.

Three browser checks passed on desktop Chrome, mobile Chrome and desktop Firefox. Each verified the staff reply, customer notification, customer follow-up, rejection of cross-customer access, and reply rejection on a closed ticket. Full unit/API checks passed 446 with four skipped. The MT5 monitor was restarted on port 3002 after the Windows restart and the live health check confirmed a connected database, a fresh agent heartbeat, zero agent errors and three unassigned demo accounts.

Removed four superseded root test files. `test-monitoring.ps1` and its sample JSON targeted an unsupported monitoring request. `test-products.ps1` and `test-all-categories.ps1` were manual diagnostics pinned to port 3000. The `scripts/check-local.ps1` health check and the Playwright catalogue checks cover the supported workflows.

The audit compared the current code and test evidence with the master specification. The next product gap is the trader's view of recorded positions, deals, P/L and risk limits. Wallet setup, the funded payment-to-assignment test, real assigned-account monitoring, and public launch review are still open. See [current operating limits](docs/project/KNOWN_ISSUES.md).

## Customer notifications and restart verification — 2026-11-17

The website, Neon `development` database and MT5 monitor are running after the PC restart. The read-only health check found a fresh healthy agent heartbeat, zero errors, zero assigned accounts monitored and three verified idle Beginner demo accounts ($5K, $10K and $50K). The public wallet address remains blank, so a funded purchase is not available for live verification.

Customer Notifications previously had a read API and page but no business events created records. Payment confirmation, demo account assignment, evaluation activation/suspension/pass/failure, risk findings, late wallet-transfer review, support updates and reward decisions now create in-app notices in the same database transactions as those events. Unique event keys prevent retry duplicates. The page links each notice to its related account area. Account passwords are excluded. Activation at a later stage and later-stage account assignment now use stage-specific email/notification keys, so the first stage does not suppress another notice.

Added additive migration `20261117140000_customer_notifications` to local PostgreSQL and Neon `development`; both report **17/17 migrations current**. A verified local backup was made before migrating. Disposable PostgreSQL purchase and risk lifecycle integration **3/3**, full unit/API **446 passed, 4 skipped**, MT5-agent **21/21**, lint, TypeScript and optimized **80-page** build passed. Full browser suite **84/84** passed; a new notification viewing/mark-read browser check then passed **3/3** across desktop Chrome, mobile Chrome and Firefox. A final health check remained healthy. These tests use synthetic payment and MT5 data; no funded transfer, real customer account assignment or live assigned-account risk decision was verified. No Neon production migration or GitHub push.

## Restart check and committed-order email recovery — 2026-11-17

After the PC restart, the local site at `http://127.0.0.1:3002`, database and MT5 agent were healthy. The agent reported zero errors and zero assigned accounts monitored; three previously verified Beginner demo accounts ($5K, $10K, $50K) were ready in idle stock.

The email outbox now treats a temporary database error during immediate delivery as a deferred notice. Paid-order fulfillment and evaluation activation or assignment keep their committed success result. The background worker requeues abandoned `SENDING` messages after their ten-minute claim lease, then retries them. If SMTP accepts a message but saving `SENT` fails, it is no longer mislabeled as an SMTP failure. A delayed wallet-transfer dispute likewise keeps its committed review result if immediate email delivery fails. The outgoing email is still queued inside the business transaction, so a queue-write failure still rolls that transaction back.

Four new regressions failed before the repair and passed afterward; the focused suite passed **41/41**. Full unit/API **446 passed, 4 skipped**; local PostgreSQL purchase integration **2/2**; MT5-agent **21/21**; lint, TypeScript and optimized **80-page** build passed. The final read-only health check still found the site, database and agent healthy. No schema migration, funded payment, real customer assignment email, Neon business-data write or GitHub push occurred. SMTP can deliver the same message twice if it accepts an email but the database fails before recording `SENT`; operations should review the outbox before manually resending such a message.

## Prioritize new wallet payments without losing late-transfer review — 2026-11-17

The direct-wallet maintenance queue previously mixed new `PENDING` payments with all old `EXPIRED` requests, sorted by age. As expired history grew, its small scan batch could delay confirmation of a fresh customer payment. The checker now rotates through active payments in their own full bounded batch first, then reviews one expired quote in a separate rotating slot each pass. An expired quote can still produce a disputed, audited late-transfer record and customer/admin review notices; it cannot assign stock automatically.

The new regression first selected an old expired quote instead of the new customer payment, then passed after the queue split. A second test proved active capacity and overdue rotation across two passes. Focused queue tests **2/2** and disposable local PostgreSQL purchase integration **2/2** passed. Full unit/API **442 passed, 4 skipped**; MT5-agent **21/21**, lint, TypeScript and optimized **80-page** build passed. No browser behavior changed; the previous full browser suite passed **84/84**. The live app, database and MT5 monitor remained healthy with three unassigned verified Beginner accounts. No migration, funded transfer, Neon business-data write or GitHub push.

## Late wallet-transfer review — 2026-11-17

An expired direct-wallet quote previously stopped appearing in the reconciliation queue after its reserved demo account was released. A later USDC transfer could therefore reach the owner's wallet without a VORNIX review record. The bounded scanner now continues to check expired direct-wallet orders. A verified transfer to the quoted wallet, from the quoted sender, for the exact native USDC amount, after the order closes is marked `DISPUTED` and audited. The customer and verified administrators receive separate review notices; the customer message says not to send another payment while the transfer is being reviewed. The failed order stays closed and no account is assigned automatically. The Admin payment ledger shows the review reason and on-chain transfer ID without exposing the raw provider payload.

The local PostgreSQL purchase flow reproduced the missed late-transfer case before the fix, then passed **2/2** with the new behavior; it confirms a no-transfer scan leaves the payment expired and advances the chain cursor, and that a later transfer queues the customer notice. The focused admin API check passed **1/1**, and the payment-ledger browser flow passed **3/3** across desktop Chrome, mobile Chrome and Firefox. Full unit/API passed **440 tests, 4 skipped**; full browser E2E passed **84/84** before the customer notice and **3/3** focused browser checks passed afterward. MT5-agent tests **21/21** passed before this notice change; final lint, TypeScript and the optimized **80-page** build passed afterward. No live customer email or funded transfer was sent; no Neon business-data mutation, schema migration or GitHub push was made.

## Admin allocation and activation clarity after restart — 2026-11-17

The local site, database and MT5 monitor are running at `http://127.0.0.1:3002`. The read-only health check reported a connected database, a `HEALTHY` MT5 agent with zero errors, zero assigned accounts monitored, and three verified idle Beginner demo accounts ($5K, $10K and $50K). Neon `development` reported all **16 migrations current**; the public receiving wallet address is still blank. Zero ongoing monitored accounts is expected while inventory remains unassigned.

The admin evaluation list now keeps an existing paid customer's account-assignment action available when the offer is later unpublished. It shares the activation service's readiness checks and explains missing payment, fresh MT5 report, balance or equity mismatch, and pre-activation trading activity. The Assign and Activate actions appear only when their payment and account checks pass. Browser checks covered paid-unpublished, open-position and unpaid-order states on desktop Chrome, mobile Chrome and Firefox (**3/3** after the final change). Focused unit/API tests passed **27/27**, the disposable local PostgreSQL risk lifecycle integration **1/1**, full unit/API **439 passed, 4 skipped**, Python MT5-agent **21/21**, TypeScript, lint and the optimized **80-page** build. The broader browser suite passed **81/81** before the final payment-button guard; the affected browser flow was rerun afterward (**3/3**). No migration, funded purchase, live customer assignment or GitHub push was made.

## Paid-order boundary and unpublished offers — 2026-11-17

Account allocation and activation now require an order for the same customer and product that is `FULFILLED` with a completed crypto payment. This closes an admin-path gap that could assign or activate an evaluation without confirmed payment. Once a customer has paid, later-stage allocation no longer depends on whether the offer remains published for new sales. A local PostgreSQL lifecycle test used a completed synthetic payment, unpublished the product, advanced the evaluation, assigned the next clean MT5 demo account, blocked activation while an open position existed, then automatically activated after a clean report. The initial purchase/inventory integration also passed. Verification: **428 unit/API tests passed, 4 skipped**; **3/3** local integration tests across the two focused files; **21/21** MT5-agent tests; TypeScript, lint and optimized build (**80 static pages**) passed. No migration, funded transfer, live customer assignment or GitHub push.

## Clean-account handoff before activation — 2026-11-17

The first post-assignment MT5 report previously could activate a pending evaluation even if the demo account had floating loss, an open position or trading history while its balance still matched the programme size. Activation now requires matching balance and equity and no open position or trading deal. Manual and later-stage stock assignment also rejects stored open positions and trading deals before claiming an account; the oldest-order allocator stops retrying the same unsuitable account. Five new unit cases first reproduced the unsafe behavior, then passed after the guards. A local PostgreSQL lifecycle test confirmed an assigned account with an open position stayed pending, then activated after a clean report. The full unit/API suite passed **426 tests, 4 skipped**; local lifecycle integration **1/1**; MT5 agent **21/21**; TypeScript, lint and optimized build (**80 static pages**) passed. A fresh live health check found the website and database connected and MT5 monitor healthy with zero errors. No migration, live payment, Neon business-data write or GitHub push.

## Starting-balance risk guard — 2026-11-17

A stored evaluation with an invalid starting balance previously interrupted MT5 risk processing before the rules-unavailable result could be recorded. The persisted risk path now saves `STARTING_BALANCE_INVALID` as `RULES_UNAVAILABLE` and leaves the evaluation unchanged. The regression failed before the fix and passed afterward. Focused risk tests passed **32/32**; the full unit/API suite passed **421 tests, 4 skipped**; TypeScript, lint and the optimized production build (**80 static pages**) passed. A fresh local check still found the website and database connected, MT5 monitor healthy with zero errors, and three eligible unassigned demo accounts. No migration, funded transfer or GitHub push.

## Risk-rule validation after PC restart — 2026-11-17

The evaluation risk engine now returns `RULES_UNAVAILABLE` before failing or advancing an account when the current stage is missing, mismatched, or has invalid target, trading-day, or loss limits. Two more regressions confirmed invalid open-position risk caps previously interrupted MT5 report processing; they now record `RULES_UNAVAILABLE`. Seven cases first reproduced the old behavior, then passed after the guards. Focused risk tests passed **31/31**; full unit/API checks passed **420 tests, 4 skipped**; MT5-agent tests passed **21/21**; TypeScript, lint and the optimized production build (**80 static pages**) passed. The live site at `127.0.0.1:3002` responded with **17 published offers**, PostgreSQL was connected, and the MT5 monitor was `HEALTHY` with zero errors. All three verified Beginner demo accounts remain unassigned; the public direct-wallet address is still not configured. This check did not exercise a real funded purchase or assigned-account risk outcome.

## Live catalogue hydration correction — 2026-11-17

A live in-app browser review exposed a React hydration error on the public catalogue: the server rendered a USD fee as `$7.00` while the browser locale rendered `US$7.00`. The purchase-action fee now uses the same explicit `en-US` currency locale as the surrounding programme price. After reload, the browser showed the selected Beginner and Pro fees consistently, with no Next.js issue overlay. A new `en-GB` browser regression failed before the change and passed afterward. Full Playwright passed **78/78** across desktop Chrome, mobile Chrome and desktop Firefox; the full unit/API suite passed **414 tests, 4 skipped**; TypeScript, lint and the optimized production build (**80 static pages**) passed. The public catalogue is still a development site and the receiving wallet address remains blank.

## Automatic retry of paid orders — 2026-11-17

The local MT5 agent's existing authenticated maintenance cycle now retries a bounded, rotating set of orders with confirmed payments, including orders left `PENDING` if the app stopped between recording payment and fulfillment. It first retries the order's reserved account; otherwise it looks for eligible verified stock and uses the existing atomic claim and fulfillment path. This recovers from a one-off payment-to-assignment error even when idle stock is no longer being polled by MT5. The agent logs successful recovery. A local PostgreSQL test passed the paid-order recovery path **2/2** in the integration file; a focused regression covers the interrupted-payment window. The full unit/API suite passed **414 tests, 4 skipped**; MT5-agent tests passed **21/21**; TypeScript and lint passed. No schema migration or funded transfer was involved.

## Paid-order stock recovery and live PC check — 2026-11-17

If a reserved demo account fails the final eligibility check after payment, the paid order now releases that stock link and stays in the preparation queue. The unusable account is quarantined when still reserved and unassigned. A later verified matching account can then be assigned automatically; the customer and administrators receive the existing preparation notices. A local PostgreSQL test verified the full failure, re-verification and assignment path. The unit/API suite passed **413 tests, 4 skipped**; the focused integration file passed **2/2**; TypeScript and lint passed. No schema migration or live payment was involved.

After the PC restart, a fresh read-only check found the website responding at `http://127.0.0.1:3002`, database connected, MT5 monitor `HEALTHY` with zero errors, zero assigned accounts, and three verified idle Beginner demo accounts ($5K, $10K, $50K). The monitor is idle until an account is assigned. A real funded order, assignment email and post-assignment MT5 result remain unverified.

## PC restart recovery — 2026-11-17

After the owner's Windows restart, MT5 desktop was open but the website and Python monitor were stopped. The website was restarted on `127.0.0.1:3002`; its Neon `development` migration check reported **16 migrations and an up-to-date schema**. The monitor was restarted from its installed Python environment. A live read-only check then returned website `healthy`, database `connected`, agent `HEALTHY`, a heartbeat four seconds old, zero errors and zero assigned accounts monitored. Public inventory returned three verified Beginner accounts at $5K, $10K and $50K. The new `scripts/check-local.ps1` reports these checks in plain language; its failure path was tested on an unused port. This PowerShell session blocks direct script execution, so the runbook now uses a process-scoped invocation for the check and runs the Python monitor directly. No inventory, order or Neon schema write was made by this recovery check. Terminal process presence was verified; no account login or trade was attempted.

## Current operations checkpoint — 2026-11-16

The administrator overview now counts confirmed paid orders awaiting matching MT5 demo stock, marks inventory readiness as needing action when that backlog exists, and links to the payment preparation queue. This is a functional operations change; the visual redesign remains deferred. The full unit/API suite passed **411 tests with 4 skipped**, focused dashboard tests **8/8**, and the administrator browser walkthrough **3/3** across desktop Chrome, mobile Chrome and Firefox. TypeScript, lint and an optimized production build passed. Read-only schema checks found **16 current migrations** in local PostgreSQL and Neon `development`; the public API returned **17 offers and 27 stages**. See the [current requirements matrix](VORNIX_REQUIREMENT_TRACEABILITY_MATRIX.md) for remaining live proof and launch gates. No Neon write or GitHub push was made for this checkpoint.

## Current policy checkpoint — 2026-11-16

The owner has selected **final programme fees** and no VORNIX refund request process. Customer refund submission, admin refund decisions and wallet settlement endpoints now return HTTP 410; the refund form and admin review queue were removed from the running UI. Support remains available for payment errors and rights under applicable law. Historical refund tables and nullable proof columns remain intact because the additive migration had already been applied to local PostgreSQL and Neon `development`; no data was dropped or reset. The local and Neon development databases each have **16/16 migrations applied**. Neon `production` was not touched.

The chosen owner-wallet setup is a dedicated free self-custody EVM wallet, with MetaMask recommended for the owner to create and back up personally. `DIRECT_WALLET_ADDRESS` is still blank; the code cannot issue a real wallet payment quote until only the public address is configured. Gmail SMTP fields are present. A real funded USDC purchase, real customer assignment, broker-side permission and reviewed customer terms remain launch gates. The visual redesign is deferred at the owner's request.

**Checks for this checkpoint:** 410 unit/API tests passed, 4 skipped; the local PostgreSQL purchase/inventory integration passed 2/2; 21/21 MT5-agent tests and 75/75 browser E2E tests passed across desktop Chrome, mobile Chrome, and Firefox; TypeScript, lint and the optimized production build passed. Earlier checkpoints below are historical and may describe the superseded refund workflow.

## Prior checkpoint — 2026-11-16 15:54 UTC (superseded by the policy checkpoint above)

| Block | Current state | Proof or limit |
|---|---|---|
| Public site and catalogue | **Implemented / browser tested** | 17 finalized published offers, account sizes, fees and rules. Every published offer keeps the purchase route; absent stock is shown as preparation after payment. |
| Authentication and Gmail | **Implemented / previously live email tested** | Password sign-in, signup verification, recovery, protected credential reveal and outbox notices. SMTP setting names are present and filled locally; no secret values are shown here. |
| Admin, inventory, MT5 monitor | **Implemented / live stock previously verified** | Current Neon development API shows three sale-ready Beginner accounts ($5K, $10K, $50K). The local agent is `HEALTHY`, 0 assigned accounts monitored and 0 errors; idle stock is not repeatedly logged into. |
| Direct-wallet USDC payment | **Implemented / synthetic flow tested; real payment blocked** | Polygon PoS, Base and Arbitrum One; public sending address, exact six-decimal amount, native token, receiving address, two RPCs, successful receipt and 64 confirmations. All six free public RPC endpoints answered a read-only check. `DIRECT_WALLET_ADDRESS` is still blank, so no real quote or funded transfer was tested. No payment provider fee; network gas applies. |
| Paid order → account → risk | **Database integration tested with synthetic payment and MT5 reports** | Matching verified stock is reserved or a paid order waits in the preparation queue. Assignment starts monitoring; a fresh post-assignment report activates when checks pass. No funded customer order has been assigned to real MT5 stock in this check. |
| Fees, rewards, launch | **Final-fee policy implemented / public launch pending** | New customer refund requests, admin decisions and settlement writes are closed. Payment errors and rights under applicable law go through Support. No automatic reward transfer or live trading capital is offered. The app remains loopback-only against Neon `development`. |

**Fresh checks:** 422 unit/API tests passed, 4 skipped; 4/4 local PostgreSQL integration tests passed across three files; 21/21 Python agent tests passed; 75/75 browser tests passed across desktop Chrome, mobile Chrome and Firefox; TypeScript, lint, optimized 79-page build, and dependency audit passed. Local and Neon development databases each have 15/15 migrations current. The site at `http://127.0.0.1:3002` returned a healthy database, 17 published offers, and three sale-ready stock records. A guarded read-only Neon development count found 3 inventory accounts, 0 orders, 0 payments, and 0 evaluations. A temporary Neon development copy was used to check the additive payment migrations before applying them to development. Neon production was not touched and nothing was pushed to GitHub.

**Next operating gates:** owner public receiving address, controlled funded USDC transfer and real assignment/email/MT5 proof, more verified demo stock for the other offers, broker permission and legal/security/recovery review before any public customer launch. See [payment architecture](VORNIX_PAYMENT_ARCHITECTURE.md), [Windows start guide](docs/LOCAL_PC_OPERATIONS_GUIDE.md), and [current limits](docs/project/KNOWN_ISSUES.md). Earlier dated checkpoints below record historical states and are superseded by this checkpoint.

## Latest inventory-lifecycle verification — 2026-11-16 13:25 UTC

- At 13:25 UTC the live app at `http://127.0.0.1:3002` returned HTTP 200 and Neon was connected. The agent heartbeat was **13 seconds old**, `HEALTHY`, with **0 accounts monitored and 0 errors**, expected while verified accounts are idle in stock. Read-only inventory checks found sale-ready stock for **3 of 17 offers**: Beginner $5K, $10K and $50K (one each); the other 14 offers have no matching inventory yet. The public product API returned **17 offers**; Neon reported **13/13 migrations current**.
- Inventory behavior now follows the requested lifecycle: new stock receives its first MT5 identity/mode/currency/leverage/balance verification; once successful it becomes available with monitoring disabled and leaves the agent queue. A paid order assigns that already verified account and starts recurring monitoring; the first fresh assigned-account snapshot gates admin activation.
- Live Playwright browsing confirmed the $5K and $10K catalogue counts, selected fees, and visible rules. The crypto purchase action remains disabled because the NOWPayments sandbox key is blank. No current browser errors appeared during this fresh visit.
- Checks: focused queue/payment/UI regressions **23/23 passed**; **410 unit/API passed, 4 skipped**; local PostgreSQL integration tests **4/4 passed**; MT5-agent tests **21/21 passed**; browser E2E **75/75 passed** across desktop Chrome, mobile Chrome and Firefox; TypeScript passed; lint passed (Next.js prints its existing `next lint` deprecation notice); production build passed and generated **79 routes**; dependency audit found no known vulnerabilities.
- No live provider payment, customer assignment, real assignment email, Neon migration, or MT5 trade was created. Integration fixtures used only local PostgreSQL, were cleaned up, and the service was stopped with its data preserved.

## Earlier post-restart verification — 2026-11-16 12:15 UTC

The agent at that time monitored all three available accounts. That behavior has since been replaced by the idle-stock lifecycle above; the older measurements remain here only as dated history.

## Historical operating evidence — 2026-11-16 11:51 UTC

Historical snapshot from before the inventory-lifecycle correction above:

- After a Windows restart around 11:44 UTC, both the website and MT5 agent had stopped as expected for this manual-start setup. The app was relaunched on this PC at `http://127.0.0.1:3002`; startup confirmed Neon development is connected and all 13 migrations are current. The agent was then restarted and completed a fresh real MT5 sweep. A read-only Neon development check at 11:51 UTC confirmed all three registered demo accounts are `AVAILABLE`, `DEMO`, and `HEALTHY`, with connected terminals, USD, 1:1000 leverage, and exact $5K/$10K/$50K starting balances. The latest snapshots arrived between 11:51:12 and 11:51:25 UTC; the completed heartbeat reported 3 accounts monitored and 0 errors. No credentials were displayed and no inventory was changed.
- The local agent now holds an OS-level single-instance lock for the shared MT5 terminal. After restarting it on the updated code, a second real process was rejected before it could access MT5; the primary process completed a fresh 3-account sweep. No trade was placed.
- All three Neon stock records have previously passed live MT5 identity, demo-mode, USD, leverage, exact starting-balance, and connected-terminal checks, with fresh snapshots. They remain available only while their monitoring stays healthy.
- Neon development has **13/13 migrations current**. The current app has not created an order, payment, or evaluation; no real purchase or account assignment has been performed.
- `NOWPAYMENTS_API_KEY` is blank, so provider-backed checkout remains unavailable. With healthy matching stock, the catalogue now shows a disabled **Buy with crypto** control and explains why; it does not link to checkout or imply payment readiness. Add the sandbox key directly to `.env.local` before attempting the payment → reservation → assignment → email flow. Live mode additionally needs the provider webhook secret and a public HTTPS callback URL.
- MT5 stock allocation now rechecks the latest fresh snapshot balance against the advertised account size both when assigning stock and when an administrator activates an evaluation. Mismatched demo stock remains unassigned and inactive. Regression tests cover both checkpoints.
- Live customer-page verification confirmed the homepage sizes, fees, stage targets, and loss limits match the finalized rulebook. The product page showed the disabled crypto purchase control for healthy $5K stock and no checkout link while the provider key is blank.
- The real monitoring-ingest route was exercised against disposable local PostgreSQL records with synthetic MT5 values: qualifying trades advanced an evaluation and assigned fresh stock; a later loss-floor snapshot persisted `FAILED`, critical violation evidence, an auto-fail audit event, and a customer-notice request. The integration test passed **1/1**; it does not prove an actual paid customer or real MT5 loss event.
- The Windows restart runbook is in `docs/LOCAL_PC_OPERATIONS_GUIDE.md`; it now explicitly says the app and MT5 monitor are manually started after each Windows restart and identifies which work runs inside the website process.
- One health request at 11:12 UTC briefly returned database-disconnected while inventory counts still loaded; immediate repeat checks returned healthy with the same three accounts and fresh agent heartbeats. No restart or migration was used to mask the transient response.
- The Neon development email outbox worker now starts in the Node development server when SMTP is configured. It processes up to 50 due messages immediately and retries every 30 seconds; the database claim remains atomic. A read-only queue check found 13 sent messages, 0 due pending messages, and 0 stale sends before enabling this behavior.

- **Updated:** 2026-11-16, after administrator-role revocation hardening, MT5-agent CI integration, customer/admin refund-review flow, and final account-size checks before allocation/activation.
- **MT5 agent checks — ADDED TO STANDARD VERIFICATION:** `pnpm.cmd test:agent` runs the Python monitor suite (19 tests) without connecting to MT5. GitHub CI now runs the same suite with Python 3.13.
- **Customer sign-in — IMPLEMENTED / BROWSER VERIFIED:** Routine sign-in uses email and password. Signup verification, password recovery, and protected MT5 credential reveal use email codes.
- **Selected-offer registration — CLARIFIED / E2E VERIFIED:** When a visitor starts signup from “Buy this account,” registration now explains that the selected offer returns to checkout after email verification and password sign-in. The callback already worked; the prior copy incorrectly told customers to choose again.
- **Catalogue and rules — FINALIZED:** The approved rulebook defines 17 offers with their sizes, fees and evaluation rules. Public browsing, selected-offer sign-in/registration handoff, and customer purchase entry are implemented.
- **Public stock availability — IMPLEMENTED / BROWSER VERIFIED:** The catalogue shows aggregate counts from the same initially verified, exact-size demo-stock check used by checkout. It does not require idle stock to have a recurring heartbeat. It keeps sizes and rules visible, hides active purchase/sign-in links when stock is zero or unknown, and shows a disabled **Buy with crypto** control plus the reason when matching stock exists but provider setup is incomplete.
- **Crypto checkout — IMPLEMENTED / SYNTHETICALLY VERIFIED:** Checkout lists currencies currently available for NOWPayments fixed-rate payments and checks the current provider estimate against its dynamic minimum before creating a payment address. Provider transfer instructions require a finite, positive crypto amount. A completed payment also requires a finite, positive amount actually received that meets the saved quote; malformed values are disputed and cannot assign an account. A below-minimum quote returns an actionable error, creates no payment, and releases temporary stock/discount reservations. Each accepted order receives unique provider instructions and a locally rendered address QR; VORNIX checks payment identity, order, fiat and crypto amounts, asset, network and provider status before fulfillment. No live payment has been made.
- **Refund request/review — IMPLEMENTED / API TESTED:** Customers can request review for a settled payment from purchase history. Administrators receive an email alert for new requests and can inspect the request with payment/order/customer details, page through older cases, approve it for separate handling, or reject it with a customer-facing reason; decisions are audited and emailed. Approval does not transfer funds, change payment status, or mark a refund processed. There is no refund-provider integration or automated payout, and no migration was needed.
- **Checkout retry recovery — IMPLEMENTED / FOCUSED BROWSER VERIFIED:** A server-side payment setup failure clears the browser's failed idempotency key so the customer can start a clean retry. Interrupted network requests retain the key so a retry can recover the original order.
- **Purchase-to-monitoring — INTEGRATION TESTED WITH FIXTURES:** A disposable local PostgreSQL flow with mocked provider/email covers initial stock verification, idle reservation outside the monitor queue, payment confirmation, assignment, monitoring-queue entry, the first assigned-account snapshot, customer history and password-free assignment email delivery. This does not prove a real provider payment or a real MT5 customer assignment.
- **Stock eligibility — HARDENED / REGRESSION TESTED:** Initial verification requires the exact registered starting balance, no open positions and no actual or unrecognized trading deals. Known MT5 balance, credit, commission, charge and canceled-order records are allowed. Idle checkout uses the saved initial verification; it does not require repeated logins or heartbeats. Payment confirmation assigns the reserved account and starts monitoring. Evaluation activation requires a fresh assigned-account snapshot. Violations mark stock unhealthy and block sale; assigned trading accounts may change balance and record deals normally.
- **MT5 size verification — IMPROVED / BROWSER VERIFIED:** If first verification reports the wrong balance, the account stays unhealthy and unavailable; the Admin → Accounts row now shows the detected currency and balance beside the expected balance for its registered size.
- **MT5 inventory — THREE RECORDS VERIFIED:** Neon development contains $5K, $10K and $50K Beginner demo accounts. Live MT5 reads confirmed identity, demo mode, USD currency, 1:1000 leverage, connected terminal state, exact starting balances, and initial snapshots. After the initial check, unassigned stock is left idle.
- **MT5 agent — IDLE-STOCK BEHAVIOR LIVE VERIFIED:** The current heartbeat is `HEALTHY`, **0 accounts monitored**, and 0 errors while all stock is unassigned. The authenticated queue includes pending first verification and assigned accounts; it excludes available stock and unassigned payment reservations. A Python guard also refuses to log in to a reservation if one is unexpectedly returned. Only assigned accounts count as ongoing monitoring.
- **Monitoring failures — IMPLEMENTED / TESTED:** Permanent login or identity failures are marked unhealthy, audited and removed from automatic retry. Temporary terminal communication failures remain retryable. Verified administrators receive redacted outbox alerts; a later valid snapshot clears a temporary error. Emails never contain MT5 credentials.
- **Account details — IMPLEMENTED:** Purchase and assignment email may include broker, server and login. Passwords are never sent by email; active account passwords require signed-in access and a fresh email code.
- **Email outbox retries — IMPLEMENTED / UNIT TESTED:** With SMTP configured, Node email routes in local development or production start one in-process worker that drains up to 50 due messages immediately and every 30 seconds. This includes the current Neon development server; production builds do not start it. Failed messages can also be reviewed or manually retried in Admin → Email.
- **Risk and progression — IMPLEMENTED / SYNTHETICALLY TESTED:** Server-side rules use each stage's configured static or trailing overall-loss method; trailing limits use the persisted equity high-water mark, and breach evidence records the matching formula and rule identity. Missing rule types fail closed. Real MT5-feed outcomes remain unverified. Suspected prohibited-strategy cases require an evidence-backed admin review because the agent does not collect tick-timing or cross-account correlation data; they are not silently auto-failed.
- **Daily-loss reconciliation — FIXED / REGRESSION TESTED:** The UTC start-of-day balance now reverses every same-day MT5 deal amount, including balance adjustments and symbol-less commission records. These records remain excluded from qualifying trading-day counts. MT5 types 15–17 (dividend, franked dividend, tax) are treated as non-trading activity.
- **Admin operations — IMPLEMENTED / BROWSER TESTED:** Inventory, monitoring, discount-code creation, evaluations, payment ledger, user and operational screens are covered by browser/service tests. The inventory overview reports all seven exact account states; the operations dashboard's sale-ready count uses the saved exact-balance verification, demo mode and clean-history checks as checkout.
- **Administrator access revocation — HARDENED / REGRESSION TESTED:** Protected API requests read the user's current role from PostgreSQL instead of trusting a potentially stale 12-hour JWT role claim. NextAuth refreshes the role in the session too; deleted users lose the role claim. Missing database state fails closed.
- **Order readiness — IMPLEMENTED / BROWSER VERIFIED:** The admin overview now shows sale-ready demo stock, local agent heartbeat, NOWPayments mode/configuration, and Gmail delivery readiness with direct links to inventory, monitoring, and email operations. It displays configuration status only; secrets are never rendered, and configured live payment is still marked for review.
- **Homepage visual polish — FIXED / BROWSER VERIFIED:** The 3D account instrument and its caption now stay within the visible area at 1024px and 1280px; phone-width layout has no horizontal page scroll. A regression test covers both desktop widths.
- **Latest verification:** `pnpm.cmd test` passed **386 tests, 2 skipped** across 65 passing files and 1 skipped file. Payment regressions cover malformed `NaN`/infinite/invalid actual-paid values and zero or negative provider transfer amounts. Catalogue checks cover exact offer-to-stock count mapping and safe CTA states for no stock, unknown stock, and unconfigured crypto checkout. Refund tests cover customer ownership, settled-payment eligibility, duplicate prevention, admin permissions, rejection reasons, concurrent review, paging beyond 100 records, audit entries, customer/admin email, and the rule that approval cannot process a transfer. The public customer purchase/catalogue journeys passed **39/39** across desktop Chrome, mobile Chrome, and Firefox; the prior full Playwright suite passed **69/69**, and the operations overview/refund review passed **3/3** each. `pnpm.cmd typecheck`, lint, and the production build passed; the latest build generated 78 static pages. The dependency audit found no known vulnerabilities. Lint reports only Next.js's existing `next lint` deprecation notice. The local PostgreSQL purchase-to-monitoring integration passed **2/2**, including an actual Prisma-backed refund request, admin queue read, and admin approval; provider and email adapters were mocked. Integration fixtures were removed, leaving 0 orders, payments, refunds, and MT5 accounts, and the local database was stopped with data preserved. Dashboard tests cover missing setup, sandbox test-required status, live-mode review, and secret redaction. Checkout readiness, the public inventory API, catalogue stock display, MT5 ingestion, dashboard readiness and reservation/fulfillment share the same stock eligibility checks. No real payment, refund transfer, real MT5 verification, or live assignment email was performed.
- **Database safety:** Local and Neon development each report **13/13 migrations current** in the latest recorded status checks. No schema migration or destructive DB operation was made for the latest checkout/monitoring work. Neon production was not accessed.
- **Runtime:** `http://127.0.0.1:3002/public/products`, `/api/v1/products`, and `/api/v1/inventory` returned HTTP 200 in the latest read-only smoke check. The VORNIX catalogue is open in Opera at port 3002. The E2E runner started its isolated local PostgreSQL database and shut it down with data preserved; Neon development remains the signed-in review database.
- **Provider setup — INCOMPLETE:** `NOWPAYMENTS_MODE=sandbox`; the sandbox API key is blank. The receiving wallet and settlement settings must be configured in the provider account. Live payments additionally need a webhook secret, public HTTPS callback, callback testing and external legal/compliance approval. VORNIX stores no wallet private key or seed phrase.
- **Release scope:** VORNIX currently sells simulated MT5 demo evaluations. Live capital, reward transfers, public production deployment and public launch are not claimed or approved.

> The dated checkpoints below preserve earlier project history. Several entries describe the former unpaid-request model; that model was superseded by the crypto-only purchase decision FD-013. This current snapshot and the latest QA report control.

## Manual risk-review workflow — 2026-11-14

- Admins can record a supported rule finding against an active assigned evaluation with a required reason and evidence note. The finding is audited and does not automatically fail the trader.
- An admin can separately confirm an unresolved evidence-backed HIGH/CRITICAL finding, add a decision note, and fail an active or suspended evaluation. The transaction records the decision, resolves the finding, and queues a customer email. Failed evaluations no longer qualify for the customer MT5-password reveal flow.
- The MT5 account remains assigned after a manual failure; stopping an already logged-in terminal session or rotating its password is still a separate MT5 operation. Monitoring gaps are not breach evidence. The rulebook is finalized; automatic risk enforcement still needs verification against complete, fresh MT5 records before it can be relied on operationally.
- Verification on this pass: full unit/API suite **198 passed, 1 opt-in database test skipped**; Playwright **30/30** across desktop Chrome, Mobile Chrome and Firefox; TypeScript, lint, and optimized production build passed (70 static pages generated). Local PostgreSQL and Neon development each report **8 migrations current**. No migration or business-data write was performed.
- Read-only live API check: app and database reachable; monitoring agent heartbeat **HEALTHY**, **0 accounts monitored**, **0 errors**; public catalogue **0 published offers**; available demo inventory **0**. Admin pages were not visually exercised in the signed-in owner browser in this pass because local browser-tab access was unavailable.

## Authentication abuse limits — 2026-11-14

- Password verification requests and direct NextAuth credential submissions each have a separate 10-attempt-per-email, 15-minute limit, so one complete login does not consume two slots in the same bucket.
- OTP issuance is capped at 5 per email and purpose per hour and 300 total per day. The existing 60-second resend cooldown and five incorrect-code attempts remain in place.
- Rate-limit identities are stored as HMAC-derived keys. The limiter fails closed when its database or signing secret is unavailable; expired records are cleaned up opportunistically.
- The additive migration adds a unique index for atomic rate-limit buckets and an expiry index. It was applied successfully to local PostgreSQL and Neon development.
- Verification on this pass: 162 unit/API tests, 11 MT5-agent tests, 30 browser tests across Development Chrome, Mobile Chrome, and Desktop Firefox, TypeScript, lint, Prisma validation, local migration status, and dependency audit passed. The latest direct Neon migration-status check failed with `P1001`; no migration ran during this pass.

## Catalogue review — 2026-11-14

- The public catalogue now places selectable account sizes and evaluation lengths beside the path selector, with proposed stage rules directly below. At 1280×720 the account-size selector, rules heading, and Stage 1 row are visible without scrolling; at 390px the size options are visible and the page has no horizontal overflow.
- The catalogue was rendered and reviewed in the browser session available to this chat, with desktop and mobile screenshots. Its selectable path/size controls, stage rules, “Not approved” status, and closed-program disclosures are visible. Opera-native rendering is not verified: the current Opera window was on Gmail and its screen capture timed out.
- The full browser suite passed 30/30 checks across desktop Chrome, mobile Chrome, and desktop Firefox. The 162 unit/API tests, 11 mocked MT5-agent tests, TypeScript check, lint, Prisma validation, and dependency audit passed. The isolated 71-route production build is from the earlier recorded verification. Local PostgreSQL reports six migrations current; the latest direct Neon status check returned `P1001`.
- A live read-only check returned 200 for the public catalogue, products API, and inventory API. It found zero published programmes and zero available demo accounts. I started the local MT5 agent in a supervised session; the monitoring API now reports HTTP 200 / `HEALTHY`, zero accounts monitored and zero errors. This confirms agent-to-app heartbeat only, not an MT5 login or account verification.
- A fresh local MT5 attach-only check now succeeds and reports a connected DEMO account on `XMGlobal-MT5 10`, with USD 5,000 balance and 1:1000 leverage. No positions or deal history were read and no trade was placed. The VORNIX monitor remains healthy with zero accounts monitored; the queued credential verification and ingestion path still needs to be exercised through Admin inventory. See the [agent verification notes](agent/README.md) for the earlier IPC timeout diagnosis.
- The agent now preserves the distinction between MT5 error `-10005` and account-login failures. The heartbeat API accepts only the known error code and stores a fixed operator-facing troubleshooting note; raw MT5 messages and credentials are not stored or shown. Regression coverage passes in the Python agent and API suites.

## Implemented

- Next.js 15, TypeScript, Tailwind, Prisma, and PostgreSQL foundation with Windows startup scripts and local PostgreSQL fallback.
- Neon development configuration uses a pooled TLS app URL, direct TLS migration URL, and a development-branch guard. Startup checks migration status; migrations are applied only through explicit commands.
- Database-backed customer and role records, programs/stages, evaluation lifecycle, MT5 demo inventory, encrypted credentials, monitoring snapshots, support, notifications, audit logs, and a durable email outbox.
- Database-driven public catalogue with all 17 finalized offers published locally. It presents sizes, fees, stages and rules, and routes signed-in customers to crypto checkout for a purchase.
- Product drafts can be edited only while unpublished and before any evaluation or order is linked; the replacement stage set and audit entry are transactional. Product publication is restricted to Super Admins, requires explicit confirmation, validates category-specific ordered rules and Stage 1 summary, and writes an audit record in the same transaction.
- Rulebook-based risk calculation helpers are unit-tested. Automatic decisions and progression remain unverified against a real MT5 stream and are not reported as live enforcement.
- Email OTP for signup verification, password recovery, and MT5 credential reveal. Returning customers sign in with email and password only. Codes are short-lived, single-use, attempt-limited, and stored as HMAC hashes.
- Persistent database-backed abuse limits protect password attempts and OTP delivery; request identities are HMAC-hashed, and issuance fails closed if limiter storage is unavailable.
- Customer lifecycle email for verified registration, password changes, account/evaluation updates, support events, and reward review outcomes. Delivery is recorded in the outbox; transient failures can be retried by an administrator.
- Professional midnight-navy/teal interface across public, customer, and admin surfaces; homepage includes a purpose-built, lazy-loaded 3D evaluation instrument and an accessible static/reduced-motion fallback.
- Role-aware post-login routing, complete admin navigation, and working sign-out controls in both customer and admin workspaces.
- Admin evaluation review now lets an authorized admin allocate a compatible, fresh, verified MT5 demo account to an existing pending evaluation. Allocation checks the latest source snapshot inside the transaction; activation and email steps require explicit confirmation. Customer passwords are never sent by email.
- Local MT5 monitoring agent with authenticated ingestion, heartbeats, snapshots, idempotency, and stale-report rejection. Snapshot freshness uses the MT5 source timestamp; reports older than 90 seconds or ahead of the local clock are rejected. The queue includes available stock and active assigned accounts; tests cover verification, assignment to waiting requests and continued monitoring. The three registered stock records have now been verified through this VORNIX flow.
- The agent reports `SYNCHRONIZING` while it works through inventory, posts account-specific failures immediately, and preserves the aggregate error state until the sweep ends. A successful upload for one account no longer hides another account's failure.
- Admin monitoring refreshes automatically every 30 seconds while visible. Current Neon-backed health reports a healthy agent with three stock accounts monitored and fresh snapshots. No account is assigned to an evaluation yet because there are no orders or evaluations.
- Desktop and mobile public catalog flows pass Playwright checks in Chromium and Firefox. Current native Opera rendering has not been independently captured in this pass.
- Fair rotation of account polling work and bounded retries for transient agent/API failures.
- Explicit Prisma interactive transaction limits for OTP and related transactional flows.
- Project-installed Neon agent skills and read-only, OAuth-based, project-pinned Neon MCP configuration. Existing `.neon` and `neon.ts` configuration were preserved.

## Neon setup and connectivity — 2026-11-14

- The official Neon skill URL was fetched and reviewed. All seven project Neon skills are installed; the base skill matches the fetched source after normalizing Windows line endings. The Neon CLI is present (8.16.0), and the Neon plugin is already in Codex's plugin cache. No skill, lock, or configuration files were changed.
- `.codex/config.toml` already contains a project-scoped, read-only Neon MCP entry. No Neon MCP tools are exposed in the running Codex session; the on-disk configuration was preserved.
- `pnpm.cmd db:local:status` reports six migrations current. The latest `pnpm.cmd db:neon:status` returned `P1001`; DNS resolved but direct TCP connectivity failed. The app's public product and inventory APIs returned HTTP 200 with zero published products and zero available accounts. Monitoring returned HTTP 200 with a fresh `HEALTHY` heartbeat and zero accounts monitored. No migration or VORNIX inventory mutation was run during this check.
- Neon production was not accessed, and no environment values were displayed or changed.
- The CLI's interactive auth command did not complete a login or consent grant; no new credentials were persisted. The Neon setup does not require missing skills or MCP configuration to be installed.

## MT5 agent sweep heartbeat follow-up — 2026-11-13

- Added a two-account Python sweep test (one failed login, then one successful sync), mocked MT5 account/login/identity/position/deal tests, and heartbeat endpoint API tests.
- Focused endpoint tests passed (**15 tests**) and the Python agent suite passed (**10 tests**). The full TypeScript/API suite passed (**131 tests across 26 files**), all 27 Playwright browser checks passed, and an isolated production build generated **71 routes**.

## Verification on 2026-11-14

| Check | Result |
| --- | --- |
| TypeScript | Passed (`pnpm.cmd typecheck`) |
| Unit/API tests | 162 passed across 31 files (`pnpm.cmd test`) |
| Python MT5 agent tests | 11 passed (`python -m unittest discover -s agent/tests -p test_agent.py -v`) |
| Browser E2E | 30 passed across desktop Chrome, mobile Chrome, and desktop Firefox in local database mode; latest run passed in 46.3 seconds |
| Product workflows | 14 service tests and 5 API tests passed; draft edits, evaluation/order history locks, approval confirmation, complete rules, authorization, and audit entries are covered |
| ESLint | Passed without warnings/errors; Next 15 reports that `next lint` is deprecated for a future Next release |
| Production build | Isolated build passed; 71 routes generated. Next's temporary TypeScript include was removed after the build. |
| Prisma schema | Passed (`pnpm.cmd exec prisma validate`) |
| Dependency audit | No known high-severity-or-higher advisories in the recorded audit |
| Peer dependency check | Passed; no peer dependency issues in the recorded check |
| Neon migration state | Latest direct status check returned Prisma `P1001`; DNS resolves but direct TCP connectivity failed. No migration was run. |
| Local migration state | Six migrations found; local database schema up to date (`pnpm.cmd db:local:status`) |
| Live public endpoints | `/public/products`, `/api/v1/products`, and `/api/v1/inventory` returned HTTP 200 |
| Local monitoring agent | Fresh `HEALTHY` heartbeat; zero accounts monitored; no verified MT5 snapshot |
| Real signup OTP | Gmail code verified; `/api/auth/verify-email` returned HTTP 201 and the app returned to sign-in |
| Password recovery OTP | Gmail code accepted; `/api/auth/password-reset/confirm` returned HTTP 200 |
| Sign-in OTP | Gmail code accepted; credentials callback returned HTTP 200 and redirected to customer dashboard |
| Customer email lifecycle | Two test-customer outbox messages show `SENT` |
| Admin user flow | Owner Super Admin sign-in and operations screens were verified in an earlier live QA pass. The browser session available to this chat is still on password recovery; the separate Firefox admin view could not be inspected. No stock-list mutation was performed. |
| Neon development data | Earlier read recorded 26 draft products, 0 published, 41 stages, one verified customer, and one Super Admin; counts were not refreshed because the latest direct Neon connection failed. |
| MT5 smoke check | Read-only Python bridge attach succeeded and verified connected demo metadata (USD 5,000, 1:1000, XM server). VORNIX still monitors zero accounts; no queued verification or ingestion snapshot has been run. No trade was placed. |

The direct Neon migration connection must be rechecked before any future migration. The real signup/recovery/sign-in OTP and owner admin session in the table were completed during the earlier 2026-11-13 live Gmail QA pass; they were not repeated on 2026-11-14.

## MT5 terminal connection diagnosis — 2026-11-13

- The local Python agent uses 64-bit Python 3.13.16 and MetaTrader5 package `5.0.6231`; the installed terminal executable reports file version `5.0.0.6295`.
- The terminal process is present in the same Windows session. Both explicit-path and automatic terminal discovery calls to `mt5.initialize()` returned `False`; `mt5.last_error()` reported `-10005` (internal timeout).
- This confirms the local agent cannot currently establish terminal IPC. The observed package/terminal version difference is recorded as evidence, not as a proven cause. No MT5 account was logged into, read, or changed, and no trade was placed.
- The next technical step is to reconcile the terminal and Python integration versions or diagnose local IPC/terminal startup, then verify only with an owner-authorized demo account.

## Frontend redesign checkpoint — 2026-11-13

- The owner confirmed transparent simulated-MT5 evaluation as the public lead and chose code-first implementation for this pass.
- The homepage now exposes the proposed `$5,000–$100,000` range, 1–4 stage structures, and the unapproved status before enrollment. The catalogue presents selectable account sizes and stage rules together, with mobile layout bringing size options into the first screen.
- Public navigation, shared public footer, customer/admin workspace shells, and customer/admin overview layouts use the same navy/teal design system. Authentication behavior and backend operations were not changed.
- Three.js `0.187.0` and `@types/three` `0.187.0` were added. The renderer is loaded only for the public hero, uses a low-power renderer, and respects reduced motion; `pnpm.cmd audit --audit-level=high` reported no known vulnerabilities.
- Fresh verification: TypeScript, ESLint, Prisma validation and dependency audit passed; all 119 unit tests passed; all 27 E2E tests passed across desktop Chrome, mobile Chrome and Firefox; the production build generated 71 routes.
- E2E used the already-migrated local PostgreSQL database in local mode with email variables blanked by the test configuration. It did not send real email. `pnpm.cmd db:local:status` confirmed five migrations and no pending changes.
- The first Neon connection attempt in this frontend pass returned Prisma `P1001`; the direct Next.js dev server was used to keep the public UI reviewable. No Neon migration, write, reset, or schema change was run. A later read-only recovery check is recorded below.
- A later read-only recovery check succeeded: `pnpm.cmd db:neon:status` reported five migrations and no pending changes; `GET /api/v1/products` returned 200 with zero published products, and `GET /api/v1/inventory` returned 200 with zero available demo accounts. Normal `pnpm.cmd dev` now starts successfully on `http://127.0.0.1:3000`; homepage, products, and inventory GETs return HTTP 200. No write or migration was performed. A fresh OTP/admin browser session was not repeated after this recovery.
- The real Gmail registration/reset/sign-in checks listed above were completed in the earlier QA pass, but a new live OTP flow was not repeated while Neon was unreachable. Opera-specific review remains blocked as noted in the QA report.
- The final visual review found the 3D canvas labels using Arial. `Hero3D` now waits for the page's Barlow display font and uses that computed family for every canvas label. Browser inspection confirmed a live canvas and `document.fonts.check('600 32px Barlow') === true`; the updated desktop/mobile captures are in `.impeccable/review/`.
- After that final correction, `pnpm.cmd typecheck` and `pnpm.cmd lint` both passed; ESLint still reports only Next 15's `next lint` deprecation notice. The reviewer marked the scoped typography fix resolved (`disposition: ship` for that fix only).
- A fresh mobile catalogue smoke flow selected Expert and `$100,000`; it displayed the proposed 10% stage target, 4% daily loss, 8% trailing overall loss, and 3 minimum trading days. The page had no horizontal overflow at 390px and the browser reported zero console errors.

The real inbox checks used a temporary QA alias. The QA customer remains in Neon `development` for review. These checks do not prove OTP expiry, resend, abuse-rate behavior, or email placement for every mailbox provider.

## Customer discovery checkpoint

- Visitor journey: homepage → program and size comparison → stage rules → how it works → account creation → email verification → sign-in → customer dashboard.
- The sizes and stage rules shown publicly are clearly identified as a planning proposal. Database drafts remain unpublished and untouched.
- Responsive and browser E2E checks cover size selection, stage switching, rules, registration/login handoff, protected-route redirects, and mobile layout.
- Successful live signup/recovery/sign-in added one verified QA customer and two sent lifecycle emails in Neon `development`. No product, price, or trading rule was published or changed.
- An owner Super Admin is now provisioned in Neon `development`; admin payment, reward, and settings pages were opened in the authenticated browser. The owner should set a private password through the recovery flow.

## Database changes

Applied migrations:

- `20261112205413_init`
- `20261113070000_catalogue_publish_state`
- `20261113080000_mt5_monitoring_records`
- `20261113090000_account_snapshots`
- `20261113100000_email_otp_and_outbox`
- `20261114090000_auth_rate_limits`

A ready copy-on-write branch named `vornix-pre-migration-20261113` was created before the migration batch and is scheduled to expire on 2026-11-20. No migration, reset, or write was run against Neon `production`. No migration was applied during this auth-flow verification.

## Remaining blockers before business operation

- Configure the NOWPayments sandbox key privately, then complete one controlled provider-backed purchase against the verified demo inventory. Until then checkout remains disabled; there is no real order, payment, assignment, or customer assignment-email proof.
- Rotate the demo passwords previously shared in chat and update the inventory credentials securely before customer use. The three current accounts are already verified; do not add duplicate inventory rows.
- Verify the assigned-account monitoring handoff and password-free customer email during that controlled sandbox purchase. The lifecycle is covered with disposable integration records, but no VORNIX customer has received a real assignment.
- Exercise automated risk calculations and stage progression with reconciled real MT5 trade history before relying on automatic outcomes. Synthetic route/database checks pass; real trader outcomes are not yet verified.
- Complete independent legal, compliance, privacy, security, backup/restore, and operating reviews before public launch. The current app is local-only and cannot receive public payment callbacks.
- Live collection requires approved provider credentials, a public HTTPS callback and separate operational/legal checks. Live funding and reward transfers remain outside the current scope.

## Entry points

- Neon development review app: `http://127.0.0.1:3002`
- Local PostgreSQL app: `http://127.0.0.1:3001`
- Port 3000: currently free; the default `pnpm.cmd dev` command can use it when no other VORNIX server reserves it.
- Public catalogue: `/public/products`
- Neon status/migration: `pnpm.cmd db:neon:status` / `pnpm.cmd db:neon:migrate`
- Local status/migration: `pnpm.cmd db:local:status` / `pnpm.cmd db:local:migrate`
- Admin password setup: `/public/forgot-password`
- Current evidence: [QA report](docs/project/QA_REPORT.md)
- Business decisions: [business decisions](docs/project/BUSINESS_DECISIONS.md)

No GitHub push was made.
