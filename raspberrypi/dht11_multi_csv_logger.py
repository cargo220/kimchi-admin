"""DHT11 온습도 센서를 5초마다 읽어 CSV(logs/dht11_multi_log.csv)에 기록한다.

꽂은 센서는 settings.env 의 SENSORS 로 정한다: 이름:GPIO번호 (쉼표로 여러 개)
  SENSORS=dht11_01:4            → GPIO 4(7번 핀)의 센서를 dht11_01 로 기록 (기본값)
  SENSORS=dht11_01:4,dht11_02:17
이름은 관리자 사이트 장치 목록의 sensor_id와 같아야 한다 (컨테이너 1: dht11_01, 컨테이너 2: dht11_02).
센서가 빠지거나 다시 꽂혀도 알아서 감지한다.
"""

import csv
import os
import time
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

import adafruit_dht
import board


SAMPLE_INTERVAL_SECONDS = 5
OFFLINE_AFTER_FAILURES = 3
CSV_PATH = Path(__file__).resolve().parent / "logs" / "dht11_multi_log.csv"

FIELDNAMES = [
    "timestamp",
    "sensor_id",
    "gpio_bcm",
    "physical_pin",
    "temperature_c",
    "humidity_pct",
    "status",
    "error",
]


@dataclass
class SensorSlot:
    sensor_id: str
    gpio_bcm: int
    physical_pin: int
    board_pin: Any
    device: Any = None
    state: str = "unknown"
    consecutive_failures: int = 0


# GPIO(BCM) 번호 → 40핀 헤더의 물리 핀 번호
PHYSICAL_PIN = {
    4: 7, 17: 11, 27: 13, 22: 15, 5: 29, 6: 31, 13: 33, 19: 35, 26: 37,
    18: 12, 23: 16, 24: 18, 25: 22, 12: 32, 16: 36, 20: 38, 21: 40,
}


def parse_sensors(spec: str) -> list[tuple[str, int]]:
    """'dht11_01:4,dht11_02:17' → [('dht11_01', 4), ('dht11_02', 17)]. GPIO를 빼면 4번"""
    out = []
    for part in spec.split(","):
        name, _, gpio = part.strip().partition(":")
        if name.strip():
            out.append((name.strip(), int(gpio) if gpio.strip() else 4))
    return out


SENSORS = [
    SensorSlot(name, gpio, PHYSICAL_PIN.get(gpio, 0), getattr(board, f"D{gpio}"))
    for name, gpio in parse_sensors(os.environ.get("SENSORS", "dht11_01:4"))
]


def timestamp_now() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def create_device(slot: SensorSlot) -> None:
    """센서 객체가 없으면 다시 생성해 나중에 연결된 센서도 감지한다."""
    if slot.device is not None:
        return

    try:
        # 기본 PulseIn 방식을 사용한다. use_pulseio=False는 사용하지 않는다.
        slot.device = adafruit_dht.DHT11(slot.board_pin)
    except Exception:
        slot.device = None


def write_row(
    writer: csv.DictWriter,
    slot: SensorSlot,
    timestamp: str,
    status: str,
    temperature: Any = "",
    humidity: Any = "",
    error: str = "",
) -> None:
    writer.writerow(
        {
            "timestamp": timestamp,
            "sensor_id": slot.sensor_id,
            "gpio_bcm": slot.gpio_bcm,
            "physical_pin": slot.physical_pin,
            "temperature_c": temperature,
            "humidity_pct": humidity,
            "status": status,
            "error": error,
        }
    )


def read_sensor(writer: csv.DictWriter, slot: SensorSlot) -> None:
    create_device(slot)

    if slot.device is None:
        if slot.state != "offline":
            print(f"{slot.sensor_id}: 초기화 실패 - 연결을 기다립니다.")
            slot.state = "offline"
        return

    timestamp = timestamp_now()

    try:
        temperature = slot.device.temperature
        humidity = slot.device.humidity

        if slot.state == "unknown":
            status = "connected"
            print(f"{slot.sensor_id}: 센서가 연결되었습니다.")
        elif slot.state == "offline":
            status = "reconnected"
            print(f"{slot.sensor_id}: 센서가 다시 연결되었습니다.")
        else:
            status = "ok"

        slot.state = "online"
        slot.consecutive_failures = 0

        write_row(
            writer,
            slot,
            timestamp,
            status,
            temperature=temperature,
            humidity=humidity,
        )

        print(
            f"{timestamp} | {slot.sensor_id} | "
            f"온도: {temperature:.0f} °C | 습도: {humidity:.0f} %"
        )

    except RuntimeError as error:
        slot.consecutive_failures += 1

        if slot.state == "online":
            if slot.consecutive_failures >= OFFLINE_AFTER_FAILURES:
                slot.state = "offline"
                status = "disconnected"
                print(f"{slot.sensor_id}: 응답이 없어 연결 해제로 판단합니다.")
            else:
                status = "read_error"
                print(f"{slot.sensor_id}: 일시적인 읽기 실패 - {error}")

            write_row(writer, slot, timestamp, status, error=str(error))

        elif (
            slot.state == "unknown"
            and slot.consecutive_failures >= OFFLINE_AFTER_FAILURES
        ):
            slot.state = "offline"
            print(f"{slot.sensor_id}: 미연결 - 연결을 기다립니다.")

    except Exception as error:
        if slot.state == "online":
            write_row(writer, slot, timestamp, "device_error", error=str(error))

        print(f"{slot.sensor_id}: 장치 오류 - {error}")

        try:
            slot.device.exit()
        except Exception:
            pass

        slot.device = None
        slot.state = "offline"


def main() -> None:
    CSV_PATH.parent.mkdir(parents=True, exist_ok=True)
    needs_header = not CSV_PATH.exists() or CSV_PATH.stat().st_size == 0

    print(f"저장 파일: {CSV_PATH}")
    print("연결된 센서만 자동으로 기록합니다. 종료하려면 Ctrl+C를 누르세요.")

    try:
        with CSV_PATH.open("a", newline="", encoding="utf-8") as csv_file:
            writer = csv.DictWriter(csv_file, fieldnames=FIELDNAMES)

            if needs_header:
                writer.writeheader()
                csv_file.flush()

            while True:
                for slot in SENSORS:
                    read_sensor(writer, slot)

                csv_file.flush()
                time.sleep(SAMPLE_INTERVAL_SECONDS)

    except KeyboardInterrupt:
        print("\n측정을 종료합니다.")

    finally:
        for slot in SENSORS:
            if slot.device is not None:
                try:
                    slot.device.exit()
                except Exception:
                    pass


if __name__ == "__main__":
    main()
