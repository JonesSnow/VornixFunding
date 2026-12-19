"""Sequential local MT5 desktop monitor for VORNIX demo inventory."""

from __future__ import annotations

import datetime as dt
import errno
import ipaddress
import json
import logging
import math
import os
import platform
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from pathlib import Path

try:
    import MetaTrader5 as mt5
except ImportError:
    mt5 = None


ROOT = Path(__file__).resolve().parents[1]
VERSION = "0.2.0"
NON_TRADING_DEAL_TYPES = set(range(2, 18))
DEFAULT_API = "http://127.0.0.1:3000"
DEFAULT_TERMINAL = r"C:\Program Files\MetaTrader 5\terminal64.exe"
MAX_HISTORY_YEARS = 5
DEALS_PER_BATCH = 500
DEFAULT_LOGIN_INTERVAL_SECONDS = 5
MAINTENANCE_INTERVAL_SECONDS = 30
ACTIVE_HEARTBEAT_SECONDS = 15
MAX_REQUEST_ATTEMPTS = 3
REQUEST_RETRY_BASE_SECONDS = 1
API_REQUEST_TIMEOUT_SECONDS = 60
MT5_INITIALIZE_TIMEOUT_MS = 180_000

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger("vornix-mt5-agent")


def configuration() -> tuple[str, str, str, int, str]:
    api_url = os.environ.get("VORNIX_API_URL", DEFAULT_API).rstrip("/")
    parsed = urllib.parse.urlparse(api_url)
    pinned_remote_host = os.environ.get("VORNIX_AGENT_REMOTE_HOST", "").strip().lower()
    try:
        port = parsed.port
    except ValueError:
        port = -1
    local = parsed.scheme == "http" and parsed.hostname in {"127.0.0.1", "localhost", "::1"} and port is not None and 1 <= port <= 65535
    try:
        ipaddress.ip_address(parsed.hostname or "")
        remote_dns_host = False
    except ValueError:
        remote_dns_host = bool(parsed.hostname and "." in parsed.hostname and not parsed.hostname.endswith((".local", ".localhost", ".internal")))
    remote = (
        parsed.scheme == "https" and bool(pinned_remote_host)
        and parsed.hostname == pinned_remote_host
        and remote_dns_host
        and port in {None, 443}
    )
    if not (local or remote) or parsed.path not in {"", "/"} or parsed.username is not None or parsed.password is not None or parsed.query or parsed.fragment:
        raise RuntimeError("The monitor accepts a loopback URL or a pinned HTTPS VORNIX host only.")

    key = os.environ.get("MONITORING_AGENT_API_KEY", "").strip()
    if remote and not key:
        raise RuntimeError("Remote monitoring requires an explicit monitoring key.")
    if not key:
        key_path = ROOT / ".local-vornix" / "monitoring-agent.key"
        if key_path.is_file():
            key = key_path.read_text(encoding="utf-8").strip()
    if len(key) < 32:
        raise RuntimeError("The local monitoring key is missing or invalid.")

    terminal_path = os.environ.get("METATRADER5_TERMINAL", DEFAULT_TERMINAL)
    if not Path(terminal_path).is_file():
        raise RuntimeError("MetaTrader 5 terminal64.exe was not found at the configured path.")

    poll_seconds = int(os.environ.get("VORNIX_AGENT_POLL_SECONDS", str(DEFAULT_LOGIN_INTERVAL_SECONDS)))
    if not DEFAULT_LOGIN_INTERVAL_SECONDS <= poll_seconds <= 3600:
        raise RuntimeError("VORNIX_AGENT_POLL_SECONDS must be between 5 and 3600.")

    agent_id = re.sub(r"[^a-zA-Z0-9._-]", "-", platform.node())[:128] or "local-windows-agent"
    return api_url, key, terminal_path, poll_seconds, agent_id


def acquire_instance_lock(path: Path | None = None):
    lock_path = path or ROOT / ".local-vornix" / "mt5-agent.lock"
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    handle = lock_path.open("a+b")
    try:
        if os.name == "nt":
            import msvcrt

            handle.seek(0, os.SEEK_END)
            if handle.tell() == 0:
                handle.write(b"\0")
                handle.flush()
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError as error:
        handle.close()
        if error.errno in {errno.EACCES, errno.EAGAIN, errno.EDEADLK}:
            return None
        raise
    return handle


class MonitoringRequestError(RuntimeError):
    """Only the allowlisted transport diagnostics are suitable for the operator console."""


class _NoRemoteRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        return None


