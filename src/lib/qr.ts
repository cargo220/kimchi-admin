import "server-only";
import QRCode from "qrcode";

// QR 라벨에 넣는 주소는 공개 주소예요. 이 PC(localhost)에서 인쇄해도 휴대폰으로 찍으면 공개 사이트가 열려야 하니까요.
// 공개 서버는 scripts/public.sh 가 BETTER_AUTH_URL 에 공개 주소를 넣어 켭니다. 개발 서버에서는 .env.local 값.
export function publicUrl() {
  return (process.env.PUBLIC_URL ?? process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

export const lotUrl = (id: string) => `${publicUrl()}/lots/${encodeURIComponent(id)}`;

/** QR 그림: 한 칸 = 1 단위인 SVG 경로. 가로로 이어진 검은 칸은 한 덩어리로 그려서 짧게 만듭니다. */
export function qrPath(text: string) {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = modules.size;
  let d = "";
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!modules.data[y * n + x]) { x++; continue; }
      const start = x;
      while (x < n && modules.data[y * n + x]) x++;
      d += `M${start} ${y}h${x - start}v1h${start - x}z`;
    }
  }
  return { size: n, d };
}
