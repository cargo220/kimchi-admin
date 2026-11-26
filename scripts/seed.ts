// 개발용 데이터베이스 초기화: 로그인 테이블 + 첫 관리자 계정 + 모의 운송 데이터
// 실행: npm run db:reset   (센서·RFID가 실제로 연결되면 모의 데이터 부분은 지웁니다)
import { setupAdmin } from "./admin-account";
import { db, sqlite } from "../src/lib/db/connection";
import {
  alerts, devices, lots, phSamples, rfidScans, routes, shipPositions, temperatureReadings,
  type Lot, type Segment,
} from "../src/lib/db/schema";
import { reverseShipment } from "../src/lib/ripening";
import { DAY, plannedWindows } from "../src/lib/lot-estimate";

const HOUR = 3_600_000;
const NOW = Date.now();

// 항상 같은 모의 데이터가 나오도록 고정 시드 난수
let seed = 20261119;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const jitter = (n: number) => (rand() * 2 - 1) * n;

const ROUTES: { id: string; name: string; mode: "sea" | "air"; segments: Segment[] }[] = [
  {
    id: "la-sea", name: "미국 LA", mode: "sea",
    segments: [
      { label: "국내 운송 · 선적", days: 3, tempC: 2, land: true },
      { label: "해상 운송", days: 12, tempC: 0 },
      { label: "통관 · 반출", days: 4.5, tempC: 2, land: true },
      { label: "현지 창고 → 소비", days: 3, tempC: 3 },
    ],
  },
  {
    id: "la-air", name: "미국 LA", mode: "air",
    segments: [
      { label: "국내 운송", days: 1, tempC: 2, land: true },
      { label: "항공 특송", days: 1, tempC: 4 },
      { label: "통관 · 반출", days: 2, tempC: 2, land: true },
      { label: "현지 창고 → 소비", days: 3, tempC: 3 },
    ],
  },
  {
    id: "shanghai-sea", name: "중국 상하이", mode: "sea",
    segments: [
      { label: "국내 운송 · 선적", days: 2, tempC: 2, land: true },
      { label: "해상 운송", days: 1.5, tempC: 0 },
      { label: "통관 · 반출", days: 3, tempC: 2, land: true },
      { label: "현지 창고 → 소비", days: 3, tempC: 3 },
    ],
  },
  {
    id: "tokyo-sea", name: "일본 도쿄", mode: "sea",
    segments: [
      { label: "국내 운송 · 선적", days: 2, tempC: 2, land: true },
      { label: "해상 운송", days: 2.4, tempC: 0 },
      { label: "통관 · 반출", days: 2, tempC: 2, land: true },
      { label: "현지 창고 → 소비", days: 3, tempC: 3 },
    ],
  },
  {
    id: "singapore-sea", name: "싱가포르", mode: "sea",
    segments: [
      { label: "국내 운송 · 선적", days: 3, tempC: 2, land: true },
      { label: "해상 운송", days: 10, tempC: 0 },
      { label: "통관 · 반출", days: 3, tempC: 2, land: true },
      { label: "현지 창고 → 소비", days: 3, tempC: 3 },
    ],
  },
  {
    id: "sydney-sea", name: "호주 시드니", mode: "sea",
    segments: [
      { label: "국내 운송 · 선적", days: 3, tempC: 2, land: true },
      { label: "해상 운송", days: 15, tempC: 0 },
      { label: "통관 · 반출", days: 4, tempC: 2, land: true },
      { label: "현지 창고 → 소비", days: 3, tempC: 3 },
    ],
  },
  {
    id: "newyork-sea", name: "미국 뉴욕", mode: "sea",
    segments: [
      { label: "국내 운송 · 선적", days: 3, tempC: 2, land: true },
      { label: "해상 운송", days: 28, tempC: 0 },
      { label: "통관 · 반출", days: 4.5, tempC: 2, land: true },
      { label: "현지 창고 → 소비", days: 3, tempC: 3 },
    ],
  },
];

// 모의 로트: 출하 기준 시각(지금으로부터 며칠 전/후)과 상태
const LOTS: {
  id: string; routeId: string; shipOffsetDays: number; shipped: boolean;
  stage: Lot["stage"]; boxes: number; delayDays?: number; excursion?: boolean; offlineHours?: number;
}[] = [
  { id: "L-2611-07", routeId: "la-sea", shipOffsetDays: -8, shipped: true, stage: "sea", boxes: 120, delayDays: 3, offlineHours: 3.2 },
  { id: "L-2611-05", routeId: "shanghai-sea", shipOffsetDays: -4.5, shipped: true, stage: "customs", boxes: 80 },
  { id: "L-2611-09", routeId: "sydney-sea", shipOffsetDays: -1.5, shipped: true, stage: "domestic", boxes: 96, excursion: true },
  { id: "L-2611-03", routeId: "tokyo-sea", shipOffsetDays: -7.5, shipped: true, stage: "warehouse", boxes: 60 },
  { id: "L-2611-11", routeId: "singapore-sea", shipOffsetDays: 1, shipped: false, stage: "factory", boxes: 72 },
  { id: "L-2611-12", routeId: "la-air", shipOffsetDays: 2, shipped: false, stage: "factory", boxes: 24 },
  { id: "L-2610-28", routeId: "la-sea", shipOffsetDays: -26, shipped: true, stage: "done", boxes: 110 },
];

