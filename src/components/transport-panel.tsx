"use client";

// 운송 지도 오른쪽(폰에서는 아래) 목록의 컨테이너 한 개
import Link from "next/link";
import { RouteTrack } from "@/components/ripening-route";
import { Button } from "@/components/ui/button";
import { fmtAgo, fmtPh, MODE_LABEL, RIPENESS_LABEL } from "@/lib/format";
import type { Ripeness } from "@/lib/ripening";
import { containerNotes, scheduleText, type MapContainer } from "@/lib/transport-map";
import { cn } from "@/lib/utils";

const BAD_FIRST: Ripeness[] = ["over", "under", "ripe"];
const TEXT = { over: "text-over", under: "text-under", ripe: "text-ripe" } as const;
const DOT = { over: "bg-over-solid", under: "bg-under-solid", ripe: "bg-ripe-solid" } as const;

// 숙성 상태별 개수: 색 점 옆에 글자도 같이 (색만으로 뜻을 전하지 않음)
function Counts({ counts }: { counts: MapContainer["counts"] }) {
  const items = BAD_FIRST.filter((s) => counts[s] > 0);
  if (!items.length) return null;
  return (
    <span className="flex flex-wrap gap-x-3 text-xs font-medium tabular-nums">
      {items.map((s) => (
        <span key={s} className={cn("inline-flex items-center gap-1", TEXT[s])}>
          <span className={cn("size-1.5 rounded-full", DOT[s])} aria-hidden />
          {RIPENESS_LABEL[s]} {counts[s]}
        </span>
      ))}
    </span>
  );
}

// 지연·출하 늦음·보류처럼 눈여겨볼 것만
function Notes({ c }: { c: MapContainer }) {
  const notes = containerNotes(c);
  if (!notes.length) return null;
  return (
    <p className="flex flex-wrap gap-1.5 text-xs">
      {notes.map((n) => (
        <span key={n} className="rounded bg-warn-bg px-1.5 py-0.5 font-medium text-warn">{n}</span>
      ))}
    </p>
  );
}

function Dates({ c }: { c: MapContainer }) {
  const text = scheduleText(c);
  if (!text) return null;
  return (
    <p className="text-sm tabular-nums">
      {text.main}
      {text.late && <span className="text-muted-foreground"> · {text.late}</span>}
    </p>
  );
}

function Temperature({ c, now }: { c: MapContainer; now: number }) {
  if (!c.temp) return <p className="text-sm text-muted-foreground">온도 기록 없음</p>;
  if (c.temp.stale) return <p className="text-sm text-muted-foreground">온도 신호 없음 · 마지막 기록 {fmtAgo(c.temp.recordedAt, now)}</p>;
  return (
    <p className="text-sm tabular-nums">
      온도 <span className="font-semibold">{c.temp.tempC.toFixed(1)}℃</span>
      <span className="text-muted-foreground"> · {fmtAgo(c.temp.recordedAt, now)} · 설정 {c.temp.setC}℃</span>
    </p>
  );
}

function LotDots({ lots }: { lots: MapContainer["lots"] }) {
  return (
    <ol className="-mx-1.5 flex flex-wrap" aria-label="칸별 소비 때 숙성">
      {lots.map((l) => {
        const text = `${l.id} · 소비 때 pH ${fmtPh(l.phAtConsume)} · ${RIPENESS_LABEL[l.status]}`;
        return (
          <li key={l.id}>
            <Link href={`/lots/${l.id}`} title={text} aria-label={text} className="group grid size-6 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring">
              <span className={cn("size-3 rounded-full ring-offset-1 ring-offset-background group-hover:ring-2 group-hover:ring-foreground/40", DOT[l.status])} />
            </Link>
          </li>
        );
      })}
    </ol>
  );
}

export function ContainerPanel({ c, selected, onSelect, now }: { c: MapContainer; selected: boolean; onSelect: (id: string) => void; now: number }) {
  const route = `${c.routeName} ${MODE_LABEL[c.mode]}`;
  // 소비가 끝난 컨테이너는 한 줄로만
  if (c.phase === "done") {
    return (
      <li className="flex flex-wrap items-baseline gap-x-2 py-3 text-sm text-muted-foreground">
        <Link href={`/containers#c${c.id}`} className="font-medium text-foreground hover:underline">{c.name}</Link>
        <span>{route}</span>
        <span>· {c.label}</span>
      </li>
    );
  }

  return (
    <li aria-current={selected ? "true" : undefined} className={cn("-mx-3 space-y-3 rounded-md px-3 py-4 transition-colors", selected && "bg-accent/50")}>
      <div className="space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          {c.position ? (
            <button type="button" onClick={() => onSelect(c.id)} aria-label={`${c.name} 지도에서 보기`} className="rounded-sm text-base font-semibold hover:underline focus-visible:underline">
              {c.name}
            </button>
          ) : (
            <span className="text-base font-semibold">{c.name}</span>
          )}
          <span className="text-sm text-muted-foreground">{route}</span>
        </div>
        <Counts counts={c.counts} />
      </div>

      {c.phase === "empty" ? (
        <p className="text-sm text-muted-foreground">{c.label}</p>
      ) : (
        <>
          <Notes c={c} />
          {c.first && <RouteTrack row={c.first} now={now} />}
          <Dates c={c} />
          {c.report && (
            <div className="text-sm">
              <p className="text-xs text-muted-foreground">최근 보고 · {c.report.vessel} · {fmtAgo(c.report.recordedAt, now)}</p>
              <p>{c.report.position}</p>
            </div>
          )}
          <Temperature c={c} now={now} />
          {c.lots.length > 0 && <LotDots lots={c.lots} />}
          {c.openAlerts > 0 && <p className="text-sm font-medium text-warn">처리할 알림 {c.openAlerts}건</p>}
        </>
      )}

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href={`/containers#c${c.id}`}>컨테이너 보기</Link>
        </Button>
        {c.openAlerts > 0 && (
          <Button asChild variant="outline" size="sm">
            <Link href="/alerts">알림 처리</Link>
          </Button>
        )}
      </div>
    </li>
  );
}
