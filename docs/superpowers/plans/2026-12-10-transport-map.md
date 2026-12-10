# 운송 지도 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 팀원의 3D 지구본 운송 지도를 사이트 데이터·색·용어에 맞춘 `/map` 「운송 지도」 화면으로 넣는다. 함께 출하 기록 규칙(사이트 전체)과 시드 선박 보고 글을 바로잡는다.

**Architecture:** 순수 계산을 맡는 모듈이 두 개 있다. `route-geo.ts`는 노선 좌표, 보간, 위치 글을 맡는다. `transport-map.ts`는 컨테이너별 지도 객체와 지구본 선을 만든다. 서버 페이지는 `queries.ts`의 `getTransportMap()`으로 이 객체를 받아 클라이언트 `TransportMap`에 넘긴다. 지구본(`TransportGlobe`)은 globe.gl을 `useEffect` 안에서만 동적으로 불러온다.

**Tech Stack:** Next.js 16.4.6 (App Router, `cacheComponents: false`), React 19.3, Tailwind 4, shadcn/ui, next-themes, globe.gl 2.46 (three.js 포함), world-atlas 2, topojson-client 3. 테스트는 새 의존성 없이 `tsx --test`(Node 24 내장 러너)로 돌린다.

**Spec:** `docs/superpowers/specs/2026-12-10-transport-map-design.md`

## Global Constraints

- 코드를 쓰기 전에 `node_modules/next/dist/docs/`에서 해당 안내를 읽는다.
  - page props: `searchParams`는 Promise다.
  - `PageProps<"/map">`은 전역 헬퍼다.
  - `window.history.replaceState`는 라우터와 연동된다.
  - `next/dynamic`의 `ssr: false`는 클라이언트 컴포넌트에서만 쓸 수 있다.
- 색은 `src/app/globals.css` 토큰만 쓴다. 숙성 상태는 `--under/--ripe/--over`(`-solid`, `-bg`), 주의는 `--warn`(=과숙 색), 회색은 신호 없음이다. 빨강 `--destructive`는 쓰지 않는다.
- 숫자에는 `tabular-nums`를 쓴다. 구역은 `SectionHeader`와 구분선으로 나누고, 같은 모양 카드를 늘어놓지 않는다.
- 지도에서 pH를 따로 계산하지 않는다. 로트 행의 `estimate` 값만 쓴다.
- DB 구조는 바꾸지 않는다.
- 공개 DB(`data/kimchi.db`)에는 읽기만 한다. 보고 글 3줄 고치기와 공개 서버 반영은 이번 작업이 아니다. 둘 다 따로 허가를 받는다.
- 개발 확인은 복사본 DB `data/kimchi-next.db`(launch 설정 `copy-db-dev`)로 한다.
- 검사 명령
  - 타입: `npx next typegen && npx tsc --noEmit`
  - 린트: `npx eslint src scripts` (`npm run lint`는 쓰지 않는다)
  - 테스트: `npm test`
- 커밋과 푸시는 하지 않는다. 사용자가 요청하면 `admin-console`에 커밋하고 `main`을 fast-forward한 뒤 둘 다 푸시한다.
- 화면 글은 존댓말 「~해요」체로 쓴다. 기존 화면과 같은 말투다.

## Review Focus

1. **날짜변경선(경도 ±180°)을 건너는 노선 (LA, 뉴욕):** 보간한 점과 지나온 선·남은 선이 반대편으로 튀지 않아야 한다. Task 2의 `pointAlong`과 `splitAlong` 테스트로 확인한다.
2. **로트가 하나도 없는 컨테이너:** 목록에 「실린 로트 없음」으로 나오고 지도에는 점이 없다. Task 4 테스트로 확인한다.
3. **`route-geo`에 없는 노선이 DB에 추가된 경우:** 이름으로 도착지를 찾으면 대원 선으로 그린다. 못 찾으면 목록에만 나온다. Task 2 테스트로 확인한다.
4. **주소의 `?c=`가 없는 번호, 빈 값, 여러 개인 경우:** 오류 없이 선택 없음이 되거나 첫 값을 쓴다. Task 4의 `parseSelected` 테스트로 확인한다.
5. **출하 예정일이 지났는데 출하 기록이 없는 로트, 보류된 로트:** 공장(출발지)에 빈 원으로 남고 「출하 예정일 지남 · 출하 기록 없음」 또는 「출하 보류」가 붙는다. Task 1과 Task 4 테스트로 확인한다.

브라우저에서만 생기는 문제는 Task 8에서 손으로 확인한다. WebGL이 없는 경우, 테마 전환, 화면 크기 변경, 화면을 여러 번 오갈 때 WebGL 컨텍스트가 쌓이는지가 여기에 해당한다.

## 파일 지도

| 파일 | 할 일 |
| --- | --- |
| `src/lib/lot-estimate.ts` (수정) | 출하 시각 규칙, `Window` 내보내기, `mainWindow()` |
| `src/lib/route-geo.ts` (새로) | 항구, 노선 좌표, 구간 바다 이름, 보간, 위치 글 |
| `src/lib/transport-map.ts` (새로) | `MapContainer`, `GlobePath`, 순수 계산 함수 |
| `src/lib/queries.ts` (수정) | `getTransportMap(now)`: DB에서 모아 순수 함수에 넘김 |
| `scripts/seed.ts` (수정) | 선박 보고 글을 `describeReport()`로 만들기 |
| `scripts/fix-ship-reports.ts` (새로) | 이미 들어간 보고 글을 같은 규칙으로 다시 쓰기. 기본은 미리 보기만 한다 |
| `src/components/transport-globe.tsx` (새로) | 지구본 (클라이언트, globe.gl 동적 import) |
| `src/components/transport-panel.tsx` (새로) | 오른쪽 칸의 컨테이너 한 개 |
| `src/components/transport-map.tsx` (새로) | 지구본, 목록, 범례, 선택 상태, 주소 반영 |
| `src/app/(admin)/map/page.tsx` (새로) | 서버 페이지 |
| `src/components/nav.ts`, `ripening-route.tsx`, `(admin)/containers/page.tsx`, `(admin)/lots/[id]/page.tsx`, `(admin)/guide/page.tsx` (수정) | 메뉴, 「지도에서 보기」 링크, 설명서 |
| `src/app/globals.css` (수정) | 지구본 바다·땅 색 토큰 |
| `package.json` (수정) | 의존성, `"test"` 스크립트 |
| `src/lib/*.test.ts` (새로) | 단위 테스트 |

---

### Task 1: 출하 기록 규칙과 테스트 실행 준비

