import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getContainerViews } from "@/lib/queries";
import { lotUrl, publicUrl } from "@/lib/qr";
import { MODE_LABEL } from "@/lib/format";
import { BRAND } from "@/lib/brand";
import { QrCode } from "@/components/qr-code";
import { cn } from "@/lib/utils";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "QR 라벨" };
export const dynamic = "force-dynamic";

// QR 라벨: A4 한 장에 컨테이너 하나(칸 10개, 2줄 × 5칸). 잘라서 상자에 붙여요.
// QR 안에는 로트 화면 주소(공개 주소/lots/2-3)가 들어 있어서, 휴대폰 기본 카메라로 찍어도 로트 화면이 열려요.
// QR 무늬 크기는 25mm (흰 둘레 여백은 그 바깥에 약 2.6mm씩 더 붙어요).
const QR_MM = 25;
export default async function LabelsPage({ searchParams }: PageProps<"/scan/labels">) {
  const raw = (await searchParams).c;
  const only = typeof raw === "string" ? raw : null;
  const all = await getContainerViews();
  const views = all.filter((v) => !only || v.id === only);

  const chip = (href: string, label: string, on: boolean) => (
    <Link
      key={href}
      href={href}
      aria-current={on ? "page" : undefined}
      className={cn("rounded-full border px-3 py-1 text-sm", on ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-muted")}
    >
      {label}
    </Link>
  );

  return (
    <>
      {/* 인쇄: A4 세로, 여백 10mm (이 화면에서만) */}
      <style>{"@page { size: A4; margin: 10mm; } @media print { html, body { background: #fff !important; } }"}</style>
      <div className="mx-auto max-w-[210mm] space-y-4 px-4 pt-6 pb-4 print:hidden">
        <Link href="/scan" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> 상자 스캔
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[1.75rem] leading-tight font-semibold tracking-tight">QR 라벨</h1>
            <p className="mt-1 text-sm text-pretty text-muted-foreground">
              A4 한 장에 컨테이너 하나씩 나와요. 점선대로 잘라 상자에 붙이세요. QR에는 로트 화면 주소({publicUrl()}/lots/…)가 들어 있어요.
            </p>
          </div>
          <PrintButton />
        </div>
        <nav aria-label="인쇄할 컨테이너" className="flex flex-wrap gap-2">
          {chip("/scan/labels", "전체", !only)}
          {all.map((v) => chip(`/scan/labels?c=${encodeURIComponent(v.id)}`, v.name, only === v.id))}
        </nav>
      </div>

      {views.length === 0 && <p className="mx-auto max-w-[210mm] px-4 text-sm text-muted-foreground">인쇄할 컨테이너가 없어요.</p>}

      <div className="overflow-x-auto px-4 pb-10 print:overflow-visible print:p-0">
        {views.map((v) => (
          <section
            key={v.id}
            className="mx-auto mb-6 w-[210mm] bg-white p-[10mm] text-black shadow-sm not-last:break-after-page last:mb-0 print:mb-0 print:w-auto print:p-0 print:shadow-none"
          >
            <h2 className="mb-[4mm] flex items-baseline justify-between border-b border-black/25 pb-[2mm] text-[14pt] font-semibold">
              <span>{v.name}</span>
              <span className="text-[10pt] font-normal">{v.route.name} {MODE_LABEL[v.route.mode]}</span>
            </h2>
            <div className="grid grid-cols-2 gap-[4mm]">
              {v.slots.map((lot, i) =>
                lot ? (
                  <div key={lot.id} className="flex h-[48mm] items-center gap-[4mm] rounded-[2mm] border border-dashed border-black/45 p-[3mm] break-inside-avoid">
                    <QrCode text={lotUrl(lot.id)} codeMm={QR_MM} className="shrink-0" label={`${lot.id} 로트 QR`} />
                    <div className="min-w-0 space-y-[1.5mm]">
                      <p className="text-[30pt] leading-none font-bold tabular-nums">{lot.id}</p>
                      <p className="text-[10pt]">컨테이너 {v.id} · {i + 1}번 칸</p>
                      <p className="text-[10pt]">{lot.route.name} {MODE_LABEL[lot.route.mode]}</p>
                      <p className="pt-[1.5mm] text-[7.5pt] text-black/55">{BRAND.name}</p>
                    </div>
                  </div>
                ) : (
                  <div key={`empty-${i}`} className="grid h-[48mm] place-items-center rounded-[2mm] border border-dotted border-black/25 text-[10pt] text-black/35">
                    {i + 1}번 칸 비어 있음
                  </div>
                ),
              )}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
