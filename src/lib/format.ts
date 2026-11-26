import type { Ripeness } from "./ripening";

const dateFmt = new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", timeZone: "Asia/Seoul" });
const dateTimeFmt = new Intl.DateTimeFormat("ko-KR", {
  month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul",
});

export const fmtDate = (d: Date | number) => dateFmt.format(d);
export const fmtDateTime = (d: Date | number) => dateTimeFmt.format(d);
export const fmtPh = (ph: number) => ph.toFixed(2);

export function fmtAgo(d: Date | number, now = Date.now()) {
  const min = Math.round((now - new Date(d).getTime()) / 60_000);
  if (min < 1) return "방금";
  if (min < 60) return `${min}분 전`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}

export function fmtInDays(d: Date | number, now = Date.now()) {
  const days = (new Date(d).getTime() - now) / 86_400_000;
  if (Math.abs(days) < 0.5) return "오늘";
  return days > 0 ? `${Math.round(days)}일 뒤` : `${Math.round(-days)}일 전`;
}

export const RIPENESS_LABEL: Record<Ripeness, string> = {
  ripe: "적숙 예정",
  under: "덜 익음",
  over: "과숙 위험",
};

export const STAGE_LABEL = {
  factory: "공장 숙성",
  domestic: "국내 운송",
  sea: "해상 운송",
  customs: "통관 · 반출",
  warehouse: "현지 창고",
  done: "소비 완료",
} as const;

export const LOT_STATUS_LABEL = { normal: "정상 진행", hold: "출하 보류", expedite: "출하 앞당김" } as const;

export const ALERT_KIND_LABEL = {
  delay: "지연",
  temperature: "온도 이탈",
  ripeness: "숙성도",
  device: "장치",
} as const;

export const DECISION_LABEL = { expedite: "출하 앞당김", hold: "출하 보류", keep: "그대로 진행" } as const;

export const DEVICE_KIND_LABEL = {
  sensor: "센서",
  gateway: "라즈베리파이",
  "rfid-reader": "RFID 리더",
  "scan-pc": "스캔 PC",
  "ship-receiver": "선박 수신",
} as const;

export const MODE_LABEL = { sea: "해상", air: "항공" } as const;

// 실시간 센서(팀원 수집기)가 보내는 상태값
export const SENSOR_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "err" }> = {
  ok: { label: "정상", tone: "ok" },
  connected: { label: "연결됨", tone: "ok" },
  reconnected: { label: "다시 연결됨", tone: "ok" },
  read_error: { label: "읽기 오류", tone: "warn" },
  disconnected: { label: "연결 끊김", tone: "err" },
  device_error: { label: "장치 오류", tone: "err" },
};

// 서버 화면은 요청마다 한 번 그려지므로, 그 요청 시각을 기준 시각으로 씁니다.
export const requestTime = () => Date.now();
