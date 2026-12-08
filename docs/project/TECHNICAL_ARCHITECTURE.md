# VORNIX technical architecture

**Updated:** 2026-11-16
**Status:** The owner-operated Windows app is running at `127.0.0.1:3002` against Neon `development` with all 18 migrations current. The local MT5 agent reports a healthy heartbeat with zero errors and three previously verified idle demo accounts. The local PostgreSQL mode remains available for isolated development and tests.

## Architecture

```text
Browser on this PC
        │ loopback HTTP :3002
        ▼
Next.js 15 App Router ── Prisma 6 ── Neon development (current owner setup)
        ▲
        │ authenticated agent API
Windows MT5 desktop ◀── local Python agent

Optional local PostgreSQL: 127.0.0.1:55432; production is not used
```

The application runs on Windows and binds to loopback, so the current site is accessible only on this PC. `VORNIX_DATABASE_MODE` selects the database. The owner setup uses Neon `development`: application queries use its pooled TLS URL, explicit migration commands use the direct TLS URL, and Neon mode requires `NEON_BRANCH=development`. The optional local mode uses the project-owned PostgreSQL data directory at `.local-vornix/postgres` on `127.0.0.1:55432`. Both development databases report all 13 migrations applied; Neon production was not accessed.

The development server writes to `.next-dev`; Playwright uses `.next-e2e`; production builds write to `.next`. The verification build can use a separate ignored output directory. This keeps concurrent development, browser tests, and builds from overwriting one another.

## Stack

| Layer | Technology |
| --- | --- |
| Web app | Next.js 15 App Router, React 19, TypeScript |
| Styling | Tailwind CSS with VORNIX design tokens |
| Database | PostgreSQL with Prisma 6 |
| Authentication | NextAuth Credentials provider, JWT sessions, bcryptjs |
| UI | Responsive editorial interface, Newsreader display type, Inter body type |
| Unit tests | Vitest 4 |
| Browser tests | Playwright Test 1.64 |
| MT5 monitoring | Local Windows Python agent and MetaTrader 5 desktop package |

## Main data areas

The Prisma schema stores users and sessions, products and stages, evaluations, MT5 inventory, monitoring agents and records, positions and deals, events and violations, rewards, support tickets, notifications, audit logs, system settings, and payment/order records. Additive local migrations add checkout idempotency, stock reservations and crypto invoice fields.

The canonical rulebook defines 17 finalized offers and 27 evaluation stages. Both local development and Neon `development` contain those offers; the latest read-only Neon status check confirmed the branch reachable and all 13 migrations current. Public catalogue reads return published records only. New product drafts remain unpublished until an administrator completes the terms-approval flow.

## Authentication and access

- Registration verification, password recovery, and protected MT5 credential reveal use emailed one-time codes. Routine sign-in uses the verified account's email and password only.
- Passwords are hashed with bcryptjs. Sessions use JWTs. Routine sign-in is email and password only.
- Protected customer records are scoped to the signed-in user. Administrative APIs check the caller's role.
- `pnpm.cmd admin:bootstrap` promotes an existing verified account only after checking its current password. It runs once, records an audit entry, and does not change the password. The local database currently has no administrator.
- SMTP connectivity was verified. Signup and recovery codes were received during QA; routine sign-in does not send a code. OAuth sign-in is not configured.

## MT5 inventory and monitoring

When an administrator deletes a customer, unfinished evaluations are cancelled without recording a trading-rule failure. Open allocations close, and any still-linked MT5 accounts are held for balance reset and verification before reuse. Orders, payment history, trading decisions and audit history remain. Passed evaluations require review before deletion. Admin inventory also offers a recovery action for older suspended evaluations whose customer was already deleted; it unlocks the reset flow without making stock sale-ready immediately.

Administrators manage demo-account inventory in the web app. MT5 passwords are encrypted using the local credential-encryption key. The local agent authenticates with its own key, polls assigned account work, connects through the desktop MetaTrader 5 Python package, and submits heartbeats and account records.

