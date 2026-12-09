// 계정 명단 엑셀: 계정이 바뀔 때마다 서버의 data/users.xlsx 를 다시 저장합니다.
// - 「사용자 목록」 시트: 지금 있는 계정 전체 (데이터베이스 기준으로 매번 새로 씀)
// - 「등록 기록」 시트: 언제 누가 어떤 계정을 만들거나 지웠는지 (기존 기록 뒤에 이어 씀)
// 비밀번호는 엑셀에 적지 않습니다. 데이터베이스에도 암호화된 값만 있습니다.
import { existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { sqlite } from "./db/connection";

export const ROSTER_PATH = path.join(process.cwd(), "data", "users.xlsx");
const LIST_SHEET = "사용자 목록";
const LOG_SHEET = "등록 기록";
const ROLE = { admin: "관리자", user: "사용자" } as Record<string, string>;

export type RosterLog = { action: "만듦" | "지움" | "실패"; name: string; username: string; role?: string; note?: string };

const dateFmt = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul", hour12: false });
const fmt = (d: Date) => dateFmt.format(d);

function styleHeader(ws: ExcelJS.Worksheet) {
  const row = ws.getRow(1);
  row.font = { bold: true };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE3E9EC" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

// 엑셀 파일을 데이터베이스 계정 목록에 맞춰 다시 저장하고, 기록이 있으면 「등록 기록」에 이어 씁니다.
export async function syncUserRoster(logs: RosterLog[] = [], by = "") {
  const wb = new ExcelJS.Workbook();
  const old = new ExcelJS.Workbook();
  if (existsSync(ROSTER_PATH)) await old.xlsx.readFile(ROSTER_PATH).catch(() => undefined);

  const users = sqlite
    .prepare("select name, username, displayUsername, email, role, createdAt from user order by createdAt")
    .all() as { name: string; username: string | null; displayUsername: string | null; email: string; role: string | null; createdAt: string | number }[];

  const list = wb.addWorksheet(LIST_SHEET);
  list.columns = [
    { header: "번호", key: "no", width: 6 },
    { header: "이름", key: "name", width: 16 },
    { header: "아이디", key: "id", width: 18 },
    { header: "역할", key: "role", width: 10 },
    { header: "만든 날짜", key: "created", width: 20 },
  ];
  users.forEach((u, i) =>
    list.addRow({ no: i + 1, name: u.name, id: u.displayUsername ?? u.username ?? u.email, role: ROLE[u.role ?? "user"] ?? u.role, created: fmt(new Date(u.createdAt)) }),
  );
  styleHeader(list);

  const log = wb.addWorksheet(LOG_SHEET);
  log.columns = [
    { header: "시각", key: "at", width: 20 },
    { header: "처리한 관리자", key: "by", width: 14 },
    { header: "결과", key: "action", width: 8 },
    { header: "이름", key: "name", width: 16 },
    { header: "아이디", key: "id", width: 18 },
    { header: "역할", key: "role", width: 10 },
    { header: "비고", key: "note", width: 28 },
  ];
  old.getWorksheet(LOG_SHEET)?.eachRow((row, n) => {
    if (n > 1) log.addRow((row.values as ExcelJS.CellValue[]).slice(1));
  });
  const now = fmt(new Date());
  for (const l of logs) {
    log.addRow({ at: now, by, action: l.action, name: l.name, id: l.username, role: l.role ? (ROLE[l.role] ?? l.role) : "", note: l.note ?? "" });
  }
  styleHeader(log);

  // 반쯤 쓴 파일이 남지 않도록 임시 파일에 쓴 뒤 바꿔 끼웁니다.
  mkdirSync(path.dirname(ROSTER_PATH), { recursive: true });
  const tmp = `${ROSTER_PATH}.${process.pid}.tmp`;
  await wb.xlsx.writeFile(tmp);
  renameSync(tmp, ROSTER_PATH);
  return { count: users.length };
}

// 엑셀 파일이 없으면 지금 계정 목록으로 처음 만듭니다.
export async function ensureUserRoster() {
  if (!existsSync(ROSTER_PATH)) await syncUserRoster();
}

export function rosterInfo() {
  if (!existsSync(ROSTER_PATH)) return null;
  return { savedAt: statSync(ROSTER_PATH).mtime };
}
