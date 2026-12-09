// 사이트 설정 저장소. Claude API 키는 AES-256-GCM으로 암호화해서 데이터베이스(app_settings)에 둡니다.
// 암호화 키는 .env.local 의 BETTER_AUTH_SECRET 에서 만들어서, 데이터베이스 파일이나 백업만으로는 API 키를 읽을 수 없습니다.
import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "./db/client";
import { appSettings } from "./db/schema";

const API_KEY = "anthropic_api_key";

function cryptoKey() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET 이 없어서 API 키를 암호화할 수 없어요.");
  return createHash("sha256").update(`kimchi-settings-v1:${secret}`).digest();
}

function encrypt(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cryptoKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64"), cipher.getAuthTag().toString("base64"), data.toString("base64")].join(":");
}

function decrypt(stored: string) {
  const [v, iv, tag, data] = stored.split(":");
  if (v !== "v1" || !iv || !tag || !data) throw new Error("저장된 값의 형식이 달라요.");
  const decipher = createDecipheriv("aes-256-gcm", cryptoKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

export function saveApiKey(key: string, by: string) {
  const value = encrypt(key);
  const now = new Date();
  db.insert(appSettings).values({ key: API_KEY, value, updatedBy: by, updatedAt: now })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedBy: by, updatedAt: now } }).run();
}

export function deleteApiKey() {
  db.delete(appSettings).where(eq(appSettings.key, API_KEY)).run();
}

// 서버 안에서만 씁니다. 화면으로 보내지 마세요.
export function readApiKey(): string | null {
  const row = db.select().from(appSettings).where(eq(appSettings.key, API_KEY)).get();
  if (!row) return null;
  try {
    return decrypt(row.value);
  } catch {
    return null; // 서버 비밀 값이 바뀌어 풀 수 없으면 다시 넣어야 함
  }
}

// 화면에 보여 줄 정보: 키가 있는지, 앞뒤 몇 글자, 누가 언제 넣었는지
export function apiKeyInfo() {
  const row = db.select().from(appSettings).where(eq(appSettings.key, API_KEY)).get();
  if (!row) return { set: false as const };
  const key = readApiKey();
  return {
    set: true as const,
    readable: key !== null,
    masked: key ? `${key.slice(0, 7)}…${key.slice(-4)}` : null,
    updatedBy: row.updatedBy,
    updatedAt: row.updatedAt.getTime(),
  };
}

// ---- 일반 설정 (암호화하지 않는 값) ----
export function readSetting(key: string): string | null {
  return db.select().from(appSettings).where(eq(appSettings.key, key)).get()?.value ?? null;
}

export function writeSetting(key: string, value: string, by: string) {
  const now = new Date();
  db.insert(appSettings).values({ key, value, updatedBy: by, updatedAt: now })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedBy: by, updatedAt: now } }).run();
}

// AI 답변 엔진: 기본은 이 서버의 로컬 모델(Gemma 4). Claude는 API 키가 있어야 해요.
export type AiEngine = "local" | "claude";
export function aiOptions(): { engine: AiEngine; think: boolean } {
  return {
    engine: readSetting("ai_engine") === "claude" ? "claude" : "local",
    think: readSetting("ai_local_think") !== "0",
  };
}
