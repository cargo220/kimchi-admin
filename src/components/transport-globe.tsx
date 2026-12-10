"use client";

// 운송 지도의 3D 지구본 (팀원 지도의 globe.gl 지구본을 사이트 색과 데이터로 바꿈)
// globe.gl·세계 지도 데이터는 이 컴포넌트가 화면에 붙을 때만 불러와서 다른 화면을 느리게 하지 않아요.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { GeometryCollection, Topology } from "topojson-specification";
import { PORTS, type GeoPoint } from "@/lib/route-geo";
import type { GlobePath, MapContainer } from "@/lib/transport-map";
import { cn } from "@/lib/utils";

export type GlobeMarker = Pick<MapContainer, "id" | "name" | "phase" | "worst" | "label"> & { lat: number; lng: number };

type Globe = InstanceType<typeof import("globe.gl").default>;
type HtmlItem = { key: string; kind: "port" | "container"; lat: number; lng: number; el: HTMLElement };
type Status = "loading" | "ready" | "failed";

const START_VIEW = { lat: 30, lng: 175 };

// 지구가 칸의 좁은 쪽에 여유 있게 들어가는 카메라 높이 (지구 반지름 비율). three.js 기본 세로 시야각 50°
function fitAltitude(width: number, height: number) {
  const vfov = (50 * Math.PI) / 180;
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (width / Math.max(1, height)));
  return 1 / Math.sin(0.4 * Math.min(vfov, hfov)) - 1;
}
const TIER = { done: { alpha: 0.9, stroke: 1.6 }, rest: { alpha: 0.4, stroke: 1.1 }, other: { alpha: 0.14, stroke: 0.5 } } as const;
const DOT = { ripe: "bg-ripe-solid", under: "bg-under-solid", over: "bg-over-solid" } as const;
const RING = { ripe: "border-ripe-solid", under: "border-under-solid", over: "border-over-solid" } as const;

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// three.js는 CSS 변수를 못 읽어서 hex 토큰을 rgba()로 바꿔 넘겨요.
function rgba(hex: string, alpha: number) {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

// WebGL이 되는지: 한 번만 시험하고 기억해요 (시험용 컨텍스트는 바로 돌려줌).
let webglCache: boolean | undefined;
function webglAvailable() {
  if (webglCache === undefined) {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
      webglCache = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webglCache = false;
    }
  }
  return webglCache;
}
const noSubscribe = () => () => {};

// 항구: 작은 점 + 이름 (누를 수 없음). 이름은 운항 중인 노선의 항구에만 붙이고, 다른 항구는 마우스를 올리면 보여요.
// 이름은 점 위에 둬서 옆으로 뻗는 컨테이너 이름표와 겹치지 않게 하고, 같은 자리에 컨테이너가 있으면 왼쪽에 둬요.
function portElement(name: string, left: boolean, named: boolean) {
  const el = document.createElement("div");
  el.className = "relative size-1.5 rounded-full bg-foreground/45";
  el.title = name;
  if (!named) return el;
  const label = document.createElement("span");
  label.className = cn("absolute text-[11px] leading-none whitespace-nowrap text-muted-foreground", left ? "top-1/2 right-full mr-3 -translate-y-1/2" : "bottom-full left-1/2 mb-1 -translate-x-1/2");
  label.textContent = name;
  el.append(label);
  return el;
}

// 컨테이너: 숙성 색 점(출항 전은 빈 원) + 이름표. 점 가운데가 지도 위 자리예요.
function markerElement(m: GlobeMarker, selected: boolean, onClick: () => void) {
  const tone = m.worst ?? "ripe";
  const el = document.createElement("button");
  el.type = "button";
  el.setAttribute("aria-label", `${m.name}, ${m.label}`);
  el.setAttribute("aria-pressed", String(selected));
  el.className = cn(
    "relative block size-4 cursor-pointer rounded-full ring-2 ring-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    m.phase === "before" ? cn("border-[3px] bg-background", RING[tone]) : DOT[tone],
    selected && "outline-2 outline-offset-2 outline-foreground",
  );
  const label = document.createElement("span");
  label.className = cn(
    "absolute top-1/2 left-full ml-1.5 -translate-y-1/2 rounded-sm bg-background px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-foreground shadow-sm",
    selected && "ring-1 ring-foreground",
  );
  label.textContent = m.name;
  el.append(label);
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return el;
}

