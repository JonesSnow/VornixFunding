import json
import io
import datetime as dt
import subprocess
import sys
import tempfile
import unittest
from types import SimpleNamespace
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import agent  # noqa: E402


class FakeMetaTrader:
    ACCOUNT_TRADE_MODE_DEMO = 0
    ACCOUNT_TRADE_MODE_CONTEST = 1
    POSITION_TYPE_BUY = 0
    POSITION_TYPE_SELL = 1
    ORDER_TYPE_BUY = 0
    ORDER_TYPE_SELL = 1

    def __init__(self, *, initialize=True, login=True, info=None, terminal=None, positions=(), deals=()):
        self.initialize_result = initialize
        self.login_result = login
        self.info = info or SimpleNamespace(
            login=123456, server="Vornix-Demo", trade_mode=0, currency="USD", leverage=100,
            balance=10000.0, equity=10025.0, profit=25.0, margin=200.0, margin_free=9825.0,
            margin_level=5012.5,
        )
        self.terminal = terminal or SimpleNamespace(connected=True)
        self.positions = positions
        self.deals = deals
        self.shutdown_calls = 0
        self.profit_calculations = []
        self.initialize_arguments = None
        self.login_arguments = None
        self.history_range = None
        self.initialization_error = (-6, "Authorization failed") if not login else (-10005, "IPC timeout")

    def initialize(self, **kwargs):
        self.initialize_arguments = kwargs
        return self.initialize_result and self.login_result

    def last_error(self):
        return self.initialization_error

    def login(self, **kwargs):
        self.login_arguments = kwargs
        return self.login_result

    def account_info(self):
        return self.info

    def terminal_info(self):
        return self.terminal

    def positions_get(self):
        return self.positions

    def history_deals_get(self, start, end):
        self.history_range = (start, end)
        return self.deals

    def order_calc_profit(self, action, symbol, volume, start_price, stop_price):
        self.profit_calculations.append((action, symbol, volume, start_price, stop_price))
        return -abs((start_price - stop_price) * volume * 100)

    def shutdown(self):
        self.shutdown_calls += 1


class JsonResponse:
    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def read(self):
        return b'{"accepted":true}'