**Files:**
- Modify: `src/lib/lot-estimate.ts` (`Window` 타입, `plannedWindows`, `estimateLot`의 `currentLabel`)
- Modify: `package.json`: `"test": "tsx --test \"src/**/*.test.ts\""`
- Create: `src/lib/test-fixtures.ts`
  - 테스트끼리 같이 쓰는 고정값이다: `NOW`, `DAY`, `HOUR`, `SEGMENTS`, `LA_ROUTE`, `makeLot`, `near`
  - 이름이 `.test.ts`로 끝나지 않으므로 테스트로 실행되지는 않는다.
- Test: `src/lib/lot-estimate.test.ts`

**Interfaces:**
- Produces:
  - `export type Window = { start: number; end: number; tempC: number; label: string; land?: boolean }`
  - `export function plannedWindows(lot: Lot, segments: Segment[], delayDays = 0, now = Date.now()): Window[]`
    - 출하 시각은 `lot.shippedAt?.getTime() ?? Math.max(lot.plannedShipAt.getTime(), now)`로 잡는다.
  - `export function mainWindow(windows: Window[]): Window`
    - `windows[0]`(공장 숙성)을 뺀 나머지 중 처음 나오는 `!land` 구간이다. 지연이 더해지는 그 구간과 같다.
  - `estimateLot(...)`: `now`를 `plannedWindows`에 넘긴다.
    - 출하 기록이 없고 `windows[0].start ≤ now < consumeAt`이면 `currentLabel`은 `windows[0].label`(「공장 숙성」)이다.

- [ ] **Step 1: 실패하는 테스트 쓰기**

`node:test`와 `node:assert/strict`를 쓴다. 상대 경로로 import한다.

`test-fixtures.ts`의 고정값(아래 테스트에서는 `now`라고 쓴다):
- `NOW = Date.UTC(2026, 11, 13)`
- `SEGMENTS`는 la-sea 구간이다: 국내 운송 · 선적 3일 2℃ land / 해상 운송 12일 0℃ / 통관 · 반출 4.5일 2℃ land / 현지 창고 → 소비 3일 3℃.
- `LA_ROUTE = { id: "la-sea", name: "미국 LA", mode: "sea", segments: SEGMENTS }`
- `makeLot(over)`의 기본값: `id "t-1"`, `containerId null`, `slot null`, `routeId "la-sea"`, `targetPh 4.4`, `factoryTempC 5`, `brinedAt NOW−10일`, `plannedShipAt NOW−2일`, `shippedAt null`, `stage "factory"`, `status "normal"`, `boxes 1`, `note null`
- `near(a, b, eps)`는 차이가 `eps` 이하인지 단언한다.

```ts
test("출하 기록이 없고 계획 출하일이 지났으면 출하를 지금부터로 본다", () => {
  const lot = makeLot({});
  const w = plannedWindows(lot, SEGMENTS, 0, now);
  assert.equal(w[0].end, now);
  assert.equal(w[1].start, now);
  const e = estimateLot(lot, SEGMENTS, [], { now });
  assert.equal(e.currentLabel, "공장 숙성");
  assert.equal(e.consumeAt.getTime(), now + 22.5 * DAY);
});
test("출하 기록이 있으면 실제 출하 시각에서 시작한다", () => {
  const lot = makeLot({ shippedAt: new Date(now - 5 * DAY), stage: "sea" });
  assert.equal(plannedWindows(lot, SEGMENTS, 0, now)[0].end, now - 5 * DAY);
  assert.equal(estimateLot(lot, SEGMENTS, [], { now }).currentLabel, "해상 운송");
});
test("계획 출하일 전이면 계획대로 둔다", () => {
  const lot = makeLot({ plannedShipAt: new Date(now + DAY) });
  assert.equal(plannedWindows(lot, SEGMENTS, 0, now)[0].end, now + DAY);
  assert.equal(estimateLot(lot, SEGMENTS, [], { now }).currentLabel, "공장 숙성");
});
test("지연은 주 구간(해상)에 더한다", () => {
  const m = mainWindow(plannedWindows(makeLot({ shippedAt: new Date(now - 8 * DAY) }), SEGMENTS, 3, now));
  assert.equal(m.label, "해상 운송");
  assert.equal(m.end - m.start, 15 * DAY);
});
```

- [ ] **Step 2:** `npm test`를 실행한다. 기대 결과: FAIL. `mainWindow`가 아직 없고, 첫 번째 테스트에서 `w[0].end`가 `now − 2일`로 나온다.
- [ ] **Step 3:** 위 Interfaces대로 `lot-estimate.ts`를 고친다.
- [ ] **Step 4:** `npm test`를 실행한다. 기대 결과: 4 pass.
- [ ] **Step 5:** 타입과 린트 검사를 돌린다(Global Constraints의 명령). 기대 결과: 오류 없음.

### Task 2: 노선 좌표와 위치 글 (`route-geo.ts`)

**Files:**
- Create: `src/lib/route-geo.ts`
- Test: `src/lib/route-geo.test.ts`

**Interfaces:**
- Produces:

```ts
export type GeoPoint = [lat: number, lng: number, alt?: number];
export type PortId = "busan" | "incheon" | "shanghai" | "tokyo" | "singapore" | "la" | "sydney" | "newyork";
export type Port = { id: PortId; name: string; harbor: string; lat: number; lng: number };
export const PORTS: Record<PortId, Port>;
export type RouteGeo = { routeId: string; mode: "sea" | "air"; from: Port; to: Port; points: GeoPoint[]; areas: { from: number; name: string }[] };
export function routeGeo(routeId: string, routeName: string, mode: "sea" | "air"): RouteGeo | null;
export function pathLength(points: GeoPoint[]): number;              // km, 지구 반지름 6371
export function pointAlong(points: GeoPoint[], fraction: number): GeoPoint; // 0~1로 자름
export function splitAlong(points: GeoPoint[], fraction: number): { done: GeoPoint[]; rest: GeoPoint[] };
export function describeAlong(geo: RouteGeo, fraction: number): string;
export function describeReport(geo: RouteGeo, seaStart: number, eta: number, recordedAt: number): string;
```

**정한 값:**

항구:

| id | name | harbor | lat, lng |
| --- | --- | --- | --- |
| busan | 부산 | 부산항 | 35.08, 129.05 |
| incheon | 인천공항 | 인천공항 | 37.46, 126.44 |
| shanghai | 상하이 | 상하이항 | 31.15, 122.05 |
| tokyo | 도쿄 | 도쿄항 | 35.58, 139.82 |
| singapore | 싱가포르 | 싱가포르항 | 1.26, 103.83 |
| la | LA | LA·롱비치항 | 33.72, −118.24 |
| sydney | 시드니 | 시드니항 | −33.84, 151.27 |
| newyork | 뉴욕 | 뉴욕항 | 40.68, −74.04 |

