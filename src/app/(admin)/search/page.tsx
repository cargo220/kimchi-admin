import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { like } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { rfidScans } from "@/lib/db/schema";
import { getContainers, getLotRows } from "@/lib/queries";
import { fmtPh, MODE_LABEL, STAGE_LABEL } from "@/lib/format";
import { PageHeader, RipenessBadge } from "@/components/status";

export const metadata: Metadata = { title: "검색" };
export const dynamic = "force-dynamic";

// 검색: 로트 번호(2-3), 컨테이너 번호(2, 컨테이너 2), 목적지, 상자 태그로 찾습니다.
// 로트나 컨테이너가 정확히 하나로 정해지면 그 화면으로 바로 갑니다.
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const raw = (await searchParams).q;
  const q = (typeof raw === "string" ? raw : "").trim();
  const compact = q.replace(/\s+/g, "").replace(/^컨테이너/, "").replace(/번$/, "");
  const rows = q ? await getLotRows() : [];

  if (q) {
    const lotId = compact.replace(/[–—_]/g, "-");
    if (/^\d+-\d+$/.test(lotId) && rows.some((r) => r.id === lotId)) redirect(`/lots/${lotId}`);
    if (/^\d+$/.test(compact) && getContainers().some((c) => c.id === compact)) redirect(`/containers#c${compact}`);
  }

  const needle = q.toLowerCase();
  const tagLots = q
    ? new Set(db.select({ lotId: rfidScans.lotId }).from(rfidScans).where(like(rfidScans.tagId, `%${q}%`)).all().map((r) => r.lotId))
    : new Set<string>();
  const found = q
    ? rows.filter((r) => r.id.toLowerCase().includes(needle) || r.route.name.toLowerCase().includes(needle) || tagLots.has(r.id))
    : [];

  return (
    <div className="space-y-8">
      <PageHeader title="검색" description={q ? `「${q}」 검색 결과 ${found.length}개` : "로트 번호(예: 2-3), 컨테이너 번호(예: 2), 목적지로 찾을 수 있어요."} />

      <form action="/search" className="flex max-w-md gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="예: 2-3"
          autoFocus
          className="h-9 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          aria-label="검색어"
        />
        <button className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">찾기</button>
      </form>

      {q && found.length === 0 && (
        <p className="text-sm text-muted-foreground">맞는 로트가 없어요. 로트 번호는 「컨테이너-칸」 모양이에요 (예: 2-3).</p>
      )}

      {found.length > 0 && (
        <ul className="divide-y border-y">
          {found.map((r) => (
            <li key={r.id}>
              <Link href={`/lots/${r.id}`} className="-mx-2 grid grid-cols-[4rem_minmax(0,1fr)_auto] items-center gap-4 rounded-md px-2 py-3 hover:bg-accent/50">
                <span className="font-semibold tabular-nums">{r.id}</span>
                <span className="min-w-0 text-sm">
                  <span className="block truncate">{r.route.name} {MODE_LABEL[r.route.mode]}{r.containerId ? `, 컨테이너 ${r.containerId} ${r.slot}번 칸` : ""}</span>
                  <span className="block text-xs text-muted-foreground tabular-nums">{STAGE_LABEL[r.stage]}, 소비 때 pH {fmtPh(r.estimate.phAtConsume)}</span>
                </span>
                <RipenessBadge status={r.estimate.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
