// 실시간 센서 값 (화면이 몇 초마다 가져감)
// GET /api/sensors/live            → 연결된 실시간 센서 전체
// GET /api/sensors/live?lotId=...  → 그 로트의 센서만
import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { influxEnabled } from "@/lib/sensors/influx";
import { liveSnapshot } from "@/lib/sensors/live";

export async function GET(req: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ error: "로그인이 필요해요." }, { status: 401 });
  if (!influxEnabled()) return NextResponse.json({ enabled: false }, { headers: { "Cache-Control": "no-store" } });
  const lotId = req.nextUrl.searchParams.get("lotId") ?? undefined;
  const snapshot = await liveSnapshot(lotId);
  return NextResponse.json({ enabled: true, ...snapshot }, { headers: { "Cache-Control": "no-store" } });
}
