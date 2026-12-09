"use client";

// 실시간 센서 패널: 3초마다 /api/sensors/live 를 불러 온습도와 센서 상태를 보여 줍니다.
// pH처럼 서버에서 계산하는 값은 1분마다 화면 전체를 새로 받아 갱신합니다.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Droplets, Thermometer } from "lucide-react";
import type { LiveSnapshot, LiveSensor } from "@/lib/sensors/live";
import { LiveLineChart } from "@/components/charts";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { SENSOR_STATUS } from "@/lib/format";
import { LIVE_STALE_MS as STALE_MS, TEMP_LIMIT_C } from "@/lib/sensors/constants";

const POLL_MS = 3_000;

type Tone = "ok" | "warn" | "err" | "muted";
// 초록 = 정상, 황록 = 주의, 빨강 = 실제 고장(응답 없음·연결 끊김), 회색 = 기록 없음
const TONE: Record<Tone, string> = {
  ok: "bg-ripe-bg text-ripe",
  warn: "bg-warn-bg text-warn",
  err: "bg-destructive/10 text-destructive",
  muted: "bg-muted text-muted-foreground",
};

function sensorState(s: LiveSensor, now: number, reachable: boolean) {
  if (!s.statusAt) return { label: reachable ? "기록 없음" : "확인 불가", tone: "muted" as Tone };
  if (now - s.statusAt > STALE_MS) return { label: "응답 없음", tone: "err" as Tone };
  return SENSOR_STATUS[s.status ?? ""] ?? { label: s.status ?? "알 수 없음", tone: "muted" as Tone };
}

