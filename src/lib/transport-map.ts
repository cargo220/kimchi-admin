// 운송 지도에 올릴 컨테이너와 지구본 선을 만들어요. 순수 계산이라 서버와 테스트가 같이 써요.
// 자리는 대표 로트(첫 칸)의 일정 구간(estimate.windows)으로 추정해요. 숙성 항로 막대와 같은 비율이에요.
import type { Route } from "./db/schema";
import type { ContainerView, LotRow } from "./queries";
import type { Ripeness } from "./ripening";
import { DAY, mainWindow } from "./lot-estimate";
import { fmtDate, MODE_LABEL } from "./format";
import { pointAlong, routeGeo, splitAlong, type GeoPoint } from "./route-geo";

export const STALE_MS = 2 * 60 * 60 * 1000; // 이보다 오래 새 온도가 없으면 신호 없음 (장치 상태 화면과 같은 기준)
const HOUR = 3_600_000;

export type Phase = "empty" | "before" | "moving" | "arrived" | "done";

export type MapContainer = {
  id: string;
  name: string;
  routeId: string;
  routeName: string;
  mode: "sea" | "air";
  phase: Phase;
  position: { lat: number; lng: number } | null; // null이면 지도에 올리지 않고 목록에만
  progress: number; // 주 구간(해상·항공) 진행 0~1
  label: string; // 지금 구간 (estimate.currentLabel)
  worst: Ripeness | null;
  counts: Record<Ripeness, number>;
  lots: { id: string; slot: number; status: Ripeness; phAtConsume: number }[];
  first: LotRow | null; // 운송 막대(RouteTrack)용 대표 로트
  departAt: number | null;
  arriveAt: number | null;
  plannedArriveAt: number | null;
  consumeAt: number | null;
  delayDays: number;
  shipAt: number | null;
  shipped: boolean;
  shipLate: boolean; // 출하 기록 없이 계획 출하일이 지남
  hold: "ship" | "local" | null; // 출하 전 보류 = 출하 보류, 출하 뒤 보류 = 현지 보관 요청 (알림 처리 화면과 같은 뜻)
  report: { vessel: string; position: string; recordedAt: number } | null;
  temp: { tempC: number; recordedAt: number; setC: number; stale: boolean } | null;
  openAlerts: number;
};

type ShipReport = { vessel: string; position: string; recordedAt: Date };
type TempReading = { tempC: number; recordedAt: Date };

export type MapInputs = {
  views: ContainerView[];
  reports: Map<string, ShipReport>; // 컨테이너 id → 최근 선박 보고
  temps: Map<string, TempReading>; // 컨테이너 id → latestTemp 결과
  openAlerts: Map<string, number>;
  now: number;
};

export type GlobePath = { key: string; label: string; tier: "done" | "rest" | "other"; mode: "sea" | "air"; points: GeoPoint[] };

const BAD_FIRST: Ripeness[] = ["over", "under", "ripe"]; // 숙성 항로와 같은 순서: 과숙 위험 > 덜 익음 > 적숙

export function worstOf(statuses: Ripeness[]): Ripeness | null {
  return BAD_FIRST.find((s) => statuses.includes(s)) ?? null;
}

// 주소의 ?c= 값: 여러 개면 첫 값, 없는 번호나 빈 값이면 선택 없음
export function parseSelected(param: string | string[] | undefined, ids: string[]): string | null {
  const value = Array.isArray(param) ? param[0] : param;
  return value && ids.includes(value) ? value : null;
}

// 가장 최근 값으로부터 1시간 안의 값들 평균 (컨테이너 센서)
export function latestTemp(readings: TempReading[]): TempReading | null {
  if (!readings.length) return null;
  const last = readings.reduce((a, b) => (b.recordedAt.getTime() > a.recordedAt.getTime() ? b : a));
  const recent = readings.filter((r) => r.recordedAt.getTime() > last.recordedAt.getTime() - HOUR);
  return { tempC: recent.reduce((sum, r) => sum + r.tempC, 0) / recent.length, recordedAt: last.recordedAt };
}

