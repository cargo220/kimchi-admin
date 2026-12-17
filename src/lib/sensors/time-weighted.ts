// 시간 기준 평균 (센서가 값이 바뀔 때만 보내므로 값 개수로 평균하면 바뀌는 순간이 부풀려짐)
//
// 한 값은 다음 값이 올 때까지 그대로였다고 봅니다. 단, holdMs(5분)가 넘도록 다음 값이 없거나
// 끊김(v = null)이 오면 거기서 끝내고, 그 뒤는 빈 구간으로 둡니다.
// 구간은 1970-01-01 기준으로 everyMs마다 나눕니다 (InfluxDB GROUP BY time과 같은 경계).

export type TimedSample = { t: number; v: number | null; h: number | null };
export type TimedBucket = { t: number; v: number; h: number | null };

export const HOLD_MS = 5 * 60_000;

export function timeWeightedBuckets(
  samples: TimedSample[],
  { since, until, everyMs, holdMs = HOLD_MS }: { since: number; until: number; everyMs: number; holdMs?: number },
): TimedBucket[] {
  const sorted = [...samples].sort((a, b) => a.t - b.t);
  const acc = new Map<number, { vw: number; w: number; hw: number; hwt: number }>();

  sorted.forEach((s, i) => {
    if (s.v === null) return;
    const next = sorted[i + 1]?.t ?? Infinity;
    const end = Math.min(next, s.t + holdMs, until);
    let cur = Math.max(s.t, since);
    while (cur < end) {
      const start = Math.floor(cur / everyMs) * everyMs;
      const segEnd = Math.min(end, start + everyMs);
      const dur = segEnd - cur;
      const a = acc.get(start) ?? { vw: 0, w: 0, hw: 0, hwt: 0 };
      a.vw += s.v * dur;
      a.w += dur;
      if (s.h !== null) {
        a.hw += s.h * dur;
        a.hwt += dur;
      }
      acc.set(start, a);
      cur = segEnd;
    }
  });

  return [...acc.entries()]
    .sort(([a], [b]) => a - b)
    .map(([t, a]) => ({ t, v: a.vw / a.w, h: a.hwt > 0 ? a.hw / a.hwt : null }));
}
