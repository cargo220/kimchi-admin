# 라즈베리파이: 온습도 센서 → 서버

DHT11 온습도 센서를 5초마다 읽어 CSV에 적고(`dht11_multi_csv_logger.py`),
값이 바뀔 때와 1분마다 한 번(생존 신호)만 서버 PC의 InfluxDB로 보냅니다(`influx_sync.py`).
서버와 연결이 끊겨도 CSV에는 계속 쌓이고, 다시 연결되면 밀린 기록부터 보냅니다.

시험한 환경: Raspberry Pi 4, Raspberry Pi OS (Debian 13 trixie), Python 3.13, DHT11 모듈(3핀)

## 배선

| DHT11 모듈 | 라즈베리파이 핀 |
|---|---|
| S (신호) | 7번 (GPIO 4) |
| + (VCC) | 1번 (3.3V) |
| − (GND) | 9번 (GND) |

다른 GPIO에 꽂았다면 `settings.env`의 `SENSORS`에 그 번호를 적습니다.

## 설치 (라즈베리파이에서)

```bash
git clone https://github.com/cargo220/kimchi-admin.git
cp -r kimchi-admin/raspberrypi ~/dht11_sensor_test
cd ~/dht11_sensor_test
python3 -m venv --system-site-packages .venv
.venv/bin/pip install -r requirements.txt
cp settings.env.example settings.env
nano settings.env
```

`settings.env`에서 두 가지는 꼭 적습니다.

- `INFLUX_HOST`: 서버 PC 주소. 서버 PC와 같은 Tailscale 계정에 라즈베리파이를 넣었다면 서버 PC의 Tailscale 주소(`100.x.y.z`)
- `SENSORS`: 센서 이름과 GPIO. 이름은 사이트 장치 목록의 sensor_id와 같아야 합니다 (컨테이너 1 → `dht11_01`, 컨테이너 2 → `dht11_02`)

서버 PC 쪽 준비(InfluxDB 켜기, 8086 열기)는 저장소 첫 README의 「실시간 센서」에 있습니다.

## 켜기

```bash
./autostart.sh             # 수집기와 전송을 뒤에서 켬 (이미 켜진 것은 그대로)
tail -f logs/logger.out    # 센서 값
tail -f logs/sync.out      # 서버로 보낸 기록 (1분마다 「보냄 · 건너뜀」 요약)
```

라즈베리파이를 켤 때마다 자동으로 켜려면 `crontab -e`에 한 줄을 넣습니다.

```
@reboot sleep 20 && /home/pi/dht11_sensor_test/autostart.sh
```

설정을 바꾼 뒤에는 둘 다 끄고 다시 켭니다.

```bash
pkill -f dht11_multi_csv_logger.py; pkill -f influx_sync.py; ./autostart.sh
```

## 서버에 보내는 기준

센서마다 마지막으로 보낸 값과 비교해 아래일 때만 보냅니다. 기준은 `settings.env`에서 바꿉니다.

| 보내는 경우 | 기준 |
|---|---|
| 온도 변화 | ±0.5℃ 이상 (`MIN_TEMP`) |
| 습도 변화 | ±3% 이상 (`MIN_HUM`) |
| 상태 바뀜 (끊김 · 다시 연결) | 항상 |
| 마지막 전송 뒤 시간 (생존 신호) | 60초 (`HEARTBEAT`) |

한 번씩 나는 읽기 오류(`read_error`)는 보내지 않습니다. 세 번 이어지면 끊김(`disconnected`)으로 보냅니다.
전원이 갑자기 꺼져 CSV에 빈 바이트가 끼어도 다음 줄부터 이어서 읽습니다.

## 시험 (센서 없이 아무 PC에서)

```bash
python3 -m unittest -v
```

## 문제가 생기면

- `logs/logger.out`에 `gpiod>=2.2.2` 오류: `.venv/bin/pip install 'gpiod>=2.2.2,<3'` 뒤 다시 켜기
- `logs/sync.out`에 「응답을 기다리는 중」: 서버 PC의 InfluxDB가 꺼졌거나 `INFLUX_HOST`가 틀림. 서버에서 `scripts/influxdb.sh status`
- 센서가 「미연결」: 배선과 `SENSORS`의 GPIO 번호 확인
