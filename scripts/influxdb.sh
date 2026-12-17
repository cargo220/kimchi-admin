#!/bin/bash
# 센서 데이터베이스 InfluxDB 1.x를 이 PC에 둡니다 (공식 압축 파일 그대로, 따로 설치 프로그램 없이).
#   scripts/influxdb.sh install   공식 파일을 받아 influxdb/app 에 풂 (처음 한 번)
#   scripts/influxdb.sh run       이 PC 안(127.0.0.1:8086)에서만 켬. 끄려면 Ctrl+C
#   scripts/influxdb.sh start     뒤에서 켬 (기록: influxdb/influxd.log). 이미 켜져 있으면 그대로
#   scripts/influxdb.sh status    켜져 있는지, 버전
# 데이터는 influxdb/data 에 쌓입니다 (git에 올라가지 않음).
# 라즈베리파이가 값을 보낼 수 있게 하려면, 같은 Tailscale 계정의 기기만 들어오도록:
#   sudo tailscale serve --bg --tcp=8086 tcp://127.0.0.1:8086
# (인터넷 전체에 8086을 열지 마세요. 이 데이터베이스는 비밀번호 없이 씁니다)
set -e
cd "$(dirname "$0")/.."

VER=${INFLUXDB_VERSION:-1.7.11}
PORT=${INFLUX_PORT:-8086}
DIR=${INFLUX_HOME:-influxdb}
BIN="$DIR/app/influxdb-$VER-1/usr/bin/influxd"

ping_ok() { curl -s -o /dev/null -w "%{http_code}" --max-time 2 "http://127.0.0.1:$PORT/ping" 2>/dev/null | grep -q 204; }

run() {
  [ -x "$BIN" ] || { echo "InfluxDB가 없어요. 먼저 scripts/influxdb.sh install"; exit 1; }
  mkdir -p "$DIR/data"
  export INFLUXDB_META_DIR="$PWD/$DIR/data/meta"
  export INFLUXDB_DATA_DIR="$PWD/$DIR/data/data"
  export INFLUXDB_DATA_WAL_DIR="$PWD/$DIR/data/wal"
  export INFLUXDB_HTTP_BIND_ADDRESS="127.0.0.1:$PORT"
  export INFLUXDB_BIND_ADDRESS="127.0.0.1:$((PORT + 2))"
  export INFLUXDB_REPORTING_DISABLED=true
  export INFLUXDB_HTTP_LOG_ENABLED=false
  export INFLUXDB_DATA_QUERY_LOG_ENABLED=false
  echo "[InfluxDB $VER] http://127.0.0.1:$PORT 에서 켭니다 (데이터: $DIR/data)"
  exec "$BIN" -config /dev/null
}

case "$1" in
  install)
    [ -x "$BIN" ] && { echo "이미 있어요: $BIN"; exit 0; }
    case "$(uname -m)" in
      x86_64) A=amd64 ;;
      aarch64 | arm64) A=arm64 ;;
      *) echo "이 CPU($(uname -m))용 파일은 직접 받아 주세요: https://portal.influxdata.com/downloads/"; exit 1 ;;
    esac
    mkdir -p "$DIR/app"
    URL="https://dl.influxdata.com/influxdb/releases/influxdb-${VER}_linux_${A}.tar.gz"
    echo "받는 중: $URL"
    curl -fL "$URL" | tar -xz -C "$DIR/app"
    "$BIN" version
    ;;
  run)
    run
    ;;
  start)
    if ping_ok; then echo "InfluxDB: 이미 켜져 있음 (127.0.0.1:$PORT)"; exit 0; fi
    mkdir -p "$DIR"
    setsid nohup "$0" run > "$DIR/influxd.log" 2>&1 < /dev/null &
    for _ in $(seq 1 30); do ping_ok && { echo "InfluxDB: 켬 (127.0.0.1:$PORT)"; exit 0; }; sleep 1; done
    echo "InfluxDB가 켜지지 않았어요. $DIR/influxd.log 를 보세요."; exit 1
    ;;
  status)
    if ping_ok; then
      echo "켜짐: 127.0.0.1:$PORT (버전 $(curl -sI --max-time 2 "http://127.0.0.1:$PORT/ping" | sed -n 's/^[Xx]-[Ii]nfluxdb-[Vv]ersion: *//p' | tr -d '\r'))"
    else
      echo "꺼짐 (127.0.0.1:$PORT)"
    fi
    ;;
  *)
    sed -n '2,13p' "$0"
    exit 1
    ;;
esac
