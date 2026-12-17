"""수집기가 쌓는 CSV의 새 줄을 서버 InfluxDB로 보낸다 (값이 바뀔 때와 1분마다 생존 신호만).

보낼 서버는 INFLUX_HOST (run_sync.sh 가 settings.env 에서 읽어 넘김). 시험: python3 -m unittest test_influx_sync
"""
import argparse
import csv
import io
import os
import statistics
import time
from collections import deque
from datetime import datetime

from influxdb import InfluxDBClient
from influxdb.exceptions import InfluxDBClientError, InfluxDBServerError
from requests.exceptions import RequestException

CSV_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "logs", "dht11_multi_log.csv")
DB_NAME = "dht11_db"
INFLUX_HOST = os.environ.get("INFLUX_HOST", "localhost")
INFLUX_PORT = int(os.environ.get("INFLUX_PORT", "8086"))

RETRY_SECONDS = 5   # InfluxDB가 응답하지 않을 때 다시 확인하는 간격
BATCH_LINES = 500   # 한 번에 보내는 최대 줄 수 (기다리는 동안 밀린 줄을 빨리 보내기 위함)

# --room: 실내에서 실제 센서를 쓸 때 실측 온도를 시나리오 온도로 바꿔 저장
# 구간별 계획 온도는 관리자 사이트 scripts/seed.ts와 같은 값
STAGE_TEMP_C = {
    "factory": 5.0,    # 공장 숙성
    "domestic": 2.0,   # 국내 운송 · 선적
    "sea": 0.0,        # 해상 운송
    "customs": 2.0,    # 통관 · 반출
    "warehouse": 3.0,  # 현지 창고 → 소비
}
BASELINE_SECONDS = 30 * 60  # 실내 기준 온도 = 센서별 최근 30분 측정값의 중앙값


class RoomToScenario:
    """실내 실측 온도 → 시나리오 온도 = 계획 온도 + (지금 실측 − 최근 30분 중앙값)

    - 실내 온도가 천천히 바뀌는 건 기준이 따라가서 계획 온도 근처를 유지
    - 손으로 쥐거나 따뜻한 곳에 둬서 갑자기 오른 만큼은 그대로 올라감 (온도 이탈 시연)
    - 센서마다 기준을 따로 잡아서 센서끼리의 오차(DHT11 ±2℃)도 사라짐
    - 15분 넘게 계속 데우면 기준이 따라 올라가서 다시 계획 온도로 내려옴
    """

    def __init__(self, target_c: float):
        self.target_c = target_c
        self.history = {}  # sensor_id → deque[(시각 초, 실측 온도)]

    def convert(self, sensor_id: str, ts: float, raw_c: float) -> float:
        h = self.history.setdefault(sensor_id, deque())
        while h and ts - h[0][0] > BASELINE_SECONDS:
            h.popleft()
        base = statistics.median(v for _, v in h) if h else raw_c
        h.append((ts, raw_c))
        return round(self.target_c + raw_c - base, 1)


def parse_line(line: str, room):
    """CSV 한 줄 → InfluxDB 점. 머리글·빈 줄은 None, 숫자 형식이 틀리면 ValueError"""
    # 전원이 갑자기 꺼지면 CSV 끝에 빈 바이트(NUL)가 끼고, 다시 켠 뒤 첫 줄이 그 뒤에 이어 붙음
    # → 마지막 빈 바이트 뒤만 읽음 (꺼지기 직전 반만 쓰인 줄은 버림)
    if "\x00" in line:
        line = line[line.rindex("\x00") + 1:]
    reader = csv.reader(io.StringIO(line))
    row = next(reader, None)
    if not row or len(row) < 7 or row[0].strip() == "timestamp":
        return None

    timestamp, sensor_id, gpio_bcm, physical_pin = [c.strip() for c in row[:4]]
    temp_str, humi_str, status = row[4].strip(), row[5].strip(), row[6].strip()
    error_msg = row[7].strip() if len(row) > 7 and row[7].strip() else None

    fields = {}
    if temp_str and humi_str:
        temp = float(temp_str)
        if room:
            fields["raw_temperature_c"] = temp  # 실제로 잰 온도도 남겨 둠
            temp = room.convert(sensor_id, datetime.fromisoformat(timestamp).timestamp(), temp)
        fields["temperature_c"] = temp
        fields["humidity_pct"] = float(humi_str)
        fields["is_valid"] = 1
    else:
        fields["is_valid"] = 0

    if error_msg:
        fields["error"] = error_msg

    return {
        "measurement": "dht11_sensor",
        "tags": {
            "sensor_id": sensor_id,
            "gpio_bcm": gpio_bcm,
            "physical_pin": physical_pin,
            "status": status,
        },
        "time": timestamp,
        "fields": fields,
    }


