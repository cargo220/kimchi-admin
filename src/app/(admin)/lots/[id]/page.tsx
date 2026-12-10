import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Radio, Ship, FlaskConical } from "lucide-react";
import { getContainerViews, getLotDetail, sensorReadings } from "@/lib/queries";
import { liveSensorDevices, liveSnapshot } from "@/lib/sensors/live";
import { LiveSensors } from "@/components/live-sensors";
import { SensorSourceNotice } from "@/components/sensor-source-notice";
import { hourlyAverages, windowProgress, DAY } from "@/lib/lot-estimate";
import { phCurve, type TempSpan } from "@/lib/ripening";
import {
  fmtAgo, fmtDate, fmtDateTime, fmtPh, requestTime, MODE_LABEL, ALERT_KIND_LABEL, DECISION_LABEL, DEVICE_KIND_LABEL,
} from "@/lib/format";
import { PageHeader, RipenessBadge, LotStatusBadge, HealthBadge, SectionHeader, deviceHealth, Stat, StatGrid } from "@/components/status";
import { PhChart, TemperatureChart } from "@/components/charts";
import { ContainerGrid } from "@/components/container-grid";
import { AskPanel } from "@/components/ask-panel";
import { aiReady, listQuestions } from "@/lib/ai-questions";
import { isAdmin, requireSession } from "@/lib/auth";
import { LotActions } from "./lot-actions";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";
const HOUR = 3_600_000;

