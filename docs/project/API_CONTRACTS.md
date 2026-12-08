# VORNIX API contracts

**Updated:** 2026-11-16  
**Status:** Direct-wallet verified stablecoin purchase API implemented. The public receiving address and real on-chain payment proof remain setup gates. Route handlers are the source of truth for field-level schemas.

## Authentication and shared behavior

- `POST /api/auth/register` validates signup details and sends a one-time email code; it does not create an account until verification.
- `POST /api/auth/verify-email` consumes the signup code and creates the customer account.
- Sign-in uses the NextAuth email-and-password credentials flow. Email OTP is not part of routine sign-in.
- `POST /api/auth/login-code` is retired and returns HTTP `410`; signup verification, password recovery, and MT5 credential reveal still use email codes.
- `POST /api/auth/password-reset/request` requests a recovery code; `POST /api/auth/password-reset/confirm` consumes it and changes the password.
- `POST /api/customer/account/credentials` sends an OTP before returning an active assigned demo account's credentials. The response is private and non-cacheable.
- `/api/admin/email-outbox` is administrator-only; `GET` lists delivery status and `POST` retries queued messages or processes due messages. When a Node.js email route loads the outbox module with SMTP configured, its worker processes up to 50 due messages immediately and every 30 seconds in local or Neon development and production; it stays off during builds. Atomic database claims prevent two workers from sending the same queued message.
- `GET` and `POST /api/auth/[...nextauth]` serve the NextAuth Credentials flow.
- Browser requests use the NextAuth session cookie. Administrative and customer handlers also verify the user and current database role on the server; a role copied into an older signed token cannot retain access after a role change.
- Monitoring-agent requests use a separate local agent key. Agent credentials and trader MT5 credentials are different secrets.
- Invalid JSON or fields return a client error. Missing authentication returns `401`; insufficient role returns `403`; unavailable database or local keys return `503`.
- Routes do not fall back to fabricated customer or administrator records.

## Public catalogue

| Method | Route | Behavior |
| --- | --- | --- |
| GET | `/api/v1/products` | Lists published products only. |
| GET | `/api/v1/products?id={id}` | Returns one published product or `404`. |
| POST | `/api/v1/products` | Creates a validated draft for an authorized administrator. |
| GET | `/public/products` | Shows published offers, or a clear closed-catalogue state when none exist. |

`POST /api/v1/evaluations` is retired for customer requests and returns `410`; unpaid orders cannot create evaluations or allocate inventory. Authenticated customers use `/customer/checkout` for direct-wallet stablecoin payment. Checkout requires a published USD offer, an email-verified customer, a valid public self-custody sending address, a configured public receiving address, and healthy chain readers for the selected network. It reserves matching verified demo stock if available, applies an optional discount, then creates a one-hour quote and Payment row. A paid order without stock enters the account-preparation queue. It creates no Evaluation before payment confirmation.

## Customer endpoints

| Route | Methods | Scope |
| --- | --- | --- |
| `/api/customer/dashboard` | GET | Signed-in customer's dashboard records. |
| `/api/customer/evaluations` | GET | Signed-in customer's evaluations. |
| `/api/customer/payments` | GET | Signed-in customer's order and crypto-payment history. |
| `/api/customer/checkout?productId={id}` | GET | Published offer, rules, matching initially verified stock count, and native USDC networks whose two public chain readers currently respond. |
| `/api/customer/checkout?orderId={id}` | GET | Owner-scoped payment instructions for an existing order, including exact amount, sending and receiving public addresses, network, and expiry. Legacy provider orders retain their original instructions. |
| `/api/customer/checkout` | POST | Creates a direct-wallet quote from `productId`, `payCurrency`, public `senderAddress`, `idempotencyKey`, and optional `discountCode`. The server validates the customer, offer, sending address, receiver and selected chain; it reserves stock if available and returns the exact native USDC amount. A below-minimum discounted fee returns `422 PAYMENT_BELOW_MINIMUM`; invalid input returns `400`. The QR contains the receiving address only. |
| `/api/customer/checkout/discount` | POST | Previews a discount without reserving a redemption. Checkout revalidates and reserves it transactionally. |
| `/api/customer/checkout/{orderId}` | GET | Owner-scoped status refresh; checks the specified network's confirmed USDC transfer logs and successful receipts through two independent RPC endpoints. Sender, receiver, token, exact amount, expiry, and unique transfer ID are required before fulfillment. |
| `/api/customer/rewards` | GET | Signed-in customer's reward records. |
| `/api/customer/notifications` | GET, PATCH | Signed-in customer's notifications and read state. |
| `/api/customer/support` | GET, POST | Signed-in customer's support tickets. |
| `/api/customer/account/credentials` | POST | Owner-gated MT5 credential reveal for an active assigned demo account. |

