#!/bin/bash
# 전송: CSV → 서버 InfluxDB (값이 바뀔 때와 1분마다 생존 신호만). 설정은 settings.env
#   사용: ./run_sync.sh [구간]   구간을 주면 settings.env 의 STAGE 대신 씀
cd "$(dirname "$0")" || exit 1
[ -f settings.env ] && { set -a; . ./settings.env; set +a; }
[ -n "$INFLUX_HOST" ] || { echo "settings.env 에 INFLUX_HOST(서버 주소)를 적어 주세요."; exit 1; }
export INFLUX_HOST INFLUX_PORT
ARGS=()
if [ "${ROOM:-1}" = 1 ]; then ARGS+=(--room --stage "${1:-${STAGE:-sea}}"); fi
[ -n "$MIN_TEMP" ] && ARGS+=(--min-temp "$MIN_TEMP")
[ -n "$MIN_HUM" ] && ARGS+=(--min-hum "$MIN_HUM")
[ -n "$HEARTBEAT" ] && ARGS+=(--heartbeat "$HEARTBEAT")
source .venv/bin/activate && exec python3 -u influx_sync.py "${ARGS[@]}"