노선 좌표:
- `shanghai-sea`, `tokyo-sea`, `singapore-sea`, `sydney-sea`, `la-sea`는 팀원 `index.html` 204~208줄 `ROUTES`의 SHA/TYO/SIN/SYD/LAX `wp` 배열을 그대로 쓴다.
  - 원본은 `~/다운로드/kimchi-container-map.zip`이다.
  - 압축 푼 것은 `/tmp/claude-1000/s/443075196722/scratchpad/container-map-zip/kimchi-container-map/index.html`에 있다.
- `newyork-sea`는 새로 잡은 좌표다. 길이는 약 19,500km로, 28일이면 하루 약 700km다.

```
[35.08,129.05],[35.4,129.7],[37.6,132.2],[40.6,138.6],[41.55,140.2],[41.6,141.2],[41.4,142.3],[40.0,160.0],[36.0,180.0],[30.0,-160.0],[22.0,-135.0],[15.0,-110.0],[10.5,-90.0],[7.0,-84.0],[6.8,-80.3],[8.3,-79.3],[8.9,-79.55],[9.36,-79.9],[11.0,-78.5],[15.5,-75.5],[20.0,-73.8],[21.9,-72.75],[23.5,-72.6],[30.0,-74.0],[36.5,-74.6],[40.45,-73.85],[40.68,-74.04]
```

- `la-air`는 인천공항에서 LA까지 대원을 48등분한 점으로 그린다. 각 점의 고도는 `alt = 0.22·sin(π·t)`다. 지구본에서 호처럼 보이게 하기 위해서다.
- 그 밖의 노선(대체 규칙)
  - 노선 이름에 「LA」, 「상하이」, 「도쿄」, 「싱가포르」, 「시드니」, 「뉴욕」 중 하나가 들어 있으면 그 항구를 도착지로 쓴다.
  - 출발지는 해상이면 부산, 항공이면 인천공항이다.
  - 출발지와 도착지 사이를 대원으로 32등분해서 그린다. 항공이면 위와 같은 고도를 준다.
  - 구간 이름은 하나뿐이다: 해상 「항해 중」, 항공 「비행 중」.
  - 이름에 맞는 항구가 없으면 `null`을 돌려준다.

구간 바다 이름(`from`은 waypoint 번호다):

| 노선 | areas |
| --- | --- |
| la-sea | 0 동해 · 4 쓰가루 해협 · 6 북태평양 (홋카이도 남동쪽) · 7 북태평양 (쿠릴 열도 동쪽) · 8 북태평양 (알류산 열도 남쪽) · 9 북태평양 (알래스카만 남쪽) · 10 북태평양 (미국 서해안 쪽) · 12 캘리포니아 앞바다 |
| newyork-sea | 0 동해 · 4 쓰가루 해협 · 6 북태평양 · 10 북태평양 (멕시코 서쪽) · 11 중앙아메리카 앞바다 · 15 파나마 운하 · 17 카리브해 · 20 윈드워드 해협 · 21 대서양 (미국 동해안 앞바다) · 25 뉴욕항 입구 |
| shanghai-sea | 0 대한해협 · 2 제주 남쪽 바다 · 4 양쯔강 하구 |
| tokyo-sea | 0 대한해협 · 3 규슈 서쪽 바다 · 5 오스미 해협 · 6 일본 남쪽 바다 · 10 도쿄만 |
| singapore-sea | 0 대한해협 · 2 동중국해 · 4 대만 해협 · 6 남중국해 · 10 싱가포르 해협 |
| sydney-sea | 0 대한해협 · 2 동중국해 · 4 필리핀해 · 6 적도 부근 태평양 · 8 산호해 · 10 태즈먼해 |
| la-air | 0 태평양 상공 |

`describeAlong(geo, f)`가 돌려주는 글:
- `f ≤ 0`이면 해상은 `${from.harbor} 출항`, 항공은 `${from.name} 출발`이다.
- `f ≥ 1`이면 해상은 `${to.harbor} 입항`, 항공은 `${to.name} 도착`이다.
- 그 사이면 거리 `f·전체 길이`에 해당하는 구간 이름이다. waypoint 누적 거리가 그 거리 이하인 area 중 마지막 것을 쓴다.

`describeReport`는 `f = (recordedAt − seaStart)/(eta − seaStart)`를 계산해서 `describeAlong(geo, f)`를 돌려준다.

보간은 팀원 코드를 옮긴다. `xyz`, `ll`, `ang`, `slerp`, 각거리 누적 `cum`, `along`이다. 고도(`alt`)는 두 점 사이에서 선형으로 섞는다.

`splitAlong`의 결과:
- `done`은 첫 점부터 자르는 점까지다.
- `rest`는 자르는 점부터 끝 점까지다.
- 자르는 점은 양쪽에 모두 들어간다.

- [ ] **Step 1: 실패하는 테스트 쓰기**

```ts
const la = routeGeo("la-sea", "미국 LA", "sea")!; // near, DAY, HOUR는 test-fixtures에서
test("LA 노선 길이는 약 9,815km", () => near(pathLength(la.points), 9815, 1));
test("날짜변경선을 건너는 보간", () => { const [lat, lng] = pointAlong(la.points, 0.5); near(lat, 48.43, 0.05); near(lng, -173.8, 0.05); });
test("양 끝은 부산과 LA", () => {
  assert.deepEqual(pointAlong(la.points, 0).slice(0, 2), [35.08, 129.05]);
  assert.deepEqual(pointAlong(la.points, 1).slice(0, 2), [33.72, -118.24]);
});
test("splitAlong은 자른 점을 양쪽에 넣는다", () => {
  const { done, rest } = splitAlong(la.points, 0.5);
  assert.deepEqual(done.at(-1), rest[0]);
  assert.equal(done.length + rest.length, la.points.length + 2);
  near(done.at(-1)![1], -173.8, 0.05);
});
test("위치 글", () => {
  assert.equal(describeAlong(la, 0), "부산항 출항");
  assert.equal(describeAlong(la, 0.13), "쓰가루 해협");
  assert.equal(describeAlong(la, 0.208), "북태평양 (홋카이도 남동쪽)");
  assert.equal(describeAlong(la, 0.333), "북태평양 (쿠릴 열도 동쪽)");
  assert.equal(describeAlong(la, 1), "LA·롱비치항 입항");
  assert.equal(describeReport(la, 0, 12 * DAY, 2.5 * DAY), "북태평양 (홋카이도 남동쪽)");
  assert.equal(describeReport(la, 0, 15 * DAY, 5 * DAY - HOUR), "북태평양 (쿠릴 열도 동쪽)");
});
test("사이트 노선 7개 모두 좌표가 있다", () => {
  for (const [id, name, mode] of [["la-sea","미국 LA","sea"],["la-air","미국 LA","air"],["shanghai-sea","중국 상하이","sea"],["tokyo-sea","일본 도쿄","sea"],["singapore-sea","싱가포르","sea"],["sydney-sea","호주 시드니","sea"],["newyork-sea","미국 뉴욕","sea"]] as const) {
    const g = routeGeo(id, name, mode);
    assert.ok(g && g.points.length >= 2 && g.areas[0].from === 0, id);
  }
  const air = routeGeo("la-air", "미국 LA", "air")!;
  assert.ok(air.points.length >= 40 && Math.max(...air.points.map((p) => p[2] ?? 0)) > 0.2);
});
test("모르는 노선: 이름으로 찾거나 null", () => {
  const g = routeGeo("la-sea-2", "미국 LA 2", "sea")!;
  assert.equal(g.from.id, "busan"); assert.equal(g.to.id, "la");
  assert.equal(routeGeo("osaka-sea", "일본 오사카", "sea"), null);
});
```

