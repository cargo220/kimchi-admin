// 서버와 화면이 함께 쓰는 기준값 (다른 모듈을 불러오지 않는 파일)
export const TEMP_LIMIT_C = 8; // 이 온도를 넘으면 온도 이탈 알림
export const LIVE_STALE_MS = 30_000; // 팀원 수집기는 5초마다 기록 → 30초 넘게 새 기록이 없으면 응답 없음
