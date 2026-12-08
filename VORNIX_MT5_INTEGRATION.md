# VORNIX MT5 INTEGRATION

> **Current architecture:** a local Windows Python agent connects to the installed MT5 desktop through the MetaTrader5 Python integration. The Expert Advisor proposal below is historical and was not implemented. See [the master specification](docs/specification/VORNIX_MASTER_SPECIFICATION_SOURCE_2026-11-13.txt) and [agent README](agent/README.md).

**Status:** MT5 demo terminal attach-only check verified; inventory registration and snapshot ingest remain outstanding.
**Updated:** 2026-11-14

## Current implementation

- The Windows agent uses the installed MT5 desktop and Python MetaTrader5 package; VORNIX does not replace it with a broker API or an Expert Advisor.
- For each queued account, the agent supplies that account's login, password and server to `mt5.initialize()` and then verifies the returned identity and demo mode. The official API supports these account parameters during initialization; the flow is covered by mocked agent tests.
- The agent works through registered accounts one at a time, verifies MT5 login/server/demo identity, gathers balance/equity, open positions and deal history, and sends monitoring snapshots and heartbeats to the local VORNIX backend.
- The backend verifies identity and demo mode, stores source timestamps, rejects snapshots older than 90 seconds or ahead of the local clock, and marks old healthy states as `STALE`. Account allocation and activation require a fresh verified snapshot.
- The agent's 14 mocked Python tests pass. A read-only attach-only check verified the installed MT5 terminal is connected to the expected XM demo server and reports demo mode, USD currency and a 5,000 balance. No trades were placed. The queued-account login and monitoring ingest still require an inventory record and successful snapshot.
- The observed Python package/terminal versions are `5.0.6231` and `5.0.0.6295`; this difference is recorded but is not a confirmed cause of the IPC failure.

---

## Historical Expert Advisor proposal (not implemented)

The following sections preserve an earlier design exploration. They are not current requirements or a work plan.

---

## 1. The Core Problem

MT5 terminals do **not** expose a general-purpose remote API for arbitrary demo accounts. There is no "call MT5 from our server and read this account's balance" endpoint. Therefore the traditional "poll the broker API" architecture is **not viable**.

## 2. Rejected Alternative: Push Model via Expert Advisor

An **Expert Advisor (EA)** is a program that runs *inside* the MT5 terminal on the machine connected to the broker. It has full access to the terminal's trading data. We ship a small EA that runs continuously inside each assigned MT5 account and **pushes** data to our backend over HTTPS/WebSocket.

```
┌────────────────────┐         ┌────────────────────┐     ┌──────────────┐
│  Trader's MT5       │  HTTPS  │  VORNIX Collector  │────▶│  PostgreSQL  │
│  Terminal + EA      │───────▶│  (ingest + validate)│     │  (Prisma)    │
│  (balance, equity, │         │                    │     │              │
│   trades, ticks)    │         │                    │     │              │
└────────────────────┘         └────────────────────┘     └──────────────┘
```

### Data flow

1. **On trade open:** EA detects `OnTrade` event → sends `{action:"trade_open", ticket, symbol, volume, price, sl, tp, type, time}`.
2. **On trade close:** EA detects `OnTrade` event → sends `{action:"trade_close", ticket, profit, swap, commission, close_price, close_time}`.
3. **Periodic heartbeat (e.g., every 30s):** EA sends `{action:"heartbeat", balance, equity, free_margin, open_positions, server_time}`.
4. **On account info change:** EA sends updated balance/equity.
5. **On terminal close:** EA sends a final disconnect event; the collector marks the account offline.

## 3. EA Installation and Configuration

### 3.1 Distribution
- EA compiled as `.ex5` (protected binary) or provided as source `.mq5` for broker compliance.
- Delivered via secure customer dashboard download or email with unique per-account configuration.

### 3.2 Configuration per account
Each EA instance receives a unique configuration file or input parameters:
```
AccountID: <UUID>
CollectorURL: https://collector.vornix.example.com/ingest
HMACSecret: <per-account secret, 256-bit>
HeartbeatInterval: 30 (seconds)
ReconnectDelay: 5, 10, 30, 60 (exponential backoff)
Timeout: 10s (HTTP request timeout)
```

### 3.3 Account identity verification
- When the EA starts, it reads the MT5 account number (`AccountInfoInteger(ACCOUNT_LOGIN)`) and server name.
- It sends a `register` payload containing: account number, server, terminal ID (unique per MT5 instance), and a hash of the broker credentials (never the credentials themselves).
- The collector verifies this matches the expected assignment in our database. Mismatch = rejection and alert.

## 4. Authentication (Detailed)

Each EA carries a unique per-account secret that never appears in logs or frontend responses.

```
Header: X-VORNIX-ACCOUNT: <account_id>
Header: X-VORNIX-SIGNATURE: HMAC-SHA256(payload, secret)
Header: X-VORNIX-Timestamp: <unix_ms>
Header: X-VORNIX-TERMINAL: <terminal_id_hash>
Body: JSON payload
```

- **Replay protection:** Reject messages older than 5 minutes (timestamp window).
- **Signature verification:** Server recomputes HMAC with the account's stored secret and compares (constant-time compare).
- **Terminal binding:** `X-VORNIX-TERMINAL` binds the EA to a specific MT5 terminal instance. Multiple terminals for the same account = alert for potential account sharing.
- **Secret rotation:** Admin can regenerate; old secret valid for a 24-hour grace window.
- **Never** transmit the broker login/password to our backend. The EA already lives inside the terminal; it only needs the VORNIX secret, not the broker credentials.

## 5. Duplicate Event Handling

