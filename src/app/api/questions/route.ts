// AI 질문 목록 (화면이 답을 기다리는 동안 몇 초마다 가져감)
// GET /api/questions            → 최근 질문 30개
// GET /api/questions?lotId=2-3  → 그 로트에 대한 질문만
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { listQuestions } from "@/lib/ai-questions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  const lotId = req.nextUrl.searchParams.get("lotId") ?? undefined;
  const limit = Math.min(100, Number(req.nextUrl.searchParams.get("limit")) || 30);
  return NextResponse.json({ questions: listQuestions({ lotId, limit }) }, { headers: { "Cache-Control": "no-store" } });
}