- [ ] **Step 2:** `npm test`를 실행한다. 기대 결과: FAIL. `route-geo`가 아직 없다.
- [ ] **Step 3:** 위 Interfaces와 정한 값대로 `route-geo.ts`를 쓴다. 이 파일은 서버와 클라이언트가 같이 쓴다. `server-only`를 import하지 않고, 상대 경로만 쓴다.
- [ ] **Step 4:** `npm test`를 실행한다. 기대 결과: 모두 pass.
- [ ] **Step 5:** 타입과 린트 검사를 돌린다.

### Task 3: 시드 보고 글과 보고 글 고침 스크립트

**Files:**
- Modify: `scripts/seed.ts`
  - 173줄: `plannedWindows(first, route.segments, c.delayDays ?? 0, NOW)`
  - 207~219줄: 보고 글 만들기
- Create: `scripts/fix-ship-reports.ts`

**Interfaces:**
- Consumes: `routeGeo`, `describeReport` (Task 2), `plannedWindows(…, now)`, `mainWindow` (Task 1)

- [ ] **Step 1:** `seed.ts`를 고친다.
  - 보고 시각(`recordedAt`)과 `eta`를 정하는 식, 보고 개수(해상 운송 중이면 3개, 그 밖에는 2개)는 그대로 둔다.
  - 글만 `describeReport(geo, mainWindow(windows).start, 그 줄의 eta, recordedAt)`로 만든다.
  - `geo`는 `routeGeo(route.id, route.name, route.mode)`다.
- [ ] **Step 2:** `scripts/fix-ship-reports.ts`를 쓴다.
  - 맨 위 주석에 쓰는 법을 적는다: `KIMCHI_DB=<DB 파일> npx tsx scripts/fix-ship-reports.ts [--write]`.
  - `KIMCHI_DB`가 없으면 「KIMCHI_DB로 고칠 DB 파일을 정해 주세요」를 출력하고 `exit 1`한다. 공개 DB를 실수로 열지 않기 위해서다.
  - 줄마다 다음을 계산한다.
    - 로트 → 노선 → `routeGeo`
    - `plannedWindows(lot, segments, 0, recordedAt)` → `mainWindow().start`
    - `describeReport(geo, seaStart, row.eta, row.recordedAt)`
  - 출력 형식은 `id 로트 보고시각: 기존 → 새 글`이다. 같으면 「그대로」라고 쓴다.
  - `--write`가 있을 때만 한 트랜잭션으로 바꾼다. 좌표가 없는 노선은 건너뛴다.
- [ ] **Step 3:** 임시 DB에 시드를 넣어서 확인한다. 공개 DB와 복사본 DB는 건드리지 않는다.

```bash
T=/tmp/claude-1000/s/443075196722/scratchpad/seed-check.db; rm -f $T*
KIMCHI_DB=$T npx drizzle-kit push --force && KIMCHI_DB=$T npx tsx scripts/seed.ts
python3 -I -c "import sqlite3;print([r[0] for r in sqlite3.connect('$T').execute(\"select position from ship_positions where lot_id='1-1' order by recorded_at\")])"
```

  기대 결과: `['부산항 출항', '북태평양 (홋카이도 남동쪽)', '북태평양 (쿠릴 열도 동쪽)']`

- [ ] **Step 4:** `KIMCHI_DB=$T npx tsx scripts/fix-ship-reports.ts`를 실행한다. 기대 결과: 세 줄 모두 「그대로」. 이어서 `KIMCHI_DB` 없이 실행한다. 기대 결과: 안내를 출력하고 exit 1.
- [ ] **Step 5:** 타입과 린트 검사, `npm test`를 돌린다.

### Task 4: 지도용 데이터 (`transport-map.ts`, `getTransportMap`)

**Files:**
- Create: `src/lib/transport-map.ts`
- Test: `src/lib/transport-map.test.ts`
- Modify: `src/lib/queries.ts` (맨 아래에 `getTransportMap` 추가)

**Interfaces:**
- Consumes: Task 1, Task 2. `type ContainerView, LotRow` (`./queries`, `import type`만), `type Route` (`./db/schema`), `MODE_LABEL` (`./format`), `type Ripeness` (`./ripening`)
- Produces:

```ts
export const STALE_MS = 2 * 60 * 60 * 1000;
export type Phase = "empty" | "before" | "moving" | "arrived" | "done";
export type MapContainer = {
  id: string; name: string; routeId: string; routeName: string; mode: "sea" | "air";
  phase: Phase;
  position: { lat: number; lng: number } | null;   // null이면 목록에만
  progress: number;                                // 주 구간 진행 0~1
  label: string;                                   // estimate.currentLabel, 빈 컨테이너면 "실린 로트 없음"
  worst: Ripeness | null;
  counts: Record<Ripeness, number>;
  lots: { id: string; slot: number; status: Ripeness; phAtConsume: number }[];
  first: LotRow | null;                            // RouteTrack용 대표 로트(첫 칸)
  departAt: number | null; arriveAt: number | null; plannedArriveAt: number | null; consumeAt: number | null;
  delayDays: number;
  shipAt: number | null; shipped: boolean; shipLate: boolean; hold: boolean;
  report: { vessel: string; position: string; recordedAt: number } | null;
  temp: { tempC: number; recordedAt: number; setC: number; stale: boolean } | null;
  openAlerts: number;
};
export type MapInputs = {
  views: ContainerView[];
  reports: Map<string, { vessel: string; position: string; recordedAt: Date }>; // 컨테이너 id → 최근 보고
  temps: Map<string, { tempC: number; recordedAt: Date }>;                      // 컨테이너 id → latestTemp 결과
  openAlerts: Map<string, number>;
  now: number;
};
export type GlobePath = { key: string; label: string; tier: "done" | "rest" | "other"; mode: "sea" | "air"; points: GeoPoint[] };
export function buildMapContainers(input: MapInputs): MapContainer[];      // id 숫자 순, done은 맨 뒤
export function buildGlobePaths(routes: Route[], containers: MapContainer[]): GlobePath[];
export function parseSelected(param: string | string[] | undefined, ids: string[]): string | null;
export function worstOf(statuses: Ripeness[]): Ripeness | null;           // 과숙 > 덜 익음 > 적숙
export function latestTemp(readings: { recordedAt: Date; tempC: number }[]): { tempC: number; recordedAt: Date } | null;
// queries.ts
export async function getTransportMap(now: number): Promise<{ containers: MapContainer[]; paths: GlobePath[] }>;
```

