"""influx_sync.ChangeFilter 시험 (라즈베리파이 없이 이 PC에서): python3 -m unittest test_influx_sync -v

5초 간격 가짜 CSV 줄을 parse_line → ChangeFilter.keep 에 넣어 보낼 줄만 골라지는지 확인합니다.
"""
import sys
import types
import unittest
from datetime import datetime, timedelta, timezone

# influxdb · requests 가 없는 PC에서도 불러올 수 있게 빈 모듈로 대신함 (전송은 시험하지 않음)
influxdb = types.ModuleType("influxdb")
influxdb.InfluxDBClient = object
exc = types.ModuleType("influxdb.exceptions")
exc.InfluxDBClientError = type("InfluxDBClientError", (Exception,), {})
exc.InfluxDBServerError = type("InfluxDBServerError", (Exception,), {})
req = types.ModuleType("requests")
req_exc = types.ModuleType("requests.exceptions")
req_exc.RequestException = type("RequestException", (Exception,), {})
sys.modules.update({"influxdb": influxdb, "influxdb.exceptions": exc, "requests": req, "requests.exceptions": req_exc})

import influx_sync as s  # noqa: E402

KST = timezone(timedelta(hours=9))
T0 = datetime(2026, 12, 17, 18, 0, 0, tzinfo=KST)


def row(sec, temp=21.0, humi=34, status="ok", sensor="dht11_02", error=""):
    ts = (T0 + timedelta(seconds=sec)).isoformat(timespec="seconds")
    t = "" if temp is None else str(temp)
    h = "" if humi is None else str(humi)
    return f"{ts},{sensor},4,7,{t},{h},{status},{error}\n"


def run(lines, room=None, **opts):
    f = s.ChangeFilter(**opts)
    kept = []
    for line in lines:
        p = s.parse_line(line, room)
        if p and f.keep(p):
            kept.append(p)
    return kept, f


class ChangeFilterTest(unittest.TestCase):
    def test_first_value_is_sent(self):
        kept, _ = run([row(0)])
        self.assertEqual(len(kept), 1)

    def test_stable_values_only_heartbeat_every_60s(self):
        # 10분 동안 같은 값 (5초마다 120줄) → 첫 값 + 60초마다 생존 신호 10번
        kept, f = run([row(i * 5) for i in range(120)])
        self.assertEqual(len(kept), 1 + 9)  # 0, 60, 120, ... 540초
        self.assertEqual(f.sent, 10)
        self.assertEqual(f.skipped, 110)

    def test_temperature_change_threshold(self):
        kept, _ = run([row(0, 21.0), row(5, 21.4), row(10, 21.5)])
        self.assertEqual([p["fields"]["temperature_c"] for p in kept], [21.0, 21.5])

    def test_slow_drift_is_accumulated_against_last_sent(self):
        temps = [21.0, 21.1, 21.2, 21.3, 21.4, 21.5]  # 한 번에 0.1씩 → 마지막에 0.5 넘음
        kept, _ = run([row(i * 5, t) for i, t in enumerate(temps)])
        self.assertEqual([p["fields"]["temperature_c"] for p in kept], [21.0, 21.5])

    def test_humidity_change_threshold(self):
        kept, _ = run([row(0, humi=34), row(5, humi=36), row(10, humi=37)])
        self.assertEqual([p["fields"]["humidity_pct"] for p in kept], [34.0, 37.0])

    def test_single_read_errors_are_not_sent(self):
        lines = [row(0), row(5, None, None, "read_error", error="Checksum did not validate"), row(10)]
        kept, _ = run(lines)
        self.assertEqual(len(kept), 1)

    def test_disconnect_and_reconnect_are_sent_immediately(self):
        lines = [
            row(0),
            row(5, None, None, "read_error", error="x"),
            row(10, None, None, "read_error", error="x"),
            row(15, None, None, "disconnected", error="x"),
            row(20, None, None, "disconnected", error="x"),  # 그대로 끊김 → 보내지 않음
            row(25, 21.0, 34, "reconnected"),
        ]
        kept, _ = run(lines)
        self.assertEqual([p["tags"]["status"] for p in kept], ["ok", "disconnected", "reconnected"])

    def test_disconnected_also_sends_heartbeat(self):
        lines = [row(0), row(5, None, None, "disconnected", error="x")] + \
                [row(5 + i * 5, None, None, "disconnected", error="x") for i in range(1, 14)]
        kept, _ = run(lines)
        self.assertEqual([p["tags"]["status"] for p in kept], ["ok", "disconnected", "disconnected"])

    def test_raw_change_counts_even_if_converted_value_stays(self):
        # --room 변환: 실측이 천천히 오르면 변환값은 기준을 따라가 거의 그대로지만 실측 변화로 보냄
        room = s.RoomToScenario(5.0)
        lines = [row(0, 20.0)] + [row(i * 5, 20.0) for i in range(1, 6)] + [row(30, 20.6)]
        kept, _ = run(lines, room=room)
        self.assertEqual([p["fields"]["raw_temperature_c"] for p in kept], [20.0, 20.6])

    def test_options_change_thresholds(self):
        kept, _ = run([row(0, 21.0), row(5, 21.3)], min_temp=0.2)
        self.assertEqual(len(kept), 2)
        kept, _ = run([row(i * 5) for i in range(13)], heartbeat=30)
        self.assertEqual(len(kept), 3)  # 0, 30, 60초

    def test_send_all_mode(self):
        kept, _ = run([row(i * 5) for i in range(10)], send_all=True)
        self.assertEqual(len(kept), 10)

    def test_sensors_are_tracked_separately(self):
        lines = [row(0, sensor="dht11_01"), row(0, sensor="dht11_02"), row(5, sensor="dht11_01"), row(5, sensor="dht11_02")]
        kept, _ = run(lines)
        self.assertEqual([p["tags"]["sensor_id"] for p in kept], ["dht11_01", "dht11_02"])


class PowerLossTest(unittest.TestCase):
    """전원이 갑자기 꺼지면 CSV 끝에 빈 바이트(NUL)가 끼고, 다시 켠 뒤 첫 줄이 그 뒤에 붙음"""

    def test_leading_nul_bytes_are_skipped(self):
        p = s.parse_line("\x00" * 300 + row(0, 17.8, 49, "connected"), None)
        self.assertEqual(p["tags"]["status"], "connected")
        self.assertEqual(p["fields"]["temperature_c"], 17.8)

    def test_half_written_line_before_nul_bytes_is_dropped(self):
        half = row(-60)[:18]  # 꺼지기 직전 반만 쓰인 줄
        p = s.parse_line(half + "\x00" * 50 + row(0, 17.8, 49, "connected"), None)
        self.assertEqual(p["time"], row(0).split(",")[0])
        self.assertEqual(p["tags"]["status"], "connected")

    def test_nul_only_line_is_ignored(self):
        self.assertIsNone(s.parse_line("\x00" * 20 + "\n", None))


if __name__ == "__main__":
    unittest.main()
