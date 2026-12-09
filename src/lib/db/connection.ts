import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import * as schema from "./schema";

// 데이터베이스 종류는 팀에서 조사 중이라, 개발 동안에는 파일 하나짜리 SQLite를 씁니다.
// 종류가 정해지면 이 파일과 drizzle.config.ts만 바꾸면 됩니다.
const dir = path.join(process.cwd(), "data");
mkdirSync(dir, { recursive: true });

const globalForDb = globalThis as unknown as { sqlite?: Database.Database };

// KIMCHI_DB 로 다른 파일(예: 시험용 복사본 data/kimchi-next.db)을 쓸 수 있습니다. 기본은 data/kimchi.db
export const DB_FILE = process.env.KIMCHI_DB ? path.resolve(process.env.KIMCHI_DB) : path.join(dir, "kimchi.db");
const file = DB_FILE;
export const sqlite = globalForDb.sqlite ?? new Database(file);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");
if (process.env.NODE_ENV !== "production") globalForDb.sqlite = sqlite;

export const db = drizzle(sqlite, { schema });