규칙. 대표 로트 `first`는 첫 번째 비지 않은 칸이고, `main = mainWindow(first.estimate.windows)`다.
- **로트 없음:** `phase "empty"`, `position null`
- **모든 로트가 `stage "done"`:** `phase "done"`, `position null`
- **지금이 주 구간 시작 전:** `phase "before"`. 위치는 `geo.from`이다.
- **지금이 주 구간 안:** `phase "moving"`. `progress = (now − start)/(end − start)`, 위치는 `pointAlong`이다.
- **지금이 주 구간 뒤:** `phase "arrived"`, `progress 1`. 위치는 `geo.to`다.
- **`geo`가 `null`:** 단계는 위와 같이 정하고 `position`만 `null`이다.
- 그 밖의 값
  - `shipLate = !first.shippedAt && first.plannedShipAt < now`
  - `hold = first.status === "hold"`
  - `plannedArriveAt = main.end − delayDays·DAY`
  - `temp.setC`는 지금이 들어 있는 window의 `tempC`다.
  - `temp.stale`은 `now − recordedAt > STALE_MS`일 때 참이다.
- `latestTemp`는 가장 최근 값으로부터 1시간 안에 있는 값들의 평균을 `tempC`로 낸다. `recordedAt`은 가장 최근 값의 시각이다.
- `buildGlobePaths`
  - 노선마다 `routeGeo`가 `null`이면 건너뛴다.
  - `label`은 `${route.name} ${MODE_LABEL[mode]} · ${주 구간 일수}일`이다.
  - 그 노선에 before/moving/arrived 컨테이너(위치 있음)가 있으면 `{key: route.id, tier "rest"}`를 넣는다. 거기에 moving/arrived 컨테이너마다 `{key: \`${route.id}:${c.id}\`, tier "done", points: splitAlong(…, c.progress).done}`를 넣는다.
  - 컨테이너가 없으면 `tier "other"`다.
- `parseSelected`는 배열이면 첫 값을 쓴다. `ids`에 없거나 빈 값이면 `null`이다.
- `getTransportMap`
  - `getLotRows()`와 `getContainerViews(rows)`를 부른다.
  - 컨테이너 로트 id들의 `shipPositions`에서 최신 한 줄을 고른다. `delayDaysFor`와 같은 방식이다.
  - 온도는 `(await sensorReadings()).byContainer.get(id)`에 `latestTemp`를 쓴다.
  - 열린 알림은 `getAlerts()`에서 status가 open인 것을 고르고, 로트를 컨테이너로 묶어 센다.
  - 이것들을 `buildMapContainers`와 `buildGlobePaths(getRoutes(), …)`에 넘긴다.

- [ ] **Step 1: 실패하는 테스트 쓰기**

고정값(`test-fixtures.ts`의 `NOW`, `LA_ROUTE`, `makeLot`, `near`를 쓴다):
- `row(lot, delay)`는 `{ ...lot, route: LA_ROUTE, estimate: estimateLot(lot, SEGMENTS, [], { delayDays: delay, now }) }`다.
- `view(id, rows)`는 `{ id, name: \`컨테이너 ${id}\`, routeId: "la-sea", route: LA_ROUTE, slots }`다. `slots`는 10칸이고, 로트는 자기 `slot` 자리에 들어가며, 빈 칸은 `null`이다.
- `movingInput()`은 첫 테스트의 입력이다. 1번 컨테이너, 1칸 로트, 8일 전 출하, 지연 3일, 보고 1시간 전, 온도 10분 전 0.4℃, 알림 2건이다. 테스트 파일 안의 함수로 둔다.
- `routes`는 `[LA_ROUTE, { id: "tokyo-sea", name: "일본 도쿄", mode: "sea", segments: [국내 2일 land, 해상 운송 2.4일, 통관 2일 land, 현지 창고 3일] }, { id: "osaka-sea", name: "일본 오사카", mode: "sea", segments: 같은 모양 }]`이다.

