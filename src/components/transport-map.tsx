"use client";

// 운송 지도 화면: 지구본 + 범례, 컨테이너 목록. 고른 컨테이너는 주소(?c=)에도 남겨서 링크로 나눌 수 있어요.
import { useCallback, useMemo, useRef, useState } from "react";
import { TransportGlobe, type GlobeMarker } from "@/components/transport-globe";
import { ContainerPanel } from "@/components/transport-panel";
import { routeGeo } from "@/lib/route-geo";
import type { GlobePath, MapContainer } from "@/lib/transport-map";

function Legend() {
  const dot = (cls: string, text: string) => (
    <span className="inline-flex items-center gap-1.5">
      <span className={`size-2.5 rounded-full ${cls}`} aria-hidden />
      {text}
    </span>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
      {dot("bg-ripe-solid", "적숙 예정")}
      {dot("bg-under-solid", "덜 익음")}
      {dot("bg-over-solid", "과숙 위험")}
      {dot("border-2 border-foreground/50 bg-background", "출항 전")}
      <span className="inline-flex items-center gap-1.5">
        <span className="h-0.5 w-5 rounded-full bg-foreground/70" aria-hidden />운항 중 노선
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-px w-5 bg-foreground/25" aria-hidden />다른 노선
      </span>
      <span className="basis-full">점 색은 그 컨테이너 로트 가운데 소비할 때 숙성 상태가 가장 나쁜 쪽이에요. 점 위치는 출항·도착 일정으로 추정한 값이에요.</span>
    </div>
  );
}

export function TransportMap({ containers, paths, initialSelected, now }: { containers: MapContainer[]; paths: GlobePath[]; initialSelected: string | null; now: number }) {
  const [selected, setSelected] = useState(initialSelected);
  const globeBox = useRef<HTMLDivElement>(null);

  const markers = useMemo<GlobeMarker[]>(
    () => containers.flatMap((c) => (c.position ? [{ id: c.id, name: c.name, phase: c.phase, worst: c.worst, label: c.label, lat: c.position.lat, lng: c.position.lng }] : [])),
    [containers],
  );

  // 운항 중인 컨테이너 노선의 출발·도착 항구에만 이름을 붙여요.
  const namedPorts = useMemo(() => {
    const ids = new Set<string>();
    for (const c of containers) {
      const geo = c.position ? routeGeo(c.routeId, c.routeName, c.mode) : null;
      if (geo) ids.add(geo.from.id).add(geo.to.id);
    }
    return [...ids];
  }, [containers]);

  const select = useCallback((id: string) => {
    setSelected(id);
    window.history.replaceState(null, "", `?c=${encodeURIComponent(id)}`);
  }, []);

  // 지구본이 목록 위에 있는 화면(폰·좁은 창)에서 목록을 눌렀으면 지구본이 보이게 위로 올려요.
  const selectFromList = useCallback((id: string) => {
    select(id);
    if (window.matchMedia("(max-width: 1279px)").matches) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      globeBox.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    }
  }, [select]);

  return (
    <div className="grid gap-x-10 gap-y-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div ref={globeBox} className="min-w-0 scroll-mt-20 space-y-3">
        <TransportGlobe markers={markers} paths={paths} namedPorts={namedPorts} selectedId={selected} onSelect={select} className="aspect-square max-h-[60svh] w-full xl:aspect-auto xl:h-[min(72svh,720px)] xl:max-h-none" />
        <Legend />
      </div>
      <section aria-label="컨테이너 목록" className="min-w-0">
        {containers.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">등록된 컨테이너가 없어요.</p>
        ) : (
          <ol className="divide-y border-y">
            {containers.map((c) => (
              <ContainerPanel key={c.id} c={c} selected={c.id === selected} onSelect={selectFromList} now={now} />
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