class ChangeFilter:
    """서버 사용량 줄이기: 5초마다 쌓이는 CSV 줄 중 보낼 줄만 고름 (CSV에는 전부 남음)

    센서마다 「마지막으로 보낸 값」과 비교해서 아래일 때만 보냄
    - 온도(변환값 또는 실측값)가 min_temp℃ 이상, 습도가 min_hum% 이상 바뀜
    - 상태가 바뀜 (정상 ↔ disconnected), connected · reconnected
    - 마지막 전송 뒤 heartbeat초가 지남 (살아 있다는 신호)
    - 이 프로그램을 켠 뒤 그 센서의 첫 값
    한 번씩 나는 read_error는 보내지 않음 (3번 이어지면 수집기가 disconnected로 적음)
    """

    def __init__(self, min_temp=0.5, min_hum=3.0, heartbeat=60.0, send_all=False):
        self.min_temp, self.min_hum, self.heartbeat, self.send_all = min_temp, min_hum, heartbeat, send_all
        self.last = {}  # sensor_id → 마지막으로 보낸 {t, state, temp, raw, hum}
        self.sent = self.skipped = 0

    @staticmethod
    def _state(status, valid):
        if status == "disconnected":
            return "disconnected"
        if status == "read_error" or not valid:
            return "error"
        return "good"

    @staticmethod
    def _moved(new, old, limit):
        return new is not None and old is not None and abs(new - old) + 1e-9 >= limit

    def keep(self, point) -> bool:
        if self.send_all:
            self.sent += 1
            return True
        sid, status, f = point["tags"]["sensor_id"], point["tags"]["status"], point["fields"]
        state = self._state(status, f.get("is_valid") == 1)
        if state == "error":
            self.skipped += 1
            return False
        ts = datetime.fromisoformat(point["time"]).timestamp()
        prev = self.last.get(sid)
        send = (prev is None or state != prev["state"] or status in ("connected", "reconnected")
                or ts - prev["t"] >= self.heartbeat)
        if not send and state == "good":
            send = (self._moved(f.get("temperature_c"), prev["temp"], self.min_temp)
                    or self._moved(f.get("raw_temperature_c"), prev["raw"], self.min_temp)
                    or self._moved(f.get("humidity_pct"), prev["hum"], self.min_hum))
        if send:
            self.last[sid] = {"t": ts, "state": state, "temp": f.get("temperature_c"),
                              "raw": f.get("raw_temperature_c"), "hum": f.get("humidity_pct")}
            self.sent += 1
        else:
            self.skipped += 1
        return send


class Writer:
    def __init__(self):
        self.client = InfluxDBClient(host=INFLUX_HOST, port=INFLUX_PORT, timeout=5)

    def wait_ready(self):
        """InfluxDB가 응답할 때까지 기다린 뒤 데이터베이스를 준비 (꺼져 있어도 종료하지 않음)"""
        waiting = False
        while True:
            try:
                self.client.ping()
                self.client.create_database(DB_NAME)  # 이미 있으면 그대로 둠
                self.client.switch_database(DB_NAME)
                if waiting:
                    print("[동기화] InfluxDB에 연결됐어요. 밀린 데이터부터 보냅니다.")
                return
            except (RequestException, InfluxDBServerError, InfluxDBClientError) as e:
                if not waiting:
                    print(f"[동기화] InfluxDB({INFLUX_HOST}:{INFLUX_PORT}) 응답을 기다리는 중... "
                          f"({RETRY_SECONDS}초마다 확인, {e.__class__.__name__})")
                    waiting = True
                time.sleep(RETRY_SECONDS)

    def write(self, points):
        """저장될 때까지 기다렸다가 다시 보냄. 형식 문제로 거부된 점만 건너뜀"""
        while True:
            try:
                self.client.write_points(points)
                return
            except (RequestException, InfluxDBServerError):
                print(f"[동기화] InfluxDB 연결이 끊겼어요. {len(points)}줄을 들고 다시 연결될 때까지 기다립니다.")
                self.wait_ready()
            except InfluxDBClientError as e:
                if e.code == 404:  # database not found: InfluxDB를 새로 깔았거나 DB를 지웠을 때
                    self.wait_ready()
                    continue
                if len(points) == 1:
                    print(f"[동기화] 저장 거부, 건너뜀: {e} {points[0]}")
                    return
                for p in points:  # 어느 줄이 문제인지 한 줄씩 보내서 확인
                    self.write([p])
                return


