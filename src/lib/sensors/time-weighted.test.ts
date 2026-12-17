import test from "node:test";
import assert from "node:assert/strict";
import { timeWeightedBuckets } from "./time-weighted";

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 17, 9, 0); // 분 경계
const opts = { since: T0, until: T0 + 10 * MIN, everyMs: MIN, holdMs: 5 * MIN };

test("한 구간 안 두 값: 머문 시간만큼 평균 (10℃ 30초 + 20℃ 30초 = 15℃)", () => {
  const out = timeWeightedBuckets(
    [{ t: T0, v: 10, h: 30 }, { t: T0 + 30_000, v: 20, h: 40 }, { t: T0 + MIN, v: 20, h: 40 }],
    { ...opts, until: T0 + MIN },
  );
  assert.deepEqual(out, [{ t: T0, v: 15, h: 35 }]);
});

test("개수가 아니라 시간으로 평균: 짧게 여러 번 온 값이 평균을 끌고 가지 않음", () => {
  // 10℃가 50초 유지, 그 뒤 10초 동안 30℃가 5번 들어옴 → 개수 평균이면 26.7℃, 시간 평균은 13.3℃
  const burst = [50, 52, 54, 56, 58].map((s) => ({ t: T0 + s * 1000, v: 30, h: null }));
  const out = timeWeightedBuckets([{ t: T0, v: 10, h: null }, ...burst], { ...opts, until: T0 + MIN });
  assert.equal(out.length, 1);
  assert.ok(Math.abs(out[0].v - (10 * 50 + 30 * 10) / 60) < 1e-9);
  assert.equal(out[0].h, null);
});

test("값이 바뀌지 않아 안 보낸 동안에는 마지막 값을 유지", () => {
  // 생존 신호만 1분마다: 매 분 구간이 그 값으로 채워짐
  const out = timeWeightedBuckets([0, 1, 2].map((m) => ({ t: T0 + m * MIN, v: 4, h: 50 })), { ...opts, until: T0 + 3 * MIN });
  assert.deepEqual(out.map((b) => [b.t, b.v]), [[T0, 4], [T0 + MIN, 4], [T0 + 2 * MIN, 4]]);
});

test("5분 넘게 값이 없으면 그 뒤는 빈 구간", () => {
  const out = timeWeightedBuckets([{ t: T0, v: 4, h: 50 }, { t: T0 + 8 * MIN, v: 6, h: 50 }], opts);
  assert.deepEqual(out.map((b) => b.t), [0, 1, 2, 3, 4, 8, 9].map((m) => T0 + m * MIN));
  assert.equal(out.at(-1)!.v, 6);
});

test("끊김(값 없음)이 오면 그 시각에서 유지가 끝남", () => {
  const out = timeWeightedBuckets([{ t: T0, v: 4, h: 50 }, { t: T0 + 90_000, v: null, h: null }], opts);
  assert.deepEqual(out.map((b) => [b.t, b.v]), [[T0, 4], [T0 + MIN, 4]]);
});

test("시작 시각 이전 값은 시작 시각부터만 셈, 마지막 값은 지금(until)까지만 유지", () => {
  const out = timeWeightedBuckets(
    [{ t: T0 - 2 * MIN, v: 1, h: null }, { t: T0 + 30_000, v: 3, h: null }],
    { ...opts, until: T0 + 90_000 },
  );
  // 0분 구간: 1℃ 30초 + 3℃ 30초 = 2℃, 1분 구간: 3℃ 30초(지금까지) = 3℃
  assert.deepEqual(out.map((b) => [b.t, b.v]), [[T0, 2], [T0 + MIN, 3]]);
});

test("1시간 구간: 순서가 섞여 들어와도 정렬해서 계산", () => {
  const HOUR = 60 * MIN;
  const out = timeWeightedBuckets(
    [{ t: T0 + 30 * MIN, v: 6, h: null }, { t: T0, v: 2, h: null }],
    { since: T0, until: T0 + HOUR, everyMs: HOUR, holdMs: 5 * MIN },
  );
  // 2℃ 5분(유지 한도) + 6℃ 5분 → 4℃ (값 없는 40분은 평균에 안 들어감)
  assert.deepEqual(out, [{ t: T0, v: 4, h: null }]);
});
