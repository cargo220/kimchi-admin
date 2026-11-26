// 장치 데이터에서 자동으로 알림을 만드는 규칙
// 장치 수신 API(/api/ingest)와 센서 수집기(instrumentation)가 함께 씁니다.
import { and, eq, gte } from "drizzle-orm";
import { db } from "./db/connection";
import { alerts, lots, type Alert } from "./db/schema";
import { TEMP_LIMIT_C } from "./sensors/constants";

export { TEMP_LIMIT_C };

const COOLDOWN_MS = 30 * 60_000; // 관리자가 처리한 뒤 30분 동안은 같은 알림을 다시 만들지 않음

// 같은 로트·종류의 열린 알림이 없고, 방금 처리된 알림도 없을 때만 새로 만듭니다.
export function raiseAlert(lotId: string, kind: Alert["kind"], message: string, now = new Date()) {
  const lot = db.select({ stage: lots.stage }).from(lots).where(eq(lots.id, lotId)).get();
  if (!lot || lot.stage === "done") return false;
  const open = db.select({ id: alerts.id }).from(alerts)
    .where(and(eq(alerts.lotId, lotId), eq(alerts.kind, kind), eq(alerts.status, "open"))).get();
  if (open) return false;
  const recent = db.select({ id: alerts.id }).from(alerts)
    .where(and(eq(alerts.lotId, lotId), eq(alerts.kind, kind), gte(alerts.decidedAt, new Date(now.getTime() - COOLDOWN_MS)))).get();
  if (recent) return false;
  db.insert(alerts).values({ lotId, kind, message, createdAt: now }).run();
  return true;
}

export function raiseTemperatureAlert(lotId: string, maxTempC: number, source: string, now = new Date()) {
  if (maxTempC <= TEMP_LIMIT_C) return false;
  return raiseAlert(lotId, "temperature", `${source} 온도가 ${maxTempC.toFixed(1)}℃까지 올랐어요 (기준 ${TEMP_LIMIT_C}℃).`, now);
}
