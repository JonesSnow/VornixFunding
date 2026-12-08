# VORNIX local MT5 agent

This is a sequential Windows proof of concept for the VORNIX demo-account monitor. It uses the MetaTrader 5 Python integration to communicate with the installed MT5 terminal; it does not use a broker API. The agent checks each account's actual login, server, demo mode, currency and leverage before submitting a snapshot. It sends account data, open positions and deduplicated deal history to the local VORNIX backend.

The backend queue contains only accounts awaiting their first verification and accounts already assigned to traders. Once stock passes its first check, it remains idle and is excluded from repeated MT5 logins. A payment reservation also stays out of the queue; confirmed payment and assignment start recurring monitoring. The agent independently skips unexpected account statuses, and the first fresh assigned-account snapshot is required for automatic activation. The monitor's maintenance call retries paid orders and passed-stage handoffs when matching verified stock becomes available after an earlier assignment attempt failed.

## Run locally

1. For normal operation, double-click `D:\VORNIX\Start-VORNIX.cmd`. It opens separate website, MT5 monitor, Telegram (when configured), and status consoles, and starts the terminal if needed. The steps below are manual fallbacks. The agent defaults to `http://127.0.0.1:3000`; set `VORNIX_API_URL` to the running app's loopback URL when it uses another port (for example, `http://127.0.0.1:3002`). Remote hosts are rejected.
2. In the administrator inventory, register an existing MT5 demo account and queue verification.
3. In a separate PowerShell window, create an isolated Python environment and install `agent/requirements.txt`.
4. Run `agent/agent.py` with that environment. The agent reads its API key from `.local-vornix/monitoring-agent.key`; never paste that key into a command or commit it.
5. Keep the MT5 terminal installed and available at the configured path. Set `METATRADER5_TERMINAL` or `VORNIX_AGENT_POLL_SECONDS` in the agent process environment only when needed.

## Run the agent checks

From the project root, run `pnpm.cmd test:agent`. These tests use a simulated MT5 terminal and do not connect to an account or place trades. The suite uses Python's standard library; installing the MT5 package is not required to run the tests.

The agent runs one account at a time to avoid terminal session conflicts. It reads deals from the last saved MT5 snapshot or the broker-reset confirmation, whichever is later, and replays the previous five minutes. The backend deduplicates by MT5 deal ticket and excludes pre-reset deals from the new inventory verification. The agent passes Unix timestamps to MT5 so Windows time-zone settings cannot shift the requested range. The first history scan covers up to five years, subject to broker availability.

The agent sends up to 500 deals per request and waits for every history batch to be acknowledged before sending the account snapshot. If a batch fails, the next cycle reads from the last saved snapshot again. Previously accepted deals are safe to replay. A snapshot still has to arrive within the 90-second monitoring freshness window for risk checks to run. Closed deal history cannot reconstruct floating equity that MT5 did not report while the PC was offline.

The monitor reports a fresh processing heartbeat every 15 seconds while MT5 is checking an assigned account, including during a slow broker login or large history upload. This heartbeat shows that the Windows process is active. The account's own snapshot and risk calculation are updated only when the full MT5 report succeeds.

Only one local agent process may control the MT5 terminal at a time. Starting a second copy exits with an informational message; Windows releases the lock automatically when the running process stops, so the lock file does not need manual cleanup.

## Verification status

The dated entries below describe what was known at each checkpoint. For current payment, email, stock and launch status, use the project README and release-readiness report; later tests supersede older statements below.

On 2026-11-14, a read-only attach-only check using `agent/.venv` connected to the installed terminal and reported `XMGlobal-MT5 10`, DEMO mode, USD 5,000 balance, and 1:1000 leverage. It did not print the login number, read positions or deals, or place a trade. This confirms the terminal connection only.

On 2026-11-15, a fresh read-only attach confirmed the configured demo identity and server. Position and five-year deal-history reads succeeded (**0 open positions, 2 deals**); no trade was placed. This still does not verify VORNIX inventory registration, agent authentication to the app, or snapshot ingestion.

On 2026-11-16 at 07:22 UTC, a fresh local-agent sweep processed all three then-registered Neon development stock records ($5K, $10K, and $50K). Each live login matched the registered account and server; all were DEMO, USD, 1:1000 leverage, connected, and had exact starting balances of $5,000, $10,000, and $50,000. The database showed all three `AVAILABLE` with `HEALTHY` monitoring and fresh snapshots; the complete heartbeat reported 3 accounts checked and 0 errors. No trade was placed at this checkpoint. Later controlled complimentary and funded orders proved assignment and monitoring. Do not share MT5 passwords in chat; the current assignment flow sends credentials to the verified customer's email by owner decision.

After a PC restart, the first MT5 Python attach exceeded the former 60-second timeout and returned `-10005` (IPC timeout); it succeeded with a 180-second timeout after the terminal finished loading. The monitor now allows three minutes for `mt5.initialize`. Start MT5 and wait for a connected demo session before starting the agent. Its first checks can take a few minutes; the sweep then recovers normally.

The agent logs fixed error categories and never writes passwords to logs. VORNIX encrypts stored credentials and releases them only to the local monitoring agent. Use demo credentials only.
