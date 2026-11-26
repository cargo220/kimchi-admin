// 숙성 항로: 로트마다 운송 구간 어디쯤 있는지(위 막대)와 pH가 어디로 가는지(아래 띠)를 한 줄로 보여 줍니다.
// pH 띠는 브로모크레졸 그린 지시약 색(파랑 → 초록 → 황록)이고, 왼쪽에서 오른쪽으로 갈수록 익습니다.
import Link from "next/link";
import type { LotRow } from "@/lib/queries";
import { PH0, RIPE_RANGE, type Ripeness } from "@/lib/ripening";
import { fmtDate, fmtPh, MODE_LABEL } from "@/lib/format";
import { RipenessBadge } from "@/components/status";
import { cn } from "@/lib/utils";

const PH_HI = PH0; // 담금 직후
const PH_LO = 4.0;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
export const phPos = (ph: number) => clamp01((PH_HI - ph) / (PH_HI - PH_LO)) * 100;

const RIPE_L = phPos(RIPE_RANGE.max);
const RIPE_R = phPos(RIPE_RANGE.min);
const INDICATOR = `linear-gradient(to right, var(--under-solid) 0%, var(--under-solid) ${RIPE_L - 24}%, var(--ripe-solid) ${RIPE_L}%, var(--ripe-solid) ${RIPE_R}%, var(--over-solid) ${RIPE_R + 9}%, var(--over-solid) 100%)`;

const SOLID: Record<Ripeness, string> = { under: "bg-under-solid", ripe: "bg-ripe-solid", over: "bg-over-solid" };
const ORDER: Record<Ripeness, number> = { over: 0, under: 1, ripe: 2 };

export function PhLegend({ className }: { className?: string }) {
  return (
    <div className={cn("w-60", className)} aria-label={`pH 띠: 왼쪽 ${PH_HI} 덜 익음, 가운데 적숙 ${RIPE_RANGE.min}~${RIPE_RANGE.max}, 오른쪽 ${PH_LO} 과숙`}>
      <div className="relative h-1.5 rounded-full" style={{ background: INDICATOR }}>
        <div className="absolute -inset-y-1 rounded-[3px] border border-foreground/45" style={{ left: `${RIPE_L}%`, width: `${RIPE_R - RIPE_L}%` }} />
      </div>
      <div className="relative mt-1.5 h-4 text-[11px] text-muted-foreground tabular-nums">
        <span className="absolute left-0">pH {PH_HI}</span>
        <span className="absolute -translate-x-1/2 whitespace-nowrap text-ripe" style={{ left: `${(RIPE_L + RIPE_R) / 2}%` }}>
          적숙 {RIPE_RANGE.min}~{RIPE_RANGE.max}
        </span>
        <span className="absolute right-0">{PH_LO.toFixed(1)}</span>
      </div>
    </div>
  );
}

// 운송 구간 막대: 구간 길이는 실제 일수에 비례, 지난 만큼 진하게, 지금 위치에 세로 눈금
function RouteTrack({ row, now }: { row: LotRow; now: number }) {
  const windows = row.estimate.windows;
  return (
    <div className="min-w-0">
      <div className="flex h-2 gap-[3px]">
        {windows.map((w) => {
          const done = clamp01((now - w.start) / (w.end - w.start));
          const here = now >= w.start && now < w.end;
          return (
            <div
              key={w.start}
              className="relative h-full"
              style={{ flexGrow: w.end - w.start, flexBasis: 0 }}
              title={`${w.label}: ${fmtDate(w.start)}~${fmtDate(w.end)}, ${w.tempC}℃`}
            >
              <div className="h-full overflow-hidden rounded-[2px] bg-foreground/12">
                <div className="h-full bg-foreground/70" style={{ width: `${done * 100}%` }} />
              </div>
              {here && <span className="absolute -top-1 -bottom-1 w-[3px] -translate-x-1/2 rounded-full bg-foreground ring-2 ring-background" style={{ left: `${done * 100}%` }} />}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between gap-3 text-xs text-muted-foreground">
        <span className="truncate font-medium text-foreground">{row.estimate.currentLabel}</span>
        <span className="shrink-0 tabular-nums">{row.shippedAt ? `소비 ${fmtDate(row.estimate.consumeAt)}` : `출하 ${fmtDate(row.plannedShipAt)} 예정`}</span>
      </div>
    </div>
  );
}

// pH 띠: 빈 점 = 지금, 색 점 = 소비할 때 (색은 그때의 숙성 상태)
function PhTrack({ row }: { row: LotRow }) {
  const { phNow, phAtConsume, status } = row.estimate;
  const a = phPos(phNow);
  const b = phPos(phAtConsume);
  return (
    <div className="min-w-0">
      <div className="relative h-2">
        <div className="absolute inset-0 rounded-full opacity-35" style={{ background: INDICATOR }} />
        <div className="absolute -inset-y-[3px] rounded-[3px] border border-ripe-solid/60" style={{ left: `${RIPE_L}%`, width: `${RIPE_R - RIPE_L}%` }} />
        <div className="absolute top-1/2 h-[2px] -translate-y-1/2 bg-foreground/60" style={{ left: `${Math.min(a, b)}%`, width: `${Math.abs(b - a)}%` }} />
        <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground bg-background" style={{ left: `${a}%` }} />
        <span className={cn("absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background", SOLID[status])} style={{ left: `${b}%` }} />
      </div>
      <div className="mt-2 flex justify-between gap-3 text-xs text-muted-foreground tabular-nums">
        <span>지금 <span className="text-foreground">{fmtPh(phNow)}</span></span>
        <span>소비 때 <span className="font-semibold text-foreground">{fmtPh(phAtConsume)}</span></span>
      </div>
    </div>
  );
}

export function RipeningRoute({ rows, now }: { rows: LotRow[]; now: number }) {
  const sorted = [...rows].sort(
    (x, y) => ORDER[x.estimate.status] - ORDER[y.estimate.status] || x.estimate.consumeAt.getTime() - y.estimate.consumeAt.getTime(),
  );
  if (!sorted.length) return <p className="py-10 text-center text-sm text-muted-foreground">진행 중인 로트가 없어요. 출하 역산기에서 새 로트를 등록하세요.</p>;

  const cols = "lg:grid-cols-[9.5rem_minmax(0,1.25fr)_minmax(0,1fr)_6.5rem]";
  return (
    <div>
      <div className={cn("hidden gap-x-8 py-2 text-xs text-muted-foreground lg:grid", cols)}>
        <span>로트</span>
        <span>운송 구간 (세로 눈금이 지금)</span>
        <span>pH (빈 점 지금, 색 점 소비 때)</span>
        <span className="text-right">소비 때</span>
      </div>
      <ol className="divide-y border-t">
        {sorted.map((r) => (
          <li key={r.id}>
            <Link
              href={`/lots/${r.id}`}
              className={cn("-mx-3 grid gap-x-8 gap-y-3 rounded-md px-3 py-4 transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 lg:items-center", cols)}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold tabular-nums">{r.id}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {r.route.name} {MODE_LABEL[r.route.mode]}
                    {r.estimate.delayDays > 0 && <span className="ml-1.5 font-medium text-warn">지연 {r.estimate.delayDays}일</span>}
                  </p>
                </div>
                <RipenessBadge status={r.estimate.status} className="lg:hidden" />
              </div>
              <RouteTrack row={r} now={now} />
              <PhTrack row={r} />
              <div className="hidden justify-end lg:flex">
                <RipenessBadge status={r.estimate.status} />
              </div>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
