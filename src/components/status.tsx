import { cn } from "@/lib/utils";
import { RIPENESS_LABEL, LOT_STATUS_LABEL } from "@/lib/format";
import type { Ripeness } from "@/lib/ripening";

const RIPENESS_STYLE: Record<Ripeness, string> = {
  ripe: "bg-ripe-bg text-ripe",
  under: "bg-under-bg text-under",
  over: "bg-over-bg text-over",
};

export function RipenessBadge({ status, className }: { status: Ripeness; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", RIPENESS_STYLE[status], className)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {RIPENESS_LABEL[status]}
    </span>
  );
}

const LOT_STATUS_STYLE = {
  normal: "text-muted-foreground",
  hold: "bg-warn-bg text-warn",
  expedite: "bg-under-bg text-under",
} as const;

export function LotStatusBadge({ status }: { status: keyof typeof LOT_STATUS_LABEL }) {
  if (status === "normal") return <span className="text-xs whitespace-nowrap text-muted-foreground">{LOT_STATUS_LABEL[status]}</span>;
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", LOT_STATUS_STYLE[status])}>
      {LOT_STATUS_LABEL[status]}
    </span>
  );
}

export type DeviceHealth = "ok" | "late" | "offline";
export function deviceHealth(lastSeenAt: Date | null, now = Date.now()): DeviceHealth {
  if (!lastSeenAt) return "offline";
  const min = (now - lastSeenAt.getTime()) / 60_000;
  return min <= 15 ? "ok" : min <= 120 ? "late" : "offline";
}

// 회색 = 신호 없음 (빨강은 실제 고장과 삭제에만 씁니다)
const HEALTH = {
  ok: { label: "정상", cls: "bg-ripe-bg text-ripe" },
  late: { label: "늦음", cls: "bg-warn-bg text-warn" },
  offline: { label: "끊김", cls: "bg-muted text-muted-foreground" },
} as const;

export function HealthBadge({ health }: { health: DeviceHealth }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium", HEALTH[health].cls)}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {HEALTH[health].label}
    </span>
  );
}

// 요약 줄: 칸마다 이름과 값을 세로로, 칸 사이는 세로 구분선 (카드를 여러 장 늘어놓지 않음)
export function StatGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-px overflow-hidden border-y bg-border @5xl/main:grid-cols-4", className)}>
      {children}
    </dl>
  );
}

const TONE = {
  over: "text-warn",
  warn: "text-warn",
} as const;

export function Stat({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "over" | "warn" }) {
  return (
    <div className="min-w-0 bg-background px-4 py-4">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1 text-2xl font-semibold tabular-nums", tone && TONE[tone])}>{value}</dd>
      {hint && <dd className="mt-1 text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}

// 화면 안 구역 제목: 제목 + 설명, 오른쪽에 링크나 범례, 아래 구분선
export function SectionHeader({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b pb-3">
      <div className="min-w-0">
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-pretty text-muted-foreground">{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance">{title}</h1>
        {description && <p className="mt-1 text-sm text-pretty text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