class AgentSingleInstanceTests(unittest.TestCase):
    def test_second_process_cannot_use_mt5_until_the_current_agent_releases_the_lock(self):
        temporary_directory = tempfile.TemporaryDirectory()
        self.addCleanup(temporary_directory.cleanup)
        lock_path = Path(temporary_directory.name) / "agent.lock"
        owner_lock = agent.acquire_instance_lock(lock_path)
        self.assertIsNotNone(owner_lock)

        child_code = """
import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import agent
lock = agent.acquire_instance_lock(Path(sys.argv[2]))
print("busy" if lock is None else "acquired")
if lock is not None:
    lock.close()
"""
        agent_directory = str(Path(agent.__file__).resolve().parent)
        try:
            blocked = subprocess.run(
                [sys.executable, "-c", child_code, agent_directory, str(lock_path)],
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
            self.assertEqual(blocked.returncode, 0, blocked.stderr)
            self.assertEqual(blocked.stdout.strip(), "busy")
        finally:
            owner_lock.close()

        available = subprocess.run(
            [sys.executable, "-c", child_code, agent_directory, str(lock_path)],
            capture_output=True,
            text=True,
            timeout=10,
            check=False,
        )
        self.assertEqual(available.returncode, 0, available.stderr)
        self.assertEqual(available.stdout.strip(), "acquired")


class RequestJsonRetryTests(unittest.TestCase):
    def test_diagnostic_shows_only_http_status_and_database_code(self):
        response = HTTPError("http://localhost/", 503, "private message", None,
                             io.BytesIO(b'{"code":"P2028","error":"private message"}'))
        with patch.object(agent, "MAX_REQUEST_ATTEMPTS", 1), patch.object(agent.urllib.request, "urlopen", side_effect=response):
            with self.assertRaises(agent.MonitoringRequestError) as failure:
                agent.request_json("http://localhost", "secret", "GET", "/")
        self.assertEqual(str(failure.exception), "Local monitoring request failed (HTTP 503, P2028).")

    def test_waits_for_slow_neon_responses_before_retrying_a_loopback_request(self):
        with patch.object(agent.urllib.request, "urlopen", return_value=JsonResponse()) as urlopen:
            agent.request_json("http://127.0.0.1:3002", "x" * 40, "GET", "/api/monitoring/agent/queue")

        self.assertEqual(urlopen.call_args.kwargs["timeout"], 60)

    def test_retries_transient_server_error_with_same_request_body(self):
        transient = HTTPError("http://127.0.0.1:3000/api/monitoring/ingest", 503, "busy", None, None)
        payload = {"accountId": "demo-account", "timestamp": "2026-11-13T10:00:00Z"}

        with patch.object(agent.urllib.request, "urlopen", side_effect=[transient, JsonResponse()]) as urlopen, \
             patch.object(agent.time, "sleep") as sleep:
            response = agent.request_json("http://127.0.0.1:3000", "x" * 40, "POST", "/api/monitoring/ingest", payload)

        self.assertEqual(response, {"accepted": True})
        self.assertEqual(urlopen.call_count, 2)
        self.assertEqual(urlopen.call_args_list[0].args[0].data, json.dumps(payload, separators=(",", ":")).encode())
        self.assertEqual(urlopen.call_args_list[1].args[0].data, urlopen.call_args_list[0].args[0].data)
        sleep.assert_called_once()

    def test_does_not_retry_permanent_authentication_error(self):
        unauthorized = HTTPError("http://127.0.0.1:3000/api/monitoring/agent/queue", 401, "unauthorized", None, None)

        with patch.object(agent.urllib.request, "urlopen", side_effect=unauthorized) as urlopen, \
             patch.object(agent.time, "sleep") as sleep:
            with self.assertRaisesRegex(RuntimeError, "monitoring request failed"):
                agent.request_json("http://127.0.0.1:3000", "x" * 40, "GET", "/api/monitoring/agent/queue")

        self.assertEqual(urlopen.call_count, 1)
        sleep.assert_not_called()


class ConfigurationTests(unittest.TestCase):
    def test_accepts_custom_loopback_port_for_the_local_app(self):
        with patch.dict(agent.os.environ, {
            "VORNIX_API_URL": "http://127.0.0.1:3002",
            "MONITORING_AGENT_API_KEY": "x" * 40,
            "METATRADER5_TERMINAL": "terminal64.exe",
        }), patch.object(agent.Path, "is_file", return_value=True):
            api_url, key, _terminal_path, _poll_seconds, _agent_id = agent.configuration()

        self.assertEqual(api_url, "http://127.0.0.1:3002")
        self.assertEqual(key, "x" * 40)

    def test_rejects_non_loopback_monitoring_hosts(self):
        with patch.dict(agent.os.environ, {
            "VORNIX_API_URL": "https://example.com:3002",
            "MONITORING_AGENT_API_KEY": "x" * 40,
            "METATRADER5_TERMINAL": "terminal64.exe",
        }), patch.object(agent.Path, "is_file", return_value=True):
            with self.assertRaisesRegex(RuntimeError, "pinned HTTPS VORNIX host"):
                agent.configuration()

    def test_accepts_only_the_exact_pinned_https_host_with_explicit_key(self):
        environment = {
            "VORNIX_API_URL": "https://vornix.example.org",
            "VORNIX_AGENT_REMOTE_HOST": "vornix.example.org",
            "MONITORING_AGENT_API_KEY": "r" * 40,
            "METATRADER5_TERMINAL": "terminal64.exe",
        }
        with patch.dict(agent.os.environ, environment, clear=True), patch.object(agent.Path, "is_file", return_value=True):
            api_url, key, _terminal_path, _poll_seconds, _agent_id = agent.configuration()
        self.assertEqual(api_url, "https://vornix.example.org")
        self.assertEqual(key, "r" * 40)

        for bad_url in (
            "http://vornix.example.org:80",
            "https://vornix.example.org.evil.test",
            "https://vornix.example.org:444",
            "https://vornix.example.org:invalid",
            "https://vornix.example.org/path",
            "https://user@vornix.example.org",
            "https://127.0.0.2",
        ):
            with self.subTest(url=bad_url), patch.dict(agent.os.environ, {**environment, "VORNIX_API_URL": bad_url}, clear=True), patch.object(agent.Path, "is_file", return_value=True):
                with self.assertRaisesRegex(RuntimeError, "pinned HTTPS VORNIX host"):
                    agent.configuration()

        with patch.dict(agent.os.environ, {**environment, "MONITORING_AGENT_API_KEY": ""}, clear=True), patch.object(agent.Path, "is_file", return_value=True):
            with self.assertRaisesRegex(RuntimeError, "explicit monitoring key"):
                agent.configuration()

    def test_remote_monitoring_does_not_follow_redirects_with_bearer_key(self):
        with patch.object(agent.urllib.request, "build_opener") as build_opener:
            build_opener.return_value.open.return_value = JsonResponse()
            response = agent.request_json("https://vornix.example.org", "r" * 40, "GET", "/api/monitoring/agent/queue")

        self.assertEqual(response, {"accepted": True})
        handler = build_opener.call_args.args[0]
        self.assertIsNone(handler.redirect_request(None, None, 302, "redirect", {}, "https://evil.test/"))
        request = build_opener.return_value.open.call_args.args[0]
        self.assertEqual(request.get_header("Authorization"), "Bearer " + "r" * 40)


class HeartbeatPayloadTests(unittest.TestCase):
    def test_due_idle_stock_is_checked_without_counting_as_an_active_trader(self):
        with (
            patch.object(agent, "submit_heartbeat"),
            patch.object(agent, "verify_and_snapshot", return_value=({"deals": []}, None)) as verify,
            patch.object(agent, "submit_snapshot", return_value={"riskStatus": "pending"}) as submit,
        ):
            result = agent.process_account_queue(
                "http://127.0.0.1:3002", "x" * 40, "terminal64.exe", "local-agent",
                [{"id": "idle", "status": "AVAILABLE"}],
            )
        self.assertEqual(result, (0, []))
        verify.assert_called_once()
        submit.assert_called_once()

    def test_slow_mt5_check_keeps_agent_heartbeat_fresh(self):
        heartbeats = []

        def verify(_account, _terminal_path, _agent_id):
            agent.time.sleep(0.04)
            return {"deals": []}, None

        with (
            patch.object(agent, "ACTIVE_HEARTBEAT_SECONDS", 0.01),
            patch.object(agent, "submit_heartbeat", side_effect=lambda *_args: heartbeats.append(_args[-1]) or True),
            patch.object(agent, "verify_and_snapshot", side_effect=verify),
            patch.object(agent, "submit_snapshot", return_value={"riskStatus": "ACTIVE"}),
        ):
            result = agent.process_account_queue(
                "http://127.0.0.1:3002", "x" * 40, "terminal64.exe", "local-agent",
                [{"id": "assigned", "status": "ASSIGNED"}],
            )

        self.assertEqual(result, (1, []))
        self.assertGreaterEqual(len(heartbeats), 2)
        self.assertTrue(all(item["status"] == "SYNCHRONIZING" for item in heartbeats))

    def test_rotation_spaces_login_starts_across_sweeps_and_skips_closed_accounts(self):
        clock = 100.0
        starts = []
        accounts = [{"id": account_id, "status": "ASSIGNED"} for account_id in ("a", "b", "c", "d")]
        current_accounts = {account["id"]: account for account in accounts if account["id"] != "b"}

        def sleep(seconds):
            nonlocal clock
            clock += seconds

        def request(_url, _key, method, path, _body=None):
            if method == "POST":
                return {"riskStatus": "ACTIVE"}
            account = current_accounts.get(path.rsplit("=", 1)[-1])
            return {"accounts": [account] if account else []}

        def verify(account, _terminal_path, _agent_id):
            starts.append((account["id"], clock))
            sleep(21 if account["id"] == "c" else 2)
            return {"deals": []}, None

        with (
            patch.object(agent.time, "monotonic", side_effect=lambda: clock),
            patch.object(agent.time, "sleep", side_effect=sleep),
            patch.object(agent, "submit_heartbeat"),
            patch.object(agent, "request_json", side_effect=request),
            patch.object(agent, "verify_and_snapshot", side_effect=verify),
        ):
            lookup = agent.paced_account_lookup("http://127.0.0.1:3002", "x" * 40, 15)
            self.assertEqual(agent.process_account_queue("local", "key", "terminal", "agent", accounts, lookup), (3, []))
            self.assertEqual(agent.process_account_queue("local", "key", "terminal", "agent", accounts[:1], lookup), (1, []))

        self.assertEqual(starts, [("a", 100.0), ("c", 115.0), ("d", 136.0), ("a", 151.0)])

    def test_marks_an_active_queue_sweep_as_synchronizing(self):
        payload = agent.build_heartbeat_payload("local-agent", 2, [], in_progress=True)

        self.assertEqual(payload["status"], "SYNCHRONIZING")
        self.assertEqual(payload["accountsMonitored"], 2)
        self.assertEqual(payload["errorCount"], 0)

    def test_does_not_log_in_to_reserved_stock_before_assignment(self):
        reserved_stock = {"id": "reserved", "status": "RESERVED"}

        with patch.object(agent, "submit_heartbeat"), \
             patch.object(agent, "verify_and_snapshot") as verify_account:
            monitored, errors = agent.process_account_queue(
                "http://127.0.0.1:3002", "x" * 40, "terminal64.exe", "local-agent", [reserved_stock],
            )

        verify_account.assert_not_called()
        self.assertEqual(monitored, 0)
        self.assertEqual(errors, [])

    def test_counts_only_assigned_accounts_as_ongoing_monitoring(self):
        accounts = [
            {"id": "pending", "status": "PENDING_VERIFICATION"},
            {"id": "paid-reservation", "status": "RESERVED"},
            {"id": "assigned", "status": "ASSIGNED"},
        ]
        snapshot = {"timestamp": "fresh"}

        with patch.object(agent, "submit_heartbeat"), \
             patch.object(agent, "verify_and_snapshot", return_value=(snapshot, None)), \
             patch.object(agent, "request_json", return_value={"accepted": True}):
            monitored, errors = agent.process_account_queue(
                "http://127.0.0.1:3002", "x" * 40, "terminal64.exe", "local-agent", accounts,
            )

        self.assertEqual(monitored, 1)
        self.assertEqual(errors, [])

    def test_keeps_cumulative_error_state_while_reporting_only_the_latest_error(self):
        earlier = {"accountId": "account-a", "code": "SYNC_FAILED"}
        latest = {"accountId": "account-b", "code": "TERMINAL_LOGIN_FAILED"}
        payload = agent.build_heartbeat_payload(
            "local-agent", 0, [earlier, latest], in_progress=True, report_errors=[latest],
        )

        self.assertEqual(payload["status"], "ERROR")
        self.assertEqual(payload["errorCount"], 2)
        self.assertEqual(payload["accountErrors"], [latest])

    def test_empty_queue_reports_a_healthy_idle_agent(self):
        payload = agent.build_heartbeat_payload("local-agent", 0, [])

        self.assertEqual(payload["status"], "HEALTHY")
        self.assertEqual(payload["accountErrors"], [])

    def test_account_queue_emits_progress_and_preserves_internal_error_ids(self):
        events = []
        failure = {"accountId": "internal-a", "code": "TERMINAL_LOGIN_FAILED"}

        def submit(_api_url, _key, payload):
            events.append(("heartbeat", payload))
            return True

        def verify(account, _terminal_path, _agent_id):
            events.append(("verify", account["id"]))
            if account["id"] == "internal-a":
                return None, "TERMINAL_LOGIN_FAILED"
            return {"accountId": account["id"], "timestamp": "fresh"}, None

        def request(_api_url, _key, _method, path, _payload=None):
            events.append(("request", path))
            return {"accepted": True}

        with patch.object(agent, "submit_heartbeat", side_effect=submit), \
             patch.object(agent, "verify_and_snapshot", side_effect=verify), \
             patch.object(agent, "request_json", side_effect=request):
            monitored, errors = agent.process_account_queue(
                "http://127.0.0.1:3000", "x" * 40, "terminal64.exe", "local-agent",
                [
                    {"id": "internal-a", "accountId": "Display A", "status": "PENDING_VERIFICATION"},
                    {"id": "internal-b", "accountId": "Display B", "status": "ASSIGNED"},
                ],
            )

        self.assertEqual(monitored, 1)
        self.assertEqual(errors, [failure])
        self.assertEqual(events[0][0], "heartbeat")
        self.assertEqual(events[1], ("verify", "internal-a"))
        self.assertEqual(events[2][0], "heartbeat")
        self.assertEqual(events[2][1]["accountErrors"], [failure])
        self.assertEqual(events[3][0], "heartbeat")
        self.assertEqual(events[3][1]["status"], "ERROR")
        self.assertIn(("verify", "internal-b"), events)


class CheckoutMaintenanceTests(unittest.TestCase):
    def test_calls_the_authenticated_agent_maintenance_endpoint(self):
        with patch.object(agent, "request_json", return_value={"releasedCount": 1}) as request, \
             patch.object(agent.logger, "info") as info:
            agent.maintain_checkout_reservations("http://127.0.0.1:3002", "x" * 40)

        request.assert_called_once_with(
            "http://127.0.0.1:3002", "x" * 40, "POST", "/api/monitoring/agent/maintenance", {},
        )
        info.assert_called_once()

    def test_provider_maintenance_failure_does_not_stop_monitor_loop(self):
        with patch.object(agent, "request_json", side_effect=RuntimeError("unavailable")), \
             patch.object(agent.logger, "warning") as warning:
            agent.maintain_checkout_reservations("http://127.0.0.1:3002", "x" * 40)

        warning.assert_called_once()


class SnapshotSubmissionTests(unittest.TestCase):
    def setUp(self):
        self.snapshot = {"positions": [], "deals": [{"ticket": str(i)} for i in range(5_501)]}

    def test_sends_all_history_before_posting_the_final_snapshot(self):
        def accept(_url, _key, _method, _path, body):
            return {"historyOnly": True, "dealsReceived": len(body["deals"])}

        with patch.object(agent, "request_json", side_effect=accept) as request:
            agent.submit_snapshot("http://127.0.0.1:3002", "x" * 40, self.snapshot)

        bodies = [call.args[-1] for call in request.call_args_list]
        self.assertEqual([len(body["deals"]) for body in bodies], [500] * 11 + [1])
        self.assertEqual([deal for body in bodies for deal in body["deals"]], self.snapshot["deals"])
        self.assertTrue(all(body["historyOnly"] and "positions" not in body for body in bodies[:-1]))
        self.assertEqual(bodies[-1], {"positions": [], "deals": self.snapshot["deals"][-1:]})

    def test_stops_before_the_final_snapshot_when_a_batch_is_not_acknowledged(self):
        responses = [{"historyOnly": True, "dealsReceived": 500}, {"accepted": True}]
        with patch.object(agent, "request_json", side_effect=responses) as request:
            with self.assertRaisesRegex(RuntimeError, "did not acknowledge"):
                agent.submit_snapshot("http://127.0.0.1:3002", "x" * 40, self.snapshot)

        self.assertEqual(request.call_count, 2)
        self.assertTrue(all("positions" not in call.args[-1] for call in request.call_args_list))


class Mt5VerificationTests(unittest.TestCase):
    def setUp(self):
        self.account = {
            "id": "mt5-account-1", "login": "123456", "password": "demo-secret",
            "server": "Vornix-Demo", "status": "PENDING_VERIFICATION", "lastHeartbeat": None,
        }

    def test_verifies_demo_identity_and_collects_snapshot_fields(self):
        terminal = FakeMetaTrader()

        with patch.object(agent, "mt5", terminal):
            snapshot, error = agent.verify_and_snapshot(self.account, "terminal64.exe", "local-agent")

        self.assertIsNone(error)
        self.assertEqual(snapshot["accountMode"], "DEMO")
        self.assertEqual(snapshot["login"], self.account["login"])
        self.assertEqual(snapshot["server"], self.account["server"])
        self.assertTrue(snapshot["verificationComplete"])
        self.assertEqual(snapshot["equity"], 10025.0)
        self.assertEqual(snapshot["positions"], [])
        self.assertEqual(snapshot["deals"], [])
        self.assertEqual(terminal.initialize_arguments.get("login"), int(self.account["login"]))
        self.assertEqual(terminal.initialize_arguments.get("password"), "demo-secret")
        self.assertEqual(terminal.initialize_arguments.get("server"), self.account["server"])
        self.assertEqual(terminal.initialize_arguments.get("timeout"), 180_000)
        self.assertIsNone(terminal.login_arguments)
        self.assertEqual(terminal.shutdown_calls, 1)

    def test_rejects_identity_mismatch_and_shuts_down_terminal(self):
        terminal = FakeMetaTrader(info=SimpleNamespace(
            login=999999, server="Vornix-Demo", trade_mode=0, currency="USD", leverage=100,
            balance=10000.0, equity=10000.0, profit=0.0, margin=0.0, margin_free=10000.0,
        ))

        with patch.object(agent, "mt5", terminal):
            snapshot, error = agent.verify_and_snapshot(self.account, "terminal64.exe", "local-agent")

        self.assertIsNone(snapshot)
        self.assertEqual(error, "ACCOUNT_IDENTITY_MISMATCH")
        self.assertEqual(terminal.shutdown_calls, 1)

    def test_reports_login_failure_without_exposing_credentials(self):
        terminal = FakeMetaTrader(login=False)

        with patch.object(agent, "mt5", terminal):
            snapshot, error = agent.verify_and_snapshot(self.account, "terminal64.exe", "local-agent")

        self.assertIsNone(snapshot)
        self.assertEqual(error, "TERMINAL_LOGIN_FAILED")
        self.assertEqual(terminal.shutdown_calls, 1)

    def test_reports_ipc_timeout_separately_from_account_login_failure(self):
        terminal = FakeMetaTrader()
        terminal.initialize_result = False
        terminal.initialization_error = (-10005, "IPC timeout")

        with patch.object(agent, "mt5", terminal):
            snapshot, error = agent.verify_and_snapshot(self.account, "terminal64.exe", "local-agent")

        self.assertIsNone(snapshot)
        self.assertEqual(error, "TERMINAL_IPC_TIMEOUT")
        self.assertEqual(terminal.shutdown_calls, 1)

    def test_normalizes_positions_and_trade_history_for_the_ingest_contract(self):
        position = SimpleNamespace(
            ticket=10, symbol="EURUSD", type=0, volume=0.1, price_open=1.1, price_current=1.11,
            sl=0.0, tp=0.0, profit=1.0, swap=0.0, commission=-0.1, time=1_800_000_000,
        )
        deal = SimpleNamespace(
            ticket=20, position_id=10, symbol="EURUSD", entry=1, type=0, volume=0.1, price=1.11,
            profit=1.0, commission=-0.1, swap=0.0, time=1_800_000_001,
        )
        terminal = FakeMetaTrader(positions=[position], deals=[deal])

        with patch.object(agent, "mt5", terminal):
            positions = agent.read_positions()
            deals = agent.read_deals(None)

        self.assertEqual(positions[0]["side"], "BUY")
        self.assertEqual(positions[0]["commission"], -0.1)
        self.assertIsNone(positions[0]["riskToStopLoss"])
        self.assertEqual(deals[0]["entry"], "1")
        self.assertEqual(deals[0]["type"], "0")
        self.assertEqual(deals[0]["positionTicket"], "10")

    def test_resumes_deal_history_from_the_saved_snapshot_in_epoch_seconds(self):
        terminal = FakeMetaTrader()
        offset = dt.timezone(dt.timedelta(hours=5, minutes=30))
        cursor = dt.datetime.now(offset) - dt.timedelta(hours=1)
        heartbeat = cursor + dt.timedelta(minutes=10)
        account = {**self.account, "status": "ASSIGNED", "historyCursor": cursor.isoformat(), "lastHeartbeat": heartbeat.isoformat()}
        with patch.object(agent, "mt5", terminal):
            snapshot, error = agent.verify_and_snapshot(account, "terminal64.exe", "local-agent")
        self.assertIsNone(error)
        through = dt.datetime.fromisoformat(snapshot["timestamp"].replace("Z", "+00:00"))
        expected_start = cursor - dt.timedelta(minutes=5)
        self.assertEqual(terminal.history_range, (int(expected_start.timestamp()), int(through.timestamp())))

    def test_initial_verification_does_not_use_a_heartbeat_as_deal_history(self):
        terminal = FakeMetaTrader()
        account = {**self.account, "historyCursor": None, "lastHeartbeat": "2026-11-17T12:00:00Z"}
        with patch.object(agent, "mt5", terminal):
            snapshot, error = agent.verify_and_snapshot(account, "terminal64.exe", "local-agent")
        self.assertIsNone(error)
        through = dt.datetime.fromisoformat(snapshot["timestamp"].replace("Z", "+00:00"))
        expected_start = through - dt.timedelta(days=365 * agent.MAX_HISTORY_YEARS)
        self.assertEqual(terminal.history_range, (int(expected_start.timestamp()), int(through.timestamp())))

    def test_keeps_standalone_mt5_commission_deals_without_a_symbol(self):
        commission = SimpleNamespace(
            ticket=21, position_id=0, symbol="", entry=0, type=7, volume=0.0, price=0.0,
            profit=0.0, commission=-2.5, swap=0.0, time=1_800_000_002,
        )
        terminal = FakeMetaTrader(deals=[commission])

        with patch.object(agent, "mt5", terminal):
            deals = agent.read_deals(None)

        self.assertEqual(len(deals), 1)
        self.assertEqual(deals[0]["type"], "7")
        self.assertEqual(deals[0]["symbol"], "")

    def test_calculates_stop_loss_risk_in_the_mt5_account_currency(self):
        position = SimpleNamespace(
            ticket=10, symbol="EURUSD", type=0, volume=0.1, price_open=1.1, price_current=1.11,
            sl=1.09, tp=0.0, profit=1.0, swap=0.0, commission=-0.1, time=1_800_000_000,
        )
        terminal = FakeMetaTrader(positions=[position])

        with patch.object(agent, "mt5", terminal):
            positions = agent.read_positions()

        self.assertEqual(positions[0]["riskToStopLoss"], 0.2)
        self.assertEqual(terminal.profit_calculations, [(terminal.ORDER_TYPE_BUY, "EURUSD", 0.1, 1.11, 1.09)])


if __name__ == "__main__":
    unittest.main()