```ts
test("바다 위: 일정 비율 자리, 지연 반영", () => {
  const [c] = buildMapContainers(movingInput());
  assert.equal(c.phase, "moving"); near(c.progress, 1 / 3, 1e-6);
  const [lat, lng] = pointAlong(routeGeo("la-sea", "미국 LA", "sea")!.points, 1 / 3);
  near(c.position!.lat, lat, 1e-9); near(c.position!.lng, lng, 1e-9);
  assert.equal(c.delayDays, 3); assert.equal(c.arriveAt! - c.plannedArriveAt!, 3 * DAY);
  assert.deepEqual([c.temp!.setC, c.temp!.stale, c.openAlerts, c.report!.vessel], [0, false, 2, "한빛 1호"]);
});
test("출하 기록 없이 예정일 지남 + 보류: 부산에 빈 원", () => {
  const lot = makeLot({ containerId: "2", slot: 1, plannedShipAt: new Date(now - DAY), status: "hold" });
  const [c] = buildMapContainers({ views: [view("2", [row(lot, 0)])], reports: new Map(), temps: new Map(), openAlerts: new Map(), now });
  assert.deepEqual([c.phase, c.shipLate, c.hold, c.label], ["before", true, true, "공장 숙성"]);
  assert.deepEqual(c.position, { lat: 35.08, lng: 129.05 });
});
test("도착 뒤: 도착항", () => {
  const lot = makeLot({ containerId: "3", slot: 1, shippedAt: new Date(now - 20 * DAY), stage: "customs" });
  const [c] = buildMapContainers({ views: [view("3", [row(lot, 0)])], reports: new Map(), temps: new Map(), openAlerts: new Map(), now });
  assert.deepEqual([c.phase, c.progress, c.position], ["arrived", 1, { lat: 33.72, lng: -118.24 }]);
});
test("빈 컨테이너와 끝난 컨테이너: 목록에만, 끝난 건 맨 뒤", () => {
  const done = makeLot({ containerId: "1", slot: 1, shippedAt: new Date(now - 40 * DAY), stage: "done" });
  const out = buildMapContainers({ views: [view("1", [row(done, 0)]), view("2", [])], reports: new Map(), temps: new Map(), openAlerts: new Map(), now });
  assert.deepEqual(out.map((c) => [c.id, c.phase, c.position, c.label === "실린 로트 없음"]), [["2", "empty", null, true], ["1", "done", null, false]]);
});
test("온도: 오래되면 신호 없음, 최근 1시간 평균", () => {
  assert.deepEqual(latestTemp([{ recordedAt: new Date(now - 5 * HOUR), tempC: 9 }, { recordedAt: new Date(now - 50 * 60_000), tempC: 1 }, { recordedAt: new Date(now - 20 * 60_000), tempC: 2 }, { recordedAt: new Date(now - 10 * 60_000), tempC: 3 }]), { tempC: 2, recordedAt: new Date(now - 10 * 60_000) });
  assert.equal(latestTemp([]), null);
  const stale = { ...movingInput(), temps: new Map([["1", { tempC: 0.4, recordedAt: new Date(now - 3 * HOUR) }]]) };
  assert.equal(buildMapContainers(stale)[0].temp!.stale, true);
});
test("가장 나쁜 숙성, 주소의 c", () => {
  assert.equal(worstOf(["ripe", "under", "over"]), "over"); assert.equal(worstOf(["ripe", "under"]), "under"); assert.equal(worstOf([]), null);
  assert.equal(parseSelected("2", ["1", "2"]), "2"); assert.equal(parseSelected("9", ["1", "2"]), null);
  assert.equal(parseSelected(undefined, ["1"]), null); assert.equal(parseSelected(["2", "1"], ["1", "2"]), "2"); assert.equal(parseSelected("", ["1"]), null);
});
test("지구본 선: 운항 중 노선은 남은 길 + 지나온 길, 나머지는 흐리게, 모르는 노선은 뺌", () => {
  const [moving] = buildMapContainers(movingInput());
  const keys = buildGlobePaths(routes, [moving]).map((p) => `${p.key}:${p.tier}`);
  assert.deepEqual(keys.sort(), ["la-sea:1:done", "la-sea:rest", "tokyo-sea:other"]);
  const done = buildGlobePaths(routes, [moving]).find((p) => p.tier === "done")!;
  near(done.points.at(-1)![0], moving.position!.lat, 1e-9);
  assert.equal(buildGlobePaths(routes, [moving]).find((p) => p.key === "la-sea")!.label, "미국 LA 해상 · 12일");
});
```

- [ ] **Step 2:** `npm test`를 실행한다. 기대 결과: FAIL. `transport-map`이 아직 없다.
- [ ] **Step 3:** 위 규칙대로 `transport-map.ts`를 쓴다. `server-only`를 import하지 않는다.
- [ ] **Step 4:** `npm test`를 실행한다. 기대 결과: 모두 pass.
- [ ] **Step 5:** `queries.ts`에 `getTransportMap`을 추가한다.
- [ ] **Step 6:** 타입과 린트 검사를 돌린다.

### Task 5: 지구본 컴포넌트 (`transport-globe.tsx`)

**Files:**
- Modify: `package.json`, `package-lock.json`
  - 의존성: `globe.gl@^2.46.2`, `world-atlas@^2.0.2`, `topojson-client@^3.1.0`
  - 개발 의존성: `@types/topojson-client`
- Modify: `src/app/globals.css`
  - `:root`에 `--globe-ocean`, `--globe-land`, `--globe-edge`를 넣는다. 처음 값: `#dde6eb` `#c3cfd6` `#aebcc5`
  - `.dark`에도 같은 토큰을 넣는다. 처음 값: `#13202a` `#22323d` `#2e414e`
  - 값은 화면을 보고 조정한다. 모두 hex로 쓴다.
- Create: `src/components/transport-globe.tsx` (`"use client"`)

**Interfaces:**
- Consumes: `GlobePath`, `MapContainer`, `Phase` (Task 4), `PORTS` (Task 2)
- Produces:

```ts
export type GlobeMarker = Pick<MapContainer, "id" | "name" | "phase" | "worst" | "label"> & { lat: number; lng: number };
export function TransportGlobe(props: { markers: GlobeMarker[]; paths: GlobePath[]; selectedId: string | null; onSelect: (id: string) => void; className?: string }): React.JSX.Element;
```

- [ ] **Step 1:** 의존성을 설치하고 영향을 확인한다.
  - `npm install globe.gl@^2.46.2 world-atlas@^2.0.2 topojson-client@^3.1.0 && npm install -D @types/topojson-client`
  - `git diff package.json`과 `npm ls next react better-sqlite3`로 기존 패키지 버전이 그대로인지 본다.
  - `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3101/login`를 실행한다. 공개 칸 b가 계속 응답하는지(200) 보는 것이다.
- [ ] **Step 2:** `node_modules/globe.gl/dist/globe.gl.d.ts`에서 다음 API의 이름과 형식을 확인한다: `pointOfView`, `controls`, `globeMaterial`, `htmlElementVisibilityModifier`, `_destructor`(또는 정리용 메서드), `pathPointAlt`, `pathLabel`.
- [ ] **Step 3:** 컴포넌트를 쓴다. 해야 하는 일:
  - **WebGL 확인:** `canvas.getContext("webgl2") ?? getContext("webgl")`가 없으면 지구본 자리에 「이 기기에서는 지도를 그릴 수 없어요. 아래 목록으로 확인하세요.」를 띄운다. 동적 import가 실패해도 같은 자리에 「지도를 불러오지 못했어요. 아래 목록으로 확인하세요.」를 띄운다.
  - **불러오기:** `useEffect` 안에서 `Promise.all([import("globe.gl"), import("world-atlas/countries-110m.json"), import("topojson-client")])`로 불러온다. `feature(topology, topology.objects.countries)`로 나라 모양을 만든다.
  - **지구본 생성:** `new Globe(el, { animateIn: !reducedMotion })`
    - 배경은 투명이고, 지구 사진은 쓰지 않는다.
    - `globeMaterial().color`는 `--globe-ocean`이다.
    - 대기는 옅게 둔다.
    - 나라 면은 `--globe-land`, 테두리는 `--globe-edge`, 옆면은 투명이다.
  - **선:** `pathsData(paths)`
    - 좌표: `pathPointLat/Lng = p[0]/p[1]`, `pathPointAlt = p[2] ?? 0.002`
    - 색: `--foreground`에 투명도를 준다. done 0.9, rest 0.4, other 0.14다.
    - 굵기: done 1.6, rest 1.1, other 0.5다.
    - 항공은 점선(`pathDashLength 0.02`, `pathDashGap 0.012`)이다.
    - `pathLabel`은 `label`이다.
  - **HTML 요소:** `htmlElementsData`에 항구 점(`PORTS` 8개)과 컨테이너 점을 넣는다.
    - 컨테이너 점은 `<button>`이고 `aria-label`은 `${name}, ${label}`이다.
    - 색은 `bg-ripe-solid` / `bg-under-solid` / `bg-over-solid`다.
    - before면 같은 색 테두리의 빈 원이다.
    - 선택되면 `ring-2 ring-foreground`를 준다.
    - 이름표 「컨테이너 1」은 `bg-background/90 text-xs`다.
    - 누르면 `onSelect`를 부른다.
    - 항구는 작은 점과 `text-[11px] text-muted-foreground` 이름이다.
    - `htmlElementVisibilityModifier`로 지구 뒤편의 요소를 숨긴다.
  - **시점:** 처음에는 `pointOfView({ lat: 30, lng: 175, altitude: 폭 < 560 ? 2.6 : 2.0 })`이고 자동 회전은 끈다.
    - `selectedId`가 바뀌면 그 점으로 `pointOfView({ lat, lng, altitude: 1.8 }, reducedMotion ? 0 : 1200)`를 부른다.
    - 처음부터 선택이 있으면 그 점으로 바로 간다.
  - **크기:** `ResizeObserver`로 `width/height`를 맞춘다.
  - **테마:** `useTheme().resolvedTheme`가 바뀌면 CSS 변수를 다시 읽어 지구본, 나라 면, 선 색을 다시 칠한다.
    - three.js에는 hex 값만 넘긴다. 투명도는 hex를 `rgba()`로 바꾸는 작은 함수로 만든다.
  - **정리:** 언마운트할 때 정리 메서드를 부르고, `ResizeObserver`를 끊고, DOM을 비운다.
  - **설명 글:** 화면 읽기 프로그램용 요약을 지구본 영역의 `aria-label`로 단다(예: 「컨테이너 1 해상 운송, 컨테이너 2 공장 숙성」).
