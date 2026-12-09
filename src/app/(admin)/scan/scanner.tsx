"use client";

// 상자 스캔 (휴대폰 전용): 뒤 카메라로 상자 QR을 읽고 그 로트의 상태를 바로 아래에 보여 줘요.
// QR 읽기는 휴대폰 안에서 해요(lib/qr-reader: 브라우저 내장 인식, 없으면 ZXing). 서버에는 로트 번호만 물어봐요.
// - 화면의 네모 안 부분만 원래 해상도로 잘라 읽어요. 작게 보이는 QR도 잘 읽히고, 네모 밖 QR은 무시해요.
// - QR이 여러 개 보이면 가운데 것을 고르고, 같은 QR이 잇달아 두 번 읽혀야 받아들여요.
//   라벨 종이처럼 QR이 모여 있어도 옆 상자가 잘못 뜨지 않게 하려는 거예요.
// PC에서 열면 카메라 대신 「휴대폰으로 열어 주세요」 안내(desktop)를 보여 줍니다.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Camera, Flashlight, FlashlightOff, ImageUp, RotateCw, ScanLine, X } from "lucide-react";
import { lotIdFromCode, type BoxBrief } from "@/lib/box-code";
import { createQrReader, pickCenter, type QrEngine, type QrReader } from "@/lib/qr-reader";
import { useIsPhone } from "@/hooks/use-phone";
import { fmtDate, fmtPh } from "@/lib/format";
import { LotStatusBadge, RipenessBadge } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const ENGINE_LABEL: Record<QrEngine, string> = { native: "브라우저 내장 인식", zxing: "ZXing 인식" };

const SAME_CODE_MS = 3_000; // 같은 QR을 계속 비추고 있으면 다시 읽지 않음
const CONFIRM_MS = 1_000; // 이 시간 안에 같은 QR이 두 번 읽혀야 받아들임
const FRAME_MS = 120;
const MAX_SIDE = 1200; // 잘라 낸 그림이 이보다 크면 줄여서 읽음 (속도)
const AIM_HINT_MS = 1_500; // 가운데에서 벗어난 QR만 보이면 이 시간 동안 「가까이」 안내
const CAMERA_KEY = "kimchi-scan-camera"; // 고른 주 렌즈 기억 (이 휴대폰에만)

type Region = { x: number; y: number; w: number; h: number };

// 화면의 네모가 카메라 원본 그림의 어디인지 계산 (화면은 object-cover라 원본의 가운데만 보여요). 네모보다 조금 넓게 잡아요.
function guideRegion(video: HTMLVideoElement, guide: HTMLElement | null): Region {
  const vw = video.videoWidth, vh = video.videoHeight;
  const full = { x: 0, y: 0, w: vw, h: vh };
  if (!guide) return full;
  const vr = video.getBoundingClientRect(), gr = guide.getBoundingClientRect();
  if (!vr.width || !vr.height || !gr.width) return full;
  const scale = Math.max(vr.width / vw, vr.height / vh);
  const ox = (vr.width - vw * scale) / 2, oy = (vr.height - vh * scale) / 2;
  const pad = gr.width * 0.2;
  const x0 = Math.max(0, (gr.left - vr.left - pad - ox) / scale);
  const y0 = Math.max(0, (gr.top - vr.top - pad - oy) / scale);
  const x1 = Math.min(vw, (gr.right - vr.left + pad - ox) / scale);
  const y1 = Math.min(vh, (gr.bottom - vr.top + pad - oy) / scale);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : full;
}

// 원본 그림의 한 부분을 canvas에 옮김 (너무 크면 줄임)
function drawRegion(canvas: HTMLCanvasElement, src: CanvasImageSource, r: Region, maxSide = MAX_SIDE) {
  const s = Math.min(1, maxSide / Math.max(r.w, r.h));
  canvas.width = Math.max(1, Math.round(r.w * s));
  canvas.height = Math.max(1, Math.round(r.h * s));
  canvas.getContext("2d", { willReadFrequently: true })?.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, canvas.width, canvas.height);
}

function savedCamera() {
  try { return localStorage.getItem(CAMERA_KEY); } catch { return null; }
}
function saveCamera(id: string | null) {
  try { if (id) localStorage.setItem(CAMERA_KEY, id); else localStorage.removeItem(CAMERA_KEY); } catch { /* 저장 못 해도 괜찮음 */ }
}

const videoConstraints = (deviceId?: string | null): MediaTrackConstraints => ({
  ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } }),
  width: { ideal: 1920 },
  height: { ideal: 1080 },
});