- Every trade event includes the broker's native ticket number (unique per position).
- Collector maintains a recent-event cache (last 10,000 events per account) keyed by `(account_id, ticket, action)`.
- On `trade_open` or `trade_close`: if ticket+action already seen within the cache window → drop as duplicate, log for audit.
- On `heartbeat`: naturally idempotent (latest state wins); deduplicate by timestamp within 1 second.

## 6. Missing Heartbeat Handling

- Expected heartbeat interval: 30 seconds (configurable).
- **Missed 1 heartbeat (30s):** Mark account `degraded`; continue monitoring.
- **Missed 2 heartbeats (60s):** Mark account `unreachable`; trigger admin alert.
- **Missed 3 heartbeats (90s):** Mark account `offline`; suspend rule evaluation (no drawdown checks while blind); flag for manual review.
- On reconnect: EA sends a `heartbeat` with current state; collector backfills any gap if the terminal has local history (MT5 stores recent history).

## 7. Stale or Manipulated Data Detection

| Check | Method |
|---|---|
| **Timestamp drift** | Reject if `server_time` differs from collector time by > 60 seconds. |
| **Equity/balance jumps** | Flag if equity changes > 20% in one heartbeat without a corresponding trade event. |
| **Impossible values** | Reject negative equity, equity > balance + 10× starting balance, etc. |
| **Terminal ID changes** | If `X-VORNIX-TERMINAL` changes mid-session → alert (possible account sharing). |
| **Sequence gaps** | Each payload includes a monotonically increasing sequence number per session. Gaps = potential data loss or tampering. |
| **Cross-check with broker statements** | Periodic (daily) admin reconciliation against broker-provided statements (manual or API if available). |

## 8. Terminal Disconnect and Restart Recovery

### 8.1 Graceful disconnect
- EA receives `OnDeinit` (reason: close, reinit, chart close).
- Sends `disconnect` event with reason and final state.
- Collector marks account `offline`, preserves last known state.

### 8.2 Crash / power loss / network failure
- No `disconnect` event received.
- Detected via missing heartbeats (see §6).
- Collector marks `unreachable` → `offline` after timeout.

### 8.3 Restart recovery
1. Trader restarts MT5 terminal → EA loads → reads configuration.
2. EA sends `register` with account number, server, terminal ID.
3. Collector verifies assignment. If valid:
   - EA requests recent history from MT5 (`HistorySelect` for last 24h).
   - EA replays any missed `trade_close` events (with original timestamps).
   - EA sends current `heartbeat` with live balance/equity/positions.
4. Collector validates replayed events against ticket cache (deduplication).
5. Rule evaluation resumes from the latest verified state.

### 8.4 Data integrity guarantees
- **At-least-once delivery:** EA retries failed HTTP posts with exponential backoff.
- **Exactly-once processing:** Collector deduplicates by ticket+action.
- **No silent gaps:** Missing heartbeats trigger alerts; replay on restart closes trade-event gaps.

## 9. Monitoring Events

| Event | Trigger | Purpose |
|---|---|---|
| `register` | EA startup | Verify account identity, bind terminal |
| `trade_open` | Position opened | Track open positions, detect prohibited strategies |
| `trade_close` | Position closed | Record closed trades, count qualifying trading days |
| `heartbeat` | Periodic (30s) | Equity/drawdown monitoring, connection health |
| `account_info` | Balance/equity change | Update risk floors |
| `disconnect` | Terminal closed | Mark offline, trigger alert |
| `replay` | Restart recovery | Backfill missed trade_close events |

## 10. Rule Violation Detection

All detection happens **server-side** in `lib/rules/`. The EA only reports raw data.

| Violation | How detected |
|---|---|
| Daily drawdown | Compare equity vs. daily floor each heartbeat |
| Overall drawdown | Compare equity vs. overall floor (static or trailing) |
| Profit target | Check closed-trade equity vs. stage target |
| Martingale/grid | Analyze open-position lot sizes and correlation |
| Excessive frequency | Count trades per unit time |
| Account sharing | Detect multiple terminal IDs / IPs for one account |
| News trading | Detect high-volatility entries around news events (optional) |

**Important:** Detection flags are evidence for administrative review. No customer is auto-banned on a single weak signal.

## 11. Mock Adapter

`lib/mt5/mock.ts` implements the same interface as the real collector, allowing:
- Development without a broker.
- Unit and integration tests.
- End-to-end testing of rule violations and stage transitions.

It is **clearly separated** from the real integration and is never used in production.

## 12. Open Risks (Unresolved)

- **Broker permission:** XM (or alternative) must confirm EA usage is permitted on demo accounts. Unverified.
- **EA reliability:** If the EA crashes or the terminal restarts, data is lost until reconnect. Mitigation: heartbeat-based offline detection + alerting + replay on restart.
- **Latency:** Push is near-real-time, not instantaneous. Rule enforcement may lag by seconds. Mitigation: enforce on close events, not just heartbeats.
- **Trader tampering:** A trader can disable or modify the EA. Mitigation: server-side cross-checks, periodic re-verification, admin review for anomalies.
- **Broker statement reconciliation:** No automated API; requires manual or semi-automated daily reconciliation process.

## 13. Broker Verification Required Before Operational

Before any live account monitoring, the following **must** be verified with the broker (XM or alternative):

1. EA usage is explicitly permitted on demo accounts.
2. No technical restrictions on outbound HTTPS from the EA (some brokers block `WebRequest`).
3. Demo account credentials can be distributed to customers securely.
4. Account numbers and server names are stable identifiers.
5. Historical trade data is accessible via `HistorySelect` for at least 24 hours.
6. Broker provides a sandbox/test environment for EA development.

## 14. Status

**Not operational.** Requires broker confirmation, EA development, and testing against a real authorized demo account before it can be described as connected.