- [ ] **Step 4:** 타입과 린트 검사를 돌린다. 화면 확인은 Task 8에서 한다.

### Task 6: 운송 지도 화면, 오른쪽 칸, 메뉴

**Files:**
- Create: `src/components/transport-panel.tsx`, `src/components/transport-map.tsx` (둘 다 `"use client"`)
- Create: `src/app/(admin)/map/page.tsx`
- Modify: `src/components/nav.ts`
  - `Earth` 아이콘을 import한다.
  - 「컨테이너」 바로 아래에 `{ href: "/map", label: "운송 지도", icon: Earth }`를 넣는다.

**Interfaces:**
- Consumes: Task 4 타입과 `parseSelected`, `getTransportMap`, Task 5의 `TransportGlobe`, 기존 컴포넌트(`RouteTrack`, `RipenessBadge`, `PageHeader`), `Button`, 형식 함수(`fmtDate`, `fmtDateTime`, `fmtAgo`, `RIPENESS_LABEL`, `MODE_LABEL`)
- Produces:
  - `ContainerPanel({ c, selected, onSelect, now }: { c: MapContainer; selected: boolean; onSelect: (id: string) => void; now: number })`
  - `TransportMap({ containers, paths, initialSelected, now }: { containers: MapContainer[]; paths: GlobePath[]; initialSelected: string | null; now: number })`

- [ ] **Step 1:** `ContainerPanel`을 쓴다. 칸 구성은 설계서 「오른쪽 칸」 1~9번이다.

  1. **머리줄:** 이름은 `onSelect`를 부르는 `<button>`이다. 그 옆에 `${routeName} ${MODE_LABEL[mode]}`를 쓴다.
     - 이 머리줄 밑에 상태별 개수를 `RIPENESS_LABEL`로 쓴다(예: 「과숙 위험 1 · 적숙 예정 9」). 숫자가 0인 상태는 뺀다.
  2. **지금 구간:** `label`을 쓰고, 상황에 따라 아래 글을 붙인다.
     - 지연이 있으면 `지연 ${Math.round(delayDays)}일`(warn 색)
     - 출하 전이면 `${fmtDate(shipAt)} 출하 예정`
     - 출하 기록 없이 예정일이 지났으면 「출하 예정일 지남 · 출하 기록 없음」(warn 색)
     - 보류면 「출하 보류」(warn 색)
     - 「empty」면 「실린 로트 없음」만 쓴다.
  3. **운송 막대:** `first`가 있으면 `<RouteTrack row={first} now={now} />`를 그린다.
  4. **날짜:** 단계마다 다르게 쓴다.
     - before: `출항 예정 ${fmtDate(departAt)} → 도착 예정 ${fmtDate(arriveAt)}`
     - 그 밖: `출항 ${fmtDate(departAt)} → 도착 예정 ${fmtDate(arriveAt)}`
     - 지연이 있으면 ` · 계획 ${fmtDate(plannedArriveAt)}보다 ${n}일 늦음`을 붙인다.
     - 다음 줄에 `소비 ${fmtDate(consumeAt)}`를 쓴다.
  5. **선박 보고:** `최근 보고 · ${vessel} · ${fmtAgo(recordedAt, now)}`를 쓰고, 다음 줄에 `position`을 쓴다. 보고가 없으면 이 줄을 뺀다.
  6. **온도:**
     - 보통: `컨테이너 온도 ${tempC.toFixed(1)}℃ · ${fmtAgo} · 설정 ${setC}℃`
     - stale이면 회색으로 `신호 없음 · 마지막 기록 ${fmtAgo}`
     - 값이 없으면 「온도 기록 없음」
  7. **칸별 점:** 칸 번호 순서로 `size-3 rounded-full` 점을 놓는다. 각각 `Link`로 `/lots/${id}`에 간다.
     - `title`은 `${id} · 소비 때 pH ${fmtPh} · ${RIPENESS_LABEL}`이다.
  8. **알림:** `openAlerts > 0`이면 `처리할 알림 ${n}건`을 쓰고 `/alerts`로 링크한다.
  9. **동작:** `Button asChild variant="outline" size="sm"`을 쓴다.
     - 「컨테이너 보기」 → `/containers#c${id}`
     - 알림이 있으면 「알림 처리」 → `/alerts`

  선택된 칸은 `aria-current="true"`를 달고 `bg-accent/40`으로 강조한다.

- [ ] **Step 2:** `TransportMap`을 쓴다.
  - `selected` 상태의 처음 값은 `initialSelected`다.
  - 선택하면 `window.history.replaceState(null, "", \`?c=${id}\`)`를 부른다.
  - 넓은 화면은 `lg:grid-cols-[minmax(0,1fr)_24rem]`이다.
    - 지구본 높이는 `h-[45svh] lg:h-[min(72svh,720px)]`다.
    - 지구본 아래에 범례를 둔다.
    - 오른쪽에 `<ol className="divide-y border-y">`로 `ContainerPanel`을 늘어놓는다.
  - 폰에서는 지구본이 위, 목록이 아래다.
  - 범례: 「● 적숙 예정 ● 덜 익음 ● 과숙 위험 ○ 출항 전 ━ 운항 중 노선 ┈ 다른 노선」에 「점 위치는 출항·도착 일정으로 추정한 값이에요.」를 붙인다.
  - `markers`는 `position`이 있는 컨테이너만으로 만든다.
