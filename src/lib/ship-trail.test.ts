import test from "node:test";
import assert from "node:assert/strict";
import { routeGeo } from "./route-geo";
import { shipTrail } from "./ship-trail";
import { DAY, HOUR, NOW } from "./test-fixtures";

const la = routeGeo("la-sea", "미국 LA", "sea")!;

test("바다 위 컨테이너: 보고 3줄, 글은 보고 시각의 일정상 위치", () => {
  const seaStart = NOW - 5 * DAY;
  const planned = seaStart + 12 * DAY;
  const eta = planned + 3 * DAY;
  const trail = shipTrail(la, { seaStart, planned, eta, now: NOW, atSea: true });
  assert.deepEqual(trail.map((r) => r.position), ["부산항 출항", "북태평양 (홋카이도 남동쪽)", "북태평양 (쿠릴 열도 동쪽)"]);
  assert.deepEqual(trail.map((r) => r.recordedAt.getTime()), [seaStart, seaStart + 2.5 * DAY, NOW - HOUR]);
  assert.deepEqual(trail.map((r) => r.eta.getTime()), [planned, planned, eta]);
});

test("도착한 컨테이너: 출항과 입항 2줄", () => {
  const seaStart = NOW - 20 * DAY;
  const planned = seaStart + 12 * DAY;
  const trail = shipTrail(la, { seaStart, planned, eta: planned, now: NOW, atSea: false });
  assert.deepEqual(trail.map((r) => r.position), ["부산항 출항", "LA·롱비치항 입항"]);
  assert.equal(trail[1].recordedAt.getTime(), planned);
});
