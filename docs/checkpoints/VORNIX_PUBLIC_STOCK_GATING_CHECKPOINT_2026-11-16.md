# VORNIX public stock-gating checkpoint — 2026-11-16

## Follow-up: verify stock once, monitor after assignment — 2026-11-16 13:25 UTC

- Changed the agent queue so a new stock account is checked at initial registration, then removed from recurring checks once available. A payment reservation remains idle; confirmed payment assigns the verified account and starts ongoing monitoring. Admin activation waits for its first fresh assigned-account snapshot.
- Checkout and stock counts now use the exact balance from successful initial verification while inventory is idle. The admin list explains that monitoring starts on assignment.
- Live health at 13:25 UTC: Neon connected; the agent heartbeat was 13 seconds old, `HEALTHY`, **0 accounts monitored**, **0 errors**. Catalogue-wide checks found one eligible verified account for Beginner $5K, $10K and $50K; the other 14 offers have no matching stock. The product API returned 17 offers. Read-only migration check: **13/13 current**.
- Full Playwright suite passed **75/75** across desktop Chrome, mobile Chrome and Firefox; the current page shows account sizes, fees, rules and stock availability. Crypto checkout remains disabled until the NOWPayments sandbox key is configured.
- Verification: focused queue/payment/UI regressions **23/23**; unit/API **410 passed, 4 skipped**; local PostgreSQL integrations **4/4**; MT5 agent **21/21**; TypeScript, lint, production build (**79 routes**) and dependency audit passed.
- No provider payment, customer assignment, real assignment email or trade was created. No Neon migration or data write occurred; local integration fixtures were cleaned up and local PostgreSQL was stopped with data preserved.

This follow-up supersedes the earlier 12:15 idle-stock assumptions below.

## Follow-up after the Windows restart — 2026-11-16 12:15 UTC

- The live health endpoint reports Neon connected and the MT5 agent `HEALTHY`, monitoring 3 demo accounts with 0 errors. The inventory endpoint reports one eligible account for each of $5K, $10K, and $50K.
- Fixed the open catalogue becoming stale when the agent finishes reconnecting after the page is already open. The selected size now refreshes on entry, every 30 seconds, and when the browser tab becomes visible. Failed or mismatched refreshes fail closed as unconfirmed stock.
- Added a browser regression for stock becoming available while the catalogue is open. All 7 public customer-flow browser tests passed; 410 unit tests passed (4 skipped); 19 MT5-agent tests passed; TypeScript, lint, and the read-only Neon migration check passed (13/13 migrations current).
- A fresh Playwright visit to `/public/products` showed one verified $5K account, returned HTTP 200 from the inventory API, and produced no browser-console errors. Selecting $10K updated the offer and fee and showed its available stock.
- Checkout remains disabled because `NOWPAYMENTS_API_KEY` is not configured. No order, payment, assignment, evaluation, database migration, or trade was created in this follow-up.

The original checkpoint below records the earlier pre-restart state; this follow-up supersedes it where the evidence differs.

## Completed

- Checked the buyer journey against the live development catalogue. It showed published offer sizes, fees, and finalized rules even though no exact-size demo account had a fresh verified MT5 snapshot.
- Reused the checkout's account eligibility logic for public availability counts. The catalogue now shows a purchase entry only when matching demo stock has passed its initial verification and crypto checkout is configured. Empty, unconfirmed, and unconfigured states explain why purchasing is not available.
- Hardened NOWPayments amount handling: provider quotes must be finite and positive; reported amounts received must also be finite, positive, and meet the saved quote before fulfillment. Invalid reports are disputed and cannot assign stock.
- Added unit, component, and browser regressions for payment amounts and catalogue availability states.

## Verification

- Full unit/API suite: **386 passed, 2 skipped**.
- MT5 agent suite: **15/15 passed**.
- Public catalogue and customer purchase browser journeys: **39/39 passed** across desktop Chrome, mobile Chrome, and Firefox.
- `pnpm.cmd typecheck`, `pnpm.cmd lint`, `pnpm.cmd build`, `pnpm.cmd exec prisma validate`, and high-severity dependency audit passed. The production build generated 78 static pages; the audit found no known vulnerabilities. Lint prints the existing Next.js 15 `next lint` deprecation notice.
- Read-only browser review confirmed the selected $5K offer's fee and rules remain visible while the page says no verified matching account is available and omits purchase links.

## Gates recorded at the original checkpoint

- Neon development contains three registered demo inventory records ($5K, $10K, and $50K), still pending fresh MT5 verification. The local MT5 monitor is stopped, so real login, identity, balance, and monitoring ingestion remain unverified.
- NOWPayments is in sandbox mode without its sandbox API key; the provider quote and payment-confirmation flow cannot be exercised against the merchant account yet.
- No real purchase, payment transfer, account assignment, assignment email, or live-funding activity was performed. No schema migration, database write, destructive operation, or GitHub push occurred.
- Opera's VORNIX window was present, but native screen capture timed out. The running application content was verified in the available Playwright browser instead.
