import { qrPath } from "@/lib/qr";
import { cn } from "@/lib/utils";

// QR 그림 (서버에서 그림). 어두운 화면에서도 읽히도록 바탕은 늘 흰색, 칸은 검은색이에요.
// codeMm: 인쇄할 때 QR 무늬(검은 칸 부분)의 한 변 길이(mm). 흰 둘레 여백은 이 바깥에 따로 붙어요.
export function QrCode({ text, className, label, codeMm }: { text: string; className?: string; label?: string; codeMm?: number }) {
  const { size, d } = qrPath(text);
  const m = 3; // 둘레 여백 (칸 수)
  const side = codeMm ? `${((codeMm * (size + 2 * m)) / size).toFixed(2)}mm` : undefined;
  return (
    <svg
      viewBox={`${-m} ${-m} ${size + 2 * m} ${size + 2 * m}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label ?? `QR 코드: ${text}`}
      className={cn("block aspect-square", className)}
      style={side ? { width: side, height: side } : undefined}
    >
      <rect x={-m} y={-m} width={size + 2 * m} height={size + 2 * m} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
