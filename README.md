# 김치 출하 관리 (관리자 사이트)

센서 온도와 선박 위치를 모아 로트마다 소비 시점 pH를 계산하고,
지연이나 온도 이탈이 생기면 출하를 앞당기거나 보류하는 관리자 사이트입니다.
누구나 자기 PC를 서버로 삼아 열 수 있습니다. 사이트만 켜면 모의 데이터로 모든 화면을 써 볼 수 있고,
라즈베리파이 온습도 센서와 인터넷 공개는 필요할 때 더합니다.

```
라즈베리파이 + DHT11 ──(Tailscale)──▶ 서버 PC: InfluxDB 8086 ◀── 사이트(Next.js) ──(Tailscale Funnel)──▶ 관리자 PC · 휴대폰
   raspberrypi/                          scripts/influxdb.sh        npm run dev / scripts/public.sh
```

## 실행 방법

### 준비물

- Node.js 22 이상과 npm
  (`better-sqlite3`를 설치하면서 빌드하므로 Linux는 `build-essential`, `python3`가 있어야 합니다)
- 선택: **AI 질문**을 쓰려면 Python 3.10 이상, 그리고 로컬 모델(Ollama `gemma4:26b`) 또는 Claude API 키
- 선택: **실시간 센서**를 쓰려면 라즈베리파이와 DHT11 센서 (아래 「실시간 센서」, InfluxDB는 스크립트가 받아 줌)
- 선택: **인터넷 공개**와 라즈베리파이 연결에는 [Tailscale](https://tailscale.com) (아래 「인터넷에 공개하기」)

### 1. 받아서 설치

```bash
git clone https://github.com/cargo220/kimchi-admin.git
cd kimchi-admin
npm install
```

### 2. `.env.local` 만들기

프로젝트 폴더에 `.env.local` 파일을 만들고 아래 값을 채웁니다. 이 파일은 git에 올라가지 않습니다.

```bash
BETTER_AUTH_SECRET=<긴 임의 문자열>      # 로그인 · API 키 암호화에 씀. openssl rand -base64 32 로 만들기
BETTER_AUTH_URL=http://localhost:3000    # 사이트 주소 (QR에 들어가는 주소도 이 값)
ADMIN_USERNAME=<첫 관리자 아이디>        # 영문 소문자 · 숫자 · _ · . 로 3~30자
ADMIN_PASSWORD=<첫 관리자 비밀번호>      # 4자 이상. 인터넷에 공개할 서버라면 길고 복잡하게
ADMIN_NAME=관리자                         # 화면에 보이는 이름 (선택)
DEVICE_API_KEY=<긴 임의 문자열>          # 장치가 /api/ingest로 데이터를 보낼 때 쓰는 키
```

실시간 센서를 켤 때 넣는 값(`SENSOR_SOURCE`, `INFLUX_URL` 등)은 아래 「실시간 센서」에 있습니다.

### 3. 데이터베이스 만들기

```bash
npm run db:reset   # data/kimchi.db를 새로 만들고 첫 관리자 계정 + 모의 데이터를 넣음
```

### 4. 켜기

```bash
npm run dev        # 개발 서버: http://localhost:3000
```

운영용으로 켤 때는 빌드한 뒤 켭니다.

```bash
npm run build
npm start -- -p 3000
```

인터넷에 공개하는 방법은 아래 「공개 서버」에 있습니다.

### 5. 시험

```bash
npm test           # 계산 · 지도 단위 시험
npm run lint
```

### 선택: AI 질문

```bash
python3 -m venv ai_worker/.venv
ai_worker/.venv/bin/pip install -r ai_worker/requirements.txt
```

- 로컬 모델: 서버 PC에 [Ollama](https://ollama.com)를 설치하고 `ollama pull gemma4:26b`
- Claude: 로그인 뒤 **AI 설정** 화면에서 API 키를 넣습니다. 키는 `BETTER_AUTH_SECRET`으로 암호화해 데이터베이스에 저장합니다.
- 어느 모델로 답할지도 **AI 설정** 화면에서 고릅니다.

### 계정

- 로그인은 아이디로 합니다. 첫 관리자 계정은 `.env.local`의 `ADMIN_USERNAME`, `ADMIN_PASSWORD`입니다.
  값을 고친 뒤 `npm run db:admin`을 실행하면 데이터는 그대로 두고 계정만 맞춥니다.
- 사이트에서는 아무나 가입할 수 없습니다. 계정은 관리자가 **계정 관리** 화면이나
  `npm run db:account -- <아이디> <비밀번호> [이름] [user|admin]`으로 만듭니다.
- 역할은 관리자(admin)와 사용자(user) 두 가지입니다. 사용자는 계정 관리만 빼고 모든 화면을 씁니다.
- 로그인 시도는 1분에 5번까지, 로그인은 8시간 유지됩니다.

## 화면

| 화면 | 하는 일 |
|---|---|
| 대시보드 | 요약 숫자, 숙성 항로(로트별 운송 위치와 pH 띠), 처리할 알림, 실시간 센서, 최근 48시간 온도 |
| 로트 관리 | 로트별 현재 pH(센서 온도로 계산)와 소비 시점 pH(남은 구간 + 선박 지연), 상세 화면에서 처리 상태 변경 |
| 알림 처리 | 지연·온도 이탈·장치 끊김 알림을 출하 앞당김 / 보류 / 그대로 진행으로 처리 (처리자·시각 기록) |
| 출하 역산기 | 목적지·구간 온도·목표 pH로 출하 pH와 출하 시점 계산, 최악 조건 평가, 로트 등록 |
| 장치 상태 | 컨테이너마다 단 라즈베리파이·온습도 센서의 마지막 신호 |
| 사용자 설명서 | 화면별 사용법 (`/guide`) |
| 계정 관리 | 계정 추가(역할 선택), 비밀번호 변경, 삭제 (관리자만) |

## 디자인

숙성 상태 색은 브로모크레졸 그린 pH 지시약에서 가져왔습니다(덜 익음 파랑, 적숙 초록, 과숙 위험·주의 황록).
바탕은 냉장실 같은 회청색, 글꼴은 IBM Plex Sans KR 하나입니다. 토큰은 `src/app/globals.css`에 있습니다.

## 인터넷에 공개하기 (Tailscale Funnel)

서버 PC의 사이트를 `https://<기기 이름>.<tailnet 이름>.ts.net` 주소로 인터넷에 엽니다. 고정 IP나 공유기 포트 열기가 필요 없습니다.
공개 주소는 이 PC의 Tailscale 이름이 자동으로 쓰이고, QR에도 이 주소가 들어갑니다 (다른 주소는 `.env.local`에 `PUBLIC_URL=`).

처음 한 번:

```bash
curl -fsSL https://tailscale.com/install.sh | sh   # Tailscale 설치
sudo tailscale up                                   # 로그인 (나온 링크를 브라우저로 열기)
sudo tailscale set --operator=$USER                 # sudo 없이 공개 명령을 쓰게 함
```

Funnel을 처음 켤 때 Tailscale이 관리 화면 링크를 보여 주면, 그 링크에서 이 기기의 Funnel 사용을 허락합니다.

`scripts/public.sh`가 운영용 서버 두 칸(a: `.next-a`·3100, b: `.next-b`·3101)을 번갈아 씁니다.
새로 빌드하는 동안에도 공개 중인 칸은 그대로 돌아가고, 확인한 뒤 공개 주소만 새 칸으로 돌립니다.

```bash
scripts/public.sh status     # 공개 주소, 지금 공개 중인 칸
scripts/public.sh build      # 쉬는 칸에 빌드하고 그 칸 서버를 켬 (처음이면 칸 a, 공개 주소는 그대로)
scripts/public.sh switch     # 공개 주소를 새 칸으로 돌림 (처음이면 이때 공개가 켜짐)
scripts/public.sh rollback   # 이전 칸으로 되돌림
scripts/public.sh start      # PC를 다시 켠 뒤 공개 중인 칸 서버만 켬
scripts/public.sh stop       # 공개를 닫고 두 칸 서버를 끔 (다시 열 때는 build → switch)
```

PC를 켤 때마다 InfluxDB · 로컬 AI · 공개 사이트를 자동으로 켜려면 `crontab -e`에 한 줄을 넣습니다 (경로는 이 폴더 위치로).

```
@reboot sleep 15 && /home/<사용자>/kimchi-admin/scripts/autostart.sh
```

## 계산식 (발표자료)

`src/lib/ripening.ts`

- w(T) = exp[Ea/R · (1/278.15 − 1/(T+273.15))]
- Ts = Σ (h/24) × w(T)
- pH(t) = pH₀ × e^(−k·Ts), pH₀ 5.8, k(5℃) 0.0165/일, Ea 94 kJ/mol, 적숙 pH 4.3~4.5

## 장치가 데이터를 보내는 방법

`POST /api/ingest`, 헤더 `x-device-key: <.env.local의 DEVICE_API_KEY>`

```jsonc
// 라즈베리파이: 온도 (끊겼던 동안 쌓인 기록을 한 번에 보내도 됨)
{ "type": "temperature", "gatewayId": "RPi-07", "lotId": "L-2611-07",
  "readings": [{ "deviceId": "TS-07-1", "recordedAt": "2026-11-19T10:00:00+09:00", "tempC": 0.4 }] }

// 스캔 PC: RFID (로트 단계가 함께 바뀜). 지금은 쓰지 않아 리더 · 스캔 PC 장치를 등록해야 받음
{ "type": "rfid", "scanPcId": "PC-02", "readerId": "RD-02", "lotId": "L-2611-11",
  "tagId": "E280-1A2B-11", "point": "선적", "scannedAt": "2026-11-20T08:12:00+09:00" }
```

8℃를 넘는 온도가 들어오면 온도 이탈 알림이 자동으로 생깁니다.

## 실시간 센서 (라즈베리파이 → InfluxDB → 사이트)

```
DHT11 ─GPIO 4→ 라즈베리파이 ─5초마다→ CSV(logs/dht11_multi_log.csv)
      ─influx_sync.py(바뀔 때만)→ 서버 PC InfluxDB 1.x (dht11_db, measurement dht11_sensor) ─→ 이 사이트
```

사이트는 InfluxDB를 **직접 읽습니다**. 라즈베리파이 코드와 설치 방법은 [`raspberrypi/`](raspberrypi/README.md)에 있습니다.

### 서버 PC 준비

```bash
scripts/influxdb.sh install   # InfluxDB 1.7.11 공식 파일을 influxdb/ 에 받음 (처음 한 번, 약 60MB)
scripts/influxdb.sh start     # 이 PC 안(127.0.0.1:8086)에서만 켬. 데이터는 influxdb/data
sudo tailscale serve --bg --tcp=8086 tcp://127.0.0.1:8086   # 같은 Tailscale 계정의 라즈베리파이만 들어오게 함
```

InfluxDB는 비밀번호 없이 쓰므로 8086을 인터넷 전체에 열지 않습니다. 라즈베리파이를 서버 PC와 같은 Tailscale 계정에 넣고
(`sudo tailscale up`), 라즈베리파이 `settings.env`의 `INFLUX_HOST`에 서버 PC의 Tailscale 주소(`tailscale ip -4`)를 적습니다.

그다음 `.env.local`에 아래 값을 넣고 사이트를 다시 켭니다.

```bash
SENSOR_SOURCE=influx                 # 지우거나 주석이면 모의 데이터만 씀
INFLUX_URL=http://127.0.0.1:8086
INFLUX_DB=dht11_db
# INFLUX_USER= / INFLUX_PASSWORD=    # InfluxDB에 인증을 켰을 때
```

**바뀔 때만 보냄**: 측정과 CSV 기록은 5초마다 그대로 하고, `influx_sync.py`가 센서마다 마지막으로 보낸 값과 비교해
온도 ±0.5℃(변환값 또는 실측값) · 습도 ±3% 이상 바뀌었거나, 상태가 바뀌었거나(끊김 · 다시 연결), 마지막 전송 뒤 60초가
지났을 때(생존 신호)만 InfluxDB에 보냅니다. 한 번씩 나는 `read_error`는 보내지 않습니다.
기준은 라즈베리파이 `settings.env`의 `MIN_TEMP`, `MIN_HUM`, `HEARTBEAT`로 바꿉니다.
그래서 사이트는 값 개수가 아니라 **시간 기준으로 평균**하고(값은 다음 값까지, 최대 5분 유지),
새 기록이 **90초** 넘게 없을 때 「응답 없음」으로 표시합니다.

**센서 ↔ 로트 연결**: 장치 목록(`devices.external_id`)에 InfluxDB의 `sensor_id`를 적은 센서가 실시간 센서입니다.
컨테이너마다 라즈베리파이 1대 + 온습도 센서 1개(GPIO 4 = 7번 핀)입니다 (`npm run db:seed`가 아래처럼 연결).
라즈베리파이 `settings.env`의 `SENSORS`에 이 이름을 적습니다.

| 컨테이너 | 라즈베리파이 (예시 이름) | sensor_id | `settings.env` |
|---|---|---|---|
| 1 | picat | `dht11_01` | `SENSORS=dht11_01:4` |
| 2 | picat2 | `dht11_02` | `SENSORS=dht11_02:4` |

한쪽만 실시간으로 쓰려면 `.env.local`에 `LIVE_SENSOR_CONTAINERS=1`처럼 적습니다.

**온도는 실측값을 씁니다.** 라즈베리파이 전송기(`influx_sync.py --room`)는 실내 온도를 운송 구간 온도로 바꾼 값을 `temperature_c`에, 실제로 잰 값을 `raw_temperature_c`에 함께 보냅니다. 사이트는 `raw_temperature_c`를 먼저 읽고, 없으면(`--room` 없이 보낸 경우) `temperature_c`를 씁니다. 바꾼 값(시나리오 온도)을 쓰려면 `.env.local`에 `SENSOR_TEMP=scenario`를 적습니다.

**켜면 바뀌는 것**

| 어디 | 무엇 |
|---|---|
| 대시보드 · 로트 상세 | 실시간 센서 패널: 온도·습도·센서 상태, 최근 30분 그래프(1분 시간 평균, 3초마다 갱신) |
| pH 계산 | InfluxDB의 1시간 평균 온도가 저장된 기록에 합쳐져 현재·소비 시점 pH에 바로 반영 (1분마다 화면 갱신) |
| 서버 수집기 | 10초마다 확인: 장치 마지막 신호·센서 상태 갱신, 8℃ 넘으면 온도 이탈 알림, 2분 넘게 측정값이 없으면 장치 알림 (`src/lib/sensors/collector.ts`) |
| 장애 | InfluxDB가 안 되면 화면에 경고를 띄우고 저장된 기록·계획 온도로 계산 (사이트는 그대로 동작) |

관련 파일: `src/lib/sensors/` (influx.ts 질의, live.ts 연결, collector.ts 수집기), `src/instrumentation.ts`,
`src/app/api/sensors/live/route.ts`, `src/components/live-sensors.tsx`

**시험한 내용**: 실제 라즈베리파이 4 두 대(DHT11)와 InfluxDB 1.7.11로, 값이 바뀔 때만 1분 간격으로 올라오는지,
사이트 값 · 온도 이탈 · 장치 알림이 맞게 나오는지, InfluxDB를 껐다 켜도 사이트가 계속 동작하고 밀린 기록이 다시 들어오는지 확인했습니다.

## 데이터베이스

센서 시계열은 InfluxDB(위 "실시간 센서")에서 읽고, 로그인·로트·알림 같은 나머지는 일반 데이터베이스에 둡니다.
일반 데이터베이스 종류는 팀에서 정하는 중이라 개발 동안에는 `data/kimchi.db`(SQLite 파일 하나)를 씁니다.
정해지면 `src/lib/db/connection.ts`, `drizzle.config.ts`, `src/lib/auth-options.ts`의 `database` 부분만 바꾸면 됩니다.
지금 들어 있는 로트·온도 데이터는 `scripts/seed.ts`가 만든 **모의 데이터**입니다.

## 사용한 라이브러리

Next.js 16, shadcn/ui, Better Auth(로그인), Drizzle ORM + better-sqlite3, TanStack Table v9, Recharts, React Hook Form + Zod
