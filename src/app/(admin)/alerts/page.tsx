import Link from "next/link";
import { getAlerts, getLotRows } from "@/lib/queries";
import { ALERT_KIND_LABEL, DECISION_LABEL, fmtAgo, fmtDate, fmtDateTime, fmtPh, MODE_LABEL } from "@/lib/format";
import { PageHeader, RipenessBadge, SectionHeader } from "@/components/status";
import { AlertDecision } from "./alert-decision";

export const dynamic = "force-dynamic";

const ADVICE = {
  delay: "운송이 길어지면 더 익어요. 아직 출하 전 로트라면 출하를 늦추거나 보류하고, 이미 출발했다면 현지 창고 온도를 낮추도록 요청하세요.",
  temperature: "고온에 노출된 만큼 숙성이 빨라졌어요. 소비 시점 pH를 확인하고 필요하면 현지 소비를 앞당기세요.",
  ripeness: "목표 pH 범위를 벗어날 예정이에요.",
  device: "장치의 배선과 전원을 확인하세요.",
} as const;

export default async function AlertsPage() {
  const all = getAlerts();
  const lots = new Map((await getLotRows()).map((r) => [r.id, r]));
  const open = all.filter((a) => a.status === "open");
  const done = all.filter((a) => a.status === "resolved");

  return (
    <div className="space-y-10">
      <PageHeader title="알림 처리" />

      <section>
        <SectionHeader title={`처리할 알림 ${open.length}건`} />
        {open.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">처리할 알림이 없어요.</p>}
        <ol className="divide-y">
          {open.map((a) => {
            const lot = lots.get(a.lotId);
            return (
              <li key={a.id} className="grid gap-4 py-5 md:grid-cols-[6rem_minmax(0,1fr)_auto]">
                <div className="text-sm">
                  <p className="font-medium">{ALERT_KIND_LABEL[a.kind]}</p>
                  <p className="text-xs text-muted-foreground">{fmtAgo(a.createdAt)}</p>
                </div>
                <div className="min-w-0 space-y-2">
                  <p className="text-base font-medium text-pretty">{a.message}</p>
                  <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                    <Link href={`/lots/${a.lotId}`} className="font-medium text-foreground tabular-nums hover:underline">{a.lotId}</Link>
                    {lot && <span>{lot.route.name} {MODE_LABEL[lot.route.mode]}, 지금 {lot.estimate.currentLabel}</span>}
                    {lot && (
                      <span className="inline-flex items-center gap-2">
                        소비 때 pH <b className="text-foreground tabular-nums">{fmtPh(lot.estimate.phAtConsume)}</b>
                        <RipenessBadge status={lot.estimate.status} />
                      </span>
                    )}
                    {lot && <span className="tabular-nums">소비 {fmtDate(lot.estimate.consumeAt)}</span>}
                  </p>
                  <p className="max-w-[70ch] text-sm text-muted-foreground">{ADVICE[a.kind]}</p>
                </div>
                <AlertDecision alertId={a.id} shipped={!!lot?.shippedAt} />
              </li>
            );
          })}
        </ol>
      </section>

      <section>
        <SectionHeader title="처리한 알림" />
        {done.length === 0 && <p className="py-6 text-sm text-muted-foreground">아직 없어요.</p>}
        <ul className="divide-y">
          {done.map((a) => (
            <li key={a.id} className="grid gap-x-6 gap-y-1 py-3 text-sm md:grid-cols-[6rem_minmax(0,1fr)_auto] md:items-baseline">
              <span className="text-muted-foreground">{ALERT_KIND_LABEL[a.kind]}</span>
              <span className="min-w-0">
                <Link href={`/lots/${a.lotId}`} className="mr-3 font-medium tabular-nums hover:underline">{a.lotId}</Link>
                {a.message}
              </span>
              <span className="flex gap-3 text-xs text-muted-foreground">
                {a.decision && <span className="text-foreground">{DECISION_LABEL[a.decision]}</span>}
                <span>{a.decidedBy}</span>
                {a.decidedAt && <span className="tabular-nums">{fmtDateTime(a.decidedAt)}</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
