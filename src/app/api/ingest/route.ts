// 장치 → 데이터베이스 수신 창구
// 라즈베리파이(온도)와 스캔 PC(RFID)가 x-device-key 헤더를 붙여 POST 합니다.
//
// 온도 (라즈베리파이, 끊겼던 동안 쌓인 기록을 한 번에 보내도 됨)
//   { "type": "temperature", "gatewayId": "RPi-07", "lotId": "L-2611-07",
//     "readings": [{ "deviceId": "TS-07-1", "recordedAt": "2026-11-19T10:00:00+09:00", "tempC": 0.4, "humidity": 91 }] }
//   (humidity는 없어도 됨. InfluxDB를 쓰는 경우에는 이 창구 대신 src/lib/sensors 가 직접 읽어 옵니다.)
// RFID (스캔 PC)
//   { "type": "rfid", "scanPcId": "PC-02", "readerId": "RD-02", "lotId": "L-2611-11",
//     "tagId": "E280-1A2B-11", "point": "선적", "scannedAt": "2026-11-20T08:12:00+09:00" }
import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { devices, lots, rfidScans, temperatureReadings } from "@/lib/db/schema";
import { raiseTemperatureAlert } from "@/lib/alert-rules";

const temperature = z.object({
  type: z.literal("temperature"),
  gatewayId: z.string(),
  lotId: z.string().optional(),
  readings: z.array(z.object({ deviceId: z.string(), recordedAt: z.coerce.date(), tempC: z.number().min(-40).max(80), humidity: z.number().min(0).max(100).optional() })).min(1).max(5000),
});
const rfid = z.object({
  type: z.literal("rfid"),
  scanPcId: z.string(),
  readerId: z.string(),
  lotId: z.string(),
  tagId: z.string(),
  point: z.enum(["출하", "선적", "하역", "입고"]),
  scannedAt: z.coerce.date(),
});
const body = z.discriminatedUnion("type", [temperature, rfid]);

const NEXT_STAGE = { 출하: "domestic", 선적: "sea", 하역: "customs", 입고: "warehouse" } as const;

function authorized(req: NextRequest) {
  const expected = process.env.DEVICE_API_KEY;
  const given = req.headers.get("x-device-key");
  if (!expected || !given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "장치 키가 없거나 틀렸어요." }, { status: 401 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "형식이 맞지 않아요.", issues: parsed.error.issues }, { status: 400 });
  const data = parsed.data;
  const now = new Date();

  if (data.type === "temperature") {
    const ids = [...new Set([data.gatewayId, ...data.readings.map((r) => r.deviceId)])];
    const known = db.select({ id: devices.id }).from(devices).where(inArray(devices.id, ids)).all().map((d) => d.id);
    const unknown = ids.filter((id) => !known.includes(id));
    if (unknown.length) return NextResponse.json({ error: `등록되지 않은 장치: ${unknown.join(", ")}` }, { status: 400 });

    db.insert(temperatureReadings).values(data.readings.map((r) => ({ ...r, humidity: r.humidity ?? null, lotId: data.lotId ?? null }))).run();
    db.update(devices).set({ lastSeenAt: now }).where(inArray(devices.id, ids)).run();

    if (data.lotId) raiseTemperatureAlert(data.lotId, Math.max(...data.readings.map((r) => r.tempC)), data.gatewayId, now);
    return NextResponse.json({ ok: true, saved: data.readings.length });
  }

  const lot = db.select().from(lots).where(eq(lots.id, data.lotId)).get();
  if (!lot) return NextResponse.json({ error: "로트를 찾을 수 없어요." }, { status: 404 });
  // RFID는 지금 쓰지 않아 리더 · 스캔 PC 장치를 만들어 두지 않았어요. 쓰려면 장치 목록에 먼저 등록합니다.
  const readers = db.select({ id: devices.id }).from(devices).where(inArray(devices.id, [data.readerId, data.scanPcId])).all().map((d) => d.id);
  const missing = [data.readerId, data.scanPcId].filter((id) => !readers.includes(id));
  if (missing.length) return NextResponse.json({ error: `등록되지 않은 장치: ${missing.join(", ")}` }, { status: 400 });
  db.insert(rfidScans).values({ tagId: data.tagId, lotId: data.lotId, readerId: data.readerId, point: data.point, scannedAt: data.scannedAt }).run();
  db.update(lots).set({ stage: NEXT_STAGE[data.point], ...(data.point === "출하" ? { shippedAt: data.scannedAt } : {}) }).where(eq(lots.id, data.lotId)).run();
  db.update(devices).set({ lastSeenAt: now }).where(inArray(devices.id, [data.readerId, data.scanPcId])).run();
  return NextResponse.json({ ok: true });
}