// 선에 마우스를 올리면 나오는 이름 (DB의 노선 이름이라 HTML이 아닌 글자로 넣어요)
function pathTooltip(text: string) {
  const el = document.createElement("span");
  el.textContent = text;
  return el;
}

export function TransportGlobe({
  markers,
  paths,
  namedPorts,
  selectedId,
  onSelect,
  className,
}: {
  markers: GlobeMarker[];
  paths: GlobePath[];
  namedPorts: string[]; // 이름을 붙일 항구 id
  selectedId: string | null;
  onSelect: (id: string) => void;
  className?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const globeRef = useRef<Globe | null>(null);
  const onSelectRef = useRef(onSelect);
  const firstFly = useRef(true);
  const [status, setStatus] = useState<Status>("loading");
  // 서버에서 그릴 때는 된다고 보고, 브라우저에서 실제로 시험해요.
  const webgl = useSyncExternalStore(noSubscribe, webglAvailable, () => true);

  useEffect(() => {
    onSelectRef.current = onSelect;
  });

  // 지구본 만들기와 정리 (화면에 붙을 때 한 번)
  useEffect(() => {
    const host = hostRef.current;
    if (!host || !webglAvailable()) return;
    let disposed = false;
    let observer: ResizeObserver | null = null;
    Promise.all([import("globe.gl"), import("world-atlas/countries-110m.json"), import("topojson-client")])
      .then(([{ default: GlobeGL }, atlas, topojson]) => {
        if (disposed) return;
        const topology = atlas.default as unknown as Topology;
        const countries = topojson.feature(topology, topology.objects.countries as GeometryCollection).features;
        const globe = new GlobeGL(host, { animateIn: !reducedMotion() })
          .backgroundColor("rgba(0,0,0,0)")
          .showAtmosphere(true)
          .atmosphereAltitude(0.1)
          .polygonsData(countries)
          .polygonAltitude(0.004)
          .polygonSideColor(() => "rgba(0,0,0,0)")
          .pathPoints("points")
          .pathPointLat((p: GeoPoint) => p[0])
          .pathPointLng((p: GeoPoint) => p[1])
          .pathPointAlt((p: GeoPoint) => p[2] ?? 0.002)
          .pathStroke((d) => TIER[(d as GlobePath).tier].stroke)
          .pathDashLength((d) => ((d as GlobePath).mode === "air" ? 0.02 : 1))
          .pathDashGap((d) => ((d as GlobePath).mode === "air" ? 0.012 : 0))
          .pathLabel((d) => pathTooltip((d as GlobePath).label))
          .pathTransitionDuration(0)
          .htmlElement((d) => (d as HtmlItem).el)
          .htmlAltitude((d) => ((d as HtmlItem).kind === "container" ? 0.012 : 0.004))
          .htmlTransitionDuration(0)
          .htmlElementVisibilityModifier((el, visible) => {
            el.style.opacity = visible ? "1" : "0";
            el.style.pointerEvents = visible ? "auto" : "none";
          });
        // 기본 조명은 단색을 하얗게 띄워서, 토큰 색이 거의 그대로 보이게 낮춰요 (살짝 입체감만 남김).
        const [ambient, sun] = globe.lights() as unknown as { color: { set(color: number): void }; intensity: number }[];
        if (ambient) {
          ambient.color.set(0xffffff);
          ambient.intensity = Math.PI * 0.9;
        }
        if (sun) sun.intensity = Math.PI * 0.25;
        const controls = globe.controls();
        controls.autoRotate = false;
        controls.minDistance = 130;
        controls.maxDistance = 600;
        globe.pointOfView({ ...START_VIEW, altitude: fitAltitude(host.clientWidth, host.clientHeight) });
        // 칸 크기가 바뀌면 캔버스를 맞추고, 지구가 잘릴 만큼 가까우면 카메라를 물려요.
        const fit = () => {
          globe.width(host.clientWidth).height(host.clientHeight);
          const pov = globe.pointOfView();
          const need = fitAltitude(host.clientWidth, host.clientHeight);
          if (pov.altitude < need * 0.8) globe.pointOfView({ ...pov, altitude: need });
        };
        observer = new ResizeObserver(fit);
        observer.observe(host);
        fit();
        globeRef.current = globe;
        setStatus("ready");
      })
      .catch((err) => {
        console.error(err);
        if (!disposed) setStatus("failed");
      });

    return () => {
      disposed = true;
      observer?.disconnect();
      const globe = globeRef.current;
      globeRef.current = null;
      if (globe) {
        const renderer = globe.renderer();
        globe._destructor();
        renderer.forceContextLoss();
      }
      host.replaceChildren();
    };
  }, []);

  // 선
  useEffect(() => {
    if (status === "ready") globeRef.current?.pathsData(paths);
  }, [status, paths]);

  // 색: 페이지 테마(html의 class)가 실제로 바뀐 뒤에 토큰을 다시 읽어요.
  // (테마 상태값으로 따라가면 class가 바뀌기 전에 읽혀서 예전 색이 남아요.)
  useEffect(() => {
    const globe = globeRef.current;
    if (status !== "ready" || !globe) return;
    const paint = () => {
      const ink = cssVar("--foreground");
      const ocean = cssVar("--globe-ocean");
      const land = cssVar("--globe-land");
      const edge = cssVar("--globe-edge");
      const material = globe.globeMaterial() as unknown as { color: { set(color: string): void }; shininess: number };
      material.color.set(ocean);
      material.shininess = 0; // 사진 없는 단색 지구라 반사광이 하얗게 번지지 않게
      globe
        .atmosphereColor(edge)
        .polygonCapColor(() => land)
        .polygonStrokeColor(() => edge)
        .pathColor((d: object) => rgba(ink, TIER[(d as GlobePath).tier].alpha));
    };
    paint();
    const observer = new MutationObserver(paint);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] });
    return () => observer.disconnect();
  }, [status]);

  // 항구와 컨테이너 점
  useEffect(() => {
    const globe = globeRef.current;
    if (status !== "ready" || !globe) return;
    const items: HtmlItem[] = [
      ...Object.values(PORTS).map((p) => {
        const shared = markers.some((m) => Math.abs(m.lat - p.lat) < 0.5 && Math.abs(m.lng - p.lng) < 0.5);
        return { key: `port:${p.id}`, kind: "port" as const, lat: p.lat, lng: p.lng, el: portElement(p.name, shared, namedPorts.includes(p.id)) };
      }),
      ...markers.map((m) => ({
        key: `container:${m.id}`, kind: "container" as const, lat: m.lat, lng: m.lng,
        el: markerElement(m, m.id === selectedId, () => onSelectRef.current(m.id)),
      })),
    ];
    globe.htmlElementsData(items);
  }, [status, markers, selectedId, namedPorts]);

  // 고른 컨테이너로 시점 옮기기 (처음 열 때 고른 것이 있으면 바로)
  useEffect(() => {
    const globe = globeRef.current;
    if (status !== "ready" || !globe) return;
    const m = markers.find((x) => x.id === selectedId);
    if (!m) return;
    const host = hostRef.current;
    const altitude = host ? Math.max(1.4, fitAltitude(host.clientWidth, host.clientHeight) * 0.85) : 1.8;
    globe.pointOfView({ lat: m.lat, lng: m.lng, altitude }, firstFly.current || reducedMotion() ? 0 : 1200);
    firstFly.current = false;
  }, [status, markers, selectedId]);

  const summary = markers.map((m) => `${m.name} ${m.label}`).join(", ");
  return (
    <div className={cn("relative overflow-hidden", className)}>
      <div ref={hostRef} role="region" aria-label="운송 지도 지구본" className="absolute inset-0" />
      {summary && <p className="sr-only">{summary}</p>}
      {(status !== "ready" || !webgl) && (
        <p className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-muted-foreground">
          {!webgl
            ? "이 기기에서는 지도를 그릴 수 없어요. 아래 목록으로 확인하세요."
            : status === "failed"
              ? "지도를 불러오지 못했어요. 아래 목록으로 확인하세요."
              : "지구본을 불러오는 중이에요."}
        </p>
      )}
    </div>
  );
}
