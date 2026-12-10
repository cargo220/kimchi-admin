import type { Metadata } from "next";
import Link from "next/link";
import { Printer } from "lucide-react";
import { getContainerViews, getLotRows } from "@/lib/queries";
import { liveSensorDevices, liveSnapshot } from "@/lib/sensors/live";
import { fmtDate, MODE_LABEL, requestTime } from "@/lib/format";
import { PageHeader, SectionHeader } from "@/components/status";
import { ContainerGrid } from "@/components/container-grid";
import { PhLegend, RouteTrack } from "@/components/ripening-route";
import { LiveSensors } from "@/components/live-sensors";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "컨테이너" };
export const dynamic = "force-dynamic";

// 컨테이너마다 칸 배치(위에서 본 모습), 운송 위치, 그 컨테이너에 단 실시간 센서
export default async function ContainersPage() {
  const now = requestTime();
  const views = await getContainerViews(await getLotRows(now));

  const sections = await Promise.all(
    views.map(async (v) => {
      const first = v.slots.find((l) => l !== null) ?? null;
      const live = first && liveSensorDevices(first.id).length ? await liveSnapshot(first.id) : null;
      return { v, first, live };
    }),
  );

  return (
    <div className="space-y-12">
      <PageHeader title="컨테이너" description="칸마다 로트 하나씩 실려 있어요. 로트 번호는 「컨테이너-칸」이에요 (예: 2-3)." actions={
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <PhLegend />
            <Button asChild variant="outline" size="sm">
              <Link href="/scan/labels"><Printer /> QR 라벨 인쇄</Link>
            </Button>
          </div>
        }
      />

      {sections.length === 0 && <p className="text-sm text-muted-foreground">등록된 컨테이너가 없어요.</p>}

      {sections.map(({ v, first, live }) => {
        const filled = v.slots.filter(Boolean).length;
        return (
          <section key={v.id} id={`c${v.id}`} className="scroll-mt-20 space-y-5">
            <SectionHeader
              title={v.name}
              description={[
                `${v.route.name} ${MODE_LABEL[v.route.mode]}`,
                first ? `지금 ${first.estimate.currentLabel}` : null,
                first ? (first.shippedAt ? `소비 ${fmtDate(first.estimate.consumeAt)}` : `출하 ${fmtDate(first.plannedShipAt)} 예정`) : null,
              ].filter(Boolean).join(", ")}
              action={
                <div className="flex items-baseline gap-4">
                  <Link href={`/map?c=${v.id}`} className="text-sm text-muted-foreground hover:text-foreground hover:underline">지도에서 보기</Link>
                  <span className="text-sm text-muted-foreground tabular-nums">{filled} / {v.slots.length}칸</span>
                </div>
              }
            />
            {first && <RouteTrack row={first} now={now} />}
            <ContainerGrid view={v} />
            {live && first && <LiveSensors compact lotId={first.id} title={`${v.name} 실시간 센서`} initial={live} />}
          </section>
        );
      })}
    </div>
  );
}
