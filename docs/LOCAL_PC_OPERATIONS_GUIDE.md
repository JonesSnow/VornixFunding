# Run VORNIX from this Windows PC

**Purpose:** the owner runbook for running VORNIX from this Windows PC during the initial, pre-server phase. It explains what starts on the PC, what remains online, how to start the website and MT5 monitor after a shutdown, how to check them, and how to stop them safely. Keep this file with the project so it is available after a restart.

## The short version

After signing in to Windows and connecting to the internet, open the **VORNIX** folder on your desktop and double-click **01 Start Everything**. The existing desktop **Start-VORNIX** shortcut or `D:\VORNIX\Start-VORNIX.cmd` does the same thing. From PowerShell:

```powershell
Set-Location D:\VORNIX
.\Start-VORNIX.cmd
```

One double-click opens separate visible CMD windows for **Website and backend logs**, **MT5 account monitoring logs**, **Telegram community logs** when configured, and **Live operational status**. The launcher waits for the website and database before opening the monitor. It detects windows it already started and leaves them running on a second double-click. Each service window retries that service after an error. The monitor opens MT5 if needed. Keep the service windows open while operating VORNIX. The status window can be closed without stopping the website or monitor.

The temporary **01 Start Everything** CMD window normally closes after opening the service windows. If it remains open with red timeout text, check the **Live operational status** window. If that window now says the website, database and MT5 monitor are healthy, the red text is from the earlier startup attempt and the temporary window can be closed; keep the service windows open. If status is unhealthy, read the website and monitor windows before retrying the launcher.

