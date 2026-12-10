// 테스트끼리 같이 쓰는 고정값입니다. 이름이 .test.ts로 끝나지 않아서 테스트로 실행되지는 않아요.
import assert from "node:assert/strict";
import type { Lot, Route, Segment } from "./db/schema";

import { DAY } from "./lot-estimate";

export { DAY };
export const HOUR = 3_600_000;
export const NOW = Date.UTC(2026, 11, 13);

// 미국 LA 해상 노선과 같은 구간
export const SEGMENTS: Segment[] = [
  { label: "국내 운송 · 선적", days: 3, tempC: 2, land: true },
  { label: "해상 운송", days: 12, tempC: 0 },
  { label: "통관 · 반출", days: 4.5, tempC: 2, land: true },
  { label: "현지 창고 → 소비", days: 3, tempC: 3 },
];

export const LA_ROUTE: Route = { id: "la-sea", name: "미국 LA", mode: "sea", segments: SEGMENTS };

export function makeLot(over: Partial<Lot> = {}): Lot {
  return {
    id: "t-1", containerId: null, slot: null, routeId: "la-sea", targetPh: 4.4, factoryTempC: 5,
    brinedAt: new Date(NOW - 10 * DAY), plannedShipAt: new Date(NOW - 2 * DAY), shippedAt: null,
    stage: "factory", status: "normal", boxes: 1, note: null,
    ...over,
  };
}

export function near(actual: number, expected: number, eps: number) {
  assert.ok(Math.abs(actual - expected) <= eps, `${actual} ≉ ${expected} (±${eps})`);
}
