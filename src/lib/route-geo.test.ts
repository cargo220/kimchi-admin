import test from "node:test";
import assert from "node:assert/strict";
import { describeAlong, describeReport, pathLength, pointAlong, routeGeo, splitAlong } from "./route-geo";
import { DAY, HOUR, near } from "./test-fixtures";

const la = routeGeo("la-sea", "미국 LA", "sea")!;

test("LA 노선 길이는 약 9,815km", () => near(pathLength(la.points), 9815, 1));

test("날짜변경선을 건너는 보간", () => {
  const [lat, lng] = pointAlong(la.points, 0.5);
  near(lat, 48.43, 0.05);
  near(lng, -173.8, 0.05);
});

test("양 끝은 부산과 LA", () => {
  assert.deepEqual(pointAlong(la.points, 0).slice(0, 2), [35.08, 129.05]);
  assert.deepEqual(pointAlong(la.points, 1).slice(0, 2), [33.72, -118.24]);
});

test("splitAlong은 자른 점을 양쪽에 넣는다", () => {
  const { done, rest } = splitAlong(la.points, 0.5);
  assert.deepEqual(done.at(-1), rest[0]);
  assert.equal(done.length + rest.length, la.points.length + 2);
  near(done.at(-1)![1], -173.8, 0.05);
});

test("위치 글", () => {
  assert.equal(describeAlong(la, 0), "부산항 출항");
  assert.equal(describeAlong(la, 0.13), "쓰가루 해협");
  assert.equal(describeAlong(la, 0.208), "북태평양 (홋카이도 남동쪽)");
  assert.equal(describeAlong(la, 0.333), "북태평양 (쿠릴 열도 동쪽)");
  assert.equal(describeAlong(la, 1), "LA·롱비치항 입항");
  assert.equal(describeReport(la, 0, 12 * DAY, 2.5 * DAY), "북태평양 (홋카이도 남동쪽)");
  assert.equal(describeReport(la, 0, 15 * DAY, 5 * DAY - HOUR), "북태평양 (쿠릴 열도 동쪽)");
});

test("사이트 노선 7개 모두 좌표가 있다", () => {
  const ids = [
    ["la-sea", "미국 LA", "sea"], ["la-air", "미국 LA", "air"], ["shanghai-sea", "중국 상하이", "sea"],
    ["tokyo-sea", "일본 도쿄", "sea"], ["singapore-sea", "싱가포르", "sea"], ["sydney-sea", "호주 시드니", "sea"],
    ["newyork-sea", "미국 뉴욕", "sea"],
  ] as const;
  for (const [id, name, mode] of ids) {
    const g = routeGeo(id, name, mode);
    assert.ok(g && g.points.length >= 2 && g.areas[0].from === 0, id);
  }
  const air = routeGeo("la-air", "미국 LA", "air")!;
  assert.ok(air.points.length >= 40 && Math.max(...air.points.map((p) => p[2] ?? 0)) > 0.2);
});

test("모르는 노선: 이름으로 찾거나 null", () => {
  const g = routeGeo("la-sea-2", "미국 LA 2", "sea")!;
  assert.equal(g.from.id, "busan");
  assert.equal(g.to.id, "la");
  assert.equal(routeGeo("osaka-sea", "일본 오사카", "sea"), null);
});
