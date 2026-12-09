// 컨테이너를 위에서 내려다본 칸 배치: 칸 1~10에 로트(=김치 상자)를 놓고 숙성 상태 색으로 칠합니다.
import Link from "next/link";
import type { ContainerView } from "@/lib/queries";
import { fmtPh, RIPENESS_LABEL } from "@/lib/format";
import { RIPENESS_SOLID } from "@/components/ripening-route";
import { cn } from "@/lib/utils";

const TEXT = { under: "text-under", ripe: "text-ripe", over: "text-over" } as const;

export function ContainerGrid({ view, highlightId, className }: { view: ContainerView; highlightId?: string; className?: string }) {
  return (
    <ol className={cn("grid grid-cols-2 gap-2 sm:grid-cols-5", className)} aria-label={`컨테이너 ${view.id} 칸 배치`}>
      {view.slots.map((lot, i) => {
        const slotId = `${view.id}-${i + 1}`;
        if (!lot) {
          return (
            <li key={slotId} className="rounded-md border border-dashed px-3 py-2.5 text-muted-foreground">
              <p className="font-semibold tabular-nums">{slotId}</p>
              <p className="mt-1 text-xs">비어 있음</p>
            </li>
          );
        }
        const s = lot.estimate.status;
        return (
          <li key={lot.id}>
            <Link
              href={`/lots/${lot.id}`}
              aria-current={lot.id === highlightId ? "true" : undefined}
              className={cn(
                "relative block overflow-hidden rounded-md border bg-card px-3 py-2.5 pl-4 transition-colors hover:bg-accent/60 focus-visible:bg-accent/60",
                lot.id === highlightId && "ring-2 ring-foreground",
              )}
              title={`${lot.id}: 지금 pH ${fmtPh(lot.estimate.phNow)}, 소비 때 ${fmtPh(lot.estimate.phAtConsume)}`}
            >
              <span className={cn("absolute inset-y-0 left-0 w-1.5", RIPENESS_SOLID[s])} aria-hidden />
              <p className="font-semibold tabular-nums">{lot.id}</p>
              <p className="mt-0.5 text-lg leading-tight font-semibold tabular-nums">{fmtPh(lot.estimate.phAtConsume)}</p>
              <p className={cn("text-xs font-medium", TEXT[s])}>{RIPENESS_LABEL[s]}</p>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
