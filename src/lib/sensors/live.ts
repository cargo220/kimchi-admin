// 우리 장치 목록(devices.externalId) ↔ 센서 데이터베이스(sensor_id) 연결
import { and, eq, inArray, isNotNull, or } from "drizzle-orm";
import { db } from "../db/connection";
import { devices, lots } from "../db/schema";
import { bucketsBySensor, influxEnabled, latestBySensor, type SensorLatest } from "./influx";

const DAY = 86_400_000;

// lotId를 주면 그 로트의 센서만. 로트가 컨테이너에 있으면 그 컨테이너에 단 센서 전체를 돌려줍니다.
export function liveSensorDevices(lotId?: string) {
  if (!influxEnabled()) return [];
  let where = undefined;
  if (lotId) {
    const lot = db.select({ containerId: lots.containerId }).from(lots).where(eq(lots.id, lotId)).get();
    where = lot?.containerId ? eq(devices.containerId, lot.containerId) : eq(devices.lotId, lotId);
  }
  return db.select().from(devices)
    .where(and(eq(devices.kind, "sensor"), isNotNull(devices.externalId), where))
    .all();
}

export type LiveSensor = Omit<SensorLatest, "sensorId"> & {
  deviceId: string;
  name: string;
  lotId: string | null;
  containerId: string | null;
  externalId: string;
};
export type LiveRow = { t: number } & Record<string, number>;
export type LiveSnapshot = {
  ok: boolean;
  error?: string;
  serverTime: number;
  sensors: LiveSensor[];
  temp: LiveRow[]; // 최근 30분, 1분 평균, 열 이름 = deviceId
  humidity: LiveRow[];
};

function toRows(buckets: { deviceId: string; t: number; v: number | null }[]): LiveRow[] {
  const byT = new Map<number, LiveRow>();
  for (const b of buckets) {
    if (b.v === null) continue;
    const row = byT.get(b.t) ?? ({ t: b.t } as LiveRow);
    row[b.deviceId] = +b.v.toFixed(2);
    byT.set(b.t, row);
  }
  return [...byT.values()].sort((a, b) => a.t - b.t);
}

export async function liveSnapshot(lotId?: string, minutes = 30): Promise<LiveSnapshot> {
  const now = Date.now();
  const list = liveSensorDevices(lotId);
  const blank = list.map((d) => ({
    deviceId: d.id, name: d.name, lotId: d.lotId, containerId: d.containerId, externalId: d.externalId!,
    status: null, statusAt: null, error: null, gpio: null, pin: null, tempC: null, humidity: null, measuredAt: null,
  }));
  if (!list.length) return { ok: true, serverTime: now, sensors: [], temp: [], humidity: [] };

  const ids = list.map((d) => d.externalId!);
  const byExt = new Map(list.map((d) => [d.externalId!, d.id]));
  try {
    const [latest, buckets] = await Promise.all([
      latestBySensor(ids),
      bucketsBySensor(ids, { since: now - minutes * 60_000, every: "1m" }),
    ]);
    const sensors = blank.map((s) => {
      const l = latest.get(s.externalId);
      return l ? { ...s, ...l, deviceId: s.deviceId } : s;
    });
    const mapped = buckets.map((b) => ({ ...b, deviceId: byExt.get(b.sensorId)! }));
    return {
      ok: true,
      serverTime: now,
      sensors,
      temp: toRows(mapped.map((b) => ({ deviceId: b.deviceId, t: b.t, v: b.tempC }))),
      humidity: toRows(mapped.map((b) => ({ deviceId: b.deviceId, t: b.t, v: b.humidity }))),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message, serverTime: now, sensors: blank, temp: [], humidity: [] };
  }
}

export type LiveReading = { deviceId: string; lotId: string; recordedAt: Date; tempC: number; humidity: number | null };

// pH 계산용: 실시간 센서의 1시간 평균 (담금 시점부터, 최대 60일)
export async function liveHourlyReadings(): Promise<{ ok: boolean; error?: string; rows: LiveReading[] }> {
  const list = liveSensorDevices().filter((d) => d.lotId);
  if (!list.length) return { ok: true, rows: [] };
  // 센서가 단 컨테이너의 로트 중 가장 먼저 담근 날부터 읽습니다.
  const containerIds = [...new Set(list.map((d) => d.containerId).filter((c): c is string => !!c))];
  const lotRows = db.select({ id: lots.id, brinedAt: lots.brinedAt }).from(lots)
    .where(or(inArray(lots.id, [...new Set(list.map((d) => d.lotId!))]), containerIds.length ? inArray(lots.containerId, containerIds) : undefined)).all();
  const since = Math.max(Date.now() - 60 * DAY, Math.min(...lotRows.map((l) => l.brinedAt.getTime())));
  const byExt = new Map(list.map((d) => [d.externalId!, d]));
  try {
    const buckets = await bucketsBySensor([...byExt.keys()], { since, every: "1h" });
    return {
      ok: true,
      rows: buckets.map((b) => {
        const d = byExt.get(b.sensorId)!;
        return { deviceId: d.id, lotId: d.lotId!, recordedAt: new Date(b.t), tempC: b.tempC, humidity: b.humidity };
      }),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message, rows: [] };
  }
}