The customer dashboard/evaluation history shows whether a request is waiting for compatible stock or has been assigned. Assignment notifications are email lifecycle messages; sensitive MT5 login credentials are not included in them.

## Administrator endpoints

Handlers under `/api/admin/*` check the signed-in role before reading or changing records. They cover accounts, dashboard metrics, evaluations, audit logs, monitoring, products, rewards, settings, support, users, and violations.

`GET /api/admin/payments` provides an administrator-only crypto payment ledger, including paid orders waiting for stock and direct-wallet transfer identifiers. `POST /api/admin/payments` remains read-only and returns `409`; status changes are accepted only from verified payment evidence, never manual completion.

Lifecycle notices are queued in the same transaction as their customer-facing state change. Triggers include verified registration, password recovery, crypto order fulfillment, MT5 account assignment, evaluation activation/suspension/completion, support ticket creation/status change, and reward review. MT5 passwords are never sent in email and are revealed in the signed-in account after an email code. OTP messages are delivered directly and never stored in the outbox.

## Monitoring and risk endpoints

| Method | Route | Behavior |
| --- | --- | --- |
| GET, POST | `/api/monitoring/agent` | Authenticated local-agent queue and heartbeat operations; only inventory awaiting first verification and assigned accounts are polled. Verified unassigned stock and checkout reservations stay idle. |
| POST | `/api/monitoring/agent/heartbeat` | Records an authenticated agent heartbeat. |
| GET | `/api/monitoring/agent/queue` | Returns authorized account work for the local agent. |
| POST | `/api/monitoring/agent/maintenance` | Runs bounded direct-wallet quote reconciliation plus legacy reservation expiry for the authenticated local agent. |
| POST | `/api/monitoring/ingest` | Accepts validated records for inventory awaiting first verification or for assigned accounts; newly verified stock can automatically fulfill the oldest matching paid order. |
| GET | `/api/monitoring` | Reports local monitoring state. |
| GET | `/api/risk/evaluate?evaluationId={id}` | Returns owner/admin-scoped evaluation, recorded risk events, and whether the latest authenticated MT5 snapshot is fresh enough for risk assessment. |
| POST | `/api/risk/evaluate` | Rejects client-supplied risk updates with `409`; the server evaluates only verified MT5 monitoring records. |
| GET, POST, PATCH | `/api/v1/evaluations` | Protected evaluation lifecycle operations. |
| GET | `/api/v1/inventory` | Public aggregate of sale-eligible USD demo inventory, optionally filtered by category and size. Counts use saved initial verification, exact registered starting balance, no open positions and no trading history; idle stock does not need a recurring heartbeat. No account identifiers or credentials are returned. |

`POST /api/webhooks/nowpayments` remains for historical NOWPayments orders only and accepts signed IPNs only when the legacy webhook secret is set. New direct-wallet orders do not use a payment provider or webhook. Automatic refund and reward-transfer endpoints are not implemented.

Permanent MT5 login or account-identity failures mark the inventory record unhealthy, are audited, and remove it from automatic polling until an administrator requeues it. Temporary terminal/IPC/synchronization failures remain retryable. A transition to unhealthy sends a redacted email alert to verified administrators; the alert omits MT5 login, server and password. A later valid snapshot clears a temporary verification note.

## Data boundaries

- Public catalogue output contains published product data only.
- Customer records are filtered by the authenticated customer ID.
- Administrative reads and writes are role-gated.
- Monitoring-agent access is key-gated and intended for the local Windows setup.
- Client-submitted account balances are not accepted for risk outcomes.
- Database exceptions return generic errors; secrets and raw database errors are not returned to clients.

For the latest verified behavior and known limits, see [QA_REPORT.md](QA_REPORT.md).