// 렌즈가 여러 개인 안드로이드 휴대폰은 「뒤 카메라」를 달라고 하면 초점이 안 맞는 광각 렌즈가 잡히기도 해요.
// 카메라 이름은 허용을 받은 뒤에야 보여서, 일단 켠 다음 주 렌즈(camera2 0, facing back)가 따로 있으면 그걸로 바꿔요.
async function openCamera(): Promise<MediaStream> {
  const gum = (deviceId?: string | null) => navigator.mediaDevices.getUserMedia({ audio: false, video: videoConstraints(deviceId) });
  const saved = savedCamera();
  if (saved) {
    try { return await gum(saved); } catch { saveCamera(null); }
  }
  let stream = await gum();
  if (!/Android/i.test(navigator.userAgent)) return stream;
  try {
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
    const main = cams.find((d) => /camera2 0\b/.test(d.label) && /back/i.test(d.label))?.deviceId;
    if (main && stream.getVideoTracks()[0]?.getSettings().deviceId !== main) {
      stream.getTracks().forEach((t) => t.stop());
      try { stream = await gum(main); saveCamera(main); } catch { stream = await gum(); }
    }
  } catch { /* 그대로 씀 */ }
  return stream;
}

// 지원하는 휴대폰이면 계속 자동 초점
async function keepFocusing(track: MediaStreamTrack | undefined) {
  const caps = track?.getCapabilities?.() as (MediaTrackCapabilities & { focusMode?: string[] }) | undefined;
  if (!track || !caps?.focusMode?.includes("continuous")) return;
  try {
    await track.applyConstraints({ advanced: [{ focusMode: "continuous" } as unknown as MediaTrackConstraintSet] });
  } catch { /* 안 되면 기본 초점 */ }
}

function cameraError(e: unknown) {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "카메라 사용이 막혀 있어요. 브라우저 설정에서 이 사이트의 카메라를 허용한 뒤 다시 눌러 주세요.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "이 기기에서 카메라를 찾지 못했어요.";
  if (name === "NotReadableError" || name === "AbortError") return "다른 앱이 카메라를 쓰고 있어요. 그 앱을 닫고 다시 눌러 주세요.";
  return "카메라를 켜지 못했어요. 아래 「사진으로 읽기」를 써 보세요.";
}

type Item = {
  key: number;
  text: string;
  lotId: string | null;
  state: "loading" | "ok" | "missing" | "foreign" | "error";
  brief?: BoxBrief;
  error?: string;
};

type Cam = { state: "off" | "starting" | "on" | "error"; message?: string };

export function Scanner({ desktop }: { desktop: React.ReactNode }) {
  const phone = useIsPhone();
  if (phone === null) return <div className="aspect-[4/3] animate-pulse rounded-xl bg-muted" />;
  return phone ? <PhoneScanner /> : <>{desktop}</>;
}