def request_json(api_url: str, key: str, method: str, path: str, payload: dict | None = None):
    encoded = json.dumps(payload, separators=(",", ":")).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(
        api_url + path,
        data=encoded,
        method=method,
        headers={
            "Authorization": f"Bearer {key}",
            "Accept": "application/json",
            "Content-Type": "application/json",
        },
    )
    diagnostic = "connection or response unavailable"
    for attempt in range(MAX_REQUEST_ATTEMPTS):
        try:
            # A cloud redirect must never forward the monitoring bearer key to another host.
            open_request = urllib.request.build_opener(_NoRemoteRedirect()).open if api_url.startswith("https://") else urllib.request.urlopen
            with open_request(request, timeout=API_REQUEST_TIMEOUT_SECONDS) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            diagnostic = f"HTTP {error.code}"
            try:
                body = json.loads(error.read(1024))
                code = body.get("code") if isinstance(body, dict) else None
                if isinstance(code, str) and re.fullmatch(r"P[0-9]{4}", code):
                    diagnostic += f", {code}"
            except (ValueError, OSError):
                pass
            finally:
                error.close()
            if error.code != 429 and not 500 <= error.code < 600:
                break
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
            diagnostic = "connection or response unavailable"

        if attempt + 1 < MAX_REQUEST_ATTEMPTS:
            time.sleep(REQUEST_RETRY_BASE_SECONDS * (2 ** attempt))

    raise MonitoringRequestError(f"Local monitoring request failed ({diagnostic}).") from None


def iso_time(epoch_seconds: int | float) -> str:
    return dt.datetime.fromtimestamp(float(epoch_seconds), tz=dt.timezone.utc).isoformat().replace("+00:00", "Z")


def deal_start(history_cursor: str | None, through: dt.datetime) -> dt.datetime:
    if history_cursor:
        try:
            cursor = dt.datetime.fromisoformat(history_cursor.replace("Z", "+00:00"))
            if cursor.tzinfo is None:
                cursor = cursor.replace(tzinfo=dt.timezone.utc)
            if cursor <= through:
                return cursor - dt.timedelta(minutes=5)
        except ValueError:
            pass
    return through - dt.timedelta(days=365 * MAX_HISTORY_YEARS)


def read_positions() -> list[dict]:
    rows = mt5.positions_get()
    if rows is None:
        raise RuntimeError("Could not read current MT5 positions.")
    positions: list[dict] = []
    for row in rows:
        if int(row.type) == int(mt5.POSITION_TYPE_BUY):
            side = "BUY"
        elif int(row.type) == int(mt5.POSITION_TYPE_SELL):
            side = "SELL"
        else:
            raise RuntimeError("MT5 returned an unsupported position type.")
        commission = getattr(row, "commission", None)
        stop_loss = float(row.sl) if row.sl else None
        positions.append({
            "ticket": str(row.ticket),
            "symbol": str(row.symbol),
            "side": side,
            "volume": float(row.volume),
            "openPrice": float(row.price_open),
            "currentPrice": float(row.price_current),
            "stopLoss": stop_loss,
            "riskToStopLoss": position_risk_to_stop_loss(side, str(row.symbol), float(row.volume), float(row.price_current), stop_loss),
            "takeProfit": float(row.tp) if row.tp else None,
            "profit": float(row.profit),
            "swap": float(row.swap),
            "commission": float(commission) if commission is not None else None,
            "openedAt": iso_time(row.time),
        })
    return positions


def position_risk_to_stop_loss(side: str, symbol: str, volume: float, current_price: float, stop_loss: float | None) -> float | None:
    if stop_loss is None:
        return None
    try:
        action = mt5.ORDER_TYPE_BUY if side == "BUY" else mt5.ORDER_TYPE_SELL
        profit_at_stop = mt5.order_calc_profit(action, symbol, volume, current_price, stop_loss)
        if profit_at_stop is None or not math.isfinite(float(profit_at_stop)):
            return None
        # Round up to the account-currency cent so the monitor never understates risk.
        return math.ceil(max(0.0, -float(profit_at_stop)) * 100 - 1e-9) / 100
    except (AttributeError, TypeError, ValueError, RuntimeError):
        return None


