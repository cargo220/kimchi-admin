// 개발용 데이터베이스 초기화: 로그인 테이블 + 첫 관리자 계정 + 모의 운송 데이터
// 실행: npm run db:reset   (센서·RFID가 실제로 연결되면 모의 데이터 부분은 지웁니다)
import { setupAdmin } from "./admin-account";
import { db, sqlite } from "../src/lib/db/connection";
import {
  alerts, containers, devices, lots, phSamples, questions, rfidScans, routes, shipPositions, temperatureReadings,
  type Lot, type Segment,
} from "../src/lib/db/schema";
import { reverseShipment } from "../src/lib/ripening";
import { DAY, mainWindow, plannedWindows } from "../src/lib/lot-estimate";
import { routeGeo } from "../src/lib/route-geo";
import { shipTrail } from "../src/lib/ship-trail";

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

// 축소 모형: 컨테이너 2개, 칸마다 로트(=김치 상자) 하나씩 10칸. 로트 번호는 「컨테이너-칸」(예: 2-3)
// 같은 컨테이너의 로트는 경로·출하일·단계가 같고, 담근 날과 공장 숙성 온도만 칸마다 조금씩 다릅니다.
const CONTAINERS: {
  id: string; routeId: string; shipOffsetDays: number; shipped: boolean; stage: Lot["stage"];
  delayDays?: number; excursion?: boolean; brineOffsetDays?: number;
}[] = [
  // 배가 3일 늦어지는 만큼 덜 익혀 보냈다고 치고(담금을 1.3일 늦춤), 칸마다 차이로 몇 개만 과숙 위험이 되게 함
  { id: "1", routeId: "la-sea", shipOffsetDays: -8, shipped: true, stage: "sea", delayDays: 3, brineOffsetDays: 1.3 },
  { id: "2", routeId: "tokyo-sea", shipOffsetDays: 1, shipped: false, stage: "factory", excursion: true },
];
// 칸 1~10: 담근 날을 계획보다 며칠 당기거나(−, 더 익음) 늦추고(+, 덜 익음), 공장 숙성 온도를 조금씩 바꿈
const SLOT_VARIATION = [
  { brineShiftDays: 0, factoryTempC: 5 },
  { brineShiftDays: -0.6, factoryTempC: 5 },
  { brineShiftDays: 0.8, factoryTempC: 5 },
  { brineShiftDays: -1.2, factoryTempC: 5.5 },
  { brineShiftDays: 1.6, factoryTempC: 4.5 },
  { brineShiftDays: 0.3, factoryTempC: 5 },
  { brineShiftDays: -3.5, factoryTempC: 6 },
  { brineShiftDays: 3, factoryTempC: 4.5 },
  { brineShiftDays: -0.3, factoryTempC: 5 },
  { brineShiftDays: 0.5, factoryTempC: 5.5 },
];

// 컨테이너마다 라즈베리파이 1대 + 온습도 센서 1개 (GPIO 4 = 7번 핀). 센서는 InfluxDB의 sensor_id로 연결합니다.
//   컨테이너 1 ← picat  (dht11_01)
//   컨테이너 2 ← picat2 (dht11_02)
// 한쪽만 실시간으로 쓰려면 .env.local에 LIVE_SENSOR_CONTAINERS=1 처럼 적습니다 (쉼표로 여러 개).
const LIVE_SENSORS: Record<string, { gateway: string; ids: string[] }> = {
  "1": { gateway: "picat", ids: ["dht11_01"] },
  "2": { gateway: "picat2", ids: ["dht11_02"] },
};
const LIVE_SENSOR_CONTAINERS = (process.env.LIVE_SENSOR_CONTAINERS ?? "1,2").split(",").map((s) => s.trim()).filter(Boolean);

