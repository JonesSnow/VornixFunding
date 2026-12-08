# VORNIX

VORNIX is a local-first trading evaluation application built with Next.js, TypeScript, Tailwind CSS, Prisma, and PostgreSQL. Its initial operating model uses simulated MetaTrader 5 demo accounts.

**Current development scope (2026-11-30):** Neon `development` has 17 published offers using the owner-approved 2026-11-18 rulebook. Idle verified MT5 stock receives a desktop health check every 48 hours; trade monitoring starts on assignment. Every published offer keeps its Buy route even when stock needs preparation. Direct-wallet checkout offers configured and verified USDC or USDT token/network combinations; a valid 100% discount creates a $0 order without a transfer. One controlled 5.60 USDT payment on BNB Smart Chain reached confirmation, assignment and MT5 activation. Two other payments remain disputed for operator review. The app sends customer notices through Gmail SMTP, including the assigned MT5 login, server and master password as directed by the owner; the sent outbox copy is scrubbed. Neon `production` has not been accessed. Reward transfers and live trading capital are not available.

## Run locally on Windows

For the current owner setup, the website and MT5 monitor run on this PC and use Neon `development` for persistent data. Double-click **01 Start Everything** in the desktop **VORNIX** folder, or run the same launcher from PowerShell:

```powershell
Set-Location D:\VORNIX
.\Start-VORNIX.cmd
```

The launcher opens separate visible windows for website/backend logs, MT5 monitoring logs, Telegram community work when configured, and live status. Keep the service windows open. Open `http://127.0.0.1:3002`. See the [local PC operations guide](docs/LOCAL_PC_OPERATIONS_GUIDE.md) for restart, health and manual fallback steps.

### Optional isolated local PostgreSQL mode

Use this for local development or isolated testing, not for the current Neon development data:

```powershell
$env:VORNIX_DATABASE_MODE = "local"
pnpm.cmd dev --port 3000
```

The development runner binds Next.js to loopback, starts or reuses project-owned PostgreSQL at `127.0.0.1:55432`, checks migrations, and does not reset the database. If port 3000 is occupied, use the app already running there or choose another free port.

To use the isolated local database without editing `.env.local`, run this in PowerShell:

```powershell
$env:VORNIX_DATABASE_MODE = "local"
$env:PORT = "3001"
pnpm.cmd dev --port 3001
```

Open `http://127.0.0.1:3001/public/products`. Stop the server with Ctrl+C. The local database is stored under `.local-vornix/` and binds only to `127.0.0.1:55432`.

When Neon development is reachable, a separate review instance can be started without editing `.env.local`:

```powershell
$env:VORNIX_DATABASE_MODE = "neon"
$env:PORT = "3002"
$env:NEXT_DIST_DIR = ".next-neon-review"
pnpm.cmd dev --port 3002
```

To inspect or apply reviewed additive migrations to Neon `development`, use `pnpm.cmd db:neon:status` and `pnpm.cmd db:neon:migrate`. As checked on 30 November, the Neon `development` branch has all 28 migrations applied. The local PostgreSQL commands are `pnpm.cmd db:local:start`, `pnpm.cmd db:local:status`, and `pnpm.cmd db:local:migrate`.

The finalized local-only catalogue can be prepared with `pnpm.cmd db:local:catalogue` in an **empty** guarded local database. It creates the 17 current rulebook offers and 27 stages; it stops safely if existing rows differ. The existing local test database may still contain earlier-version offers; do not reset it to force a seed. This command does not publish to Neon or the public internet.

For the versioned 2026-11-18 release on Neon `development`, `pnpm.cmd db:release:rulebook` is an idempotent read-only dry run. The owner-approved release was applied after a development backup; the script archives old offers and creates new rows in one transaction, preserving historical order/evaluation links. `pnpm.cmd db:publish:rulebook` remains for publishing an exact initial draft catalogue. Neither command deploys to Neon `production`.

To enable the first administrator, promote an existing email-verified owner account, or register and verify the owner first if no suitable account exists. The current local database has one verified customer account; confirm it is the owner's before promoting it. Then run this in PowerShell from the project:

```powershell
pnpm.cmd admin:bootstrap
```

The command asks for that verified account's email and current password (hidden), checks both, promotes the account to Super Admin only if none exists, and records the change in the audit log. It does not create a second user or change the password. After success, sign out and sign in again so the new admin role takes effect. Run it with `$env:VORNIX_DATABASE_MODE='local'` for the local database; Neon mode is restricted to `development` and uses the direct TLS connection.

When local mode is selected, the local database and generated keys are stored under `.local-vornix/`, which is ignored by Git. To stop only the local PostgreSQL service while preserving its data, run `pnpm.cmd db:local:stop`.

### Gmail customer email

For a fresh setup, copy `env.example` to `.env.local` and fill the SMTP fields. Do not overwrite an existing working `.env.local`. Gmail requires an App Password; never use or commit the normal account password. The defaults are `smtp.gmail.com`, port `465`, and secure SMTP. `EMAIL_OTP_SECRET` is optional; when omitted, OTP signing uses `NEXTAUTH_SECRET`. Restart the development server after changing environment settings.