- [ ] **Step 3:** 페이지를 쓴다.
  - `metadata = { title: "운송 지도" }`, `dynamic = "force-dynamic"`
  - `now = requestTime()`, `const { containers, paths } = await getTransportMap(now)`
  - `const sp = await props.searchParams`로 `parseSelected(sp.c, ids)`를 구한다.
  - `PageHeader`의 title은 「운송 지도」다.
  - description은 「컨테이너가 지금 어디쯤 있고 언제 도착하는지 보여 줘요. 지도 위 위치는 일정으로 추정한 값이에요.」다.
  - actions에는 `${fmtDateTime(now)} 기준`을 쓴다.
- [ ] **Step 4:** 메뉴에 「운송 지도」를 넣는다.
- [ ] **Step 5:** 타입과 린트 검사, `npm test`를 돌린다.

### Task 7: 다른 화면에서 들어오는 길과 사용자 설명서

**Files:**
- Modify: `src/components/ripening-route.tsx`
  - `ContainerBlock` 머리줄의 「지연 n일」 뒤에 링크를 단다.
- Modify: `src/app/(admin)/containers/page.tsx`
  - `SectionHeader action`에서 칸 수 앞에 링크를 단다.
- Modify: `src/app/(admin)/lots/[id]/page.tsx`
  - 「선박과 pH 실측」 제목 줄에 링크를 단다. `lot.containerId`가 있을 때만이다.
- Modify: `src/app/(admin)/guide/page.tsx`
  - `SECTIONS`에서 `containers` 다음에 `{ id: "map", title: "운송 지도" }`를 넣고, 같은 자리에 `Section`을 넣는다.

**정한 글:**
- 링크: 「지도에서 보기」, `href="/map?c=${id}"`, `text-sm text-muted-foreground hover:text-foreground hover:underline`
- 설명서 `Terms` 항목:
  - 「점 색」 → 「그 컨테이너 로트 가운데 소비할 때 숙성 상태가 가장 나쁜 쪽 색이에요. 파랑은 덜 익음, 초록은 적숙 예정, 황록은 과숙 위험이에요.」
  - 「빈 원과 찬 점」 → 「빈 원은 아직 출항하지 않은 컨테이너, 찬 점은 바다 위나 도착항에 있는 컨테이너예요.」
  - 「위치」 → 「출항·도착 일정으로 추정한 자리예요. 배가 보낸 마지막 보고는 오른쪽 목록에 따로 보여 줘요.」
  - 「노선」 → 「운항 중인 노선은 진하게, 지나온 길은 더 진하게 그려요. 다른 노선은 흐리게 보여요.」
  - 「출하 기록」 → 「출하 스캔이 없으면 아직 공장에 있다고 보고 계산해요. 출하 예정일이 지났는데 기록이 없으면 그렇게 알려 줘요.」
  - 「고르기」 → 「점이나 목록의 컨테이너 이름을 누르면 지구본이 그쪽으로 돌아가요. 그때 주소를 복사해 두면 같은 컨테이너를 고른 채로 열려요.」

- [ ] **Step 1:** 네 파일을 고친다.
- [ ] **Step 2:** 타입과 린트 검사, `npm test`를 돌린다.

### Task 8: 개발 서버 확인과 마무리 검토

- [ ] **Step 1:** 복사본 DB를 공개 DB에서 새로 만든다. 공개 DB는 읽기만 한다.
  - `copy-db-dev` 서버가 켜져 있으면 먼저 끈다.
  - 원본은 `sqlite3.connect("file:data/kimchi.db?mode=ro", uri=True)`로 연다.
  - `.backup(sqlite3.connect("data/kimchi-next.db"))`로 복사한다.
  - 복사하기 전에 `data/kimchi-next.db-wal`과 `-shm`을 지운다.
- [ ] **Step 2:** `KIMCHI_DB=data/kimchi-next.db npx tsx scripts/fix-ship-reports.ts`를 실행한다.
  - 기대 결과: 2줄이 바뀐다. 「대한해협 통과」 → 「북태평양 (홋카이도 남동쪽)」, 「북태평양 (하와이 북서쪽 약 1,800km)」 → 「북태평양 (쿠릴 열도 동쪽)」이다.
  - 확인하면 `--write`로 실행한다.
- [ ] **Step 3:** `preview_start { name: "copy-db-dev" }`로 `/map`을 연다. 다음을 확인한다.
  - 콘솔 오류가 없다.
  - 컨테이너 1은 찬 점이다. 북위 48°, 동경 170° 부근(일정상 약 38%)에 있다.
  - 컨테이너 2는 부산에 빈 원으로 있다.
  - 오른쪽 칸 두 개의 값이 대시보드 「숙성 항로」와 같다(지금 구간, 지연 3일, 과숙 위험 수).
  - `?c=2`로 열면 컨테이너 2가 선택되고, 목록 이름을 누르면 주소가 바뀌고 시점이 움직인다.
  - 다크 모드로 바꾸면 지구본 색이 바뀐다.
  - `resize_window` mobile에서 지구본이 위, 목록이 아래에 있다.
  - 대시보드, 컨테이너, 로트 1-1의 「지도에서 보기」 링크가 맞게 간다. 로트 1-1의 보고 글이 새 글이다.
  - 설명서에 「운송 지도」 단락이 있다.
- [ ] **Step 4:** 실패 상황을 확인한다.
  - 대시보드에서 `HTMLCanvasElement.prototype.getContext = () => null`을 실행한 뒤 메뉴로 `/map`에 간다. 대체 글이 나오고 목록은 그대로여야 한다.
  - 대시보드와 지도를 다섯 번 오간 뒤 `document.querySelectorAll("canvas").length`를 본다. 지도 화면에서 1, 대시보드에서 0이어야 한다.
  - 대시보드의 `read_network_requests`에 globe·three 청크가 없어야 한다.
- [ ] **Step 5:** 화면 캡처를 사용자에게 보낸다. PC 밝은 화면, PC 어두운 화면, 폰 화면이다.
- [ ] **Step 6:** `npm test`, 타입 검사, 린트를 모두 다시 돌린다.
- [ ] **Step 7:** 새 검토자 한 명이 바뀐 것 전체를 읽는다(superpowers:requesting-code-review). 그 결과를 반영한다.
- [ ] **Step 8:** 사용자에게 보고한다. 커밋·푸시, 공개 DB 보고 글 3줄 고치기, 공개 서버 반영은 따로 여쭤본다.
