// 서버에 저장된 명단 엑셀(data/users.xlsx)을 내려받습니다. 관리자만 받을 수 있습니다.
import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { ensureUserRoster, ROSTER_PATH } from "@/lib/user-roster";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  if (session.user.role !== "admin") return NextResponse.json({ error: "관리자만 받을 수 있어요." }, { status: 403 });

  await ensureUserRoster();
  const file = await readFile(ROSTER_PATH);
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": `attachment; filename="users.xlsx"; filename*=UTF-8''${encodeURIComponent("사용자_명단.xlsx")}`,
      "cache-control": "no-store",
    },
  });
}