function seedData() {
  for (const t of [questions, alerts, phSamples, shipPositions, rfidScans, temperatureReadings, devices, lots, containers, routes]) {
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

  for (const c of CONTAINERS) {
    const route = ROUTES.find((r) => r.id === c.routeId)!;
    db.insert(containers).values({ id: c.id, name: `컨테이너 ${c.id}`, routeId: route.id }).run();
    const shipAt = NOW + c.shipOffsetDays * DAY;

    // 칸마다 로트 하나
    const containerLots: Lot[] = SLOT_VARIATION.map((v, i) => {
      const slot = i + 1;
      const plan = reverseShipment({ targetPh: 4.4, transport: route.segments, factoryTempC: v.factoryTempC });
      const brinedAt = shipAt - (plan.daysAfterBrining - v.brineShiftDays - (c.brineOffsetDays ?? 0)) * DAY;
      return {
        id: `${c.id}-${slot}`, containerId: c.id, slot, routeId: route.id, targetPh: 4.4, factoryTempC: v.factoryTempC,
        brinedAt: new Date(brinedAt), plannedShipAt: new Date(shipAt), shippedAt: c.shipped ? new Date(shipAt) : null,
        stage: c.stage, status: "normal", boxes: 1, note: null,
      };
    });
    db.insert(lots).values(containerLots).run();
    const first = containerLots[0];

    // 컨테이너마다 라즈베리파이 1대 + 센서 1개. 알림은 1번 칸 로트에 붙고, 온도는 컨테이너 로트 전체에 씁니다.
    const live = LIVE_SENSOR_CONTAINERS.includes(c.id) ? LIVE_SENSORS[c.id] : undefined;
    const location = c.stage === "factory" ? `공장 숙성고 (컨테이너 ${c.id})` : `냉장 컨테이너 ${c.id}`;
    const sensors = [`TS-${c.id}-1`];
    const lastSeen = new Date(NOW - (1 + rand() * 4) * 60_000);
    db.insert(devices).values([
      { id: `RPi-${c.id}`, name: `라즈베리파이 ${c.id}${live ? ` (${live.gateway})` : ""}`, kind: "gateway", location, lotId: first.id, containerId: c.id, lastSeenAt: lastSeen },
      ...sensors.map((id, i) => ({
        id, name: `컨테이너 ${c.id} ${live ? "온습도" : "온도"} 센서 ${i + 1}`, kind: "sensor" as const, location,
        lotId: first.id, containerId: c.id, lastSeenAt: lastSeen,
        // 실시간 센서는 그 라즈베리파이 수집기의 sensor_id와 연결
        externalId: live?.ids[i] ?? null,
      })),
    ]).run();

    // 온도 기록 (1시간마다, 컨테이너 센서): 가장 먼저 담근 로트부터 지금까지
    const windows = plannedWindows(first, route.segments, c.delayDays ?? 0, NOW);
    const from = Math.min(...containerLots.map((l) => l.brinedAt.getTime()));
    const end = Math.min(NOW, windows[windows.length - 1].end);
    const excursionFrom = NOW - 26 * HOUR;
    const rows: (typeof temperatureReadings.$inferInsert)[] = [];
    const offsets = sensors.map(() => jitter(0.3));
    for (let t = from; t < end; t += HOUR) {
      const w = windows.find((x) => t >= x.start && t < x.end) ?? (t < windows[0].start ? windows[0] : windows[windows.length - 1]);
      let base = w.tempC;
      if (c.excursion && t >= excursionFrom && t < excursionFrom + 6 * HOUR) base = 9;
      sensors.forEach((deviceId, i) => {
        rows.push({ deviceId, lotId: first.id, recordedAt: new Date(t), tempC: +(base + offsets[i] + jitter(0.25)).toFixed(2) });
      });
    }
    for (let i = 0; i < rows.length; i += 500) db.insert(temperatureReadings).values(rows.slice(i, i + 500)).run();

    if (c.shipped) {
      for (const lot of containerLots) {
        // 상자 스캔: 지나간 지점마다 한 번씩 (RFID·QR은 나중에 정함)
        const tag = `TAG-${lot.id}`;
        const points = [
          { point: "출하" as const, at: windows[1].start, reader: "RD-01" },
          { point: "선적" as const, at: windows[2].start, reader: "RD-02" },
          { point: "하역" as const, at: windows[3].start, reader: "RD-03" },
          { point: "입고" as const, at: windows[4].start, reader: "RD-04" },
        ];
        db.insert(rfidScans).values(
          points.filter((p) => p.at <= NOW).map((p) => ({ tagId: tag, lotId: lot.id, readerId: p.reader, point: p.point, scannedAt: new Date(p.at + rand() * 40 * 60_000) })),
        ).run();
        const plan = reverseShipment({ targetPh: lot.targetPh, transport: route.segments, factoryTempC: lot.factoryTempC });
        db.insert(phSamples).values({ lotId: lot.id, measuredAt: new Date(shipAt - 2 * HOUR), ph: +(plan.shipPh + jitter(0.05)).toFixed(2), kind: "출하 전" }).run();
      }

      // 선박 위치: 컨테이너를 실은 배 (1번 칸 로트에 기록, 지연은 컨테이너 전체에 적용)
      // 보고 글은 보고 시각에 일정상 배가 있을 노선 위 자리예요 (운송 지도와 같은 계산).
      const main = mainWindow(windows);
      const geo = routeGeo(route.id, route.name, route.mode);
      if (route.mode === "sea" && geo && main.start <= NOW) {
        const eta = main.end;
        const planned = eta - (c.delayDays ?? 0) * DAY;
        for (const row of shipTrail(geo, { seaStart: main.start, planned, eta, now: NOW, atSea: c.stage === "sea" })) {
          db.insert(shipPositions).values({ lotId: first.id, vessel: `한빛 ${c.id}호`, ...row, plannedEta: new Date(planned) }).run();
        }
      }
    }
  }

  db.insert(alerts).values([
    { lotId: "1-1", kind: "delay", message: "컨테이너 1을 실은 배의 도착 예정이 3일 늦어졌어요 (선사 ETA 변경).", createdAt: new Date(NOW - 5 * HOUR) },
    { lotId: "1-7", kind: "ripeness", message: "1-7 로트가 소비 전에 적숙 범위보다 더 익을 것 같아요.", createdAt: new Date(NOW - 9 * HOUR) },
    { lotId: "2-1", kind: "temperature", message: "컨테이너 2 공장 숙성고 온도가 9℃까지 올라 6시간 이어졌어요.", createdAt: new Date(NOW - 20 * HOUR) },
    { lotId: "2-4", kind: "delay", message: "출하 트럭 배차가 하루 늦어졌어요.", createdAt: new Date(NOW - 3 * DAY), status: "resolved", decision: "keep", decidedBy: process.env.ADMIN_NAME ?? "관리자", decidedAt: new Date(NOW - 3 * DAY + 2 * HOUR) },
  ]).run();

  const count = (t: string) => (sqlite.prepare(`select count(*) n from ${t}`).get() as { n: number }).n;
  console.log(`컨테이너 ${count("containers")}개, 로트 ${count("lots")}개, 장치 ${count("devices")}개, 온도 기록 ${count("temperature_readings")}건, RFID ${count("rfid_scans")}건, 알림 ${count("alerts")}건`);
}

setupAdmin()
  .then(seedData)
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
