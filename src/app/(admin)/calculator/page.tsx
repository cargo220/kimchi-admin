import { getContainers, getRoutes } from "@/lib/queries";
import { db } from "@/lib/db/client";
import { lots, CONTAINER_SLOTS } from "@/lib/db/schema";
import { PageHeader } from "@/components/status";
import { Calculator, type ContainerChoice } from "./calculator";

export const dynamic = "force-dynamic";

export default function CalculatorPage() {
  const routes = getRoutes();
  // 컨테이너마다 빈 칸 번호
  const used = db.select({ containerId: lots.containerId, slot: lots.slot }).from(lots).all();
  const containers: ContainerChoice[] = getContainers().map((c) => ({
    id: c.id, name: c.name, routeId: c.routeId,
    freeSlots: Array.from({ length: CONTAINER_SLOTS }, (_, i) => i + 1).filter((s) => !used.some((u) => u.containerId === c.id && u.slot === s)),
  }));
  return (
    <div className="space-y-6">
      <PageHeader
        title="출하 역산기"
      />
      <Calculator routes={routes} containers={containers} />
    </div>
  );
}
