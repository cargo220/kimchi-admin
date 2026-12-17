#!/bin/bash
# 센서 수집기: settings.env 의 SENSORS(이름:GPIO)를 5초마다 읽어 logs/dht11_multi_log.csv 에 기록
cd "$(dirname "$0")" || exit 1
[ -f settings.env ] && { set -a; . ./settings.env; set +a; }
source .venv/bin/activate && exec python3 -u dht11_multi_csv_logger.py
