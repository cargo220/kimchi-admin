import "server-only";
import { cache } from "react";
import { and, asc, count, desc, eq, inArray } from "drizzle-orm";
import { db } from "./db/client";
import { liveHourlyReadings } from "./sensors/live";
import { influxEnabled } from "./sensors/influx";
import {
  alerts, containers, devices, lots, phSamples, rfidScans, routes, shipPositions, temperatureReadings,
  CONTAINER_SLOTS, type Container, type Lot, type Route,
} from "./db/schema";
import { estimateLot, DAY } from "./lot-estimate";
import { buildGlobePaths, buildMapContainers, latestTemp } from "./transport-map";

export type LotRow = Lot & { route: Route; estimate: ReturnType<typeof estimateLot> };

// 배 지연: 같은 컨테이너에 실린 로트는 같은 배를 타므로, 컨테이너 안 어느 로트에 기록돼 있어도 같이 씁니다.
function delayDaysFor(lot: Pick<Lot, "id" | "containerId">) {
  const ids = lot.containerId
    ? db.select({ id: lots.id }).from(lots).where(eq(lots.containerId, lot.containerId)).all().map((r) => r.id)
    : [lot.id];
  const last = db.select().from(shipPositions).where(inArray(shipPositions.lotId, ids)).orderBy(desc(shipPositions.recordedAt)).limit(1).get();
  if (!last) return 0;
  return Math.max(0, (last.eta.getTime() - last.plannedEta.getTime()) / DAY);
}

export type SensorReading = { deviceId: string; recordedAt: Date; tempC: number; humidity: number | null };
const HOUR = 3_600_000;

// 로트별 온도 기록 = 저장된 기록 + 센서 데이터베이스(InfluxDB)의 1시간 평균
// 같은 센서·같은 시간대가 겹치면 센서 데이터베이스 값을 씁니다. 한 요청 안에서는 한 번만 읽습니다.
export const sensorReadings = cache(async () => {
  const stored = db
    .select({
      lotId: temperatureReadings.lotId, deviceId: temperatureReadings.deviceId, recordedAt: temperatureReadings.recordedAt,
      tempC: temperatureReadings.tempC, humidity: temperatureReadings.humidity,
    })
    .from(temperatureReadings)
    .orderBy(asc(temperatureReadings.recordedAt))
    .all();
  const live = await liveHourlyReadings();
  const liveKeys = new Set(live.rows.map((r) => `${r.deviceId}:${Math.floor(r.recordedAt.getTime() / HOUR)}`));

  // 컨테이너에 단 센서 값은 그 컨테이너 로트 전체의 온도로 씁니다.
  const containerOf = new Map(db.select({ id: devices.id, containerId: devices.containerId }).from(devices).all().map((d) => [d.id, d.containerId]));
  const byLot = new Map<string, SensorReading[]>();
  const byContainer = new Map<string, SensorReading[]>();
  const add = (map: Map<string, SensorReading[]>, key: string, r: SensorReading) => {
    const list = map.get(key) ?? [];
    list.push(r);
    map.set(key, list);
  };
  const push = (lotId: string | null, r: SensorReading) => {
    const containerId = containerOf.get(r.deviceId);
    if (containerId) add(byContainer, containerId, r);
    else if (lotId) add(byLot, lotId, r);
  };
  for (const r of stored) {
    if (liveKeys.has(`${r.deviceId}:${Math.floor(r.recordedAt.getTime() / HOUR)}`)) continue;
    push(r.lotId, { deviceId: r.deviceId, recordedAt: r.recordedAt, tempC: r.tempC, humidity: r.humidity });
  }
  for (const r of live.rows) push(r.lotId, { deviceId: r.deviceId, recordedAt: r.recordedAt, tempC: r.tempC, humidity: r.humidity });
  if (live.rows.length) {
    for (const list of [...byLot.values(), ...byContainer.values()]) list.sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
  }

  const forLot = (lot: Pick<Lot, "id" | "containerId">) =>
    (lot.containerId ? byContainer.get(lot.containerId) : undefined) ?? byLot.get(lot.id) ?? [];
  return { byLot, byContainer, forLot, source: { enabled: influxEnabled(), ok: live.ok, error: live.error } };
});

export function getRoutes() {
  return db.select().from(routes).all();
}

// 로트 순서: 컨테이너 번호 → 칸 번호 (1-1, 1-2 … 1-10, 2-1 …), 컨테이너 없는 로트는 뒤에 출하일 순
export function compareLots(a: Pick<Lot, "containerId" | "slot" | "plannedShipAt">, b: Pick<Lot, "containerId" | "slot" | "plannedShipAt">) {
  if (a.containerId && b.containerId) return a.containerId.localeCompare(b.containerId, "ko", { numeric: true }) || (a.slot ?? 0) - (b.slot ?? 0);
  if (a.containerId || b.containerId) return a.containerId ? -1 : 1;
  return b.plannedShipAt.getTime() - a.plannedShipAt.getTime();
}

export async function getLotRows(now = Date.now()): Promise<LotRow[]> {
  const routeMap = new Map(getRoutes().map((r) => [r.id, r]));
  const { forLot } = await sensorReadings();
  return db
    .select()
    .from(lots)
    .all()
    .sort(compareLots)
    .map((lot) => {
      const route = routeMap.get(lot.routeId)!;
      const estimate = estimateLot(lot, route.segments, forLot(lot), { delayDays: delayDaysFor(lot), now });
      return { ...lot, route, estimate };
    });
}