The agent has previously completed real initial verification of three Neon development demo inventory records ($5K, $10K and $50K), including exact starting balances. It verifies new stock once, then leaves available unassigned stock out of the recurring queue. A paid order assigns matching verified stock or waits for preparation; assigned accounts receive recurring snapshots. A single-instance OS lock prevents a second process from controlling the shared terminal. The agent allows 180 seconds for cold terminal initialization. Stock that fails login, identity or balance verification stays unavailable for sale and alerts administrators. An assigned account with a login or report error stays assigned and in the retry queue, reports a monitoring error, and alerts administrators without credentials; missing data alone never suspends or fails its evaluation. A later valid report clears the monitoring error and resumes verified rule checks. Inventory status controls cannot pause a trader's evaluation or release a paused evaluation's account back to stock; administrators review trader status in the evaluation workflow. Stock linked to any nonterminal evaluation is excluded from checkout and allocation even if an older record says it is available. An admin pause is shown as a pause for review, not a failed rule decision. The system does not use a broker API or an external prop-firm platform.

## Risk, progression, and money movement

The rulebook, server-side risk calculations, manual evidence review, and synthetic progression tests are implemented. Automatic outcomes have not been verified against a real MT5 feed; stale or missing monitoring data must not be treated as a breach. Client-supplied balances are not authoritative.

New crypto purchases use direct native USDC transfers to one public owner wallet address on Polygon PoS, Base or Arbitrum One. The customer records the public self-custody sending address, and the server creates a unique sub-cent-adjusted amount for a one-hour quote. The website worker and agent maintenance reconcile pending orders against two independent free public RPC endpoints. A transfer must match the sender, receiver, official native USDC contract, exact amount, successful receipt and 64 confirmations. The on-chain transfer ID is unique across payments. Late transfers need manual review; an unpaid quote expires only after confirmed blocks through its expiry are scanned. A completed payment assigns initially verified demo stock, or remains paid in the preparation queue for automatic allocation when matching stock is verified. Ongoing monitoring starts on assignment, and a fresh post-assignment snapshot gates automatic evaluation activation. Admin payment records are read-only; manual status overrides and automatic refund/reward transfers are disabled. Legacy NOWPayments code remains for older orders only.

`DIRECT_WALLET_ADDRESS` is currently blank in the private configuration, so no new real payment quote can be issued. The free public RPC endpoints have no guaranteed availability. No funded transfer has been verified. The app uses no wallet private key or seed phrase. The localhost development server remains inaccessible to remote customers and must not be exposed directly for launch; see [payment architecture](../../VORNIX_PAYMENT_ARCHITECTURE.md).

## Local startup

After a PC restart, open MT5, then run `pnpm.cmd dev --port 3002` and `agent\start.ps1` in separate PowerShell windows. The app checks Neon migration status at startup; it does not apply Neon migrations. See the [local PC operations guide](../LOCAL_PC_OPERATIONS_GUIDE.md) for the one-time agent setup, local database option, health checks, and troubleshooting. Credentials stay in ignored local environment files or `.local-vornix/`; never add them to source control or logs.

Useful environment variable names are `DATABASE_URL`, `NEXTAUTH_SECRET`, `EMAIL_OTP_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_APP_PASSWORD`, `EMAIL_FROM`, `CREDENTIAL_ENCRYPTION_KEY`, `MONITORING_AGENT_API_KEY`, and `DIRECT_WALLET_ADDRESS`. Optional `DIRECT_WALLET_RPC_<NETWORK>_PRIMARY` and `_SECONDARY` names override the chain readers. Legacy `NOWPAYMENTS_*` values apply only to older provider orders. This document does not store values. Gmail delivery uses SMTP with a Gmail App Password. One-time codes are stored only as HMAC hashes; transactional notices use a database outbox. When a Node.js email route loads the outbox module in local or Neon development or production with SMTP configured, a worker processes up to 50 due messages immediately and every 30 seconds. Production builds do not start the worker. Delivery claims remain database-atomic, and administrators can still process or retry messages from Admin → Email.

## Verification

Current build, lint, TypeScript, unit, browser, database, and dependency-audit results are tracked in [QA_REPORT.md](QA_REPORT.md). Business decisions and launch blockers are tracked in [BUSINESS_DECISIONS.md](BUSINESS_DECISIONS.md) and [FOUNDER_ACTIONS.md](FOUNDER_ACTIONS.md).
