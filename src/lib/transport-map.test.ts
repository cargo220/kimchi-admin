import test from "node:test";
import assert from "node:assert/strict";
import type { Lot, Route, Segment } from "./db/schema";
import type { ContainerView, LotRow } from "./queries";
import { estimateLot } from "./lot-estimate";
import { pointAlong, routeGeo } from "./route-geo";
import { buildGlobePaths, buildMapContainers, containerNotes, latestTemp, parseSelected, scheduleText, worstOf, type MapInputs } from "./transport-map";
import { fmtDate } from "./format";
import { DAY, HOUR, LA_ROUTE, NOW as now, SEGMENTS, makeLot, near } from "./test-fixtures";

const row = (lot: Lot, delay: number): LotRow => ({ ...lot, route: LA_ROUTE, estimate: estimateLot(lot, SEGMENTS, [], { delayDays: delay, now }) });
const view = (id: string, rows: LotRow[]): ContainerView => ({
  id, name: `컨테이너 ${id}`, routeId: "la-sea", route: LA_ROUTE,
  slots: Array.from({ length: 10 }, (_, i) => rows.find((r) => r.slot === i + 1) ?? null),
});

// 1번 컨테이너, 1칸 로트, 8일 전 출하, 지연 3일, 보고 1시간 전, 온도 10분 전 0.4℃, 알림 2건
function movingInput(): MapInputs {
  const lot = makeLot({ containerId: "1", slot: 1, shippedAt: new Date(now - 8 * DAY), stage: "sea" });
  return {
    views: [view("1", [row(lot, 3)])],
    reports: new Map([["1", { vessel: "한빛 1호", position: "x", recordedAt: new Date(now - HOUR) }]]),
    temps: new Map([["1", { tempC: 0.4, recordedAt: new Date(now - 10 * 60_000) }]]),
    openAlerts: new Map([["1", 2]]),
    now,
  };
}

const SHORT: Segment[] = [
  { label: "국내 운송 · 선적", days: 2, tempC: 2, land: true },
  { label: "해상 운송", days: 2.4, tempC: 0 },
  { label: "통관 · 반출", days: 2, tempC: 2, land: true },
  { label: "현지 창고 → 소비", days: 3, tempC: 3 },
];
const routes: Route[] = [
  LA_ROUTE,
  { id: "tokyo-sea", name: "일본 도쿄", mode: "sea", segments: SHORT },
  { id: "osaka-sea", name: "일본 오사카", mode: "sea", segments: SHORT },
];
const empty = { reports: new Map(), temps: new Map(), openAlerts: new Map(), now };

test("바다 위: 일정 비율 자리, 지연 반영", () => {
  const [c] = buildMapContainers(movingInput());
  assert.equal(c.phase, "moving");
  near(c.progress, 1 / 3, 1e-6);
  const [lat, lng] = pointAlong(routeGeo("la-sea", "미국 LA", "sea")!.points, 1 / 3);
  near(c.position!.lat, lat, 1e-9);
  near(c.position!.lng, lng, 1e-9);
  assert.equal(c.delayDays, 3);
  assert.equal(c.arriveAt! - c.plannedArriveAt!, 3 * DAY);
  assert.deepEqual([c.temp!.setC, c.temp!.stale, c.openAlerts, c.report!.vessel], [0, false, 2, "한빛 1호"]);
});

test("출하 기록 없이 예정일 지남 + 보류: 부산에 빈 원", () => {
  const lot = makeLot({ containerId: "2", slot: 1, plannedShipAt: new Date(now - DAY), status: "hold" });
  const [c] = buildMapContainers({ views: [view("2", [row(lot, 0)])], ...empty });
  assert.deepEqual([c.phase, c.shipLate, c.hold, c.label], ["before", true, "ship", "공장 숙성"]);
  assert.deepEqual(c.position, { lat: 35.08, lng: 129.05 });
  assert.deepEqual(containerNotes(c), [`${fmtDate(now - DAY)} 예정이었는데 출하 기록 없음`, "출하 보류"]);
});

test("출하 예정일 지남: 설정 온도는 공장 온도 (경계에서도)", () => {
  const lot = makeLot({ containerId: "2", slot: 1, factoryTempC: 5 });
  const temps = new Map([["2", { tempC: 6.1, recordedAt: new Date(now - 10 * 60_000) }]]);
  const [c] = buildMapContainers({ views: [view("2", [row(lot, 0)])], ...empty, temps });
  assert.equal(c.temp!.setC, 5);
});

