import Link from "next/link";
import { getAlerts, getDevices, getLotRows, recentTemperatures, sensorReadings } from "@/lib/queries";
import { liveSensorDevices, liveSnapshot } from "@/lib/sensors/live";
import { LiveSensors } from "@/components/live-sensors";
import { SensorSourceNotice } from "@/components/sensor-source-notice";
import { RipeningRoute, PhLegend } from "@/components/ripening-route";
import { requestTime, fmtAgo, fmtDateTime, fmtPh, ALERT_KIND_LABEL, MODE_LABEL } from "@/lib/format";
import { PageHeader, SectionHeader, deviceHealth } from "@/components/status";
import { TemperatureChart } from "@/components/charts";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

// 머리글 아래 한 줄 요약: 숫자 + 무엇인지. 누르면 그 화면으로 갑니다.
function Fact({ href, value, label, tone }: { href: string; value: number; label: string; tone?: "warn" }) {
  return (
    <Link href={href} className="group inline-flex items-baseline gap-2 rounded-sm">
      <span className={cn("text-2xl font-semibold tabular-nums", tone && value > 0 && "text-warn")}>{value}</span>
      <span className="text-sm text-muted-foreground group-hover:text-foreground group-hover:underline">{label}</span>
    </Link>
  );
}

export default async function DashboardPage() {
  const now = requestTime();
  const rows = await getLotRows(now);
  const active = rows.filter((r) => r.stage !== "done");
  const openAlerts = getAlerts().filter((a) => a.status === "open");
  // 센서는 라즈베리파이를 거쳐 들어오므로, 끊김은 센서를 뺀 장치 기준으로 셉니다.
  const offline = getDevices().filter((d) => d.kind !== "sensor" && (d.lotId || d.kind !== "gateway") && deviceHealth(d.lastSeenAt) === "offline");
  const atRisk = active.filter((r) => r.estimate.status !== "ripe");
  // 온도 그래프는 컨테이너별 (같은 컨테이너 로트는 온도가 같음)
  const containerIds = [...new Set(active.map((r) => r.containerId).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, "ko", { numeric: true }));
  const temps = await recentTemperatures(containerIds);
  const routeOf = new Map(active.map((r) => [r.containerId, r.route]));
  const { source } = await sensorReadings();
  const live = liveSensorDevices().length ? await liveSnapshot() : null;
  const lotIndex = new Map(rows.map((r) => [r.id, r]));

  return (
    <div className="space-y-12">
      <header className="space-y-5">
        <PageHeader title="대시보드" description={`${fmtDateTime(now)} 기준`} />
        <div className="flex flex-wrap gap-x-10 gap-y-3">
          <Fact href="/lots" value={active.length} label="진행 중 로트" />
          <Fact href="/alerts" value={openAlerts.length} label="처리할 알림" tone="warn" />
          <Fact href="/lots" value={atRisk.length} label="적숙을 벗어날 로트" tone="warn" />
          <Fact href="/devices" value={offline.length} label="2시간 넘게 끊긴 장치" />
        </div>
      </header>

      <section>
        <SectionHeader
          title="숙성 항로"
          action={<PhLegend />}
        />
        <RipeningRoute rows={active} now={now} />
      </section>

      <SensorSourceNotice source={source} />

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <section>
          <SectionHeader title="처리할 알림" action={<Link href="/alerts" className="text-sm text-muted-foreground hover:text-foreground hover:underline">알림 처리로 가기</Link>} />
          {openAlerts.length === 0 && <p className="py-6 text-sm text-muted-foreground">처리할 알림이 없어요.</p>}
          <ul className="divide-y">
            {openAlerts.slice(0, 5).map((a) => {
              const lot = lotIndex.get(a.lotId);
              return (
                <li key={a.id}>
                  <Link href="/alerts" className="-mx-3 flex items-start gap-3 rounded-md px-3 py-3 transition-colors hover:bg-accent/50">
                    <span className="mt-0.5 w-14 shrink-0 text-xs font-medium text-muted-foreground">{ALERT_KIND_LABEL[a.kind]}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm">{a.message}</span>
                      <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                        <span className="font-medium text-foreground tabular-nums">{a.lotId}</span>
                        {lot && <span>{lot.route.name} {MODE_LABEL[lot.route.mode]}</span>}
                        {lot && <span className="tabular-nums">소비 때 pH {fmtPh(lot.estimate.phAtConsume)}</span>}
                        <span>{fmtAgo(a.createdAt)}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        {live && <LiveSensors compact title="실시간 센서" showLot initial={live} />}
      </div>

      <section>
        <SectionHeader title="최근 48시간 온도" />
        <div className="pt-4">
          <TemperatureChart data={temps} series={containerIds.map((id) => ({ key: id, label: `컨테이너 ${id} ${routeOf.get(id)?.name ?? ""}` }))} limit={8} />
        </div>
      </section>
    </div>
  );
}
