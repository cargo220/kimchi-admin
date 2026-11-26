import { headers } from "next/headers";
import { auth, requireAdmin } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { PageHeader } from "@/components/status";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AddAdminForm, AccountRowActions } from "./account-forms";

export const dynamic = "force-dynamic";

// 아이디가 있으면 아이디, 예전 계정은 이메일을 보여 줍니다.
function loginId(u: { email: string; username?: string | null; displayUsername?: string | null }) {
  const id = u.displayUsername ?? u.username;
  return id ? `아이디 ${id}` : u.email;
}

export default async function AccountsPage() {
  const session = await requireAdmin();
  const { users } = await auth.api.listUsers({ query: { limit: 100, sortBy: "createdAt", sortDirection: "asc" }, headers: await headers() });

  return (
    <div className="space-y-6">
      <PageHeader title="계정 관리" description="사이트는 가입을 막아 두었어요. 계정은 여기서 관리자가 직접 만들어 줍니다. 사용자 계정은 계정 관리만 빼고 모든 화면을 씁니다." />
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader><CardTitle>계정 {users.length}개</CardTitle></CardHeader>
          <CardContent className="divide-y p-0">
            {users.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
                <div className="flex items-center gap-3">
                  <span className="grid size-9 place-items-center rounded-lg bg-accent text-sm font-semibold text-accent-foreground">{u.name.slice(0, 1)}</span>
                  <div className="leading-tight">
                    <p className="text-sm font-medium">
                      {u.name}
                      <span className="ml-2 rounded-sm bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{u.role === "admin" ? "관리자" : "사용자"}</span>
                      {u.id === session.user.id && <span className="ml-1 rounded-sm bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">나</span>}
                    </p>
                    <p className="flex gap-3 text-xs text-muted-foreground"><span>{loginId(u)}</span><span className="tabular-nums">{fmtDate(u.createdAt)} 생성</span></p>
                  </div>
                </div>
                <AccountRowActions userId={u.id} name={u.name} isSelf={u.id === session.user.id} />
              </div>
            ))}
          </CardContent>
        </Card>
        <AddAdminForm />
      </div>
    </div>
  );
}
