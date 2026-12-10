import type { Metadata } from "next";
import { getTransportMap } from "@/lib/queries";
import { parseSelected } from "@/lib/transport-map";
import { fmtDateTime, requestTime } from "@/lib/format";
import { PageHeader } from "@/components/status";
import { TransportMap } from "@/components/transport-map";

export const metadata: Metadata = { title: "운송 지도" };
export const dynamic = "force-dynamic";

// 컨테이너가 지금 어디쯤 있고 언제 도착하는지 (팀원의 3D 지구본 운송 지도를 사이트 데이터로)
export default async function MapPage(props: PageProps<"/map">) {
  const now = requestTime();
  const [{ containers, paths }, query] = await Promise.all([getTransportMap(now), props.searchParams]);
  const selected = parseSelected(query.c, containers.map((c) => c.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="운송 지도"
        description="컨테이너가 지금 어디쯤 있고 언제 도착하는지 보여 줘요. 지도 위 위치는 일정으로 추정한 값이에요."
        actions={<span className="text-sm text-muted-foreground tabular-nums">{fmtDateTime(now)} 기준</span>}
      />
      <TransportMap containers={containers} paths={paths} initialSelected={selected} now={now} />
    </div>
  );
}
