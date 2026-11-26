// 센서 수집기: 서버가 켜져 있는 동안 10초마다 센서 데이터베이스를 확인합니다.
// - 장치 목록의 마지막 신호·센서 상태를 갱신 (센서 + 같은 로트의 라즈베리파이)
// - 온도가 기준을 넘으면 온도 이탈 알림
// - 측정값이 2분 넘게 끊기면 장치 알림
// 화면을 아무도 안 보고 있어도 알림이 생기도록 화면 요청과 따로 돕니다. (src/instrumentation.ts에서 시작)
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db/connection";
import { devices } from "../db/schema";
import { raiseAlert, raiseTemperatureAlert } from "../alert-rules";
import { latestBySensor } from "./influx";
import { liveSensorDevices } from "./live";

const INTERVAL_MS = 10_000;
const FRESH_MS = 5 * 60_000; // 이보다 오래된 측정값으로는 온도 알림을 만들지 않음 (예전 시험 기록 등)
const NO_DATA_MS = 2 * 60_000; // 측정값이 이만큼 끊기면 장치 알림
const RECENT_MS = 30 * 60_000; // 최근까지 들어오던 센서만 끊김 알림 대상

const STATUS_TEXT: Record<string, string> = {
  disconnected: "연결 끊김",
  device_error: "장치 오류",
  read_error: "읽기 오류 반복",
};

export async function collectOnce(now = Date.now()) {
  const list = liveSensorDevices();
  if (!list.length) return { sensors: 0 };
  const latest = await latestBySensor(list.map((d) => d.externalId!));

  const seenByLot = new Map<string, number>();
  const hotByLot = new Map<string, { temp: number; name: string }>();
  const silentByLot = new Map<string, string[]>();
  for (const d of list) {
    const l = latest.get(d.externalId!);
    if (!l) continue;
    const seen = Math.max(l.statusAt ?? 0, l.measuredAt ?? 0);
    if (seen) db.update(devices).set({ lastSeenAt: new Date(seen), sensorStatus: l.status }).where(eq(devices.id, d.id)).run();
    if (!d.lotId) continue;
    seenByLot.set(d.lotId, Math.max(seenByLot.get(d.lotId) ?? 0, seen));

    if (l.tempC !== null && l.measuredAt && now - l.measuredAt < FRESH_MS) {
      const cur = hotByLot.get(d.lotId);
      if (!cur || l.tempC > cur.temp) hotByLot.set(d.lotId, { temp: l.tempC, name: d.name });
    }

    const lastGood = l.measuredAt ?? 0;
    if (seen && now - seen < RECENT_MS && now - lastGood > NO_DATA_MS) {
      const why = STATUS_TEXT[l.status ?? ""] ?? (now - seen > NO_DATA_MS ? "신호 없음" : "측정값 없음");
      const list = silentByLot.get(d.lotId) ?? [];
      list.push(`${d.name}(${d.externalId}, ${why})`);
      silentByLot.set(d.lotId, list);
    }
  }

  // 같은 로트에서 여러 센서가 끊기면 알림 하나로 묶음
  for (const [lotId, list] of silentByLot) {
    const who = list.length === 1 ? list[0] : `${list[0]} 외 ${list.length - 1}개`;
    raiseAlert(lotId, "device", `${who}에서 2분 넘게 온도가 들어오지 않아요.`, new Date(now));
  }

  // 센서 값은 라즈베리파이를 거쳐 오므로, 같은 로트의 라즈베리파이도 살아 있는 것으로 봅니다.
  for (const [lotId, seen] of seenByLot) {
    const gateways = db.select().from(devices).where(and(eq(devices.kind, "gateway"), eq(devices.lotId, lotId))).all();
    const stale = gateways.filter((g) => !g.lastSeenAt || g.lastSeenAt.getTime() < seen).map((g) => g.id);
    if (stale.length) db.update(devices).set({ lastSeenAt: new Date(seen) }).where(inArray(devices.id, stale)).run();
  }
  for (const [lotId, hot] of hotByLot) raiseTemperatureAlert(lotId, hot.temp, hot.name, new Date(now));

  return { sensors: list.length, found: latest.size };
}

const g = globalThis as unknown as { __kimchiSensorCollector?: ReturnType<typeof setInterval> };

export function startSensorCollector() {
  if (g.__kimchiSensorCollector) return;
  let lastError = "";
  const tick = () =>
    collectOnce()
      .then(() => {
        if (lastError) console.log("[센서 수집기] 센서 데이터베이스 연결이 돌아왔어요.");
        lastError = "";
      })
      .catch((e: Error) => {
        // 같은 오류는 한 번만 출력
        if (e.message !== lastError) console.warn(`[센서 수집기] ${e.message}`);
        lastError = e.message;
      });
  g.__kimchiSensorCollector = setInterval(tick, INTERVAL_MS);
  void tick();
  console.log(`[센서 수집기] ${INTERVAL_MS / 1000}초마다 센서 데이터베이스를 확인합니다.`);
}
