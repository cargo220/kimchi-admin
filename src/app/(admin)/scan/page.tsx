import type { Metadata } from "next";
import Link from "next/link";
import { Printer } from "lucide-react";
import { PageHeader } from "@/components/status";
import { QrCode } from "@/components/qr-code";
import { Button } from "@/components/ui/button";
import { publicUrl } from "@/lib/qr";
import { Scanner } from "./scanner";

export const metadata: Metadata = { title: "상자 스캔" };
export const dynamic = "force-dynamic";

// 상자 스캔: 휴대폰으로 열면 카메라, PC로 열면 휴대폰으로 여는 QR과 라벨 인쇄 안내
export default function ScanPage() {
  const url = `${publicUrl()}/scan`;
  return (
    <div className="max-w-xl space-y-6">
      <PageHeader title="상자 스캔" description="상자에 붙은 QR을 비추면 그 로트의 상태를 바로 보여 줘요." />
      <Scanner
        desktop={
          <div className="space-y-8">
            <div className="flex flex-col gap-5 rounded-xl border p-5 sm:flex-row sm:items-center">
              <QrCode text={url} className="w-36 shrink-0 rounded-md border" label="휴대폰으로 상자 스캔 화면 열기" />
              <div className="min-w-0 space-y-2">
                <h2 className="text-lg font-semibold">휴대폰으로 열어 주세요</h2>
                <p className="text-sm text-pretty text-muted-foreground">
                  상자 스캔은 휴대폰 카메라로 쓰는 기능이에요. 휴대폰 카메라로 이 QR을 찍으면 스캔 화면이 열려요.
                </p>
                <p className="text-xs break-all text-muted-foreground">{url}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-6">
              <div className="min-w-0 space-y-1">
                <h2 className="font-semibold">QR 라벨</h2>
                <p className="text-sm text-pretty text-muted-foreground">상자에 붙일 라벨을 컨테이너별로 인쇄해요.</p>
              </div>
              <Button asChild variant="outline">
                <Link href="/scan/labels"><Printer /> QR 라벨 인쇄</Link>
              </Button>
            </div>
          </div>
        }
      />
    </div>
  );
}