def read_deals(history_cursor: str | None, through: dt.datetime | None = None) -> list[dict]:
    through = through or dt.datetime.now(dt.timezone.utc)
    start = deal_start(history_cursor, through)
    # The MT5 binding accepts epoch seconds. Naive datetime inputs depend on the Windows time zone.
    rows = mt5.history_deals_get(math.floor(start.timestamp()), math.floor(through.timestamp()))
    if rows is None:
        raise RuntimeError("Could not reconcile MT5 trade history.")
    deals: list[dict] = []
    for row in rows:
        symbol = str(getattr(row, "symbol", "") or "")
        deal_type = int(row.type)
        if not symbol and deal_type not in NON_TRADING_DEAL_TYPES:
            continue
        deals.append({
            "ticket": str(row.ticket),
            "positionTicket": str(row.position_id) if getattr(row, "position_id", 0) else None,
            "symbol": symbol,
            "entry": str(row.entry),
            "type": str(deal_type),
            "volume": float(row.volume),
            "price": float(row.price),
            "profit": float(row.profit),
            "commission": float(row.commission),
            "swap": float(row.swap),
            "occurredAt": iso_time(row.time_msc / 1_000 if getattr(row, "time_msc", 0) else row.time),
        })
    return deals


def build_heartbeat_payload(
    agent_id: str,
    accounts_monitored: int,
    errors: list[dict[str, str]],
    *,
    queue_error: bool = False,
    in_progress: bool = False,
    report_errors: list[dict[str, str]] | None = None,
) -> dict:
    error_count = len(errors) + int(queue_error)
    status = "ERROR" if error_count else "SYNCHRONIZING" if in_progress else "HEALTHY"
    return {
        "agentId": agent_id,
        "version": VERSION,
        "status": status,
        "accountsMonitored": accounts_monitored,
        "errorCount": error_count,
        "accountErrors": errors if report_errors is None else report_errors,
    }


def submit_heartbeat(api_url: str, key: str, payload: dict) -> bool:
    try:
        request_json(api_url, key, "POST", "/api/monitoring/agent/heartbeat", payload)
        return True
    except MonitoringRequestError as error:
        logger.error("Heartbeat could not be recorded. %s", error)
        return False


def maintain_checkout_reservations(api_url: str, key: str) -> None:
    try:
        result = request_json(api_url, key, "POST", "/api/monitoring/agent/maintenance", {})
        released_count = result.get("releasedCount", 0) if isinstance(result, dict) else 0
        if isinstance(released_count, int) and released_count > 0:
            logger.info("Expired checkout reservation cleanup released %s account hold(s).", released_count)
        wallet = result.get("wallet", {}) if isinstance(result, dict) else {}
        if isinstance(wallet, dict) and wallet.get("fulfilled", 0) > 0:
            logger.info("Direct wallet verification fulfilled %s paid order(s).", wallet["fulfilled"])
        paid_orders = result.get("paidOrders", {}) if isinstance(result, dict) else {}
        if isinstance(paid_orders, dict) and paid_orders.get("fulfilled", 0) > 0:
            logger.info("Paid-order recovery assigned %s account(s).", paid_orders["fulfilled"])
        stages = result.get("stages", {}) if isinstance(result, dict) else {}
        if isinstance(stages, dict) and stages.get("assigned", 0) > 0:
            logger.info("Stage recovery assigned %s fresh demo account(s).", stages["assigned"])
    except RuntimeError:
        logger.warning("Payment verification or expired reservation cleanup could not finish; the next monitor cycle will retry.")


