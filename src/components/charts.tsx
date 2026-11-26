"use client";

import {
  CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend,
} from "recharts";

const SERIES = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];
const tick = { fontSize: 12, fill: "var(--muted-foreground)" };
const timeFmt = new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", hour12: false, timeZone: "Asia/Seoul" });
const tooltipStyle = { borderRadius: 8, border: "1px solid var(--border)", fontSize: 12 };

// 시간에 따른 온도 (여러 줄)
export function TemperatureChart({
  data, series, height = 260, limit,
}: {
  data: Record<string, number>[];
  series: { key: string; label: string }[];
  height?: number;
  limit?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(v) => timeFmt.format(v)} tick={tick} minTickGap={40} />
        <YAxis tick={tick} unit="℃" domain={["auto", "auto"]} width={52} />
        {limit !== undefined && <ReferenceLine y={limit} stroke="var(--over)" strokeDasharray="4 4" label={{ value: `기준 ${limit}℃`, fill: "var(--over)", fontSize: 11, position: "insideTopRight" }} />}
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => timeFmt.format(Number(v))} formatter={(v) => `${Number(v).toFixed(1)}℃`} />
        {series.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />}
        {series.map((s, i) => (
          <Line key={s.key} dataKey={s.key} name={s.label} stroke={SERIES[i % SERIES.length]} strokeWidth={2} dot={false} connectNulls={false} isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

// 일수에 따른 pH 곡선 + 적숙 범위
export function PhChart({
  curves, height = 280, markers = [], ripe = { min: 4.3, max: 4.5 }, xLabel = "담금 뒤 일수",
}: {
  curves: { key: string; label: string; points: { day: number; ph: number }[]; dashed?: boolean }[];
  height?: number;
  markers?: { day: number; label: string }[];
  ripe?: { min: number; max: number };
  xLabel?: string;
}) {
  // 곡선마다 day 값이 다를 수 있어 하나의 표로 합침
  const rows = new Map<number, Record<string, number>>();
  for (const c of curves) for (const p of c.points) {
    const r = rows.get(p.day) ?? { day: p.day };
    r[c.key] = +p.ph.toFixed(3);
    rows.set(p.day, r);
  }
  const data = [...rows.values()].sort((a, b) => a.day - b.day);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <ReferenceArea y1={ripe.min} y2={ripe.max} fill="var(--ripe)" fillOpacity={0.12} ifOverflow="extendDomain" label={{ value: "적숙", fill: "var(--ripe)", fontSize: 11, position: "insideRight" }} />
        <XAxis dataKey="day" type="number" domain={[0, "dataMax"]} tick={tick} tickFormatter={(v) => `${Math.round(v)}일`} label={{ value: xLabel, position: "insideBottomRight", offset: -4, fontSize: 11, fill: "var(--muted-foreground)" }} />
        <YAxis tick={tick} domain={[3.9, 6]} width={52} tickFormatter={(v) => Number(v).toFixed(1)} />
        {markers.map((m) => (
          <ReferenceLine key={m.label} x={m.day} stroke="var(--muted-foreground)" strokeDasharray="3 3" label={{ value: m.label, fontSize: 11, fill: "var(--muted-foreground)", position: "insideTopLeft" }} />
        ))}
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => `${Number(v).toFixed(1)}일`} formatter={(v) => `pH ${Number(v).toFixed(2)}`} />
        {curves.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />}
        {curves.map((c, i) => (
          <Line key={c.key} dataKey={c.key} name={c.label} stroke={SERIES[i % SERIES.length]} strokeWidth={2} strokeDasharray={c.dashed ? "5 4" : undefined} dot={false} connectNulls isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

// 실시간 그래프 (분 단위 시간축, 단위 지정)
const minuteFmt = new Intl.DateTimeFormat("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul" });
export function LiveLineChart({
  data, series, unit, height = 170, limit, domain = ["auto", "auto"],
}: {
  data: Record<string, number>[];
  series: { key: string; label: string }[];
  unit: string;
  height?: number;
  limit?: number;
  domain?: [number | "auto", number | "auto"];
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(v) => minuteFmt.format(v)} tick={tick} minTickGap={36} />
        <YAxis tick={tick} unit={unit} domain={domain} width={52} allowDecimals={false} />
        {limit !== undefined && <ReferenceLine y={limit} stroke="var(--over)" strokeDasharray="4 4" />}
        <Tooltip contentStyle={tooltipStyle} labelFormatter={(v) => minuteFmt.format(Number(v))} formatter={(v) => `${Number(v).toFixed(1)}${unit}`} />
        {series.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />}
        {series.map((s, i) => (
          <Line key={s.key} dataKey={s.key} name={s.label} stroke={SERIES[i % SERIES.length]} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
