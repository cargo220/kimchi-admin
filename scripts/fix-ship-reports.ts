// 이미 들어간 선박 보고 글을 노선 좌표와 일정에서 다시 만들어요 (운송 지도·시드와 같은 계산).
// 사용: KIMCHI_DB=<DB 파일> npx tsx scripts/fix-ship-reports.ts [--write]
//   --write 가 없으면 바뀔 내용만 보여 줘요.
//   공개 DB(data/kimchi.db)에 쓸 때는 먼저 백업하고 허가를 받은 뒤에만 --write 를 붙여요.
import { asc, eq } from "drizzle-orm";
import { lots, routes, shipPositions } from "../src/lib/db/schema";
import { mainWindow, plannedWindows } from "../src/lib/lot-estimate";
import { describeReport, routeGeo } from "../src/lib/route-geo";
import { fmtDateTime } from "../src/lib/format";

async function main() {
  // DB 파일을 직접 정해야만 열어요. 기본값(공개 DB)을 실수로 열지 않게 하려는 거예요.
  if (!process.env.KIMCHI_DB) {
    console.error("KIMCHI_DB로 고칠 DB 파일을 정해 주세요. 예: KIMCHI_DB=data/kimchi-next.db npx tsx scripts/fix-ship-reports.ts");
    process.exit(1);
  }
  const write = process.argv.includes("--write");
  const { db, DB_FILE } = await import("../src/lib/db/connection");
  console.log(`DB: ${DB_FILE}${write ? " (바꿈)" : " (미리 보기)"}`);

  const routeMap = new Map(db.select().from(routes).all().map((r) => [r.id, r]));
  const lotMap = new Map(db.select().from(lots).all().map((l) => [l.id, l]));
  const changes: { id: number; position: string }[] = [];

  for (const row of db.select().from(shipPositions).orderBy(asc(shipPositions.recordedAt)).all()) {
    const lot = lotMap.get(row.lotId);
    const route = lot ? routeMap.get(lot.routeId) : undefined;
    const geo = route ? routeGeo(route.id, route.name, route.mode) : null;
    const head = `${row.id} ${row.lotId} ${fmtDateTime(row.recordedAt)}`;
    if (!lot || !route || !geo) {
      console.log(`${head}: 노선 좌표가 없어 건너뜀`);
      continue;
    }
    const seaStart = mainWindow(plannedWindows(lot, route.segments, 0, row.recordedAt.getTime())).start;
    const position = describeReport(geo, seaStart, row.eta.getTime(), row.recordedAt.getTime());
    if (position === row.position) {
      console.log(`${head}: 그대로 (${position})`);
    } else {
      console.log(`${head}: ${row.position} → ${position}`);
      changes.push({ id: row.id, position });
    }
  }

  if (!changes.length) return console.log("바꿀 글이 없어요.");
  if (!write) return console.log(`${changes.length}줄을 바꿀 수 있어요. 바꾸려면 --write 를 붙여 다시 실행하세요.`);
  db.transaction((tx) => {
    for (const c of changes) tx.update(shipPositions).set({ position: c.position }).where(eq(shipPositions.id, c.id)).run();
  });
  console.log(`${changes.length}줄을 바꿨어요.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