function ago(t: number | null, now: number) {
  if (!t) return "기록 없음";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return `${s}초 전`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}시간 전` : `${Math.floor(h / 24)}일 전`;
}

const clock = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false, timeZone: "Asia/Seoul" });

type Payload = ({ enabled: true } & LiveSnapshot) | { enabled: false };

export function LiveSensors({
  lotId, title = "실시간 센서", showLot = false, refreshServerMs = 60_000, initial, compact = false,
}: {
  lotId?: string;
  title?: string;
  showLot?: boolean;
  refreshServerMs?: number;
  initial?: LiveSnapshot;
  /** 대시보드용: 카드·그래프 없이 센서마다 한 줄 */
  compact?: boolean;
}) {
  const router = useRouter();
  const [data, setData] = useState<Payload | null>(initial ? { enabled: true, ...initial } : null);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [now, setNow] = useState(() => initial?.serverTime ?? 0);
  const lastRefresh = useRef(0);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const url = `/api/sensors/live${lotId ? `?lotId=${encodeURIComponent(lotId)}` : ""}`;
    const poll = async () => {
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch(url, { cache: "no-store" });
          if (res.status === 401) throw new Error("로그인이 끝났어요. 다시 로그인해 주세요.");
          if (!res.ok) throw new Error(`사이트 서버 응답 오류 (${res.status})`);
          const json = (await res.json()) as Payload;
          if (stop) return;
          // 센서 데이터베이스가 잠깐 끊기면 직전 값은 그대로 두고 오류만 표시 (값은 시간이 지나면 '응답 없음'으로 바뀜)
          setData((prev) =>
            json.enabled && !json.ok && prev?.enabled && prev.sensors.some((s) => s.statusAt)
              ? { ...prev, ok: false, error: json.error }
              : json,
          );
          setFetchError(null);
        } catch (e) {
          if (!stop) setFetchError((e as Error).message);
        }
        if (stop) return;
        const t = Date.now();
        setNow(t);
        if (refreshServerMs && t - lastRefresh.current > refreshServerMs) {
          if (lastRefresh.current) router.refresh();
          lastRefresh.current = t;
        }
      }
      if (!stop) timer = setTimeout(poll, POLL_MS);
    };
    void poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [lotId, refreshServerMs, router]);

  if (data && !data.enabled) return null;
  const snap = data?.enabled ? data : null;
  const sensors = snap?.sensors ?? [];
  const problem = fetchError ?? (snap && !snap.ok ? snap.error : null);
  const series = sensors.map((s) => ({ key: s.deviceId, label: s.name }));
  const hasHistory = (snap?.temp.length ?? 0) > 0;

  const pulse = (
    <span className="relative flex size-2.5" aria-hidden>
      {!problem && snap && <span className="absolute inline-flex size-full animate-ping rounded-full bg-ripe-solid opacity-60 motion-reduce:hidden" />}
      <span className={cn("relative inline-flex size-2.5 rounded-full", problem ? "bg-destructive" : snap ? "bg-ripe-solid" : "bg-muted-foreground")} />
    </span>
  );

  if (compact) {
    return (
      <section>
        <div className="flex items-end justify-between gap-3 border-b pb-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-lg font-semibold">{title}{pulse}</h2>
            <p className="text-sm text-muted-foreground">
              {problem
                ? <span className="text-destructive">{problem}</span>
                : snap ? <>마지막 <span className="tabular-nums">{clock.format(snap.serverTime)}</span></> : "불러오는 중…"}
            </p>
          </div>
        </div>
        {snap && sensors.length === 0 && (
          <p className="py-6 text-sm text-muted-foreground">실시간 센서와 연결된 장치가 없어요. 장치 목록에서 센서의 sensor_id(external_id)를 지정해 주세요.</p>
        )}
        <ul className="divide-y">
          {sensors.map((s) => {
            const state = sensorState(s, now, !!snap?.ok);
            const hot = s.tempC !== null && s.tempC > TEMP_LIMIT_C;
            return (
              <li key={s.deviceId} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-5 gap-y-1 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{s.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {s.externalId}
                    {showLot && s.containerId && <Link href={`/containers#c${s.containerId}`} className="ml-2 hover:underline">컨테이너 {s.containerId}</Link>}
                    {showLot && !s.containerId && s.lotId && <Link href={`/lots/${s.lotId}`} className="ml-2 hover:underline">{s.lotId}</Link>}
                    <span className="ml-2">{s.measuredAt ? `측정 ${ago(s.measuredAt, now)}` : ""}</span>
                  </p>
                </div>
                <div className="flex gap-4 text-right tabular-nums">
                  <span className={cn("w-16 text-lg font-semibold", hot && "text-warn")} title={hot ? `기준 ${TEMP_LIMIT_C}℃ 넘음` : "온도"}>
                    {s.tempC !== null ? `${s.tempC.toFixed(1)}℃` : "—"}
                  </span>
                  <span className="w-11 text-lg font-semibold text-muted-foreground" title="습도">
                    {s.humidity !== null ? `${Math.round(s.humidity)}%` : "—"}
                  </span>
                </div>
                <span className={cn("inline-flex w-[4.75rem] justify-center rounded-full px-2 py-0.5 text-xs font-medium", TONE[state.tone])}>
                  {state.label}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {title}
          {pulse}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {problem
            ? <span className="text-destructive">{problem}</span>
            : snap ? <>마지막 <span className="tabular-nums">{clock.format(snap.serverTime)}</span></> : "불러오는 중…"}
        </p>
        <CardAction className="text-xs text-muted-foreground">{sensors.length ? `센서 ${sensors.length}개` : null}</CardAction>
      </CardHeader>
      <CardContent className="space-y-4">
        {snap && sensors.length === 0 && (
          <p className="py-4 text-center text-sm text-muted-foreground">
            실시간 센서와 연결된 장치가 없어요. 장치 목록에서 센서의 sensor_id(external_id)를 지정해 주세요.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sensors.map((s) => {
            const state = sensorState(s, now, !!snap?.ok);
            const hot = s.tempC !== null && s.tempC > TEMP_LIMIT_C;
            return (
              <div key={s.deviceId} className={cn("rounded-lg border p-4", state.tone === "err" && "border-destructive/40")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{s.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {s.externalId}
                      {s.gpio && <span className="ml-2">GPIO {s.gpio} (핀 {s.pin})</span>}
                      {showLot && s.containerId && <Link href={`/containers#c${s.containerId}`} className="ml-2 hover:underline">컨테이너 {s.containerId}</Link>}
                      {showLot && !s.containerId && s.lotId && <Link href={`/lots/${s.lotId}`} className="ml-2 hover:underline">{s.lotId}</Link>}
                    </p>
                  </div>
                  <span className={cn("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium", TONE[state.tone])}>
                    <span className="size-1.5 rounded-full bg-current" aria-hidden />
                    {state.label}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <div className={cn("rounded-md px-3 py-2", hot ? "bg-warn-bg" : "bg-muted/60")}>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground"><Thermometer className="size-3.5" /> 온도</p>
                    <p className={cn("text-2xl font-semibold tabular-nums", hot && "text-warn")}>{s.tempC !== null ? `${s.tempC.toFixed(1)}℃` : "—"}</p>
                  </div>
                  <div className="rounded-md bg-muted/60 px-3 py-2">
                    <p className="flex items-center gap-1 text-xs text-muted-foreground"><Droplets className="size-3.5" /> 습도</p>
                    <p className="text-2xl font-semibold tabular-nums">{s.humidity !== null ? `${Math.round(s.humidity)}%` : "—"}</p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  측정 {ago(s.measuredAt, now)}
                  {hot && <span className="ml-2 text-warn">기준 {TEMP_LIMIT_C}℃ 넘음</span>}
                </p>
                {s.error && state.tone !== "ok" && <p className="mt-1 truncate text-xs text-warn" title={s.error}>{s.error}</p>}
              </div>
            );
          })}
        </div>

        {sensors.length > 0 && (
          hasHistory ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">온도, 최근 30분</p>
                <LiveLineChart data={snap!.temp} series={series} unit="℃" limit={TEMP_LIMIT_C} />
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-muted-foreground">습도, 최근 30분</p>
                <LiveLineChart data={snap!.humidity} series={series} unit="%" />
              </div>
            </div>
          ) : (
            snap?.ok && <p className="text-center text-xs text-muted-foreground">최근 30분 동안 들어온 측정값이 없어요.</p>
          )
        )}
      </CardContent>
    </Card>
  );
}
