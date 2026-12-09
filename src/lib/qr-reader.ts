// 휴대폰 화면(브라우저)에서 QR 읽기. 상자 스캔 화면이 씁니다.
// 1) 브라우저에 QR 읽기 기능(BarcodeDetector, 안드로이드 크롬 등)이 있으면 그걸 쓰고
// 2) 없으면(아이폰 사파리 등) ZXing(여러 QR 앱이 쓰는 인식 엔진)을 씁니다.
//    ZXing 인식 파일(.wasm, 약 0.9MB)은 외부가 아니라 이 사이트(public/zxing)에서 처음 한 번 받아요.
//    zxing-wasm 버전을 올리면 node_modules/zxing-wasm/dist/reader/zxing_reader.wasm 을 새 이름으로 다시 복사하세요.
// 한 장면에 QR이 여러 개 잡히면(라벨 종이 등) 모두 읽은 뒤 가운데에 가장 가까운 것을 고릅니다.

const ZXING_WASM = "/zxing/zxing_reader-3.1.6.wasm";

export type QrHit = { text: string; cx: number; cy: number; size: number }; // QR 가운데 좌표와 한 변 길이 (읽은 그림 기준 픽셀)
export type QrEngine = "native" | "zxing";
export type QrReader = { engine: QrEngine; read(canvas: HTMLCanvasElement): Promise<QrHit[]> };

type Pt = { x: number; y: number };
type NativeResult = { rawValue: string; cornerPoints?: Pt[]; boundingBox?: DOMRectReadOnly };
type NativeDetector = { detect(src: HTMLCanvasElement): Promise<NativeResult[]> };
type NativeDetectorClass = { new (o: { formats: string[] }): NativeDetector; getSupportedFormats(): Promise<string[]> };

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
// 네 꼭짓점(왼위, 오른위, 오른아래, 왼아래) → 가운데와 한 변 길이
const shape = (pts: Pt[]) => ({
  cx: pts.reduce((s, p) => s + p.x, 0) / pts.length,
  cy: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  size: pts.length >= 4 ? (dist(pts[0], pts[1]) + dist(pts[1], pts[2]) + dist(pts[2], pts[3]) + dist(pts[3], pts[0])) / 4 : 0,
});

async function nativeReader(): Promise<QrReader | null> {
  const Native = (window as unknown as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector;
  if (!Native) return null;
  try {
    if (!(await Native.getSupportedFormats()).includes("qr_code")) return null;
    const det = new Native({ formats: ["qr_code"] });
    return {
      engine: "native",
      read: async (canvas) =>
        (await det.detect(canvas))
          .filter((r) => r.rawValue)
          .map((r) => {
            const b = r.boundingBox;
            const c = r.cornerPoints?.length === 4
              ? shape(r.cornerPoints)
              : b
                ? { cx: b.x + b.width / 2, cy: b.y + b.height / 2, size: (b.width + b.height) / 2 }
                : { cx: canvas.width / 2, cy: canvas.height / 2, size: 0 };
            return { text: r.rawValue, ...c };
          }),
    };
  } catch {
    return null;
  }
}

async function zxingReader(): Promise<QrReader> {
  const { prepareZXingModule, readBarcodes } = await import("zxing-wasm/reader");
  // 인식 파일을 지금 받아 둠 (첫 QR을 읽을 때 기다리지 않게)
  await prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? ZXING_WASM : prefix + path) },
    fireImmediately: true,
  });
  return {
    engine: "zxing",
    read: async (canvas) => {
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return [];
      const results = await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
        formats: ["QRCode"],
        tryHarder: true,
        maxNumberOfSymbols: 6,
      });
      return results
        .filter((r) => r.isValid && r.text)
        .map((r) => ({ text: r.text, ...shape([r.position.topLeft, r.position.topRight, r.position.bottomRight, r.position.bottomLeft]) }));
    },
  };
}

export async function createQrReader(): Promise<QrReader> {
  return (await nativeReader()) ?? (await zxingReader());
}

/**
 * 여러 QR 중 그림 가운데에 가장 가까운 것.
 * strict(카메라)이면 그 QR도 가운데에서 제 한 변 길이보다 멀면 고르지 않아요(offCenter).
 * 가운데 QR은 작거나 흐려서 못 읽고 옆 QR만 읽힌 경우에 옆 상자가 잘못 뜨지 않게 하려는 거예요.
 * (라벨 종이에서 위아래 QR 가운데 사이 거리는 52mm로 QR 한 변(25mm)의 약 2배라, 옆 QR은 이 기준에 걸려요.)
 */
export function pickCenter(hits: QrHit[], width: number, height: number, strict = true): { hit: QrHit | null; offCenter: boolean } {
  let best: QrHit | null = null;
  let bestD = Infinity;
  for (const h of hits) {
    const d = Math.hypot(h.cx - width / 2, h.cy - height / 2);
    if (d < bestD) { best = h; bestD = d; }
  }
  if (best && strict && best.size > 0 && bestD > best.size) return { hit: null, offCenter: true };
  return { hit: best, offCenter: false };
}