function PhoneScanner() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const readerRef = useRef<QrReader | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastRef = useRef({ text: "", at: 0 });
  const pendingRef = useRef({ text: "", n: 0, at: 0 });
  const aimRef = useRef({ shown: false, at: 0 });
  const seqRef = useRef(0);
  const mountedRef = useRef(true);
  const resumeRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [cam, setCam] = useState<Cam>({ state: "off" });
  const [engine, setEngine] = useState<QrEngine | null>(null);
  const [aimHint, setAimHint] = useState(false);
  const [torch, setTorch] = useState({ ok: false, on: false });
  const [items, setItems] = useState<Item[]>([]);
  const [manual, setManual] = useState("");

  const getReader = useCallback(async () => {
    if (!readerRef.current) {
      readerRef.current = await createQrReader();
      setEngine(readerRef.current.engine);
    }
    return readerRef.current;
  }, []);

  // 읽은 내용으로 로트를 찾아 목록 맨 위에 올림. 같은 로트를 다시 찍으면 새 정보로 바꿔 맨 위로.
  const lookup = useCallback(async (text: string) => {
    const lotId = lotIdFromCode(text);
    const key = ++seqRef.current;
    setItems((xs) => [
      { key, text, lotId, state: lotId ? "loading" : "foreign" } satisfies Item,
      ...xs.filter((x) => (lotId ? x.lotId !== lotId : x.text !== text)),
    ].slice(0, 20));
    if (!lotId) return;
    let next: Partial<Item>;
    try {
      const res = await fetch(`/api/lots/${encodeURIComponent(lotId)}/brief`, { cache: "no-store" });
      if (res.ok) next = { state: "ok", brief: ((await res.json()) as { brief: BoxBrief }).brief };
      else if (res.status === 404) next = { state: "missing" };
      else if (res.status === 401) next = { state: "error", error: "로그인이 풀렸어요. 다시 로그인해 주세요." };
      else next = { state: "error", error: "로트 정보를 가져오지 못했어요." };
    } catch {
      next = { state: "error", error: "서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요." };
    }
    setItems((xs) => xs.map((x) => (x.key === key ? { ...x, ...next } : x)));
  }, []);

  const onDetected = useCallback((text: string) => {
    const now = Date.now();
    const same = lastRef.current.text === text && now - lastRef.current.at < SAME_CODE_MS;
    lastRef.current = { text, at: now };
    if (same) return;
    navigator.vibrate?.(60);
    void lookup(text);
  }, [lookup]);

  // 같은 QR이 CONFIRM_MS 안에 두 번 읽혀야 받아들임 (훑고 지나가는 옆 QR은 무시)
  const confirm = useCallback((text: string) => {
    const now = Date.now();
    const p = pendingRef.current;
    pendingRef.current = p.text === text && now - p.at < CONFIRM_MS ? { text, n: p.n + 1, at: now } : { text, n: 1, at: now };
    if (pendingRef.current.n >= 2) onDetected(text);
  }, [onDetected]);

  const stop = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    pendingRef.current = { text: "", n: 0, at: 0 };
    if (videoRef.current) videoRef.current.srcObject = null;
    setTorch({ ok: false, on: false });
  }, []);

  const start = useCallback(async () => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCam({ state: "error", message: "카메라는 https 주소에서만 열 수 있어요. 공개 주소(https://…)로 들어와 주세요." });
      return;
    }
    setCam({ state: "starting" });
    try {
      const [stream, reader] = await Promise.all([openCamera(), getReader().catch(() => null)]);
      if (!mountedRef.current) { stream.getTracks().forEach((t) => t.stop()); return; }
      if (!reader) {
        stream.getTracks().forEach((t) => t.stop());
        setCam({ state: "error", message: "QR 인식 프로그램을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요." });
        return;
      }
      stop();
      streamRef.current = stream;
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      const track = stream.getVideoTracks()[0];
      void keepFocusing(track);
      const caps = track?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
      setTorch({ ok: !!caps?.torch, on: false });
      setCam({ state: "on" });

      const canvas = (canvasRef.current ??= document.createElement("canvas"));
      const tick = async () => {
        if (streamRef.current !== stream) return;
        if (video.readyState >= 2 && video.videoWidth) {
          try {
            drawRegion(canvas, video, guideRegion(video, guideRef.current));
            const { hit, offCenter } = pickCenter(await reader.read(canvas), canvas.width, canvas.height);
            if (streamRef.current === stream) {
              if (hit) confirm(hit.text);
              // 가운데에서 벗어난 QR만 읽히면 잠깐 「가까이 대 주세요」 안내
              const now = Date.now();
              if (offCenter) aimRef.current.at = now;
              const show = !hit && now - aimRef.current.at < AIM_HINT_MS;
              if (show !== aimRef.current.shown) { aimRef.current.shown = show; setAimHint(show); }
            }
          } catch { /* 이 장면은 건너뜀 */ }
        }
        if (streamRef.current === stream) timerRef.current = window.setTimeout(tick, FRAME_MS);
      };
      void tick();
    } catch (e) {
      stop();
      if (mountedRef.current) setCam({ state: "error", message: cameraError(e) });
    }
  }, [getReader, confirm, stop]);

  function turnOff() {
    stop();
    setCam({ state: "off" });
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const on = !torch.on;
    try {
      await track.applyConstraints({ advanced: [{ torch: on } as unknown as MediaTrackConstraintSet] });
      setTorch({ ok: true, on });
    } catch {
      setTorch({ ok: false, on: false });
    }
  }

  // 카메라가 막혔을 때: 휴대폰 카메라 앱으로 사진을 찍어 그 사진에서 QR을 읽음 (여러 개면 가운데 것)
  async function readPhoto(file: File) {
    try {
      const [bmp, reader] = await Promise.all([createImageBitmap(file), getReader()]);
      const canvas = (canvasRef.current ??= document.createElement("canvas"));
      drawRegion(canvas, bmp, { x: 0, y: 0, w: bmp.width, h: bmp.height }, 2000);
      bmp.close();
      const hits = await reader.read(canvas);
      const { hit } = pickCenter(hits, canvas.width, canvas.height, false);
      if (!hit) { toast.error("사진에서 QR을 찾지 못했어요. QR이 크고 또렷하게 나오게 다시 찍어 주세요."); return; }
      if (hits.length > 1) toast.info(`QR이 ${hits.length}개 찍혀서 가운데 것을 읽었어요.`);
      lastRef.current = { text: hit.text, at: Date.now() };
      void lookup(hit.text);
    } catch {
      toast.error("사진을 읽지 못했어요.");
    }
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; stop(); };
  }, [stop]);

  // 다른 앱으로 가면 카메라를 끄고, 돌아오면 다시 켬
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        if (streamRef.current) { resumeRef.current = true; stop(); setCam({ state: "off" }); }
      } else if (resumeRef.current) {
        resumeRef.current = false;
        void start();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [start, stop]);

  // 이미 카메라를 허용한 휴대폰이면 화면을 열자마자 켬
  useEffect(() => {
    let cancelled = false;
    navigator.permissions?.query({ name: "camera" as PermissionName })
      .then((p) => { if (!cancelled && p.state === "granted") void start(); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [start]);

  const [first, ...rest] = items;

  return (
    <div className="space-y-5">
      <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-neutral-950">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={cam.state === "on" ? "absolute inset-0 size-full object-cover" : "invisible absolute inset-0 size-full"}
        />
        {cam.state === "on" ? (
          <>
            <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
              <div ref={guideRef} className="relative aspect-square w-3/5 max-w-64 rounded-2xl border-2 border-white/90 shadow-[0_0_0_100vmax_rgba(0,0,0,0.35)]">
                <span className="absolute inset-x-4 top-1/2 h-0.5 rounded-full bg-ripe-solid/90 motion-safe:animate-pulse" />
              </div>
            </div>
            <p className="absolute inset-x-0 bottom-3 px-3 text-center text-sm font-medium text-white drop-shadow" aria-live="polite">
              {aimHint ? "QR을 네모 가운데로 맞추거나 조금 더 가까이 대 주세요" : "QR 하나를 네모 가운데에 맞춰 주세요"}
            </p>
            {engine && (
              <span className="absolute top-3 left-3 rounded-full bg-black/55 px-2.5 py-1 text-[11px] text-white/85 backdrop-blur-sm">
                {ENGINE_LABEL[engine]}
              </span>
            )}
            <div className="absolute top-3 right-3 flex gap-2">
              {torch.ok && (
                <button
                  type="button"
                  onClick={toggleTorch}
                  aria-pressed={torch.on}
                  aria-label={torch.on ? "손전등 끄기" : "손전등 켜기"}
                  className="grid size-10 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm"
                >
                  {torch.on ? <FlashlightOff className="size-5" /> : <Flashlight className="size-5" />}
                </button>
              )}
              <button
                type="button"
                onClick={turnOff}
                aria-label="카메라 끄기"
                className="grid size-10 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm"
              >
                <X className="size-5" />
              </button>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center text-white">
            {cam.state === "error"
              ? <p className="max-w-xs text-sm text-pretty text-white/85">{cam.message}</p>
              : <ScanLine className="size-10 text-white/60" aria-hidden />}
            <Button size="lg" variant="secondary" onClick={() => void start()} disabled={cam.state === "starting"}>
              <Camera />
              {cam.state === "starting" ? "카메라 켜는 중…" : cam.state === "error" ? "다시 켜기" : "카메라 켜기"}
            </Button>
            {cam.state === "off" && <p className="text-xs text-white/60">처음 한 번은 카메라를 써도 되는지 물어봐요.</p>}
          </div>
        )}
      </div>

      <div className="flex gap-2">
        <form
          className="flex min-w-0 flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (manual.trim()) { void lookup(manual); setManual(""); }
          }}
        >
          <Input
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="로트 번호 (예: 2-3)"
            enterKeyHint="search"
            autoComplete="off"
            aria-label="로트 번호로 찾기"
            className="min-w-0"
          />
          <Button type="submit" variant="outline" disabled={!manual.trim()}>찾기</Button>
        </form>
        <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} aria-label="사진으로 읽기">
          <ImageUp />
          <span className="sr-only sm:not-sr-only">사진으로 읽기</span>
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void readPhoto(f);
          }}
        />
      </div>

      {!first ? (
        <p className="text-sm text-muted-foreground">아직 찍은 상자가 없어요. 상자의 QR을 카메라에 비추면 여기에 나와요.</p>
      ) : (
        <div className="space-y-4">
          <Result item={first} onRetry={() => void lookup(first.text)} />
          {rest.length > 0 && (
            <section className="space-y-1">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-medium text-muted-foreground">앞서 찍은 상자</h2>
                <button type="button" onClick={() => setItems([first])} className="text-xs text-muted-foreground underline-offset-2 hover:underline">
                  지우기
                </button>
              </div>
              <ul className="divide-y border-y">
                {rest.map((it) => (
                  <li key={it.key}>
                    <button
                      type="button"
                      onClick={() => void lookup(it.text)}
                      className="flex w-full items-center gap-3 py-3 text-left"
                    >
                      <span className="w-14 shrink-0 font-semibold tabular-nums">{it.lotId ?? "?"}</span>
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                        {it.brief?.place ?? (it.state === "foreign" ? "이 사이트 QR이 아님" : it.state === "missing" ? "없는 로트" : "")}
                      </span>
                      {it.brief && <RipenessBadge status={it.brief.ripeness} />}
                      <RotateCw className="size-3.5 shrink-0 text-muted-foreground" aria-label="다시 보기" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function Result({ item, onRetry }: { item: Item; onRetry: () => void }) {
  if (item.state === "foreign") {
    return (
      <div className="space-y-1 rounded-xl border border-dashed p-4" role="status">
        <p className="font-medium">이 사이트 상자 QR이 아니에요.</p>
        <p className="text-xs break-all text-muted-foreground">읽은 내용: {item.text.length > 120 ? `${item.text.slice(0, 120)}…` : item.text}</p>
      </div>
    );
  }
  if (item.state === "missing") {
    return (
      <div className="rounded-xl border border-dashed p-4" role="status">
        <p className="font-medium">「{item.lotId}」 로트가 없어요.</p>
        <p className="mt-1 text-sm text-muted-foreground">로트 번호를 다시 확인해 주세요. 지워진 로트일 수도 있어요.</p>
      </div>
    );
  }
  if (item.state === "error") {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-destructive/40 p-4 text-sm text-destructive" role="alert">
        <span>{item.lotId} · {item.error}</span>
        <Button size="sm" variant="outline" onClick={onRetry}>다시</Button>
      </div>
    );
  }
  if (item.state === "loading" || !item.brief) {
    return (
      <div className="space-y-3 rounded-xl border p-4" role="status" aria-label={`${item.lotId} 확인하는 중`}>
        <p className="text-3xl font-semibold tracking-tight tabular-nums">{item.lotId}</p>
        <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
      </div>
    );
  }

  const b = item.brief;
  return (
    <article className="space-y-4 rounded-xl border p-4" aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-3xl font-semibold tracking-tight tabular-nums">{b.id}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{[b.place, b.route].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <RipenessBadge status={b.ripeness} />
          {b.status !== "normal" && <LotStatusBadge status={b.status} />}
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <Field label="지금" value={`${b.now}${b.delayDays > 0 ? ` · 배 ${Math.round(b.delayDays)}일 지연` : ""}`} />
        <Field
          label="출하"
          value={b.shipped
            ? `${fmtDate(b.shipAt)} 출하 완료`
            : b.shipLate
              ? `${fmtDate(b.shipAt)} 예정이었는데 출하 기록 없음`
              : `${fmtDate(b.shipAt)} 예정 · 공장에 있음`}
        />
        <Field label="현재 pH (추정)" value={fmtPh(b.phNow)} />
        <Field label="소비 때 pH (예측)" value={<>{fmtPh(b.phAtConsume)} <span className="text-xs font-normal text-muted-foreground">목표 {fmtPh(b.targetPh)}</span></>} />
        <Field label="소비 예정" value={fmtDate(b.consumeAt)} />
        {b.order && <Field label="판매 순서 (같은 컨테이너)" value={`${b.order.total}개 중 ${b.order.rank}번째`} />}
      </dl>
      {b.openAlerts > 0 && (
        <p className="rounded-md bg-warn-bg px-3 py-2 text-sm text-warn">처리하지 않은 알림이 {b.openAlerts}개 있어요.</p>
      )}
      {b.note && <p className="text-sm text-muted-foreground">메모: {b.note}</p>}
      <Button asChild variant="outline" className="w-full">
        <Link href={`/lots/${encodeURIComponent(b.id)}`}>로트 화면 열기</Link>
      </Button>
    </article>
  );
}