test("보류: 출하 전 로트 중 하나라도 보류면 출하 보류, 출하한 뒤 보류면 현지 보관 요청", () => {
  const waiting = [1, 2, 3, 4, 5].map((slot) => makeLot({ id: `2-${slot}`, containerId: "2", slot, plannedShipAt: new Date(now + DAY), status: slot === 5 ? "hold" : "normal" }));
  const [before] = buildMapContainers({ views: [view("2", waiting.map((l) => row(l, 0)))], ...empty });
  assert.equal(before.hold, "ship");
  const shipped = makeLot({ containerId: "1", slot: 1, shippedAt: new Date(now - 8 * DAY), stage: "sea", status: "hold" });
  const [sea] = buildMapContainers({ views: [view("1", [row(shipped, 3)])], ...empty });
  assert.equal(sea.hold, "local");
  assert.deepEqual(containerNotes(sea), ["지연 3일", "현지 보관 요청"]);
});

test("일정 줄: 출항 전이면 소비 예정일도, 늦으면 계획보다 며칠 늦은지", () => {
  const lot = makeLot({ containerId: "2", slot: 1, plannedShipAt: new Date(now + DAY) });
  const [before] = buildMapContainers({ views: [view("2", [row(lot, 0)])], ...empty });
  assert.deepEqual(scheduleText(before), {
    main: `출항 예정 ${fmtDate(before.departAt!)} → 도착 예정 ${fmtDate(before.arriveAt!)} · 소비 ${fmtDate(before.consumeAt!)}`,
    late: null,
  });
  const [moving] = buildMapContainers(movingInput());
  assert.deepEqual(scheduleText(moving), {
    main: `출항 ${fmtDate(moving.departAt!)} → 도착 예정 ${fmtDate(moving.arriveAt!)}`,
    late: `계획 ${fmtDate(moving.plannedArriveAt!)}보다 3일 늦음`,
  });
});

test("도착 뒤: 도착항", () => {
  const lot = makeLot({ containerId: "3", slot: 1, shippedAt: new Date(now - 20 * DAY), stage: "customs" });
  const [c] = buildMapContainers({ views: [view("3", [row(lot, 0)])], ...empty });
  assert.deepEqual([c.phase, c.progress, c.position], ["arrived", 1, { lat: 33.72, lng: -118.24 }]);
});

test("빈 컨테이너와 끝난 컨테이너: 목록에만, 끝난 건 맨 뒤", () => {
  const done = makeLot({ containerId: "1", slot: 1, shippedAt: new Date(now - 40 * DAY), stage: "done" });
  const out = buildMapContainers({ views: [view("1", [row(done, 0)]), view("2", [])], ...empty });
  assert.deepEqual(out.map((c) => [c.id, c.phase, c.position, c.label === "실린 로트 없음"]), [["2", "empty", null, true], ["1", "done", null, false]]);
});

test("온도: 오래되면 신호 없음, 최근 1시간 평균", () => {
  assert.deepEqual(
    latestTemp([
      { recordedAt: new Date(now - 5 * HOUR), tempC: 9 },
      { recordedAt: new Date(now - 50 * 60_000), tempC: 1 },
      { recordedAt: new Date(now - 20 * 60_000), tempC: 2 },
      { recordedAt: new Date(now - 10 * 60_000), tempC: 3 },
    ]),
    { tempC: 2, recordedAt: new Date(now - 10 * 60_000) },
  );
  assert.equal(latestTemp([]), null);
  const stale = { ...movingInput(), temps: new Map([["1", { tempC: 0.4, recordedAt: new Date(now - 3 * HOUR) }]]) };
  assert.equal(buildMapContainers(stale)[0].temp!.stale, true);
});

test("가장 나쁜 숙성, 주소의 c", () => {
  assert.equal(worstOf(["ripe", "under", "over"]), "over");
  assert.equal(worstOf(["ripe", "under"]), "under");
  assert.equal(worstOf([]), null);
  assert.equal(parseSelected("2", ["1", "2"]), "2");
  assert.equal(parseSelected("9", ["1", "2"]), null);
  assert.equal(parseSelected(undefined, ["1"]), null);
  assert.equal(parseSelected(["2", "1"], ["1", "2"]), "2");
  assert.equal(parseSelected("", ["1"]), null);
});

test("지구본 선: 운항 중 노선은 남은 길 + 지나온 길, 나머지는 흐리게, 모르는 노선은 뺌", () => {
  const [moving] = buildMapContainers(movingInput());
  const paths = buildGlobePaths(routes, [moving]);
  assert.deepEqual(paths.map((p) => `${p.key}:${p.tier}`).sort(), ["la-sea:1:done", "la-sea:rest", "tokyo-sea:other"]);
  const done = paths.find((p) => p.tier === "done")!;
  near(done.points.at(-1)![0], moving.position!.lat, 1e-9);
  assert.equal(paths.find((p) => p.key === "la-sea")!.label, "미국 LA 해상 · 12일");
});
