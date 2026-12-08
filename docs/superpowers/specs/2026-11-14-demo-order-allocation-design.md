# Demo evaluation order and allocation design

## Intent

Complete the customer-to-MT5 loop for the local VORNIX demo evaluation model: a signed-in customer requests a published program, VORNIX records the request and evaluation, compatible verified demo stock is assigned automatically when available, the local MT5 agent monitors assigned accounts, and the customer receives a notice without emailed passwords.

## Goals

- Keep the existing Next.js, Prisma, PostgreSQL, and local MT5 desktop agent architecture.
- Record a durable order linked to its evaluation.
- Match inventory only on category, nominal size, currency, demo mode, available status, and a fresh healthy MT5 snapshot.
- Make allocation transactional and safe against concurrent orders.
- Leave a request pending when no compatible account is available; allocate it when stock later completes verification.
- Queue customer email through the existing outbox and let the monitoring agent discover assigned accounts through its existing queue.
- Keep payment collection disabled and clearly label the customer action as an evaluation request.

## Non-goals and gates

- No payment provider, charge, live-capital claim, or payout behavior.
- No publication of the current proposed products, prices, or rules. A Super Admin must approve complete terms before publication; only published products can receive requests.
- No activation until risk formulas and trading-day rules are approved and enforced.
- No real MT5 trading actions.

## Approaches considered

1. **Use Evaluation as the only order record.** No migration, but it leaves the existing Order model unused and cannot trace an order to its challenge.
2. **Link an Order to its Evaluation and keep payment separate.** Add a nullable one-to-one relation, create a pending order request with the configured product amount, and do not create a Payment. This preserves the existing model and makes the lifecycle auditable. **Chosen.**
3. **Enable checkout or treat a request as paid.** Rejected because payment processing and commercial terms are explicitly deferred.

## Lifecycle

1. Admin enters an existing MT5 demo account in Inventory. It remains pending until the local agent verifies account identity and ingests a fresh snapshot.
2. A verified account becomes available. The allocator attempts the oldest compatible pending evaluation.
3. A signed-in customer can request a published program. The API creates an Order and pending Evaluation in one transaction, then allocates a compatible fresh account if one is available.
4. Allocation atomically marks the inventory account assigned, links it to the evaluation, writes an audit entry, and queues a customer email. No password is emailed.
5. The existing local agent queue includes assigned accounts and continues MT5 verification/synchronization. If account availability arrives after the customer request, the ingest path triggers allocation.
6. When no stock matches, the order and evaluation remain pending and the customer receives a request-received message. No payment or activation is implied.

## Data and interface changes

- Add an optional unique `Evaluation.orderId` relation to `Order`; add an additive Prisma migration and preserve existing rows.
- Extend the evaluation creation service to validate a published program, create Order+Evaluation, and attempt safe automatic assignment.
- Add one shared oldest-compatible allocator for new requests and newly verified inventory.
- Keep `POST /api/v1/evaluations` as the authenticated entry point and expose order/allocation outcome in its response.
- Add a customer-facing request action only for published products, with explicit no-checkout wording and loading/success/error states.

## Verification

- Unit tests cover published/unpublished programs, no stock, fresh compatible stock, stale/incompatible stock, and concurrent allocation safety.
- API tests cover authentication and the order/evaluation response without creating payments.
- Agent-ingest tests cover allocation when inventory becomes available.
- Validate Prisma, back up the local database, apply only the additive local migration, then run typecheck, lint, unit/API, E2E, and build checks that the environment supports.
- Real MT5 and email checks remain separate operational verification steps and must report their actual evidence.
