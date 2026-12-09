import "server-only";
import { getAlerts, getLotRows } from "./queries";
import { byPh } from "./ai-questions";
import { MODE_LABEL, requestTime } from "./format";
import type { BoxBrief } from "./box-code";

// 상자 스캔 화면에 띄울 로트 요약. 판매 순서는 AI 질문과 같은 규칙(소비 때 pH가 낮은 로트부터)으로 계산해요.
export async function boxBrief(id: string): Promise<BoxBrief | null> {
  const rows = await getLotRows();
  const r = rows.find((x) => x.id === id);
  if (!r) return null;

  let order: BoxBrief["order"] = null;
  if (r.containerId && r.stage !== "done") {
    const same = rows.filter((x) => x.containerId === r.containerId && x.stage !== "done").sort(byPh);
    order = { rank: same.findIndex((x) => x.id === r.id) + 1, total: same.length };
  }

  return {
    id: r.id,
    place: r.containerId ? `컨테이너 ${r.containerId} · ${r.slot}번 칸` : null,
    route: `${r.route.name} ${MODE_LABEL[r.route.mode]}`,
    now: r.estimate.currentLabel,
    ripeness: r.estimate.status,
    phNow: r.estimate.phNow,
    phAtConsume: r.estimate.phAtConsume,
    targetPh: r.targetPh,
    shipped: !!r.shippedAt,
    shipAt: (r.shippedAt ?? r.plannedShipAt).getTime(),
    shipLate: !r.shippedAt && r.plannedShipAt.getTime() < requestTime(),
    consumeAt: r.estimate.consumeAt.getTime(),
    delayDays: r.estimate.delayDays,
    status: r.status,
    note: r.note,
    order,
    openAlerts: getAlerts().filter((a) => a.lotId === r.id && a.status === "open").length,
  };
}
