// 상자 QR: 안에는 로트 화면 주소가 들어 있어요 (예: https://3301.tail21ddaa.ts.net/lots/2-3).
// 휴대폰 기본 카메라로 찍으면 그 로트 화면이 바로 열리고,
// 사이트의 「상자 스캔」 화면은 주소에서 로트 번호(2-3)만 꺼내 씁니다. 주소로 이동하지는 않아요.
// 화면(브라우저)과 서버가 함께 씁니다.
import type { Ripeness } from "./ripening";

const LOT_ID = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;

/** QR 내용이나 직접 친 글자에서 로트 번호를 꺼냅니다. 이 사이트 상자 QR이 아니면 null */
export function lotIdFromCode(text: string): string | null {
  const t = text.trim();
  const plain = t.replace(/\s+/g, "").replace(/[–—_]/g, "-");
  if (LOT_ID.test(plain)) return plain;
  try {
    const m = new URL(t).pathname.match(/^\/lots\/([^/]+)\/?$/);
    if (!m) return null;
    const id = decodeURIComponent(m[1]);
    return LOT_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** 스캔 화면에 띄우는 상자(로트) 요약 */
export type BoxBrief = {
  id: string;
  place: string | null; // "컨테이너 2 · 3번 칸"
  route: string; // "미국 해상"
  now: string; // 지금 단계 (공장 숙성, 해상 운송 …)
  ripeness: Ripeness;
  phNow: number;
  phAtConsume: number;
  targetPh: number;
  shipped: boolean;
  shipAt: number; // 출하한 날, 아직이면 출하 예정일
  shipLate: boolean; // 출하 예정일이 지났는데 출하 기록이 없음
  consumeAt: number;
  delayDays: number;
  status: "normal" | "hold" | "expedite";
  note: string | null;
  order: { rank: number; total: number } | null; // 같은 컨테이너에서 판매 순서
  openAlerts: number;
};