def process_account_queue(
    api_url: str,
    key: str,
    terminal_path: str,
    agent_id: str,
    accounts: list[dict],
    before_login: Callable[[dict], dict | None] | None = None,
) -> tuple[int, list[dict[str, str]]]:
    account_errors: list[dict[str, str]] = []
    accounts_monitored = 0
    for index, account in enumerate(accounts):
        if account.get("status") not in {"PENDING_VERIFICATION", "AVAILABLE", "ASSIGNED"}:
            continue
        submit_heartbeat(api_url, key, build_heartbeat_payload(
            agent_id, accounts_monitored, account_errors, in_progress=True, report_errors=[],
        ))
        if before_login is not None:
            account = before_login(account)
            if account is None:
                continue
        logger.info("MT5 checking %s (%s).", account.get("accountId", "demo account"), account.get("status"))
        account_done = threading.Event()
        heartbeat_lock = threading.Lock()

        def keep_heartbeat_live() -> None:
            while not account_done.wait(ACTIVE_HEARTBEAT_SECONDS):
                with heartbeat_lock:
                    if account_done.is_set():
                        return
                    submit_heartbeat(api_url, key, build_heartbeat_payload(
                        agent_id, accounts_monitored, account_errors, in_progress=True, report_errors=[],
                    ))

        heartbeat = threading.Thread(target=keep_heartbeat_live, name="mt5-active-heartbeat", daemon=True)
        heartbeat.start()
        try:
            snapshot, error_code = verify_and_snapshot(account, terminal_path, agent_id)
            if error_code:
                account_error = {"accountId": str(account.get("id", "")), "code": error_code}
                account_errors.append(account_error)
                logger.warning("MT5 account %s needs attention (%s).", account.get("accountId", "unknown"), error_code)
                with heartbeat_lock:
                    submit_heartbeat(api_url, key, build_heartbeat_payload(
                        agent_id, accounts_monitored, account_errors,
                        in_progress=index < len(accounts) - 1,
                        report_errors=[account_error],
                    ))
                continue
            try:
                result = submit_snapshot(api_url, key, snapshot)
                if account.get("status") == "ASSIGNED":
                    accounts_monitored += 1
                risk_status = result.get("riskStatus", "pending") if isinstance(result, dict) else "pending"
                logger.info("MT5 account %s synced. Risk: %s.", account.get("accountId", "unknown"), risk_status)
            except RuntimeError as error:
                account_error = {"accountId": str(account.get("id", "")), "code": "SYNC_FAILED"}
                account_errors.append(account_error)
                diagnostic = str(error) if isinstance(error, MonitoringRequestError) else "Invalid report acknowledgement."
                logger.warning("MT5 account %s could not be submitted to VORNIX. %s", account.get("accountId", "unknown"), diagnostic)
                with heartbeat_lock:
                    submit_heartbeat(api_url, key, build_heartbeat_payload(
                        agent_id, accounts_monitored, account_errors,
                        in_progress=index < len(accounts) - 1,
                        report_errors=[account_error],
                    ))
        finally:
            account_done.set()
            heartbeat.join(timeout=1)
    return accounts_monitored, account_errors


def submit_snapshot(api_url: str, key: str, snapshot: dict) -> dict:
    deals = snapshot.get("deals", [])
    path = "/api/monitoring/ingest"
    if len(deals) <= DEALS_PER_BATCH:
        return request_json(api_url, key, "POST", path, snapshot)

    # Without positions, older servers reject a partial batch instead of processing it as a snapshot.
    history = {field: value for field, value in snapshot.items() if field != "positions"}
    offset = 0
    while len(deals) - offset > DEALS_PER_BATCH:
        batch = deals[offset:offset + DEALS_PER_BATCH]
        response = request_json(api_url, key, "POST", path, {**history, "historyOnly": True, "deals": batch})
        if not isinstance(response, dict) or response.get("historyOnly") is not True or response.get("dealsReceived") != len(batch):
            raise RuntimeError("VORNIX did not acknowledge the complete MT5 history batch.")
        offset += len(batch)
    return request_json(api_url, key, "POST", path, {**snapshot, "deals": deals[offset:]})


def paced_account_lookup(api_url: str, key: str, interval: int) -> Callable[[dict], dict | None]:
    next_login = 0.0

    def lookup(account: dict) -> dict | None:
        nonlocal next_login
        remaining = next_login - time.monotonic()
        if remaining > 0:
            time.sleep(remaining)
        query = urllib.parse.urlencode({"accountId": account["id"]})
        response = request_json(api_url, key, "GET", f"/api/monitoring/agent/queue?{query}")
        if not isinstance(response, dict) or not isinstance(response.get("accounts"), list):
            raise RuntimeError("Invalid local monitoring queue.")
        accounts = response["accounts"]
        if not accounts or accounts[0].get("id") != account["id"]:
            return None
        next_login = time.monotonic() + interval
        return accounts[0]

    return lookup