The desktop folder also contains individual shortcuts to reopen the website, monitor or status window. Those shortcuts point to the corresponding `.cmd` files in `D:\VORNIX`; they contain no credentials. If the desktop folder is missing, run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\install-desktop-shortcuts.ps1` from `D:\VORNIX`. The installer keeps any existing shortcut with the same name.

Run the launcher after every Windows restart. The email outbox, customer and admin pages, checkout, and risk processing use the website process. Neon starts independently. If this PC sleeps or loses connectivity, monitoring is interrupted until the PC and connection recover.

## What runs where

| Part | Runs on | What it does | Must it be started separately? |
|---|---|---|---|
| VORNIX website and backend | This PC | Public pages, customer/admin areas, APIs, orders, account records and evaluation rules | No; the launcher starts it. `pnpm.cmd dev --port 3002` is a manual fallback. |
| MT5 desktop terminal | This PC | Provides the desktop connection used to inspect demo accounts | No; the launcher opens it if needed. Confirm it connects before relying on monitoring. |
| Python MT5 monitor | This PC | Logs in once to verify newly added stock; starts recurring snapshots only after a customer receives an assigned account. | No; the launcher starts it. `agent\agent.py` is a manual fallback. |
| PostgreSQL data | Neon `development` online | Stores VORNIX users, products, inventory, monitoring, orders and other records | No local database service is needed for the current setup |
| Email | Gmail SMTP through the VORNIX app | Sends verification and customer/administrator notices; records delivery attempts in the email outbox | No separate email window or script |
| Risk checks and progression | VORNIX backend | Processes account snapshots received from the monitor and applies configured evaluation rules | No separate risk-engine script |
| Crypto payments | Direct owner wallet + public chain readers in the website | Checkout offers verified stablecoin/token-network combinations only; BNB Smart Chain USDT is explicitly identified as Binance-Peg BSC-USD | Availability depends on the public receiving wallet address and the configured chain readers |

The website/backend and MT5 monitor run on this PC. The database currently remains in Neon `development` online, so the PC needs internet access. The monitor reads account data; it does not place trades. The app binds to `127.0.0.1`, so it is available only on this PC for owner setup and controlled testing. Customers on other devices cannot visit this address. A public customer launch requires secured internet hosting and HTTPS; do not expose the development server directly to the internet.

## Before starting after a shutdown

1. Sign in to the same Windows account that has `D:\VORNIX`, MT5, and the agent's Python environment.
2. Connect the PC to the internet. The current app uses Neon `development`; without the internet it cannot reach its database.
3. Open MetaTrader 5 from the Start menu. Confirm the terminal finishes loading and shows a connected **demo** account. The first monitor connection after a cold start can take up to three minutes.
4. Keep Windows awake while monitoring is required. For long sessions while plugged in, use **Settings → System → Power & battery → Screen and sleep** and prevent the PC from sleeping. A sleeping or shut-down PC stops MT5 monitoring and the website.
5. Do not overwrite `.env.local`. It contains private configuration and the existing database connection. The checked setup selects `VORNIX_DATABASE_MODE=neon` and `NEON_BRANCH=development`.

## Start VORNIX

### 1. Manual fallback — start the website

Open PowerShell and run:

```powershell
Set-Location D:\VORNIX
pnpm.cmd dev --port 3002
```

Leave this window open. Startup checks the Neon development migration status before launching Next.js; it does not automatically apply Neon migrations. Wait for Next.js to report it is ready.

Open these addresses in a browser on this PC:

- Website: [http://localhost:3002](http://localhost:3002)
- Public offers: [http://localhost:3002/public/products](http://localhost:3002/public/products)
- Sign in: [http://localhost:3002/public/login](http://localhost:3002/public/login)
- Admin overview: [http://localhost:3002/admin/dashboard](http://localhost:3002/admin/dashboard)
- Admin accounts/stock: [http://localhost:3002/admin/accounts](http://localhost:3002/admin/accounts)
- Admin monitoring: [http://localhost:3002/admin/monitoring](http://localhost:3002/admin/monitoring)

Use the existing verified Super Admin account for administrator access. Routine sign-in is email and password; it does not require an OTP each time. Do not run the administrator bootstrap command during normal startup.

### 2. Manual fallback — start the MT5 monitor

Open a **second** PowerShell window. Run:

```powershell
Set-Location D:\VORNIX
$env:VORNIX_API_URL = 'http://127.0.0.1:3002'
& .\agent\.venv\Scripts\python.exe .\agent\agent.py
```

Keep this window open. The agent reads its private authentication key from `.local-vornix`; you do not need to copy a key into PowerShell. It works through the account queue sequentially. A newly added account is logged in once for identity, demo mode, currency, leverage, and exact starting-balance verification. When that succeeds, the account sits idle in available stock and is removed from the agent queue. When payment is confirmed, VORNIX assigns that verified account or queues preparation if none is ready, then adds the assigned account to recurring monitoring. Its first fresh assigned-account snapshot is checked for automatic evaluation activation. The first check after a restart can take several minutes.

Only one agent may control the MT5 terminal at a time. If a second launch reports that another instance is active, close the extra PowerShell window and leave the original monitor alone. Never delete its lock file to start a second copy.

### 3. Check that all parts are ready

Open another PowerShell window and run one read-only check:

```powershell
Set-Location D:\VORNIX
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\check-local.ps1
```

The command shows the website, database, MT5 monitor, and verified stock counts without displaying account passwords or private settings. It exits with a warning if a required part is unavailable. When verification has finished and no account is assigned, the expected readings are:

- Website/monitoring API: `status` is `healthy`.
- Database: `connected`.
- Agent: `HEALTHY`, a recent heartbeat, `accountsMonitored: 0`, and `errorCount: 0` while no account is assigned.
- Available inventory: the actual verified stock count. On 30 November the development check showed six Beginner `$5K` and one Beginner `$10K`; this changes as accounts are assigned or held for reset.

On first setup, `SYNCHRONIZING` may appear while newly added accounts receive their one-time verification. Wait for that check, then run the health check again. In **Admin → Accounts**, confirm each stock account says **Verified · monitoring starts on assignment**, is a demo account, and has an initial balance matching its registered size. Idle stock is not expected to have a fresh heartbeat. Once an account is assigned, it joins recurring monitoring and the monitored count rises accordingly.

## Normal daily use

**Reusing a demo account:** Close the prior evaluation or finish its stage, reset its balance to the listed size, close positions and rotate its password in MT5. In **Admin → Accounts**, update the saved password, then choose **Reassign & verify** for the old assignment. Wait for the agent to confirm login and balance before offering the stock. Prior trading records stay attached to the old evaluation; they cannot be erased from MT5.

When a hard breach is recorded or confirmed, VORNIX closes the assignment, alerts verified administrators by email and notifies the trader. The customer already received the MT5 password by email, so the administrator must rotate it through the broker or terminal to revoke access. A passed stage also closes the old assignment and alerts administrators to reset it, while allocation looks for a fresh matching verified demo. A final-stage pass enters the simulated funded phase; this handoff still needs a controlled live test.

1. Keep MT5 available and the VORNIX console open.
2. Start the day by checking **Admin → Monitoring** and **Admin → Accounts**. Confirm the heartbeat is recent and the expected account sizes are available. A healthy agent with `accountsMonitored: 0` is normal while all stock remains unassigned.
3. Use **Admin → Accounts** to add stock. The agent must complete the initial MT5 login and verify broker/server identity, demo mode, currency, leverage, and exact starting balance before the account becomes available. Idle stock receives a health check every 48 hours, without continuous trade monitoring. Queue another verification after credentials or account registration change.
4. Assigned accounts run in a continuous sequential rotation with **at least 5 seconds** between the starts of MT5 login attempts. A slow login, data sync or risk check can extend the gap. Each account is revisited once per full rotation. Ten queued accounts take at least 50 seconds plus login and processing time. New stock awaiting its one-time verification shares the terminal queue. Snapshots become stale after 90 seconds; measure real cycle time before adding enough accounts to approach that limit. Admin → Monitoring and `scripts/check-local.ps1` expose freshness gaps. Risk checks run when each fresh report arrives, but an intracycle equity dip may not be observed. Increase terminal capacity or limit assigned volume before promising a shorter detection interval. Idle verified stock, closed assignments and payment reservations stay out of the recurring queue.
5. Use **Admin → Email delivery** under Customer care to review or retry messages that are pending or failed. The SMTP-enabled website automatically drains due email messages and retries them every 30 seconds; no standalone email-worker window is needed. The queue uses atomic database claims so multiple app processes do not send the same message twice.
6. Use the public catalogue to review the published offers and their account sizes/rules.
7. In **Admin → Payments**, check disputed direct-wallet payments. A transfer found after its quote closed remains separate from the failed order, shows its on-chain ID and review reason, and queues customer and administrator review emails. Follow up through the verified support process; no account is assigned automatically and the payment state cannot be overridden manually.

### Current purchase and customer limits

- The catalogue keeps a purchase link for every published offer, even when verified stock needs preparation. The public EVM receiving address is configured in the private development environment. Checkout offers configured, verified USDC and USDT token/network combinations and displays the exact destination and amount. Never enter a seed phrase or private key. The scanner checks token, amount, network and confirmed receipt before assignment; ambiguous transfers go to administrator review. Exchange withdrawals may not supply the sender evidence needed for automatic matching.
- VORNIX charges no payment provider fee; the customer still pays the chain's gas fee. One controlled USDT payment on BNB Smart Chain reached fulfillment and assignment on 29 November; other enabled token/network paths still need funded proof. A paid order without ready stock waits in the admin preparation queue; do not promise immediate access. The website's background checker and the agent's maintenance call reconcile pending quotes while this PC is running. The agent's maintenance call also retries a bounded set of orders with completed payments against already verified stock after a temporary assignment failure, and retries pending paid stage handoffs when fresh matching stock becomes available.
- This PC-only address is not a public website. Do not collect real customer payments through this local development setup.
- VORNIX currently uses simulated MT5 demo evaluations. It does not provide live trading capital or automatic reward/payout transfers.
- Risk calculations and progression are part of backend processing when fresh MT5 snapshots arrive. They are not a separate script. Database lifecycle tests use synthetic reports; outcomes from an actual trader's live evaluation still need controlled verification before relying on them for business decisions.

## What each project command is for

| Command | When to use it | Notes |
|---|---|---|
| `.\Start-VORNIX.cmd` | Normal startup after signing in to Windows | Opens website/backend, MT5 monitor, Telegram when configured, and live status windows. A second run detects the active services. |
| `.\Close-VORNIX.cmd` | One-click shutdown | Closes the VORNIX website, monitor, Telegram and status windows. Leaves the MT5 desktop terminal and Neon data alone. Use `Close-VORNIX.cmd -Preview` to list matched windows without closing them. |
| `.\Website-VORNIX.cmd` | Reopen only the website/backend log window | Checks the configured Neon development migrations before starting the local website. |
| `.\Monitor-VORNIX.cmd` | Reopen only the MT5 monitor log window | Waits for the website/database, then checks inventory and assigned accounts. The agent lock prevents a second MT5 controller. |
| `.\Status-VORNIX.cmd` | Reopen only the live status window | Read-only health and inventory check every 30 seconds. It is safe to close independently. |
| `pnpm.cmd dev --port 3002` | Every time the website is stopped or Windows restarts | Starts the local Next.js app and checks the configured Neon development database. |
| `$env:VORNIX_API_URL='http://127.0.0.1:3002'; & .\agent\.venv\Scripts\python.exe .\agent\agent.py` | Every time the monitor is stopped or Windows restarts | Run from `D:\VORNIX`, in its own PowerShell window, after MT5 and the website are ready. This avoids PowerShell script policy issues. |
| `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\check-local.ps1` | After starting the website and monitor, and whenever you want a health check | Shows service health and verified stock. Read-only; does not change accounts or orders. The policy setting applies only to this child process. |
| `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\agent\setup.ps1` | One-time setup only, if `agent\.venv` is missing or broken | Creates an isolated Python environment and installs the pinned MT5 package. Internet access is required. It is already present in the checked setup. |
| `pnpm.cmd install` | Only if Node dependencies are missing or damaged | Run from the project root. It is not a normal restart step. |
| `pnpm.cmd db:neon:status` | Read-only migration check if the app reports a database/schema issue | Neon development only. Do not use a migration as a fix for an internet outage. |
| `pnpm.cmd db:neon:backup` | Before an intentional Neon development schema change | Creates a seven-day copy-on-write backup branch after verifying the linked development endpoint. It is not needed at every startup. |
| `pnpm.cmd db:neon:migrate` | Only after a reviewed schema change is intentionally ready for Neon development | Applies migrations. It is not a normal startup command. Never use it against production. |
| `pnpm.cmd db:local:start` / `pnpm.cmd db:local:stop` | Only if deliberately switching to the separate local PostgreSQL setup | Normal VORNIX startup uses Neon development, not local PostgreSQL. Local and Neon data are separate. |
| `pnpm.cmd db:local:backup` / `pnpm.cmd db:local:backup:verify` | Only for local PostgreSQL data | These do not back up Neon. |
| `pnpm.cmd admin:bootstrap` | Initial setup of a database with no Super Admin | Not needed for the existing Neon development administrator. It promotes a verified user after password verification; it does not create or reset a password. |
| `pnpm.cmd test`, `pnpm.cmd test:agent`, `pnpm.cmd test:e2e` | Development/QA work | These are checks, not services needed for daily operation. E2E may start an isolated test database. |
| `pnpm.cmd build` then `pnpm.cmd start --port 3002` | Optional local production-mode review | Stop the development server first. This still binds to this PC and is not a public deployment. |

There is no separate command to start email, risk calculations, the admin dashboard, inventory APIs, or the public catalogue. Those are served by the website process. Do not run `prisma migrate reset`, delete `.local-vornix`, seed the catalogue, or switch to `db:local:*` for an ordinary Windows restart.

## Stop safely

1. Double-click **05 Close Everything** in the desktop VORNIX folder, or run `D:\VORNIX\Close-VORNIX.cmd`. This closes the VORNIX service windows, including Telegram and live status. You can still stop each window individually with **Ctrl+C**.
2. Close MT5 if you no longer need the terminal.
3. Shut down or restart Windows normally.

Neon data is not deleted when the PC shuts down. At the next Windows sign-in, repeat the startup order. Do not reinstall dependencies, create another admin, seed the offers, or rerun migrations just because the PC restarted.

## If something does not start

| What you see | What to do |
|---|---|
| `EADDRINUSE` on port 3002 | The app may already be running. Open `http://localhost:3002` first. If it opens, keep using that instance; do not start a duplicate. |
| Website does not open | Check the **Website and backend logs** CMD window and confirm Next.js reported it was ready. Confirm you used `localhost:3002`. |
| Neon or Prisma `P1001` connection error | Check internet access, wait briefly, and retry. Do not reset data or run migrations to repair a network outage. |
| Startup says Neon migrations are pending | Stop and review the migration status with the project maintainer before applying anything. Migration is not part of normal startup. |
| Monitor cannot reach the API | Confirm the website is ready on port 3002. Stop the monitor with Ctrl+C and restart it using the command above. |
| Monitor says another instance is active | Close only the duplicate window. Find and keep the existing monitor; do not delete lock files. |
| Agent is `SYNCHRONIZING` | Wait for its sweep to finish and check health again. A full sweep can take several minutes. |
| MT5 IPC timeout or disconnected account | Open MT5, wait for the demo terminal to connect, then stop and restart the monitor. Allow up to three minutes for the initial terminal connection. |
| An account is missing from available stock | In Admin → Accounts, check broker/server/login, demo mode, USD currency, correct starting balance, credentials, and latest snapshot. Requeue verification after correcting the record. Never paste the password into chat. |
| Python setup reports `py.exe` is missing | Install the Windows Python Launcher, then from the project folder run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\agent\setup.ps1` once. |
| Email is pending or failed | Check SMTP setting names in `.env.local` without sharing their values, restart the website after any configuration change, then retry from Admin → Customer care → Email delivery. |
| Checkout says receiving wallet setup is required | The owner has not filled `DIRECT_WALLET_ADDRESS` with a public EVM address in `.env.local`, or the app has not restarted since the change. Do not mark an order paid manually. |
| A USDC network is unavailable | The two public chain readers for that network did not pass the health check. Check internet access or try another listed network. Keep uncertain payments pending for reconciliation. |

## Data, backups, and account safety

- The current VORNIX records are in Neon `development`. PC shutdown stops the website and monitor but does not stop Neon. No local PostgreSQL start/stop command backs up Neon.
- A daily Windows task named `VORNIX-Neon-Development-Backup` runs at 03:00 local time, or after the next sign-in if Windows missed the scheduled time. It runs only when this Windows user is signed in. Check its result in Task Scheduler and `.local-vornix/backups/neon-backup-status.log`. Run `pnpm.cmd db:neon:dump` for a manual copy. This uses portable PostgreSQL 18 tools under `.local-vornix/tools/postgresql18`, not the installed local PostgreSQL 17 server. The dumps stay on this PC in the user-restricted `.local-vornix/backups` folder; they are not off-site backups. Confirm the latest archive is nonzero and the task succeeded before relying on it. Do not delete older copies until a restore has been tested.
- A Neon backup/restore procedure for production has not been verified. Before business use, set up and test the recovery plan for the database that will actually hold business records. Keep a separate encrypted copy of essential records; never copy `.env.local` or private keys into an unprotected folder.
- MT5 account passwords have previously been shared in this project conversation. Rotate those demo passwords in MT5, then securely update each VORNIX inventory record before relying on those accounts. Use unique passwords per account.
- Admin → MT5 inventory → View passwords shows the latest saved password and earlier saved versions for any account, including assigned accounts. Only Admin and Super Admin can reveal them; each reveal is audited. Passwords replaced before the credential-history migration cannot be recovered. Close the dialog when finished.
- Keep `.env.local`, `.local-vornix`, and `agent\.venv` private and on this PC. Do not include them in screenshots, chat, email, backups without encryption, or Git commits.
- Keep only a public receiving address in VORNIX. Never store a wallet seed phrase or private key. The customer and administrator refund write workflows are closed; payment errors and applicable legal rights go through Support.
- Do not bind the local development server to the network or expose it directly to the internet. Public operation needs a separate deployment and security review.

## Point-in-time check for this manual

After the 2026-11-17 Windows restart, the website and monitor were restarted and `scripts/check-local.ps1` reported database connected, agent healthy with zero errors and zero assigned accounts monitored, and three verified Beginner accounts ready for sale. The command also correctly returned an unavailable warning for an unused port. An open MT5 process was observed; no account login or trade was attempted in this restart check. Run the command each time the services start because these readings can change.

On 2026-11-16 at 12:43 UTC, the local website on port 3002 responded, Neon was connected, and inventory showed one available account at each of `$5K`, `$10K`, and `$50K`. The agent was `HEALTHY` with 0 accounts monitored and 0 errors because all three accounts were idle in stock. Run the health commands above each time you start it; the monitored count changes when accounts are assigned.
