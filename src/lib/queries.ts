import "server-only";
import { cache } from "react";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { db } from "./db/client";
import { liveHourlyReadings } from "./sensors/live";
import { influxEnabled } from "./sensors/influx";
import {
  alerts, devices, lots, phSamples, rfidScans, routes, shipPositions, temperatureReadings,
  type Lot, type Route,
} from "./db/schema";
import { estimateLot, DAY } from "./lot-estimate";

export type LotRow = Lot & { route: Route; estimate: ReturnType<typeof estimateLot> };

function delayDaysFor(lotId: string) {
  const last = db.select().from(shipPositions).where(eq(shipPositions.lotId, lotId)).orderBy(desc(shipPositions.recordedAt)).limit(1).get();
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

  const byLot = new Map<string, SensorReading[]>();
  const push = (lotId: string | null, r: SensorReading) => {
    if (!lotId) return;
    const list = byLot.get(lotId) ?? [];
    list.push(r);
    byLot.set(lotId, list);
  };
  for (const r of stored) {
    if (liveKeys.has(`${r.deviceId}:${Math.floor(r.recordedAt.getTime() / HOUR)}`)) continue;
    push(r.lotId, { deviceId: r.deviceId, recordedAt: r.recordedAt, tempC: r.tempC, humidity: r.humidity });
  }
  for (const r of live.rows) push(r.lotId, { deviceId: r.deviceId, recordedAt: r.recordedAt, tempC: r.tempC, humidity: r.humidity });
  if (live.rows.length) for (const list of byLot.values()) list.sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());

  return { byLot, source: { enabled: influxEnabled(), ok: live.ok, error: live.error } };
});

async function readingsFor(lotId: string) {
  return (await sensorReadings()).byLot.get(lotId) ?? [];
}

export function getRoutes() {
  return db.select().from(routes).all();
}

export async function getLotRows(): Promise<LotRow[]> {
  const routeMap = new Map(getRoutes().map((r) => [r.id, r]));
  const { byLot } = await sensorReadings();
  return db
    .select()
    .from(lots)
    .orderBy(desc(lots.plannedShipAt))
    .all()
    .map((lot) => {
      const route = routeMap.get(lot.routeId)!;
      const estimate = estimateLot(lot, route.segments, byLot.get(lot.id) ?? [], { delayDays: delayDaysFor(lot.id) });
      return { ...lot, route, estimate };
    });
}

export async function getLotDetail(id: string) {
  const lot = db.select().from(lots).where(eq(lots.id, id)).get();
  if (!lot) return null;
  const route = db.select().from(routes).where(eq(routes.id, lot.routeId)).get()!;
  const readings = await readingsFor(id);
  const estimate = estimateLot(lot, route.segments, readings, { delayDays: delayDaysFor(id) });
  return {
    lot,
    route,
    estimate,
    readings,
    scans: db.select().from(rfidScans).where(eq(rfidScans.lotId, id)).orderBy(asc(rfidScans.scannedAt)).all(),
    ship: db.select().from(shipPositions).where(eq(shipPositions.lotId, id)).orderBy(asc(shipPositions.recordedAt)).all(),
    samples: db.select().from(phSamples).where(eq(phSamples.lotId, id)).orderBy(asc(phSamples.measuredAt)).all(),
    alerts: db.select().from(alerts).where(eq(alerts.lotId, id)).orderBy(desc(alerts.createdAt)).all(),
    devices: db.select().from(devices).where(eq(devices.lotId, id)).all(),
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

// 대시보드용: 최근 48시간 로트별 평균 온도 (1시간 단위)
export async function recentTemperatures(lotIds: string[], hours = 48) {
  const since = Date.now() - hours * HOUR;
  const { byLot } = await sensorReadings();
  const byHour = new Map<number, Record<string, { sum: number; n: number }>>();
  for (const lotId of lotIds) {
    for (const r of byLot.get(lotId) ?? []) {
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
