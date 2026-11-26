import { TriangleAlert } from "lucide-react";

// 센서 데이터베이스를 켰는데 읽지 못했을 때 화면 위에 알려 줍니다.
export function SensorSourceNotice({ source }: { source: { enabled: boolean; ok: boolean; error?: string } }) {
  if (!source.enabled || source.ok) return null;
  return (
    <div className="flex items-start gap-3 rounded-xl border border-warn/40 bg-warn-bg p-4 text-sm">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warn" />
      <div>
        <p className="font-medium">센서 데이터베이스에 연결하지 못했어요.</p>
        {source.error && <p className="mt-0.5 text-xs text-muted-foreground">{source.error}</p>}
      </div>
    </div>
  );
}
