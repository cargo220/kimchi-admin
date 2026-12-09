import { getLotRows } from "@/lib/queries";
import { PageHeader } from "@/components/status";
import { LotsTable, type LotTableRow } from "./lots-table";

export const dynamic = "force-dynamic";

export default async function LotsPage() {
  const rows: LotTableRow[] = (await getLotRows()).map((r) => ({
    id: r.id,
    containerId: r.containerId,
    slot: r.slot,
    destination: r.route.name,
    mode: r.route.mode,
    stage: r.stage,
    status: r.status,
    boxes: r.boxes,
    plannedShipAt: r.plannedShipAt.getTime(),
    shipped: !!r.shippedAt,
    consumeAt: r.estimate.consumeAt.getTime(),
    phNow: r.estimate.phNow,
    phAtConsume: r.estimate.phAtConsume,
    ripeness: r.estimate.status,
    delayDays: r.estimate.delayDays,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="로트 관리"
      />
      <LotsTable rows={rows} />
    </div>
  );
}
