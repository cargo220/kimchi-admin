#!/bin/bash
# 이 PC를 인터넷에 공개(Tailscale Funnel)하고, 공개 중에도 내리지 않고 바꾸기: 두 칸을 번갈아 씁니다.
#   공개 주소는 이 PC의 Tailscale 이름(https://<기기 이름>.<tailnet>.ts.net)이 자동으로 쓰입니다.
#   다른 주소를 쓰려면 .env.local 에 PUBLIC_URL=https://... (QR에도 이 주소가 들어감)
#   칸 a: 빌드 폴더 .next-a, 포트 3100     칸 b: 빌드 폴더 .next-b, 포트 3101
#   Tailscale Funnel은 둘 중 한 칸만 가리킵니다. 두 서버 모두 이 PC 안(127.0.0.1)에서만 열립니다.
#
#   scripts/public.sh status    공개 주소, 지금 공개 중인 칸과 켜진 서버
#   scripts/public.sh build     쉬는 칸에 새로 빌드하고 그 칸 서버를 켬. 공개 주소는 그대로예요.
#                               (처음이면 칸 a에 빌드하고, switch 할 때 공개가 켜집니다)
#                               바뀐 화면은 http://localhost:<쉬는 칸 포트> 에서 먼저 확인합니다.
#   scripts/public.sh switch    공개 주소를 새 칸으로 돌림 (사용자 허가를 받은 뒤에만!)
#                               이전 칸 서버는 되돌리기용으로 남겨 두고, 다음 build 때 끕니다.
#   scripts/public.sh rollback  공개 주소를 이전 칸으로 되돌림 (이전 칸 서버가 켜져 있을 때)
#   scripts/public.sh serve     쉬는 칸 서버만 다시 켬 (빌드는 그대로). 데이터베이스를 바꾼 뒤 쉬는 칸을 새로 읽게 할 때
#   scripts/public.sh start     PC를 다시 켠 뒤, 공개 중인 칸 서버만 다시 켬
#   KIMCHI_DB=다른.db scripts/public.sh build|serve  → 쉬는 칸을 시험용 데이터베이스로 띄움 (공개 칸은 그대로)
#   scripts/public.sh stop      공개를 닫고(Funnel 끔) 두 칸 서버를 모두 끔. 다시 열 때는 build → switch
set -e
cd "$(dirname "$0")/.."

# 공개 주소: .env.local 의 PUBLIC_URL → 없으면 이 PC의 Tailscale 이름
PUBLIC_URL=${PUBLIC_URL:-$(sed -n 's/^PUBLIC_URL=//p' .env.local 2>/dev/null | tr -d '"'"'"'\r' | tail -1)}
if [ -z "$PUBLIC_URL" ]; then
  TS_NAME=$(tailscale status --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{console.log((JSON.parse(s).Self?.DNSName||"").replace(/\.$/,""))}catch{}})')
  [ -n "$TS_NAME" ] || { echo "Tailscale에 로그인돼 있지 않아요. 먼저 sudo tailscale up (또는 .env.local 에 PUBLIC_URL=)"; exit 1; }
  PUBLIC_URL="https://$TS_NAME"
