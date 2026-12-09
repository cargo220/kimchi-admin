import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { sqlite } from "@/lib/db/connection";
import { fmtDateTime } from "@/lib/format";
import { ensureUserRoster, rosterInfo } from "@/lib/user-roster";
import { PageHeader, SectionHeader } from "@/components/status";
import { Button } from "@/components/ui/button";
import { UserImport } from "./user-import";

export const metadata: Metadata = { title: "사용자 등록" };
export const dynamic = "force-dynamic";

// 관리자만: 여러 사람의 사용자 계정을 표에 적어 한꺼번에 만들고, 서버의 명단 엑셀에 저장합니다.
export default async function UsersImportPage() {
  await requireAdmin();
  await ensureUserRoster();
  const info = rosterInfo();
  const total = (sqlite.prepare("select count(*) n from user").get() as { n: number }).n;

  return (
    <div className="space-y-12">
      <PageHeader
        title="사용자 등록"
        description="여러 사람의 사용자 계정을 한꺼번에 만들어요."
        actions={<Link href="/accounts" className="text-sm text-muted-foreground hover:text-foreground hover:underline">한 명씩 만들기와 삭제는 계정 관리에서</Link>}
      />

      <UserImport />

      <section className="space-y-4">
        <SectionHeader
          title="서버 명단 엑셀"
          description="계정을 만들거나 지울 때마다 서버에 저장돼요. 비밀번호는 엑셀에 적지 않아요."
          action={
            <Button asChild variant="outline" size="sm">
              <a href="/api/users/roster" download><Download /> 엑셀 받기</a>
            </Button>
          }
        />
        <dl className="grid gap-x-10 gap-y-3 text-sm sm:grid-cols-3">
          <div><dt className="text-xs text-muted-foreground">파일</dt><dd className="mt-0.5 font-medium">users.xlsx</dd></div>
          <div><dt className="text-xs text-muted-foreground">마지막 저장</dt><dd className="mt-0.5 font-medium tabular-nums">{info ? fmtDateTime(info.savedAt) : "아직 없음"}</dd></div>
          <div><dt className="text-xs text-muted-foreground">들어 있는 계정</dt><dd className="mt-0.5 font-medium tabular-nums">{total}개</dd></div>
        </dl>
        <p className="text-xs text-muted-foreground">시트는 「사용자 목록」(지금 있는 계정 전체)과 「등록 기록」(언제 누가 만들고 지웠는지) 두 개예요.</p>
      </section>
    </div>
  );
}
