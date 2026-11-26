import Link from "next/link";
import { getDevices } from "@/lib/queries";
import { DEVICE_KIND_LABEL, SENSOR_STATUS, fmtAgo } from "@/lib/format";
import { PageHeader, HealthBadge, SectionHeader, deviceHealth } from "@/components/status";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const dynamic = "force-dynamic";

const ORDER = ["gateway", "sensor", "rfid-reader", "scan-pc", "ship-receiver"] as const;

export default function DevicesPage() {
  const devices = getDevices().filter((d) => d.lotId || !["sensor", "gateway"].includes(d.kind));
  const groups = ORDER.map((kind) => ({ kind, items: devices.filter((d) => d.kind === kind) })).filter((g) => g.items.length);
  const counts = { ok: 0, late: 0, offline: 0 };
  devices.forEach((d) => counts[deviceHealth(d.lastSeenAt)]++);

  return (
    <div className="space-y-10">
      <header className="space-y-5">
        <PageHeader title="장치 상태" />
        <div className="flex flex-wrap gap-x-10 gap-y-2 text-sm text-muted-foreground">
          <span><b className="mr-1.5 text-2xl font-semibold text-foreground tabular-nums">{counts.ok}</b>정상</span>
          <span><b className="mr-1.5 text-2xl font-semibold text-foreground tabular-nums">{counts.late}</b>늦음</span>
          <span><b className="mr-1.5 text-2xl font-semibold text-foreground tabular-nums">{counts.offline}</b>끊김</span>
        </div>
      </header>


      {groups.map((g) => (
        <section key={g.kind}>
          <SectionHeader title={`${DEVICE_KIND_LABEL[g.kind]} ${g.items.length}대`} />
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-0">장치</TableHead>
                <TableHead>위치</TableHead>
                <TableHead>로트</TableHead>
                <TableHead>마지막 신호</TableHead>
                <TableHead className="pr-0">상태</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {g.items.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="pl-0">
                    <span className="font-medium">{d.id}</span> <span className="text-muted-foreground">{d.name}</span>
                    {d.externalId && <span className="ml-2 rounded-sm bg-ripe-bg px-1.5 py-0.5 text-xs text-ripe">실시간 {d.externalId}</span>}
                  </TableCell>
                  <TableCell>{d.location}</TableCell>
                  <TableCell>{d.lotId ? <Link href={`/lots/${d.lotId}`} className="tabular-nums hover:underline">{d.lotId}</Link> : "—"}</TableCell>
                  <TableCell>{d.lastSeenAt ? fmtAgo(d.lastSeenAt) : "기록 없음"}</TableCell>
                  <TableCell className="pr-0">
                    <span className="flex items-center gap-2">
                      <HealthBadge health={deviceHealth(d.lastSeenAt)} />
                      {d.sensorStatus && <span className="text-xs text-muted-foreground">센서 {SENSOR_STATUS[d.sensorStatus]?.label ?? d.sensorStatus}</span>}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      ))}
    </div>
  );
}
