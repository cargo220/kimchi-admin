// 로트 한 개의 현재 pH와 소비 시점 pH를 추정합니다.
// - 지금까지: 실제 온도 기록(컨테이너 센서 평균, 1시간 단위). 기록이 빈 시간은 계획 온도로 채움
// - 앞으로: 남은 운송 구간의 계획 온도 + 선박 지연 일수
import type { Lot, Segment } from "./db/schema";
import {
  equivalentDays,
  phAfter,
  reverseShipment,
  ripeness,
  weight,
  type TempSpan,
} from "./ripening";

export const DAY = 86_400_000;
const HOUR = 3_600_000;

export type Reading = { recordedAt: Date; tempC: number };

export type Window = { start: number; end: number; tempC: number; label: string; land?: boolean };

// 담금부터 소비까지 계획된 구간들 (시각 포함)
// 출하 기록이 없으면 아직 공장에 있다고 봅니다. 계획 출하일이 지났으면 출하가 지금부터 시작된다고 봅니다.
export function plannedWindows(lot: Lot, segments: Segment[], delayDays = 0, now = Date.now()): Window[] {
  const shipAt = lot.shippedAt ? lot.shippedAt.getTime() : Math.max(lot.plannedShipAt.getTime(), now);
  const windows: Window[] = [
    { start: lot.brinedAt.getTime(), end: shipAt, tempC: lot.factoryTempC, label: "공장 숙성" },
  ];
  let t = shipAt;
  for (const s of segments) {
    // 지연은 해상(또는 항공) 구간을 늘리는 것으로 처리
    const isMain = !s.land && s === segments.find((x) => !x.land);
    const days = s.days + (isMain ? delayDays : 0);
    windows.push({ start: t, end: t + days * DAY, tempC: s.tempC, label: s.label, land: s.land });
    t += days * DAY;
  }
  return windows;
}

// 지금 구간 번호: 출하 기록이 없으면 담근 뒤로는 공장 숙성(0번), 그 밖에는 지금이 든 구간. 없으면 -1 (담금 전·소비 완료)
// 출하 시각을 지금으로 민 로트는 공장 칸이 지금 끝나므로, 구간 범위로만 판정하면 경계에서 다음 칸으로 넘어가 버려요.
export function currentWindowIndex(lot: Pick<Lot, "shippedAt">, windows: Window[], now: number) {
  if (!lot.shippedAt && now >= windows[0].start) return 0;
  return windows.findIndex((w) => now >= w.start && now < w.end);
}

// 막대용: 구간마다 지난 정도(0~1)와 지금 구간인지. 지금 구간 번호를 따르므로 글자와 막대가 늘 같아요.
export function windowProgress(windows: Window[], current: number, now: number) {
  return windows.map((w, i) => {
    if (current === -1) return { done: now >= w.end ? 1 : 0, here: false };
    if (i !== current) return { done: i < current ? 1 : 0, here: false };
    return { done: Math.min(1, Math.max(0, (now - w.start) / (w.end - w.start))), here: true };
  });
}

// 주 구간 = 공장 숙성 다음의 첫 비육상 구간(해상이나 항공). 지연 일수가 더해지는 구간입니다.
export function mainWindow(windows: Window[]): Window {
  return windows.slice(1).find((w) => !w.land) ?? windows[1] ?? windows[0];
}

function plannedTempAt(windows: Window[], t: number) {
  return (windows.find((w) => t >= w.start && t < w.end) ?? windows[windows.length - 1]).tempC;
}

// 시간별 평균 온도 (컨테이너 센서들 → 1개 값)
export function hourlyAverages(readings: Reading[]) {
  const buckets = new Map<number, { sum: number; n: number }>();
  for (const r of readings) {
    const h = Math.floor(r.recordedAt.getTime() / HOUR);
    const b = buckets.get(h) ?? { sum: 0, n: 0 };
    b.sum += r.tempC;
    b.n += 1;
    buckets.set(h, b);
  }
  return buckets;
}

export function estimateLot(
  lot: Lot,
  segments: Segment[],
  readings: Reading[],
  { delayDays = 0, now = Date.now() }: { delayDays?: number; now?: number } = {},
) {
  const windows = plannedWindows(lot, segments, delayDays, now);
  const consumeAt = windows[windows.length - 1].end;
  const until = Math.min(now, consumeAt);
  const hourly = hourlyAverages(readings);

  // 지금까지의 5℃ 환산일수
  let equivSoFar = 0;
  const start = lot.brinedAt.getTime();
  for (let h = Math.floor(start / HOUR); h * HOUR < until; h++) {
    const b = hourly.get(h);
    const temp = b ? b.sum / b.n : plannedTempAt(windows, h * HOUR);
    // 담금 시각이 낀 첫 시간과 지금이 낀 마지막 시간은 지난 만큼만 셈
    const hours = (Math.min((h + 1) * HOUR, until) - Math.max(h * HOUR, start)) / HOUR;
    equivSoFar += (weight(temp) * hours) / 24;
  }
  const phNow = phAfter(Math.max(0, equivSoFar));

  // 앞으로 남은 구간
  const remaining: TempSpan[] = [];
  for (const w of windows) {
    const from = Math.max(w.start, until);
    if (w.end > from) remaining.push({ days: (w.end - from) / DAY, tempC: w.tempC, label: w.label });
  }
  const phAtConsume = phAfter(equivalentDays(remaining), phNow);

  const plan = reverseShipment({ targetPh: lot.targetPh, transport: segments, factoryTempC: lot.factoryTempC });
  const currentIndex = currentWindowIndex(lot, windows, now);

  return {
    phNow,
    phAtConsume,
    status: ripeness(phAtConsume),
    consumeAt: new Date(consumeAt),
    plannedShipPh: plan.shipPh,
    currentLabel: now >= consumeAt ? "소비 완료" : windows[currentIndex]?.label ?? "담금 전",
    currentIndex,
    delayDays,
    windows,
  };
}
