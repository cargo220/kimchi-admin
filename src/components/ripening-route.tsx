// 숙성 항로: 컨테이너마다 운송 구간 어디쯤 있는지(위 막대)와, 칸마다 로트의 pH가 어디로 가는지(띠)를 보여 줍니다.
// pH 띠는 브로모크레졸 그린 지시약 색(파랑 → 초록 → 황록)이고, 왼쪽에서 오른쪽으로 갈수록 익습니다.
import Link from "next/link";
import type { LotRow } from "@/lib/queries";
import { PH0, RIPE_RANGE, type Ripeness } from "@/lib/ripening";
import { windowProgress } from "@/lib/lot-estimate";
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

export const RIPENESS_SOLID: Record<Ripeness, string> = { under: "bg-under-solid", ripe: "bg-ripe-solid", over: "bg-over-solid" };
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
export function RouteTrack({ row, now }: { row: LotRow; now: number }) {
  const windows = row.estimate.windows;
  const progress = windowProgress(windows, row.estimate.currentIndex, now);
  return (
    <div className="min-w-0">
      <div className="flex h-2 gap-[3px]">
        {windows.map((w, i) => {
          const { done, here } = progress[i];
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
export function PhTrack({ row }: { row: LotRow }) {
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
        <span className={cn("absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background", RIPENESS_SOLID[status])} style={{ left: `${b}%` }} />
      </div>
      <div className="mt-2 flex justify-between gap-3 text-xs text-muted-foreground tabular-nums">
        <span>지금 <span className="text-foreground">{fmtPh(phNow)}</span></span>
        <span>소비 때 <span className="font-semibold text-foreground">{fmtPh(phAtConsume)}</span></span>
      </div>
    </div>
  );
}

const countBy = (rows: LotRow[], s: Ripeness) => rows.filter((r) => r.estimate.status === s).length;

// 컨테이너 하나: 이름·경로·숙성 상태 수, 운송 막대 한 번, 칸마다 로트 pH 띠
function ContainerBlock({ containerId, rows, now }: { containerId: string; rows: LotRow[]; now: number }) {
  const first = rows[0];
  const over = countBy(rows, "over");
  const under = countBy(rows, "under");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <Link href={`/containers#c${containerId}`} className="text-base font-semibold hover:underline">컨테이너 {containerId}</Link>
          <span className="text-sm text-muted-foreground">{first.route.name} {MODE_LABEL[first.route.mode]}</span>
          {first.estimate.delayDays > 0 && <span className="text-sm font-medium text-warn">지연 {Math.round(first.estimate.delayDays)}일</span>}
          <Link href={`/map?c=${containerId}`} className="text-sm text-muted-foreground hover:text-foreground hover:underline">지도에서 보기</Link>
        </div>
        <div className="flex gap-4 text-xs text-muted-foreground tabular-nums">
          <span>로트 {rows.length}개</span>
          {over > 0 && <span className="font-medium text-over">과숙 위험 {over}</span>}
          {under > 0 && <span className="font-medium text-under">덜 익음 {under}</span>}
        </div>
      </div>
      <RouteTrack row={first} now={now} />
      <ol className="grid gap-x-10 border-t xl:grid-cols-2">
        {rows.map((r) => (
          <li key={r.id} className="border-b">
            <Link
              href={`/lots/${r.id}`}
              className="-mx-2 grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-4 rounded-md px-2 py-2.5 transition-colors hover:bg-accent/50 focus-visible:bg-accent/50"
            >
              <span className="font-semibold tabular-nums">{r.id}</span>
              <PhTrack row={r} />
              <RipenessBadge status={r.estimate.status} />
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

// 컨테이너에 없는 로트: 예전처럼 한 줄에 운송 막대와 pH 띠를 함께
function LooseRows({ rows, now }: { rows: LotRow[]; now: number }) {
  const cols = "lg:grid-cols-[9.5rem_minmax(0,1.25fr)_minmax(0,1fr)_6.5rem]";
  const sorted = [...rows].sort((x, y) => ORDER[x.estimate.status] - ORDER[y.estimate.status] || x.estimate.consumeAt.getTime() - y.estimate.consumeAt.getTime());
  return (
    <div className="space-y-2">
      <p className="text-base font-semibold">컨테이너 밖</p>
      <ol className="divide-y border-t">
        {sorted.map((r) => (
          <li key={r.id}>
            <Link href={`/lots/${r.id}`} className={cn("-mx-3 grid gap-x-8 gap-y-3 rounded-md px-3 py-4 transition-colors hover:bg-accent/50 lg:items-center", cols)}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold tabular-nums">{r.id}</p>
                  <p className="truncate text-xs text-muted-foreground">{r.route.name} {MODE_LABEL[r.route.mode]}</p>
                </div>
                <RipenessBadge status={r.estimate.status} className="lg:hidden" />
              </div>
              <RouteTrack row={r} now={now} />
              <PhTrack row={r} />
              <div className="hidden justify-end lg:flex"><RipenessBadge status={r.estimate.status} /></div>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function RipeningRoute({ rows, now }: { rows: LotRow[]; now: number }) {
  if (!rows.length) return <p className="py-10 text-center text-sm text-muted-foreground">진행 중인 로트가 없어요. 출하 역산기에서 새 로트를 등록하세요.</p>;

  const groups = new Map<string, LotRow[]>();
  const loose: LotRow[] = [];
  for (const r of rows) {
    if (!r.containerId) { loose.push(r); continue; }
    const list = groups.get(r.containerId) ?? [];
    list.push(r);
    groups.set(r.containerId, list);
  }
  const ids = [...groups.keys()].sort((a, b) => a.localeCompare(b, "ko", { numeric: true }));

  return (
    <div className="space-y-10 pt-4">
      <p className="text-xs text-muted-foreground">막대의 세로 눈금이 지금 위치예요. pH 띠의 빈 점은 지금, 색 점은 소비할 때예요.</p>
      {ids.map((id) => (
        <ContainerBlock key={id} containerId={id} rows={groups.get(id)!.sort((a, b) => (a.slot ?? 0) - (b.slot ?? 0))} now={now} />
      ))}
      {loose.length > 0 && <LooseRows rows={loose} now={now} />}
    </div>
  );
}
