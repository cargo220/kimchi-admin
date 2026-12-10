// 운송 지도의 노선 좌표와 위치 계산. 서버와 브라우저가 같이 써요(server-only를 쓰지 않음).
// 항구·노선 좌표와 구면 보간은 팀원 지도(kimchi-container-map/index.html의 PORTS·ROUTES·slerp)를 옮겼어요.
// 뉴욕 노선과 항공 노선은 팀원 지도에 없어서 새로 잡았어요.

export type GeoPoint = [lat: number, lng: number, alt?: number];
export type PortId = "busan" | "incheon" | "shanghai" | "tokyo" | "singapore" | "la" | "sydney" | "newyork";
export type Port = { id: PortId; name: string; harbor: string; lat: number; lng: number };
export type RouteGeo = {
  routeId: string;
  mode: "sea" | "air";
  from: Port;
  to: Port;
  points: GeoPoint[];
  // 구간 바다 이름: from = 그 이름이 시작되는 좌표 번호
  areas: { from: number; name: string }[];
};

export const PORTS: Record<PortId, Port> = {
  busan: { id: "busan", name: "부산", harbor: "부산항", lat: 35.08, lng: 129.05 },
  incheon: { id: "incheon", name: "인천공항", harbor: "인천공항", lat: 37.46, lng: 126.44 },
  shanghai: { id: "shanghai", name: "상하이", harbor: "상하이항", lat: 31.15, lng: 122.05 },
  tokyo: { id: "tokyo", name: "도쿄", harbor: "도쿄항", lat: 35.58, lng: 139.82 },
  singapore: { id: "singapore", name: "싱가포르", harbor: "싱가포르항", lat: 1.26, lng: 103.83 },
  la: { id: "la", name: "LA", harbor: "LA·롱비치항", lat: 33.72, lng: -118.24 },
  sydney: { id: "sydney", name: "시드니", harbor: "시드니항", lat: -33.84, lng: 151.27 },
  newyork: { id: "newyork", name: "뉴욕", harbor: "뉴욕항", lat: 40.68, lng: -74.04 },
};

type SeaRoute = { to: PortId; wp: [number, number][]; areas: [from: number, name: string][] };

