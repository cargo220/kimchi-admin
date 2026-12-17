#!/bin/bash
# 라즈베리파이를 켜면 자동으로 실행됩니다 (crontab: @reboot). 이미 켜진 것은 건드리지 않습니다.
#   1) 센서 수집기: DHT11 → logs/dht11_multi_log.csv (run_logger.sh)
#   2) 전송: CSV → 서버 InfluxDB (settings.env 의 INFLUX_HOST, run_sync.sh). 네트워크가 늦게 잡혀도 기다렸다가 보냄
# 기록: logs/autostart.log · logs/logger.out · logs/sync.out
# 켤 때마다 자동으로: crontab -e 에  @reboot sleep 20 && /home/pi/dht11_sensor_test/autostart.sh
cd "$(dirname "$0")" || exit 1
mkdir -p logs
exec >> logs/autostart.log 2>&1
echo "=== $(date '+%F %T') 자동 시작"

if pgrep -f "[d]ht11_multi_csv_logger.py" > /dev/null; then
  echo "수집기: 이미 켜져 있음"
else
  setsid nohup ./run_logger.sh > logs/logger.out 2>&1 < /dev/null &
  echo "수집기: 켬"
fi

if pgrep -f "[i]nflux_sync.py" > /dev/null; then
  echo "전송: 이미 켜져 있음"
else
  setsid nohup ./run_sync.sh > logs/sync.out 2>&1 < /dev/null &
  echo "전송: 켬"
fi