// 실제 라즈베리파이 센서(InfluxDB)를 붙일 로트. 바꾸려면 .env.local에 LIVE_SENSOR_LOT=로트번호
const LIVE_SENSOR_LOT = process.env.LIVE_SENSOR_LOT ?? "L-2611-07";

function seedData() {
  for (const t of [alerts, phSamples, shipPositions, rfidScans, temperatureReadings, devices, lots, routes]) {
    db.delete(t).run();
  }
  db.insert(routes).values(ROUTES).run();

  const READERS = [
    { id: "RD-01", name: "공장 출하 게이트 리더", location: "공장 출하장", point: "출하" as const },
    { id: "RD-02", name: "부산항 선적 게이트 리더", location: "부산항", point: "선적" as const },
    { id: "RD-03", name: "도착항 하역 게이트 리더", location: "도착항", point: "하역" as const },
    { id: "RD-04", name: "현지 창고 입고 리더", location: "현지 창고", point: "입고" as const },
  ];
  db.insert(devices).values([
    ...READERS.map((r) => ({ id: r.id, name: r.name, kind: "rfid-reader" as const, location: r.location, lastSeenAt: new Date(NOW - (2 + rand() * 6) * 60_000) })),
    { id: "PC-01", name: "공장 스캔 PC", kind: "scan-pc", location: "공장 출하장", lastSeenAt: new Date(NOW - 60_000) },
    { id: "PC-02", name: "부산항 스캔 PC", kind: "scan-pc", location: "부산항", lastSeenAt: new Date(NOW - 4 * 60_000) },
    { id: "PC-03", name: "현지 창고 스캔 PC", kind: "scan-pc", location: "현지 창고", lastSeenAt: new Date(NOW - 50 * 60_000) },
    { id: "SR-01", name: "선박 수신 프로그램", kind: "ship-receiver", location: "본사 서버", lastSeenAt: new Date(NOW - 3 * 60_000) },
  ]).run();

  for (const spec of LOTS) {
    const route = ROUTES.find((r) => r.id === spec.routeId)!;
    const plan = reverseShipment({ targetPh: 4.4, transport: route.segments, factoryTempC: 5 });
    const shipAt = NOW + spec.shipOffsetDays * DAY;
    const brinedAt = shipAt - plan.daysAfterBrining * DAY;
    const lot: Lot = {
      id: spec.id, routeId: route.id, targetPh: 4.4, factoryTempC: 5,
      brinedAt: new Date(brinedAt), plannedShipAt: new Date(shipAt),
      shippedAt: spec.shipped ? new Date(shipAt) : null,
      stage: spec.stage, status: "normal", boxes: spec.boxes, note: null,
    };
    db.insert(lots).values(lot).run();

    const num = spec.id.slice(-2);
    const done = spec.stage === "done";
    const gateway = `RPi-${num}`;
    const sensors = [1, 2, 3].map((i) => `TS-${num}-${i}`);
    const lastSeen = new Date(NOW - (spec.offlineHours ? spec.offlineHours * HOUR : (1 + rand() * 4) * 60_000));
    const location = spec.stage === "factory" ? "공장 숙성고" : done ? "공장 보관 (회수)" : "냉장 컨테이너";
    db.insert(devices).values([
      { id: gateway, name: `라즈베리파이 ${num}`, kind: "gateway", location, lotId: done ? null : lot.id, lastSeenAt: done ? new Date(NOW - 3 * DAY) : lastSeen },
      ...sensors.map((id, i) => {
        // 실시간 센서로 쓸 로트는 팀원 수집기의 sensor_id(dht11_01~03)와 연결
        const live = spec.id === LIVE_SENSOR_LOT;
        return {
          id, name: `${live ? "온습도" : "온도"} 센서 ${num}-${i + 1}`, kind: "sensor" as const, location, lotId: done ? null : lot.id,
          lastSeenAt: done ? new Date(NOW - 3 * DAY) : lastSeen,
          externalId: live ? `dht11_0${i + 1}` : null,
        };
      }),
    ]).run();

    // 온도 기록 (1시간마다, 센서 3개)
    const windows = plannedWindows(lot, route.segments, spec.delayDays ?? 0);
    const end = Math.min(NOW - (spec.offlineHours ?? 0) * HOUR, windows[windows.length - 1].end);
    const excursionFrom = NOW - 26 * HOUR;
    const rows: (typeof temperatureReadings.$inferInsert)[] = [];
    const offsets = sensors.map(() => jitter(0.3));
    for (let t = brinedAt; t < end; t += HOUR) {
      const w = windows.find((x) => t >= x.start && t < x.end) ?? windows[windows.length - 1];
      let base = w.tempC;
      if (spec.excursion && t >= excursionFrom && t < excursionFrom + 6 * HOUR) base = 9;
      sensors.forEach((deviceId, i) => {
        rows.push({ deviceId, lotId: lot.id, recordedAt: new Date(t), tempC: +(base + offsets[i] + jitter(0.25)).toFixed(2) });
      });
    }
    for (let i = 0; i < rows.length; i += 500) db.insert(temperatureReadings).values(rows.slice(i, i + 500)).run();

    // RFID: 지나간 지점마다 한 번씩
    if (spec.shipped) {
      const tag = `E280-${Math.floor(rand() * 0xffff).toString(16).toUpperCase().padStart(4, "0")}-${num}`;
      const points = [
        { point: "출하" as const, at: windows[1].start, reader: "RD-01" },
        { point: "선적" as const, at: windows[2].start, reader: "RD-02" },
        { point: "하역" as const, at: windows[3].start, reader: "RD-03" },
        { point: "입고" as const, at: windows[4].start, reader: "RD-04" },
      ];
      db.insert(rfidScans).values(
        points.filter((p) => p.at <= NOW).map((p) => ({ tagId: tag, lotId: lot.id, readerId: p.reader, point: p.point, scannedAt: new Date(p.at + rand() * 40 * 60_000) })),
      ).run();

      db.insert(phSamples).values({ lotId: lot.id, measuredAt: new Date(shipAt - 2 * HOUR), ph: +(plan.shipPh + jitter(0.03)).toFixed(2), kind: "출하 전" }).run();
      if (done) db.insert(phSamples).values({ lotId: lot.id, measuredAt: new Date(windows[4].start + 6 * HOUR), ph: 4.37, kind: "도착 후" }).run();
    }

    // 선박 위치 (해상 구간에 들어간 로트만)
    if (spec.shipped && route.mode === "sea" && windows[2].start <= NOW) {
      const planned = windows[2].start + route.segments[1].days * DAY;
      const eta = planned + (spec.delayDays ?? 0) * DAY;
      const trail = spec.stage === "sea"
        ? ["부산항 출항", "대한해협 통과", "북태평양 (하와이 북서쪽 약 1,800km)"]
        : ["부산항 출항", "도착항 입항"];
      trail.forEach((position, i) => {
        db.insert(shipPositions).values({
          lotId: lot.id, vessel: `한빛 ${num}호`, position,
          recordedAt: new Date(Math.min(NOW - HOUR, windows[2].start + (i / Math.max(1, trail.length - 1)) * (Math.min(NOW, planned) - windows[2].start))),
          eta: new Date(i === trail.length - 1 ? eta : planned), plannedEta: new Date(planned),
        }).run();
      });
    }
  }

  db.insert(alerts).values([
    { lotId: "L-2611-07", kind: "delay", message: "선박 도착 예정이 3일 늦어졌어요 (선사 ETA 변경).", createdAt: new Date(NOW - 5 * HOUR) },
    { lotId: "L-2611-09", kind: "temperature", message: "국내 운송 중 냉장 트럭 온도가 9℃까지 올라 6시간 이어졌어요.", createdAt: new Date(NOW - 20 * HOUR) },
    { lotId: "L-2611-07", kind: "device", message: "라즈베리파이 07 신호가 3시간째 없어요.", createdAt: new Date(NOW - 2 * HOUR) },
    { lotId: "L-2611-03", kind: "delay", message: "통관이 하루 늦어졌어요.", createdAt: new Date(NOW - 3 * DAY), status: "resolved", decision: "keep", decidedBy: process.env.ADMIN_NAME ?? "관리자", decidedAt: new Date(NOW - 3 * DAY + 2 * HOUR) },
  ]).run();

  const count = (t: string) => (sqlite.prepare(`select count(*) n from ${t}`).get() as { n: number }).n;
  console.log(`로트 ${count("lots")}개, 장치 ${count("devices")}개, 온도 기록 ${count("temperature_readings")}건, RFID ${count("rfid_scans")}건, 알림 ${count("alerts")}건`);
}

setupAdmin()
  .then(seedData)
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