def wait_for_csv():
    if os.path.exists(CSV_PATH):
        return
    print(f"[동기화] CSV 파일이 생기길 기다립니다 ← {CSV_PATH} (수집기를 켜면 시작)")
    while not os.path.exists(CSV_PATH):
        time.sleep(1)


def main():
    parser = argparse.ArgumentParser(description="CSV 새 줄 → InfluxDB")
    parser.add_argument("--room", action="store_true",
                        help="실내에서 실제 센서를 쓸 때: 실측 온도를 시나리오 온도로 바꿔 저장 (실측값은 raw_temperature_c)")
    parser.add_argument("--stage", choices=STAGE_TEMP_C, default="sea",
                        help="--room일 때 맞출 운송 구간 (기본 sea: 해상 운송 0℃)")
    parser.add_argument("--min-temp", type=float, default=0.5, help="이만큼(℃) 바뀌면 보냄 (기본 0.5)")
    parser.add_argument("--min-hum", type=float, default=3.0, help="이만큼(%%) 바뀌면 보냄 (기본 3)")
    parser.add_argument("--heartbeat", type=float, default=60.0, help="바뀐 게 없어도 이 초마다 한 번은 보냄 (기본 60)")
    parser.add_argument("--all", action="store_true", help="거르지 않고 모든 줄을 보냄 (예전 방식)")
    args = parser.parse_args()
    room = RoomToScenario(STAGE_TEMP_C[args.stage]) if args.room else None
    changes = ChangeFilter(args.min_temp, args.min_hum, args.heartbeat, send_all=args.all)
    summary_at, sent0, skipped0 = time.monotonic(), 0, 0

    wait_for_csv()
    writer = Writer()
    writer.wait_ready()

    mode = f"실내 실측 → 시나리오 {args.stage} {room.target_c}℃ 기준으로 변환" if room else "받은 값 그대로"
    send = "모든 줄" if args.all else f"바뀔 때만 (온도 {args.min_temp}℃ · 습도 {args.min_hum}% · 생존 신호 {args.heartbeat:g}초)"
    print(f"[InfluxDB 1.7.11] '{DB_NAME}' 연결 완료. 실시간 적재 시작 ← {CSV_PATH} ({mode}, 보내기: {send})")
    with open(CSV_PATH, "r", encoding="utf-8") as f:
        while True:
            points, last = [], ""
            while len(points) < BATCH_LINES:
                where = f.tell()
                line = f.readline()
                if not line:
                    break
                if not line.endswith("\n"):  # 아직 다 쓰이지 않은 줄 → 다음에 다시 읽음
                    f.seek(where)
                    break
                try:
                    point = parse_line(line, room)
                except ValueError as e:
                    print(f"[동기화] 형식이 잘못된 줄, 건너뜀: {line.strip()} ({e})")
                    continue
                if point and changes.keep(point):
                    points.append(point)
                    last = line.strip()
            if points:
                writer.write(points)
                print(f"DB 적재 완료 {len(points)}줄 · 마지막: {last}")
            else:
                time.sleep(0.5)
            if time.monotonic() - summary_at >= 60:
                print(f"[전송 요약] 최근 1분: 보냄 {changes.sent - sent0}줄 · 건너뜀 {changes.skipped - skipped0}줄")
                summary_at, sent0, skipped0 = time.monotonic(), changes.sent, changes.skipped


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n[동기화] 종료합니다.")