export type ContainerView = Container & { route: Route; slots: (LotRow | null)[] };

// 컨테이너 화면용: 컨테이너마다 칸 1~10에 로트를 놓습니다 (빈 칸은 null).
export async function getContainerViews(rows?: LotRow[]): Promise<ContainerView[]> {
  const all = rows ?? (await getLotRows());
  const routeMap = new Map(getRoutes().map((r) => [r.id, r]));
  return db.select().from(containers).all()
    .sort((a, b) => a.id.localeCompare(b.id, "ko", { numeric: true }))
    .map((c) => ({
      ...c,
      route: routeMap.get(c.routeId)!,
      slots: Array.from({ length: CONTAINER_SLOTS }, (_, i) => all.find((r) => r.containerId === c.id && r.slot === i + 1) ?? null),
    }));
}

export function getContainers() {
  return db.select().from(containers).all().sort((a, b) => a.id.localeCompare(b.id, "ko", { numeric: true }));
}

export async function getLotDetail(id: string, now = Date.now()) {
  const lot = db.select().from(lots).where(eq(lots.id, id)).get();
  if (!lot) return null;
  const route = db.select().from(routes).where(eq(routes.id, lot.routeId)).get()!;
  const readings = (await sensorReadings()).forLot(lot);
  const estimate = estimateLot(lot, route.segments, readings, { delayDays: delayDaysFor(lot), now });
  return {
    lot,
    route,
    estimate,
    readings,
    scans: db.select().from(rfidScans).where(eq(rfidScans.lotId, id)).orderBy(asc(rfidScans.scannedAt)).all(),
    ship: db.select().from(shipPositions).where(eq(shipPositions.lotId, id)).orderBy(asc(shipPositions.recordedAt)).all(),
    samples: db.select().from(phSamples).where(eq(phSamples.lotId, id)).orderBy(asc(phSamples.measuredAt)).all(),
    alerts: db.select().from(alerts).where(eq(alerts.lotId, id)).orderBy(desc(alerts.createdAt)).all(),
    devices: db.select().from(devices).where(lot.containerId ? eq(devices.containerId, lot.containerId) : eq(devices.lotId, id)).all(),
  };
}

export function getAlerts() {
  return db.select().from(alerts).orderBy(asc(alerts.status), desc(alerts.createdAt)).all();
}

export function countOpenAlerts() {
  return db.select({ n: count() }).from(alerts).where(eq(alerts.status, "open")).get()?.n ?? 0;
}

export function getDevices() {
  return db.select().from(devices).orderBy(asc(devices.kind), asc(devices.id)).all();
}

// 대시보드용: 최근 48시간 컨테이너별 평균 온도 (1시간 단위). 열 이름 = 컨테이너 번호
export async function recentTemperatures(containerIds: string[], hours = 48) {
  const since = Date.now() - hours * HOUR;
  const { byContainer } = await sensorReadings();
  const byHour = new Map<number, Record<string, { sum: number; n: number }>>();
  for (const lotId of containerIds) {
    for (const r of byContainer.get(lotId) ?? []) {
      if (r.recordedAt.getTime() < since) continue;
      const h = Math.floor(r.recordedAt.getTime() / HOUR) * HOUR;
      const slot = byHour.get(h) ?? {};
      const cell = slot[lotId] ?? { sum: 0, n: 0 };
      cell.sum += r.tempC;
      cell.n += 1;
      slot[lotId] = cell;
      byHour.set(h, slot);
    }
  }
  return [...byHour.entries()]
    .sort(([a], [b]) => a - b)
    .map(([t, slot]) => ({ t, ...Object.fromEntries(Object.entries(slot).map(([k, v]) => [k, +(v.sum / v.n).toFixed(2)])) }));
}

export function findLot(id: string) {
  return db.select().from(lots).where(and(eq(lots.id, id))).get();
}

// 운송 지도용: 컨테이너마다 지금 자리·도착 예정·온도·최근 선박 보고·열린 알림, 그리고 지구본에 그릴 노선
export async function getTransportMap(now: number) {
  const rows = await getLotRows(now);
  const views = await getContainerViews(rows);
  const { byContainer } = await sensorReadings();
  const reports = new Map<string, { vessel: string; position: string; recordedAt: Date }>();
  const temps = new Map<string, { tempC: number; recordedAt: Date }>();
  for (const v of views) {
    // 같은 컨테이너 로트는 같은 배를 타므로, 어느 로트에 기록된 보고든 가장 최근 것을 씁니다.
    const ids = rows.filter((r) => r.containerId === v.id).map((r) => r.id);
    const last = ids.length
      ? db.select().from(shipPositions).where(inArray(shipPositions.lotId, ids)).orderBy(desc(shipPositions.recordedAt)).limit(1).get()
      : undefined;
    if (last) reports.set(v.id, { vessel: last.vessel, position: last.position, recordedAt: last.recordedAt });
    const temp = latestTemp(byContainer.get(v.id) ?? []);
    if (temp) temps.set(v.id, temp);
  }
  const containerOf = new Map(rows.map((r) => [r.id, r.containerId]));
  const openAlerts = new Map<string, number>();
  for (const a of getAlerts()) {
    const containerId = a.status === "open" ? containerOf.get(a.lotId) : null;
    if (containerId) openAlerts.set(containerId, (openAlerts.get(containerId) ?? 0) + 1);
  }
  const containers = buildMapContainers({ views, reports, temps, openAlerts, now });
  return { containers, paths: buildGlobePaths(getRoutes(), containers) };
}