Email verification is required at registration, and password recovery uses one-time email codes. After the address is verified, sign-in uses email and password only. The browser suite disables SMTP and confirms email-dependent flows fail closed when delivery is unavailable. Customer lifecycle notices are stored in the email outbox; an administrator can review and retry them from **Customer care → Email delivery**. SMTP acceptance does not guarantee inbox placement; a real signup message was found in Spam.

## What is available

- Database-backed authentication, role checks, product and stage configuration, demo-account inventory, customer records, support requests, notifications, and administrator review screens.
- One-time email verification at registration and password recovery. Sign-in after verification uses the password only. Codes expire after ten minutes, are single-use, and allow five attempts.
- Customer notices for verified registration, password changes, crypto payment status, account assignment, evaluation status, support requests and status changes, and reward review outcomes. Programme fees are intended to be final once paid; payment errors and rights under applicable law go through Support. Assignment email includes the broker, server, login and master password. The sent outbox body is scrubbed, but the recipient's mailbox still holds the credential, so use a unique MT5 password and rotate it before stock reuse.
- Product sizes, prices, and rules come from the [owner-approved 2026-11-18 rulebook](docs/project/FINAL_RULEBOOK_2026-11-18.md). All 17 current offers and 27 stages are published on Neon `development`; archived earlier products retain their own rules. The isolated local test database can still hold the previous version. Future product drafts still require the Super Admin terms-approval flow.
- Customers can buy any published offer through configured direct-wallet USDC or USDT token/network combinations. Admins can create percentage or fixed-amount codes from **Admin → Discount codes**; a 100% reduction creates a real $0 order without a wallet transfer. Checkout reserves matching verified stock if available; a confirmed paid or complimentary order without stock waits for preparation. The server checks the confirmed transfer's token, network, destination, amount and applicable sender-matching evidence before assignment. Ongoing monitoring starts at assignment, and a fresh post-assignment MT5 snapshot activates the evaluation when checks pass.
- MT5 credentials are encrypted at rest and sent to the assigned customer's verified email. After delivery, the outbox copy is scrubbed; the customer's mailbox remains a credential store.
- The local monitoring agent previously verified registered demo accounts through the installed MT5 terminal. Verified unassigned stock is idle; assigned accounts receive recurring balance, equity, position, deal, and heartbeat reports. The agent places no trades. Its Python connection timeout is three minutes to accommodate a cold MT5 startup after a PC restart.
- Customer and administrator screens use persisted records and show explicit empty or unavailable states instead of invented figures.
- The admin operations overview brings sale-ready demo stock, local MT5 agent heartbeat, direct-wallet readiness, paid orders waiting for stock, and customer email delivery into one operations view without exposing secret values.

## Verification still needed before customer operation

- The new daily opening-equity, trailing overall, qualifying-day, consistency and inactivity decisions pass focused tests. They still need a supervised end-to-end run against fresh MT5 snapshots and controlled demo trade history before use with customers.
- The public receiving wallet address is configured. One funded BNB Smart Chain transfer reached order fulfillment, stock assignment and MT5 activation on 29 November. Two other transfers remain disputed; other enabled token/network paths need controlled verification. Never put a seed phrase or private key in VORNIX. Public chain readers may be unavailable and network gas still applies. See [payment architecture](VORNIX_PAYMENT_ARCHITECTURE.md).
- Reward transfers, live trading capital, and public launch remain disabled pending separate decisions and legal/compliance review.
- Real demo trading triggered an automatic daily and overall loss breach and notices. A real stage pass and next-stage account assignment, sustained multi-account monitoring, and a fresh buyer's inbox receipt remain unverified. Strategy-method bans and the advertised per-market leverage schedule cannot be inferred or enforced from ordinary MT5 reports alone.
- Legal and compliance review is required before any public launch.

These limits are reflected in the interface and API responses. VORNIX does not claim to provide live funded capital or guaranteed payouts.

## Checks

```powershell
pnpm.cmd test
pnpm.cmd test:agent
pnpm.cmd typecheck
pnpm.cmd lint
pnpm.cmd exec prisma validate
pnpm.cmd build
pnpm.cmd test:e2e
pnpm.cmd audit --audit-level=high
```

For Neon development, `pnpm.cmd db:neon:status` checks migration reachability without writing; `pnpm.cmd db:neon:migrate` applies reviewed migrations. For local PostgreSQL, `pnpm.cmd db:local:migrate` applies pending migrations and `pnpm.cmd db:local:status` checks them. Backups are created with `pnpm.cmd db:local:backup` and verified with `pnpm.cmd db:local:backup:verify`; verification restores to a temporary local database. Do not use `prisma migrate reset` on a database containing data.

Database changes should be added as Prisma migrations and applied to the intended development database with its matching migration command. A direct `db push` shortcut is intentionally not provided.

## Project map

- `src/app/` — public pages, customer and administrator experiences, and API routes
- `src/lib/` — authentication, product rules, inventory, evaluation lifecycle, risk, and monitoring services
- `prisma/schema.prisma` and `prisma/migrations/` — PostgreSQL data model and additive migrations
- `agent/` — local Windows MT5 monitoring proof of concept
- `docs/project/BUSINESS_DECISIONS.md` — approved and pending business decisions
- `docs/project/QA_REPORT.md` — latest verification and known limits
- `docs/checkpoints/` — dated implementation checkpoints
