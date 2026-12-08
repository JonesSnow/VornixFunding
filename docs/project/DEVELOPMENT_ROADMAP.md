# VORNIX development roadmap

**Updated:** 2026-11-16
**Current authority:** [IMPLEMENTATION_STATUS.md](../../IMPLEMENTATION_STATUS.md)

## Completed local baseline

- Local Windows PostgreSQL runner, Prisma schema and additive migrations.
- Database-backed registration, Credentials sign-in, server-side roles, and administrator bootstrap command.
- Product and stage management with draft/publish controls and a public catalogue that only exposes published records.
- MT5 demo-account inventory, allocation paths, encrypted trader credentials, and authenticated local monitoring-agent endpoints.
- Customer and administrator routes with persisted records, access controls, empty states, and safe unavailable states.
- Server-side risk calculations, evidence-backed admin review, and live-feed safeguards that do not invent outcomes from stale or missing MT5 data. Stage-configured static and trailing overall-loss limits now use the persisted equity high-water mark and record the applied formula in breach evidence; missing loss-method configuration fails closed.
- Editorial responsive public interface and local-first documentation.
- Gmail-backed signup verification and password recovery; routine login is email and password only; fresh email OTP protects MT5 credential reveal.
- Admin bootstrap follows the selected database safely and uses the direct, branch-guarded Neon development connection when configured.
- Monitoring work queue rotates by latest attempt so stale or failing accounts do not stay ahead of later inventory; transient agent API failures retry with bounded backoff.
- Sign-in redirects administrators to operations by role while preserving safe callback destinations.
- Finalized 17-offer catalogue and rules, crypto-only NOWPayments checkout in sandbox-first mode, per-order payment instructions and local address QR, discount redemption, payment ledger, order fulfillment, and customer/admin email lifecycle.
- Customer refund-review requests and the cursor-paginated admin decision queue are implemented on the existing Refund model, with verified-admin alerts. Decisions are audited and emailed; crypto refund transfers remain manual and are not represented as completed in VORNIX.
- The public catalogue keeps finalized sizes, fees, and rules visible while gating checkout links on fresh, matching demo stock and configured crypto checkout; unavailable, unknown, and unconfigured states are explained to visitors.
- Final account-size guard at fulfillment: assignment and admin activation both compare the latest fresh MT5 snapshot balance with the listed starting size before releasing an account to a customer.
- Three Neon development demo-stock records ($5K, $10K, $50K) are verified against the local MT5 desktop. Latest read-only checks show all three available with healthy, fresh, size-matched snapshots; the agent reports three monitored and zero errors.
- SMTP-backed customer mail uses an outbox with automatic retries in both local-PostgreSQL and Neon development, plus production. The app handles this in-process; no separate worker window is required.
- Permanent MT5 verification errors are audited, removed from automatic polling, and sent to verified admins in redacted alerts. Temporary terminal errors remain retryable.
- Checkout retry now rotates an idempotency key after server failure while retaining it after a network interruption, so a customer can retry a failed setup or recover the original request.

## Remaining work, in execution order

1. **Exercise a real sandbox checkout.** Add the NOWPayments sandbox API key in the ignored local environment, confirm supported asset/network options, create one sandbox invoice, and follow its provider-confirmed status through assignment, admin activation, customer history, monitoring handoff, and email. The key is currently blank, so no provider invoice exists.
2. **Reconcile authenticated admin operations on live data.** The unhealthy-account requeue UI, persisted state transition, and audit entry passed in the isolated local database and across all browser profiles. A local PostgreSQL integration also passed verification failure → admin requeue → successful fresh MT5 report. Still perform this with a dedicated real MT5 demo account; do not change the three sale-ready accounts.
3. **Validate real MT5 evaluation progression.** Confirm daily reset, open-position/deal ingestion, static/trailing loss handling, alerts, and stage transitions using a dedicated demo evaluation after a provider-backed assignment or isolated test account. Do not trade on inventory reserved for sale.
4. **Complete release readiness.** The full browser suite was rerun at **72/72**, and `pnpm.cmd audit --audit-level=high` found no known vulnerabilities. Backup/restore and remaining security/reliability checks still need a final pass after operational flows pass. Obtain legal, privacy, compliance, and public-launch approval before enabling live payment mode.

## External setup gates

- Add `NOWPAYMENTS_API_KEY` privately to `.env.local` for sandbox testing. Configure the settlement wallet in the NOWPayments account; VORNIX must never store a wallet private key or seed phrase.
- Keep live mode disabled until a public HTTPS callback, live API and IPN credentials, tested settlement, and external legal/compliance review are ready.
- Keep production hosting/database and reward transfers as separate future decisions. The current development target remains local Windows + Neon `development`; Neon production is untouched.