def verify_and_snapshot(account: dict, terminal_path: str, agent_id: str) -> tuple[dict | None, str | None]:
    try:
        login = int(account["login"])
    except (KeyError, TypeError, ValueError):
        return None, "TERMINAL_LOGIN_FAILED"

    try:
        initialized = mt5.initialize(
            path=terminal_path,
            login=login,
            password=account["password"],
            server=account["server"],
            timeout=MT5_INITIALIZE_TIMEOUT_MS,
        )
    except Exception:
        return None, "TERMINAL_DISCONNECTED"
    if not initialized:
        error = mt5.last_error()
        mt5.shutdown()
        if error and error[0] == -6:
            return None, "TERMINAL_LOGIN_FAILED"
        if error and error[0] == -10005:
            return None, "TERMINAL_IPC_TIMEOUT"
        return None, "TERMINAL_DISCONNECTED"

    try:
        info = mt5.account_info()
        captured_at = dt.datetime.now(dt.timezone.utc)
        terminal = mt5.terminal_info()
        if info is None or terminal is None or not terminal.connected:
            return None, "TERMINAL_DISCONNECTED"
        if str(info.login) != str(account["login"]) or str(info.server) != account["server"]:
            return None, "ACCOUNT_IDENTITY_MISMATCH"

        trade_mode = int(info.trade_mode)
        if trade_mode == int(mt5.ACCOUNT_TRADE_MODE_DEMO):
            account_mode = "DEMO"
        elif trade_mode == int(mt5.ACCOUNT_TRADE_MODE_CONTEST):
            account_mode = "CONTEST"
        else:
            account_mode = "REAL"

        positions = read_positions()
        # Explicit null means this is new inventory and needs the full available history.
        history_cursor = account.get("historyCursor", account.get("lastHeartbeat"))
        deals = read_deals(history_cursor, captured_at)
        margin_level = getattr(info, "margin_level", None)
        return {
            "agentId": agent_id,
            "accountId": account["id"],
            "login": str(info.login),
            "server": str(info.server),
            "accountMode": account_mode,
            "verificationComplete": account["status"] in {"PENDING_VERIFICATION", "AVAILABLE"},
            "timestamp": captured_at.isoformat().replace("+00:00", "Z"),
            "terminalConnected": True,
            "currency": str(info.currency).upper(),
            "leverage": int(info.leverage) if info.leverage is not None else None,
            "balance": float(info.balance),
            "equity": float(info.equity),
            "profit": float(info.profit),
            "margin": float(info.margin),
            "freeMargin": float(info.margin_free),
            "marginLevel": float(margin_level) if margin_level is not None else None,
            "positions": positions,
            "deals": deals,
        }, None
    except Exception:
        return None, "SYNC_FAILED"
    finally:
        mt5.shutdown()


def run() -> int:
    if mt5 is None:
        logger.error("MetaTrader5 Python package is not installed in this Python environment.")
        return 2
    try:
        api_url, key, terminal_path, poll_seconds, agent_id = configuration()
    except (OSError, ValueError, RuntimeError) as error:
        logger.error("%s", error)
        return 2

    try:
        instance_lock = acquire_instance_lock()
    except OSError:
        logger.error("Could not acquire the local MT5 monitor lock.")
        return 2
    if instance_lock is None:
        logger.info("Another local MT5 monitor is already running; this instance will exit.")
        return 0

    maintenance_stop = threading.Event()
    try:
        before_login = paced_account_lookup(api_url, key, poll_seconds)

        def run_maintenance() -> None:
            while not maintenance_stop.is_set():
                maintain_checkout_reservations(api_url, key)
                maintenance_stop.wait(MAINTENANCE_INTERVAL_SECONDS)

        threading.Thread(target=run_maintenance, name="checkout-maintenance", daemon=True).start()
        logger.info("VORNIX MT5 monitor started. Minimum gap between sequential logins: %s seconds.", poll_seconds)
        next_status_log = 0.0
        while True:
            account_errors: list[dict[str, str]] = []
            accounts_monitored = 0
            queue_error = False
            accounts = []
            try:
                queue = request_json(api_url, key, "GET", "/api/monitoring/agent/queue")
                if not isinstance(queue, dict) or not isinstance(queue.get("accounts"), list):
                    raise RuntimeError("Invalid local monitoring queue.")
                accounts = queue["accounts"]
                accounts_monitored, account_errors = process_account_queue(api_url, key, terminal_path, agent_id, accounts, before_login)
            except RuntimeError:
                queue_error = True
                logger.error("The local VORNIX queue could not be reached.")

            submit_heartbeat(api_url, key, build_heartbeat_payload(
                agent_id, accounts_monitored, account_errors, queue_error=queue_error,
            ))
            if time.monotonic() >= next_status_log:
                logger.info("MT5 monitor %s. Assigned accounts synced in latest sweep: %s. Errors: %s.",
                            "offline" if queue_error else "active" if accounts else "idle",
                            accounts_monitored, len(account_errors) + int(queue_error))
                next_status_log = time.monotonic() + 60
            if queue_error or not accounts or (not accounts_monitored and not account_errors):
                time.sleep(poll_seconds)
    except KeyboardInterrupt:
        logger.info("VORNIX local MT5 agent stopped; the terminal lock was released.")
        return 0
    finally:
        maintenance_stop.set()
        instance_lock.close()


if __name__ == "__main__":
    sys.exit(run())