// 부산에서 떠나는 해상 노선 (사이트 routes 테이블의 id 기준)
const SEA_ROUTES: Record<string, SeaRoute> = {
  "shanghai-sea": {
    to: "shanghai",
    wp: [[35.08, 129.05], [34.7, 128.9], [33.7, 128.0], [32.9, 126.6], [31.6, 123.3], [31.15, 122.05]],
    areas: [[0, "대한해협"], [2, "제주 남쪽 바다"], [4, "양쯔강 하구"]],
  },
  "tokyo-sea": {
    to: "tokyo",
    wp: [[35.08, 129.05], [34.7, 128.85], [33.6, 128.6], [32.3, 128.3], [31.2, 129.5], [30.85, 130.5], [30.95, 131.3], [32.3, 133.4], [33.1, 135.7], [34.1, 138.4], [34.6, 139.6], [35.1, 139.73], [35.58, 139.82]],
    areas: [[0, "대한해협"], [3, "규슈 서쪽 바다"], [5, "오스미 해협"], [6, "일본 남쪽 바다"], [10, "도쿄만"]],
  },
  "singapore-sea": {
    to: "singapore",
    wp: [[35.08, 129.05], [34.7, 128.85], [33.6, 128.2], [30.5, 125.8], [27.0, 122.4], [24.6, 119.95], [22.0, 117.6], [17.0, 113.5], [12.0, 110.2], [8.0, 108.0], [3.2, 105.4], [1.42, 104.5], [1.24, 104.1], [1.26, 103.83]],
    areas: [[0, "대한해협"], [2, "동중국해"], [4, "대만 해협"], [6, "남중국해"], [10, "싱가포르 해협"]],
  },
  "sydney-sea": {
    to: "sydney",
    wp: [[35.08, 129.05], [34.7, 128.85], [33.6, 128.6], [29.0, 127.5], [25.6, 126.0], [15.0, 131.0], [5.0, 140.0], [0.0, 150.0], [-6.0, 161.5], [-12.0, 164.0], [-22.0, 160.6], [-30.0, 155.0], [-33.84, 151.27]],
    areas: [[0, "대한해협"], [2, "동중국해"], [4, "필리핀해"], [6, "적도 부근 태평양"], [8, "산호해"], [10, "태즈먼해"]],
  },
  // 쓰가루 해협을 지나 북태평양을 건너는 길 (팀원 조사)
  "la-sea": {
    to: "la",
    wp: [[35.08, 129.05], [35.4, 129.7], [37.6, 132.2], [40.6, 138.6], [41.55, 140.2], [41.6, 141.2], [41.4, 142.3], [44.0, 155.0], [48.0, 170.0], [48.2, -170.0], [44.0, -150.0], [38.0, -132.0], [34.2, -124.0], [33.65, -120.6], [33.6, -119.3], [33.65, -118.6], [33.72, -118.24]],
    areas: [[0, "동해"], [4, "쓰가루 해협"], [6, "북태평양 (홋카이도 남동쪽)"], [7, "북태평양 (쿠릴 열도 동쪽)"], [8, "북태평양 (알류산 열도 남쪽)"], [9, "북태평양 (알래스카만 남쪽)"], [10, "북태평양 (미국 서해안 쪽)"], [12, "캘리포니아 앞바다"]],
  },
  // 북태평양 → 파나마 운하 → 카리브해(윈드워드 해협) → 뉴욕. 약 19,500km, 28일이면 하루 약 700km
  "newyork-sea": {
    to: "newyork",
    wp: [[35.08, 129.05], [35.4, 129.7], [37.6, 132.2], [40.6, 138.6], [41.55, 140.2], [41.6, 141.2], [41.4, 142.3], [40.0, 160.0], [36.0, 180.0], [30.0, -160.0], [22.0, -135.0], [15.0, -110.0], [10.5, -90.0], [7.0, -84.0], [6.8, -80.3], [8.3, -79.3], [8.9, -79.55], [9.36, -79.9], [11.0, -78.5], [15.5, -75.5], [20.0, -73.8], [21.9, -72.75], [23.5, -72.6], [30.0, -74.0], [36.5, -74.6], [40.45, -73.85], [40.68, -74.04]],
    areas: [[0, "동해"], [4, "쓰가루 해협"], [6, "북태평양"], [10, "북태평양 (멕시코 서쪽)"], [11, "중앙아메리카 앞바다"], [15, "파나마 운하"], [17, "카리브해"], [20, "윈드워드 해협"], [21, "대서양 (미국 동해안 앞바다)"], [25, "뉴욕항 입구"]],
  },
};

// routes 테이블에 새 노선이 생겼을 때 이름으로 도착지를 찾아요.
const NAME_TO_PORT: [keyword: string, port: PortId][] = [
  ["LA", "la"], ["상하이", "shanghai"], ["도쿄", "tokyo"], ["싱가포르", "singapore"], ["시드니", "sydney"], ["뉴욕", "newyork"],
];

const AIR_ARC = 0.22; // 항공 노선을 지구본 위에 호로 띄우는 높이 (지구 반지름 비율)

// ── 구면 계산 ───────────────────────────────────────────
type Vec = [number, number, number];
const RAD = Math.PI / 180;
const EARTH_KM = 6371;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const xyz = (lat: number, lng: number): Vec => [Math.cos(lat * RAD) * Math.cos(lng * RAD), Math.cos(lat * RAD) * Math.sin(lng * RAD), Math.sin(lat * RAD)];
const latLng = (v: Vec): [number, number] => [Math.atan2(v[2], Math.hypot(v[0], v[1])) / RAD, Math.atan2(v[1], v[0]) / RAD];
const angle = (a: Vec, b: Vec) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));

function slerp(a: Vec, b: Vec, t: number): Vec {
  const o = angle(a, b);
  if (o < 1e-9) return a;
  const s = Math.sin(o);
  const p = Math.sin((1 - t) * o) / s;
  const q = Math.sin(t * o) / s;
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];
}

function between(a: GeoPoint, b: GeoPoint, t: number): GeoPoint {
  const [lat, lng] = latLng(slerp(xyz(a[0], a[1]), xyz(b[0], b[1]), t));
  if (a[2] === undefined && b[2] === undefined) return [lat, lng];
  const altA = a[2] ?? 0;
  return [lat, lng, altA + ((b[2] ?? 0) - altA) * t];
}

