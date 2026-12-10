// 모의 선박 보고 줄 만들기 (시드에서 씀). 보고 글은 보고 시각에 일정상 배가 있을 노선 위 자리예요.
import { describeReport, type RouteGeo } from "./route-geo";

const HOUR = 3_600_000;

export type TrailRow = { position: string; recordedAt: Date; eta: Date };

// 바다 위면 3줄(출항, 중간, 1시간 전), 도착했으면 2줄(출항, 입항)
// 마지막 줄의 eta만 지연을 반영하고, 앞의 줄은 계획 도착(planned)이에요.
export function shipTrail(
  geo: RouteGeo,
  { seaStart, planned, eta, now, atSea }: { seaStart: number; planned: number; eta: number; now: number; atSea: boolean },
): TrailRow[] {
  const n = atSea ? 3 : 2;
  return Array.from({ length: n }, (_, i) => {
    const recordedAt = Math.min(now - HOUR, seaStart + (i / (n - 1)) * (Math.min(now, planned) - seaStart));
    const rowEta = i === n - 1 ? eta : planned;
    return { position: describeReport(geo, seaStart, rowEta, recordedAt), recordedAt: new Date(recordedAt), eta: new Date(rowEta) };
  });
}