export default async function LotDetailPage({ params }: PageProps<"/lots/[id]">) {
  const { id } = await params;
  const now = requestTime();
  const detail = await getLotDetail(decodeURIComponent(id), now);
  if (!detail) notFound();
  const { lot, route, estimate, readings, scans, ship, samples, alerts, devices } = detail;
  const progress = windowProgress(estimate.windows, estimate.currentIndex, now);
  const brined = lot.brinedAt.getTime();
  const { source } = await sensorReadings();
  const live = liveSensorDevices(lot.id).length ? await liveSnapshot(lot.id) : null;
  const container = lot.containerId ? (await getContainerViews()).find((v) => v.id === lot.containerId) ?? null : null;
  const session = await requireSession();
  const ai = await aiReady();

  // pH 곡선: 계획(지연 없음) vs 예측(실제 온도 + 지연)
  const planned = phCurve([{ days: (lot.plannedShipAt.getTime() - brined) / DAY, tempC: lot.factoryTempC }, ...route.segments]);
  const hourly = hourlyAverages(readings);
  const actualSpans: TempSpan[] = [];
  const until = Math.min(now, estimate.consumeAt.getTime());
  for (let t = brined; t < until; t += 6 * HOUR) {
    let sum = 0, n = 0;
    for (let h = 0; h < 6; h++) {
      const b = hourly.get(Math.floor((t + h * HOUR) / HOUR));
      if (b) { sum += b.sum / b.n; n++; }
    }
    const fallback = estimate.windows.find((w) => t >= w.start && t < w.end)?.tempC ?? lot.factoryTempC;
    actualSpans.push({ hours: Math.min(6, (until - t) / HOUR), tempC: n ? sum / n : fallback });
  }
  const remainingSpans: TempSpan[] = estimate.windows
    .filter((w) => w.end > until)
    .map((w) => ({ days: (w.end - Math.max(w.start, until)) / DAY, tempC: w.tempC }));
  const predicted = phCurve([...actualSpans, ...remainingSpans], undefined, 0.25);
  const nowDay = (now - brined) / DAY;

  // 센서별 온도 (1시간 단위로 정리)
  const tempRows = new Map<number, Record<string, number>>();
  for (const r of readings) {
    const t = Math.floor(r.recordedAt.getTime() / HOUR) * HOUR;
    const row = tempRows.get(t) ?? { t };
    row[r.deviceId] = r.tempC;
    tempRows.set(t, row);
  }
  const sensorIds = [...new Set(readings.map((r) => r.deviceId))];
  const tempData = [...tempRows.values()].sort((a, b) => a.t - b.t);

  const lastShip = ship.at(-1);
  const shipSample = samples.find((s) => s.kind === "출하 전");

  return (
    <div className="space-y-10">
      <Link href="/lots" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> 로트 목록
      </Link>
      <PageHeader
        title={`${lot.id} ${route.name} ${MODE_LABEL[route.mode]}`}
        description={`${lot.containerId ? `컨테이너 ${lot.containerId} ${lot.slot}번 칸, ` : ""}담금 ${fmtDate(lot.brinedAt)}, 출하 ${fmtDate(lot.shippedAt ?? lot.plannedShipAt)}${lot.shippedAt ? "" : " 예정"}, 지금 ${estimate.currentLabel}`}
        actions={<LotStatusBadge status={lot.status} />}
      />

      <StatGrid>
        <Stat label="현재 pH (추정)" value={fmtPh(estimate.phNow)} />
        <Stat
          label="소비 시점 pH (예측)"
          value={<span className="flex items-center gap-3">{fmtPh(estimate.phAtConsume)} <RipenessBadge status={estimate.status} /></span>}
          hint={estimate.delayDays > 0 ? `선박 지연 ${Math.round(estimate.delayDays)}일` : undefined}
        />
        <Stat
          label="출하 pH"
          value={shipSample ? fmtPh(shipSample.ph) : fmtPh(estimate.plannedShipPh)}
          hint={shipSample ? `실측, 목표 ${fmtPh(estimate.plannedShipPh)}` : "목표값"}
        />
        <Stat label="소비 예정일" value={fmtDate(estimate.consumeAt)} hint={`목표 pH ${fmtPh(lot.targetPh)}`} />
      </StatGrid>

      <SensorSourceNotice source={source} />
      {live && <LiveSensors lotId={lot.id} title={lot.containerId ? `컨테이너 ${lot.containerId} 실시간 센서` : "실시간 센서"} initial={live} />}

      <section className="space-y-4">
        <SectionHeader title="이 로트에 대해 질문" description="이 로트와 같은 컨테이너의 데이터를 함께 보내서 AI에게 물어봐요." />
        <AskPanel
          compact
          fixedLotId={lot.id}
          initial={listQuestions({ lotId: lot.id, limit: 10 })}
          userId={session.user.id}
          isAdmin={isAdmin(session)}
          ai={{ engine: ai.engine, think: ai.think, ready: ai.ready }}
        />
      </section>

      {container && (
        <section className="space-y-4">
          <SectionHeader title={container.name} description="같은 컨테이너에 실린 로트예요. 테두리가 진한 칸이 지금 보고 있는 로트예요." />
          <ContainerGrid view={container} highlightId={lot.id} />
        </section>
      )}

      {/* 운송 진행 막대 */}
      <section>
        <div className="border-b pb-3"><h2 className="text-lg font-semibold">운송 진행</h2></div>
        <div className="pt-4">
          <div className="flex h-10 overflow-hidden rounded-md border text-xs">
            {estimate.windows.map((w, i) => {
              const span = estimate.consumeAt.getTime() - brined;
              const width = ((w.end - w.start) / span) * 100;
              const current = progress[i].here;
              const done = !current && progress[i].done >= 1;
              return (
                <div
                  key={w.label}
                  style={{ width: `${width}%` }}
                  className={cn(
                    "relative flex items-center justify-center truncate border-r px-1 last:border-r-0",
                    done ? "bg-primary/15 text-foreground" : current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                  )}
                  title={`${w.label}: ${fmtDate(w.start)}~${fmtDate(w.end)}, ${w.tempC}℃`}
                >
                  {w.label}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <div className="border-b pb-3">
            <h2 className="text-lg font-semibold">pH 변화</h2>
          </div>
          <div className="pt-4">
            <PhChart
              curves={[
                { key: "predicted", label: "예측", points: predicted },
                { key: "planned", label: "계획", points: planned, dashed: true },
              ]}
              markers={[{ day: nowDay, label: "지금" }]}
            />
          </div>
        </section>
        <section>
          <div className="border-b pb-3">
            <h2 className="text-lg font-semibold">센서 온도</h2>
          </div>
          <div className="pt-4">
            {tempData.length ? (
              <TemperatureChart data={tempData} series={sensorIds.map((s) => ({ key: s, label: s }))} limit={8} height={280} />
            ) : (
              <p className="py-16 text-center text-sm text-muted-foreground">아직 온도 기록이 없어요.</p>
            )}
          </div>
        </section>
      </div>

      <div className="grid gap-10 lg:grid-cols-[1fr_1fr_1.1fr]">
        <section>
          <div className="border-b pb-3"><h2 className="flex items-center gap-2 text-lg font-semibold"><Radio className="size-4" /> RFID 스캔 기록</h2></div>
          <div className="pt-4">
            {scans.length === 0 && <p className="text-sm text-muted-foreground">아직 출하 전이라 스캔 기록이 없어요.</p>}
            <ol className="space-y-3">
              {scans.map((s) => (
                <li key={s.id} className="flex gap-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-foreground/70" />
                  <span className="text-sm">
                    <span className="font-medium">{s.point}</span> <span className="ml-2 tabular-nums">{fmtDateTime(s.scannedAt)}</span>
                    <span className="block text-xs text-muted-foreground">{s.readerId}, 태그 {s.tagId}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section>
          <div className="flex items-end justify-between gap-4 border-b pb-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Ship className="size-4" /> 선박과 pH 실측</h2>
            {lot.containerId && <Link href={`/map?c=${lot.containerId}`} className="text-sm text-muted-foreground hover:text-foreground hover:underline">지도에서 보기</Link>}
          </div>
          <div className="pt-4 space-y-4 text-sm">
            {lastShip ? (
              <div>
                <p className="font-medium">{lastShip.vessel}</p>
                <p className="text-muted-foreground">{lastShip.position}, {fmtAgo(lastShip.recordedAt)}</p>
                <p className="mt-1">
                  도착 예정 {fmtDate(lastShip.eta)}
                  {lastShip.eta > lastShip.plannedEta && (
                    <span className="ml-1.5 rounded bg-warn-bg px-1.5 py-0.5 text-xs text-warn">계획 {fmtDate(lastShip.plannedEta)}보다 늦음</span>
                  )}
                </p>
              </div>
            ) : (
              <p className="text-muted-foreground">선박 데이터가 없어요.</p>
            )}
            <div className="border-t pt-3">
              <p className="mb-2 flex items-center gap-1.5 font-medium"><FlaskConical className="size-4" /> pH 샘플</p>
              {samples.length === 0 && <p className="text-muted-foreground">측정 기록이 없어요.</p>}
              {samples.map((s) => (
                <p key={s.id} className="flex justify-between">
                  <span className="text-muted-foreground">{s.kind} <span className="ml-2 tabular-nums">{fmtDateTime(s.measuredAt)}</span></span>
                  <span className="font-medium">pH {fmtPh(s.ph)}</span>
                </p>
              ))}
            </div>
          </div>
        </section>

        <LotActions lotId={lot.id} status={lot.status} note={lot.note ?? ""} />
      </div>

      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <div className="border-b pb-3"><h2 className="text-lg font-semibold">연결된 장치</h2></div>
          <div className="pt-4 space-y-2 text-sm">
            {devices.length === 0 && <p className="text-muted-foreground">연결된 장치가 없어요.</p>}
            {devices.map((d) => (
              <div key={d.id} className="flex items-center justify-between">
                <span>{d.name} <span className="ml-1.5 text-xs text-muted-foreground">{DEVICE_KIND_LABEL[d.kind]}</span></span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  {d.lastSeenAt && fmtAgo(d.lastSeenAt)} <HealthBadge health={deviceHealth(d.lastSeenAt)} />
                </span>
              </div>
            ))}
          </div>
        </section>
        <section>
          <div className="border-b pb-3"><h2 className="text-lg font-semibold">알림 기록</h2></div>
          <div className="pt-4 space-y-3 text-sm">
            {alerts.length === 0 && <p className="text-muted-foreground">알림이 없어요.</p>}
            {alerts.map((a) => (
              <div key={a.id}>
                <p>
                  <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-xs">{ALERT_KIND_LABEL[a.kind]}</span>
                  {a.message}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  <span className="tabular-nums">{fmtDateTime(a.createdAt)}</span>
                  <span className="ml-3">{a.status === "resolved" && a.decision ? `${DECISION_LABEL[a.decision]} (${a.decidedBy})` : "처리 전"}</span>
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