// 첫 점부터 각 점까지의 누적 거리 (km)
function cumulative(points: GeoPoint[]) {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    cum.push(cum[i - 1] + angle(xyz(points[i - 1][0], points[i - 1][1]), xyz(points[i][0], points[i][1])) * EARTH_KM);
  }
  return cum;
}

// 거리 d가 들어 있는 구간의 시작 번호
function segmentAt(cum: number[], d: number) {
  let i = 0;
  while (i < cum.length - 2 && cum[i + 1] < d) i++;
  return i;
}

function greatCircle(a: Port, b: Port, steps: number, arc: number): GeoPoint[] {
  const A = xyz(a.lat, a.lng);
  const B = xyz(b.lat, b.lng);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const [lat, lng] = latLng(slerp(A, B, t));
    return arc > 0 ? [lat, lng, arc * Math.sin(Math.PI * t)] : [lat, lng];
  });
}

// ── 노선 ───────────────────────────────────────────────
export function routeGeo(routeId: string, routeName: string, mode: "sea" | "air"): RouteGeo | null {
  if (routeId === "la-air") {
    return { routeId, mode: "air", from: PORTS.incheon, to: PORTS.la, points: greatCircle(PORTS.incheon, PORTS.la, 48, AIR_ARC), areas: [{ from: 0, name: "태평양 상공" }] };
  }
  const sea = SEA_ROUTES[routeId];
  if (sea) {
    return {
      routeId, mode: "sea", from: PORTS.busan, to: PORTS[sea.to],
      points: sea.wp.map(([lat, lng]): GeoPoint => [lat, lng]),
      areas: sea.areas.map(([from, name]) => ({ from, name })),
    };
  }
  const hit = NAME_TO_PORT.find(([keyword]) => routeName.includes(keyword));
  if (!hit) return null;
  const from = mode === "air" ? PORTS.incheon : PORTS.busan;
  const to = PORTS[hit[1]];
  return { routeId, mode, from, to, points: greatCircle(from, to, 32, mode === "air" ? AIR_ARC : 0), areas: [{ from: 0, name: mode === "air" ? "비행 중" : "항해 중" }] };
}

export function pathLength(points: GeoPoint[]) {
  return cumulative(points).at(-1) ?? 0;
}

// 노선 위 거리 비율(0~1) 지점
export function pointAlong(points: GeoPoint[], fraction: number): GeoPoint {
  const f = clamp01(fraction);
  if (f === 0) return [...points[0]];
  if (f === 1) return [...points[points.length - 1]];
  const cum = cumulative(points);
  const d = f * cum[cum.length - 1];
  const i = segmentAt(cum, d);
  const len = cum[i + 1] - cum[i];
  return between(points[i], points[i + 1], len ? (d - cum[i]) / len : 0);
}

// 지나온 길과 남은 길. 자르는 점은 양쪽에 모두 들어가요.
export function splitAlong(points: GeoPoint[], fraction: number): { done: GeoPoint[]; rest: GeoPoint[] } {
  const f = clamp01(fraction);
  const cum = cumulative(points);
  const i = segmentAt(cum, f * cum[cum.length - 1]);
  const cut = pointAlong(points, f);
  return { done: [...points.slice(0, i + 1), cut], rest: [cut, ...points.slice(i + 1)] };
}

// 노선 위 비율을 사람이 읽는 위치 글로 (선박 보고 글에 씀)
export function describeAlong(geo: RouteGeo, fraction: number): string {
  if (fraction <= 0) return geo.mode === "air" ? `${geo.from.name} 출발` : `${geo.from.harbor} 출항`;
  if (fraction >= 1) return geo.mode === "air" ? `${geo.to.name} 도착` : `${geo.to.harbor} 입항`;
  const cum = cumulative(geo.points);
  const d = fraction * cum[cum.length - 1];
  let name = geo.areas[0].name;
  for (const area of geo.areas) if (cum[area.from] <= d) name = area.name;
  return name;
}

// 보고 시각의 일정상 위치 글: 출항 시각부터 도착 예정(eta)까지를 0~1로 봐요.
export function describeReport(geo: RouteGeo, seaStart: number, eta: number, recordedAt: number): string {
  const span = eta - seaStart;
  return describeAlong(geo, span > 0 ? (recordedAt - seaStart) / span : 1);
}
