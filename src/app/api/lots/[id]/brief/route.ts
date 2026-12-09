// 상자 스캔 화면이 QR을 읽으면 그 로트 요약을 가져감
// GET /api/lots/2-3/brief → { brief } 또는 404
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { boxBrief } from "@/lib/box-brief";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: RouteContext<"/api/lots/[id]/brief">) {
  if (!(await getSession())) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  const { id } = await params;
  const brief = await boxBrief(decodeURIComponent(id));
  if (!brief) return NextResponse.json({ error: "그런 로트가 없어요." }, { status: 404 });
  return NextResponse.json({ brief }, { headers: { "Cache-Control": "no-store" } });
}