fi
port_of() { if [ "$1" = a ]; then echo 3100; else echo 3101; fi; }
other() { if [ "$1" = a ]; then echo b; else echo a; fi; }
slot_of_port() { if [ "$1" = 3100 ]; then echo a; else echo b; fi; }
live_port() { tailscale funnel status 2>/dev/null | grep -o 'proxy http://127.0.0.1:[0-9]*' | grep -o '[0-9]*$' | head -1; }
pid_on() { ss -ltnp | grep "127.0.0.1:$1 " | grep -o 'pid=[0-9]*' | cut -d= -f2 | head -1; }
up() { curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:$1/login" 2>/dev/null; }

start_slot() {
  local s=$1 p
  p=$(port_of "$s")
  [ -d ".next-$s" ] || { echo "칸 $s 빌드가 없어요. 먼저 scripts/public.sh build"; return 1; }
  NEXT_DIST_DIR=".next-$s" BETTER_AUTH_URL="$PUBLIC_URL" BETTER_AUTH_TRUSTED_ORIGINS="http://localhost:3100,http://localhost:3101" \
    setsid nohup npx next start -p "$p" -H 127.0.0.1 > "/tmp/kimchi-public-$s.log" 2>&1 < /dev/null &
  for _ in $(seq 1 40); do [ "$(up "$p")" = 200 ] && return 0; sleep 1; done
  echo "칸 $s 서버가 켜지지 않았어요. /tmp/kimchi-public-$s.log 를 보세요."
  return 1
}

stop_port() { if [ -n "$(pid_on "$1")" ]; then kill "$(pid_on "$1")"; sleep 2; fi; }

LP=$(live_port)
if [ -n "$LP" ]; then
  LIVE=$(slot_of_port "$LP")
else
  # 아직 공개하지 않았거나 닫은 상태: 칸 a를 쉬는 칸으로 봄 (build → switch 하면 칸 a로 공개)
  LIVE=b
fi
IDLE=$(other "$LIVE")
IP=$(port_of "$IDLE")

case "$1" in
  status)
    echo "공개 주소: $PUBLIC_URL"
    if [ -z "$LP" ]; then echo "공개: 꺼짐 (열려면 scripts/public.sh build → switch)"; exit 0; fi
    echo "공개 중: 칸 $LIVE (포트 $LP, 서버 $( [ -n "$(pid_on "$LP")" ] && echo 켜짐 || echo 꺼짐))"
    echo "쉬는 칸: 칸 $IDLE (포트 $IP, 서버 $( [ -n "$(pid_on "$IP")" ] && echo 켜짐 || echo 꺼짐))"
    ;;
  build)
    # 쉬는 칸 서버는 공개 중이 아니므로 꺼도 공개 주소에는 영향이 없습니다.
    stop_port "$IP"
    NEXT_DIST_DIR=".next-$IDLE" npx next build
    start_slot "$IDLE"
    echo "칸 $IDLE 준비됨${KIMCHI_DB:+ (데이터베이스: $KIMCHI_DB)}: http://localhost:$IP 에서 확인하세요. $( [ -n "$LP" ] && echo "공개 주소는 아직 칸 $LIVE 예요." || echo "공개하려면 scripts/public.sh switch")"
    ;;
  serve)
    stop_port "$IP"
    start_slot "$IDLE"
    echo "칸 $IDLE 서버를 다시 켰어요${KIMCHI_DB:+ (데이터베이스: $KIMCHI_DB)}: http://localhost:$IP"
    ;;
  switch)
    [ "$(up "$IP")" = 200 ] || { echo "칸 $IDLE 서버가 응답하지 않아요. 먼저 scripts/public.sh build"; exit 1; }
    tailscale funnel --bg "$IP" > /dev/null
    echo "공개 주소($PUBLIC_URL)를 칸 $IDLE (포트 $IP)로 돌렸어요.$( [ -n "$LP" ] && echo " 칸 $LIVE 서버는 되돌리기용으로 켜 둡니다.")"
    ;;
  rollback)
    [ "$(up "$IP")" = 200 ] || { echo "이전 칸 $IDLE 서버가 꺼져 있어서 되돌릴 수 없어요."; exit 1; }
    tailscale funnel --bg "$IP" > /dev/null
    echo "공개 주소를 칸 $IDLE (포트 $IP)로 되돌렸어요."
    ;;
  start)
    [ -n "$LP" ] || { echo "공개가 꺼져 있어서 켤 서버가 없어요."; exit 0; }
    if [ "$(up "$LP")" = 200 ]; then echo "칸 $LIVE 서버는 이미 켜져 있어요."; else start_slot "$LIVE" && echo "칸 $LIVE 서버를 켰어요."; fi
    ;;
  stop)
    if [ -n "$LP" ]; then
      tailscale funnel --https=443 off > /dev/null 2>&1 || true
      [ -z "$(live_port)" ] || { echo "공개가 아직 켜져 있어요. tailscale funnel status 를 보고 직접 꺼 주세요 (tailscale funnel reset 은 8086 센서 연결까지 지움)"; exit 1; }
    fi
    stop_port 3100; stop_port 3101
    echo "공개를 닫고 사이트 서버(3100 · 3101)를 껐어요. 다시 열려면 scripts/public.sh build → switch"
    ;;
  *)
    sed -n '2,20p' "$0"
    exit 1
    ;;
esac