function toMapContainer(
  v: ContainerView,
  report: ShipReport | undefined,
  temp: TempReading | undefined,
  openAlerts: number,
  now: number,
): MapContainer {
  const rows = v.slots.filter((r): r is LotRow => r !== null);
  const counts: Record<Ripeness, number> = { ripe: 0, under: 0, over: 0 };
  for (const r of rows) counts[r.estimate.status] += 1;
  const base = {
    id: v.id,
    name: v.name,
    routeId: v.route.id,
    routeName: v.route.name,
    mode: v.route.mode,
    worst: worstOf(rows.map((r) => r.estimate.status)),
    counts,
    lots: rows.map((r) => ({ id: r.id, slot: r.slot ?? 0, status: r.estimate.status, phAtConsume: r.estimate.phAtConsume })),
    report: report ? { vessel: report.vessel, position: report.position, recordedAt: report.recordedAt.getTime() } : null,
    openAlerts,
  };

  const first = rows[0];
  if (!first) {
    return {
      ...base, phase: "empty", position: null, progress: 0, label: "실린 로트 없음", first: null,
      departAt: null, arriveAt: null, plannedArriveAt: null, consumeAt: null, delayDays: 0,
      shipAt: null, shipped: false, shipLate: false, hold: null, temp: null,
    };
  }

  const windows = first.estimate.windows;
  const main = mainWindow(windows);
  const geo = routeGeo(v.route.id, v.route.name, v.route.mode);
  let phase: Phase;
  let progress = 0;
  let position: MapContainer["position"] = null;
  if (rows.every((r) => r.stage === "done")) {
    phase = "done";
  } else if (now < main.start) {
    phase = "before";
    if (geo) position = { lat: geo.from.lat, lng: geo.from.lng };
  } else if (now < main.end) {
    phase = "moving";
    progress = (now - main.start) / (main.end - main.start);
    if (geo) {
      const [lat, lng] = pointAlong(geo.points, progress);
      position = { lat, lng };
    }
  } else {
    phase = "arrived";
    progress = 1;
    if (geo) position = { lat: geo.to.lat, lng: geo.to.lng };
  }

  const delayDays = first.estimate.delayDays;
  // 설정 온도는 지금 구간(출하 기록이 없으면 공장 숙성)의 온도
  const setC = (windows[first.estimate.currentIndex] ?? windows[windows.length - 1]).tempC;
  const hold = rows.some((r) => !r.shippedAt && r.status === "hold") ? "ship" : rows.some((r) => r.shippedAt && r.status === "hold") ? "local" : null;
  return {
    ...base,
    phase,
    position,
    progress,
    label: first.estimate.currentLabel,
    first,
    departAt: main.start,
    arriveAt: main.end,
    plannedArriveAt: main.end - delayDays * DAY,
    consumeAt: first.estimate.consumeAt.getTime(),
    delayDays,
    shipAt: (first.shippedAt ?? first.plannedShipAt).getTime(),
    shipped: !!first.shippedAt,
    shipLate: !first.shippedAt && first.plannedShipAt.getTime() < now,
    hold,
    temp: temp ? { tempC: temp.tempC, recordedAt: temp.recordedAt.getTime(), setC, stale: now - temp.recordedAt.getTime() > STALE_MS } : null,
  };
}

// 오른쪽 칸 꼬리표: 지연, 출하 늦음(상자 스캔 화면과 같은 말), 보류
export function containerNotes(c: MapContainer): string[] {
  const notes: string[] = [];
  if (c.delayDays > 0) notes.push(`지연 ${Math.round(c.delayDays)}일`);
  if (c.shipLate && c.shipAt !== null) notes.push(`${fmtDate(c.shipAt)} 예정이었는데 출하 기록 없음`);
  if (c.hold === "ship") notes.push("출하 보류");
  if (c.hold === "local") notes.push("현지 보관 요청");
  return notes;
}

// 오른쪽 칸 일정 줄. 출하 전이면 운송 막대가 소비일 대신 출하 예정일을 보여 주므로 소비일을 여기에 붙여요.
export function scheduleText(c: MapContainer): { main: string; late: string | null } | null {
  if (c.departAt === null || c.arriveAt === null || c.plannedArriveAt === null) return null;
  const leave = c.mode === "air" ? "출발" : "출항";
  const depart = c.phase === "before" ? `${leave} 예정 ${fmtDate(c.departAt)}` : `${leave} ${fmtDate(c.departAt)}`;
  const arrive = c.phase === "arrived" ? `도착 ${fmtDate(c.arriveAt)}` : `도착 예정 ${fmtDate(c.arriveAt)}`;
  const consume = !c.shipped && c.consumeAt !== null ? ` · 소비 ${fmtDate(c.consumeAt)}` : "";
  const lateDays = Math.round((c.arriveAt - c.plannedArriveAt) / DAY);
  return { main: `${depart} → ${arrive}${consume}`, late: lateDays > 0 ? `계획 ${fmtDate(c.plannedArriveAt)}보다 ${lateDays}일 늦음` : null };
}

// 컨테이너 번호 순, 소비가 끝난 컨테이너는 맨 뒤
export function buildMapContainers({ views, reports, temps, openAlerts, now }: MapInputs): MapContainer[] {
  return views
    .map((v) => toMapContainer(v, reports.get(v.id), temps.get(v.id), openAlerts.get(v.id) ?? 0, now))
    .sort((a, b) => Number(a.phase === "done") - Number(b.phase === "done") || a.id.localeCompare(b.id, "ko", { numeric: true }));
}

// 지구본 선: 컨테이너가 있는 노선은 남은 길(rest) + 컨테이너마다 지나온 길(done), 나머지 노선은 흐리게(other)
export function buildGlobePaths(routes: Route[], containers: MapContainer[]): GlobePath[] {
  const paths: GlobePath[] = [];
  for (const route of routes) {
    const geo = routeGeo(route.id, route.name, route.mode);
    if (!geo) continue;
    const days = route.segments.find((s) => !s.land)?.days ?? 0;
    const label = `${route.name} ${MODE_LABEL[route.mode]} · ${days}일`;
    const here = containers.filter((c) => c.routeId === route.id && c.position && (c.phase === "before" || c.phase === "moving" || c.phase === "arrived"));
    paths.push({ key: route.id, label, tier: here.length ? "rest" : "other", mode: route.mode, points: geo.points });
    for (const c of here) {
      if (c.phase === "before") continue;
      paths.push({ key: `${route.id}:${c.id}`, label: `${label} · ${c.name}`, tier: "done", mode: route.mode, points: splitAlong(geo.points, c.progress).done });
    }
  }
  return paths;
}
