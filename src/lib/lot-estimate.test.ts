import test from "node:test";
import assert from "node:assert/strict";
import { currentWindowIndex, estimateLot, mainWindow, plannedWindows, windowProgress } from "./lot-estimate";
import { DAY, NOW as now, SEGMENTS, makeLot } from "./test-fixtures";

test("출하 기록이 없고 계획 출하일이 지났으면 출하를 지금부터로 본다", () => {
  const lot = makeLot({});
  const w = plannedWindows(lot, SEGMENTS, 0, now);
  assert.equal(w[0].end, now);
  assert.equal(w[1].start, now);
  const e = estimateLot(lot, SEGMENTS, [], { now });
  assert.equal(e.currentLabel, "공장 숙성");
  assert.equal(e.consumeAt.getTime(), now + 22.5 * DAY);
});

test("출하 기록이 있으면 실제 출하 시각에서 시작한다", () => {
  const lot = makeLot({ shippedAt: new Date(now - 5 * DAY), stage: "sea" });
  assert.equal(plannedWindows(lot, SEGMENTS, 0, now)[0].end, now - 5 * DAY);
  assert.equal(estimateLot(lot, SEGMENTS, [], { now }).currentLabel, "해상 운송");
});

test("계획 출하일 전이면 계획대로 둔다", () => {
  const lot = makeLot({ plannedShipAt: new Date(now + DAY) });
  assert.equal(plannedWindows(lot, SEGMENTS, 0, now)[0].end, now + DAY);
  assert.equal(estimateLot(lot, SEGMENTS, [], { now }).currentLabel, "공장 숙성");
});

test("지연은 주 구간(해상)에 더한다", () => {
  const m = mainWindow(plannedWindows(makeLot({ shippedAt: new Date(now - 8 * DAY) }), SEGMENTS, 3, now));
  assert.equal(m.label, "해상 운송");
  assert.equal(m.end - m.start, 15 * DAY);
});

test("출하 기록 없이 예정일이 지나면 지금 구간은 공장 숙성이고, 막대도 같다 (경계에서도)", () => {
  const lot = makeLot({});
  const e = estimateLot(lot, SEGMENTS, [], { now });
  assert.equal(e.currentIndex, 0);
  assert.equal(currentWindowIndex(lot, e.windows, now + 5), 0);
  assert.deepEqual(windowProgress(e.windows, e.currentIndex, now + 5).slice(0, 2), [{ done: 1, here: true }, { done: 0, here: false }]);
});

test("바다 위 로트: 지나온 구간은 끝, 해상 구간이 지금", () => {
  const lot = makeLot({ shippedAt: new Date(now - 5 * DAY), stage: "sea" });
  const e = estimateLot(lot, SEGMENTS, [], { now });
  assert.equal(e.currentIndex, 2);
  const p = windowProgress(e.windows, e.currentIndex, now);
  assert.deepEqual([p[0], p[1], p[3]], [{ done: 1, here: false }, { done: 1, here: false }, { done: 0, here: false }]);
  assert.equal(p[2].here, true);
  assert.ok(Math.abs(p[2].done - 2 / 12) < 1e-9);
});

test("담그기 전이면 지금 구간이 없다", () => {
  const lot = makeLot({ brinedAt: new Date(now + DAY), plannedShipAt: new Date(now + 5 * DAY) });
  const e = estimateLot(lot, SEGMENTS, [], { now });
  assert.equal(e.currentIndex, -1);
  assert.equal(e.currentLabel, "담금 전");
  assert.ok(windowProgress(e.windows, e.currentIndex, now).every((x) => x.done === 0 && !x.here));
});
