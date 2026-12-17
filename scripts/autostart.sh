#!/bin/bash
# 서버 PC를 켜면 자동으로 실행 (crontab -e 에 한 줄):
#   @reboot sleep 15 && /<이 폴더 경로>/scripts/autostart.sh
# 손으로 다시 돌려도 이미 켜진 것은 건드리지 않습니다. 기록: autostart.log
#   1) 센서 데이터베이스 InfluxDB (127.0.0.1:8086) — scripts/influxdb.sh install 을 해 둔 경우
#   2) 로컬 AI Ollama (127.0.0.1:11434, 이 PC 안에서만) — ollama 가 설치된 경우
#   3) 공개 사이트: 공개 중인 칸의 서버 — scripts/public.sh 로 공개해 둔 경우
# Tailscale의 공개(Funnel) · 8086 연결(serve) 설정은 Tailscale이 기억해서 다시 할 필요가 없습니다.
export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
cd "$(dirname "$0")/.." || exit 1
exec >> autostart.log 2>&1
echo "=== $(date '+%F %T') 자동 시작"

if [ -d influxdb/app ]; then
  scripts/influxdb.sh start
else
  echo "InfluxDB: 설치 안 됨 (실시간 센서를 쓰려면 scripts/influxdb.sh install)"
fi

if command -v ollama > /dev/null; then
  if curl -s -m 2 http://127.0.0.1:11434/api/version > /dev/null; then
    echo "Ollama: 이미 켜져 있음"
  else
    # 시스템 서비스(ollama.service)는 모든 네트워크에 열려 있어서, 이 계정으로 이 PC 안에서만 켭니다.
    OLLAMA_HOST=127.0.0.1:11434 OLLAMA_KEEP_ALIVE=24h setsid nohup ollama serve > ollama.log 2>&1 < /dev/null &
    echo "Ollama: 켬"
  fi
fi

# 공개 중인 칸을 알려면 Tailscale이 먼저 떠 있어야 합니다.
if command -v tailscale > /dev/null; then
  for _ in $(seq 1 60); do tailscale funnel status > /dev/null 2>&1 && break; sleep 2; done
  scripts/public.sh start
fi
