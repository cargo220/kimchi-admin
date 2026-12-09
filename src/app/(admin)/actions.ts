"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, count, eq, gte, or } from "drizzle-orm";
import { z } from "zod";
import { auth, isAdmin, requireSession } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { alerts, containers, lots, questions, routes, CONTAINER_SLOTS } from "@/lib/db/schema";
import { buildQuestionContext, checkApiKey, hasWorker, localStatus, runAnswer, LOCAL_MODEL, LOCAL_MODEL_LABEL } from "@/lib/ai-questions";
import { deleteApiKey, saveApiKey, writeSetting } from "@/lib/settings";
import { reverseShipment, RIPE_RANGE } from "@/lib/ripening";
import { DAY } from "@/lib/lot-estimate";
import { BULK_LIMIT, MIN_PASSWORD, USERNAME_RE, type BulkResult, type BulkRow, type BulkRowResult } from "@/lib/accounts";
import { syncUserRoster, type RosterLog } from "@/lib/user-roster";
import { sqlite } from "@/lib/db/connection";

type Result = { ok: true; message?: string } | { ok: false; error: string };

// 알림 처리: 출하 앞당김 / 보류 / 그대로 진행
export async function decideAlert(alertId: number, decision: "expedite" | "hold" | "keep", note?: string): Promise<Result> {
  const session = await requireSession();
  const alert = db.select().from(alerts).where(eq(alerts.id, alertId)).get();
  if (!alert) return { ok: false, error: "알림을 찾을 수 없어요." };
  if (alert.status === "resolved") return { ok: false, error: "이미 처리된 알림이에요." };

  db.update(alerts)
    .set({ status: "resolved", decision, decidedBy: session.user.name, decidedAt: new Date() })
    .where(eq(alerts.id, alertId))
    .run();
  const status = decision === "keep" ? "normal" : decision;
  db.update(lots).set({ status, ...(note ? { note } : {}) }).where(eq(lots.id, alert.lotId)).run();

  revalidatePath("/", "layout");
  return { ok: true };
}

// 로트 상태 직접 변경 (로트 상세 화면)
export async function setLotStatus(lotId: string, status: "normal" | "hold" | "expedite", note: string): Promise<Result> {
  await requireSession();
  const lot = db.select().from(lots).where(eq(lots.id, lotId)).get();
  if (!lot) return { ok: false, error: "로트를 찾을 수 없어요." };
  db.update(lots).set({ status, note: note.trim() || null }).where(eq(lots.id, lotId)).run();
  revalidatePath("/", "layout");
  return { ok: true };
}

// 출하 역산기 결과로 새 로트 등록: 컨테이너의 빈 칸에 넣고, 로트 번호는 「컨테이너-칸」(예: 2-3)
const newLotSchema = z.object({
  routeId: z.string().min(1),
  targetPh: z.number().min(RIPE_RANGE.min).max(RIPE_RANGE.max),
  factoryTempC: z.number().min(-2).max(15),
  brinedAt: z.string().min(1),
  containerId: z.string().min(1, "컨테이너를 고르세요."),
  slot: z.number().int().min(1).max(CONTAINER_SLOTS),
});

export async function createLot(input: z.infer<typeof newLotSchema>): Promise<Result & { id?: string }> {
  await requireSession();
  const parsed = newLotSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message ?? "입력값을 확인하세요." };
  const { routeId, targetPh, factoryTempC, brinedAt, containerId, slot } = parsed.data;
  const route = db.select().from(routes).where(eq(routes.id, routeId)).get();
  if (!route) return { ok: false, error: "경로를 찾을 수 없어요." };
  const container = db.select().from(containers).where(eq(containers.id, containerId)).get();
  if (!container) return { ok: false, error: "컨테이너를 찾을 수 없어요." };
  // 같은 컨테이너는 같은 배를 타므로 목적지가 같아야 합니다.
  if (container.routeId !== routeId) return { ok: false, error: `${container.name}는 다른 목적지로 가요. 목적지를 맞추거나 다른 컨테이너를 고르세요.` };
  const id = `${containerId}-${slot}`;
  const taken = db.select({ id: lots.id }).from(lots)
    .where(or(eq(lots.id, id), and(eq(lots.containerId, containerId), eq(lots.slot, slot)))).get();
  if (taken) return { ok: false, error: `${id} 칸에는 이미 로트가 있어요.` };

  const plan = reverseShipment({ targetPh, transport: route.segments, factoryTempC });
  if (plan.tooLate) return { ok: false, error: "이 경로는 담그자마자 보내도 도착 때 과숙이에요. 경로나 온도를 바꾸세요." };

  const brined = new Date(brinedAt);
  db.insert(lots).values({
    id, containerId, slot, routeId, targetPh, factoryTempC, boxes: 1,
    brinedAt: brined,
    plannedShipAt: new Date(brined.getTime() + plan.daysAfterBrining * DAY),
    stage: "factory",
    status: "normal",
  }).run();
  revalidatePath("/", "layout");
  return { ok: true, id };
}

// ---- AI 질문 ----
const QUESTION_LIMIT_PER_HOUR = 20;
const askSchema = z.object({
  question: z.string().trim().min(2, "질문을 입력하세요.").max(1000, "질문은 1000자까지 쓸 수 있어요."),
  lotId: z.string().nullish(),
});

// 질문을 저장하고, 바로 파이썬(ai_worker/answer.py)을 실행해 고른 AI(로컬 Gemma 4 또는 Claude)에게 묻게 합니다.
export async function askQuestion(input: z.input<typeof askSchema>): Promise<Result & { id?: number }> {
  const session = await requireSession();
  const parsed = askSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { question, lotId } = parsed.data;
  if (lotId && !db.select({ id: lots.id }).from(lots).where(eq(lots.id, lotId)).get()) return { ok: false, error: "로트를 찾을 수 없어요." };

  const recent = db.select({ n: count() }).from(questions)
    .where(and(eq(questions.askedById, session.user.id), gte(questions.createdAt, new Date(Date.now() - 3_600_000)))).get()?.n ?? 0;
  if (recent >= QUESTION_LIMIT_PER_HOUR) return { ok: false, error: `질문은 1시간에 ${QUESTION_LIMIT_PER_HOUR}개까지 할 수 있어요.` };

  const context = await buildQuestionContext(lotId);
  const row = db.insert(questions).values({
    lotId: lotId ?? null, question, context, status: "pending",
    askedById: session.user.id, askedBy: session.user.name, createdAt: new Date(),
  }).returning({ id: questions.id }).get();

  if (!hasWorker()) {
    db.update(questions).set({ status: "error", error: "서버에 답변 프로그램(파이썬 환경)이 없어요.", answeredAt: new Date() }).where(eq(questions.id, row.id)).run();
  } else {
    runAnswer(row.id);
  }
  return { ok: true, id: row.id };
}

// 오류로 끝난 질문을 다시 묻기 (물어본 사람 또는 관리자)
export async function retryQuestion(id: number): Promise<Result> {
  const session = await requireSession();
  const q = db.select().from(questions).where(eq(questions.id, id)).get();
  if (!q) return { ok: false, error: "질문을 찾을 수 없어요." };
  if (q.askedById !== session.user.id && !isAdmin(session)) return { ok: false, error: "물어본 사람이나 관리자만 다시 물을 수 있어요." };
  if (q.status !== "error") return { ok: false, error: "오류로 끝난 질문만 다시 물을 수 있어요." };
  db.update(questions).set({ status: "pending", error: null, answer: null, answeredAt: null }).where(eq(questions.id, id)).run();
  runAnswer(id);
  return { ok: true };
}

// ---- AI 설정 (관리자만): 답변 엔진 고르기, Claude API 키는 암호화해서 데이터베이스에 저장 ----
const aiOptionsSchema = z.object({ engine: z.enum(["local", "claude"]), think: z.boolean() });

export async function setAiOptions(input: z.input<typeof aiOptionsSchema>): Promise<Result> {
  const session = await requireSession();
  if (!isAdmin(session)) return { ok: false, error: "관리자만 AI 설정을 바꿀 수 있어요." };
  const parsed = aiOptionsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "설정 값이 올바르지 않아요." };
  const { engine, think } = parsed.data;
  writeSetting("ai_engine", engine, session.user.name);
  writeSetting("ai_local_think", think ? "1" : "0", session.user.name);
  revalidatePath("/ai-settings");
  revalidatePath("/ask");
  revalidatePath("/lots", "layout");
  return { ok: true, message: engine === "local" ? `로컬 ${LOCAL_MODEL_LABEL}${think ? " (생각한 뒤 답)" : " (바로 답)"}로 답해요.` : "Claude로 답해요." };
}

export async function testLocalAi(): Promise<Result> {
  if (!isAdmin(await requireSession())) return { ok: false, error: "관리자만 확인할 수 있어요." };
  const s = await localStatus();
  if (!s.running) return { ok: false, error: "로컬 AI 서버(Ollama)가 꺼져 있어요." };
  if (!s.hasModel) return { ok: false, error: `Ollama는 켜져 있지만 ${LOCAL_MODEL} 모델이 없어요.` };
  return { ok: true, message: `연결됐어요. ${LOCAL_MODEL_LABEL}를 쓸 수 있어요.` };
}

const apiKeySchema = z.string().trim().regex(/^sk-ant-[A-Za-z0-9_-]{20,300}$/, "키 모양이 달라요. sk-ant- 로 시작하는 Claude API 키를 붙여 넣으세요.");

export async function setApiKey(key: string): Promise<Result> {
  const session = await requireSession();
  if (!isAdmin(session)) return { ok: false, error: "관리자만 API 키를 바꿀 수 있어요." };
  const parsed = apiKeySchema.safeParse(key);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  saveApiKey(parsed.data, session.user.name);
  const check = await checkApiKey();
  revalidatePath("/ai-settings");
  revalidatePath("/ask");
  return check.ok
    ? { ok: true, message: `저장했어요. ${check.message}` }
    : { ok: true, message: `저장했지만 확인에 실패했어요: ${check.message}` };
}

export async function testApiKey(): Promise<Result> {
  if (!isAdmin(await requireSession())) return { ok: false, error: "관리자만 확인할 수 있어요." };
  const check = await checkApiKey();
  return check.ok ? { ok: true, message: check.message } : { ok: false, error: check.message };
}

export async function removeApiKey(): Promise<Result> {
  if (!isAdmin(await requireSession())) return { ok: false, error: "관리자만 API 키를 지울 수 있어요." };
  deleteApiKey();
  revalidatePath("/ai-settings");
  revalidatePath("/ask");
  return { ok: true, message: "API 키를 지웠어요." };
}

// ---- 계정 (관리자만) ----
const ROLE_LABEL = { admin: "관리자", user: "사용자" } as const;
const NOT_ADMIN = { ok: false, error: "계정은 관리자만 관리할 수 있어요." } as const;
const userSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력하세요."),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(USERNAME_RE, "아이디는 영문 소문자·숫자·_·. 로 3~30자예요."),
  password: z.string().min(MIN_PASSWORD, `비밀번호는 ${MIN_PASSWORD}자 이상이에요.`),
  role: z.enum(["admin", "user"]),
});

// 계정 하나를 데이터베이스에 넣습니다. 실패하면 이유를 돌려줍니다.
async function insertAccount(data: z.output<typeof userSchema>, reqHeaders: Headers): Promise<string | null> {
  const { name, username, password, role } = data;
  try {
    // 로그인은 아이디로 합니다. 이메일은 로그인 시스템에 꼭 있어야 해서 아이디로 채워 둡니다.
    await auth.api.createUser({
      body: { name, password, email: `${username}@kimchi.local`, role, data: { username, displayUsername: username } },
      headers: reqHeaders,
    });
    return null;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return /exist|unique/i.test(msg) ? "이미 있는 아이디예요." : "계정을 만들지 못했어요.";
  }
}

// 계정이 바뀌면 서버의 명단 엑셀(data/users.xlsx)도 다시 저장합니다. 엑셀 저장이 실패해도 계정 작업은 그대로 둡니다.
async function saveRoster(logs: RosterLog[], by: string) {
  try {
    await syncUserRoster(logs, by);
    return "";
  } catch (e) {
    console.error("[명단 엑셀] 저장 실패:", e);
    return " (명단 엑셀은 저장하지 못했어요)";
  }
}

export async function createAccount(input: z.input<typeof userSchema>): Promise<Result> {
  const session = await requireSession();
  if (!isAdmin(session)) return NOT_ADMIN;
  const parsed = userSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const error = await insertAccount(parsed.data, await headers());
  if (error) return { ok: false, error };
  const { name, username, role } = parsed.data;
  const warn = await saveRoster([{ action: "만듦", name, username, role }], session.user.name);
  revalidatePath("/accounts");
  revalidatePath("/users");
  return { ok: true, message: `${name} ${ROLE_LABEL[role]} 계정을 만들었어요.${warn}` };
}

// 사용자 등록 화면: 파일이나 붙여넣기로 받은 여러 명을 사용자(user) 역할로 한꺼번에 만듭니다.

export async function createUsersBulk(rows: BulkRow[]): Promise<BulkResult> {
  const session = await requireSession();
  if (!isAdmin(session)) return NOT_ADMIN;
  if (!Array.isArray(rows) || rows.length === 0) return { ok: false, error: "등록할 사용자가 없어요." };
  if (rows.length > BULK_LIMIT) return { ok: false, error: `한 번에 ${BULK_LIMIT}명까지 등록할 수 있어요.` };
  const reqHeaders = await headers();
  const seen = new Set<string>();
  const results: BulkRowResult[] = [];
  for (const row of rows) {
    const parsed = userSchema.safeParse({ ...row, role: "user" });
    const username = parsed.success ? parsed.data.username : String(row?.username ?? "");
    const name = String(row?.name ?? "");
    if (!parsed.success) { results.push({ username, name, error: parsed.error.issues[0].message }); continue; }
    if (seen.has(username)) { results.push({ username, name, error: "명단 안에서 아이디가 겹쳐요." }); continue; }
    seen.add(username);
    results.push({ username, name: parsed.data.name, error: await insertAccount(parsed.data, reqHeaders) });
  }
  const warn = await saveRoster(
    results.map((r) => (r.error ? { action: "실패", name: r.name, username: r.username, note: r.error } : { action: "만듦", name: r.name, username: r.username, role: "user" })),
    session.user.name,
  );
  revalidatePath("/accounts");
  revalidatePath("/users");
  return { ok: true, results, warning: warn.trim() || undefined };
}

export async function resetPassword(userId: string, newPassword: string): Promise<Result> {
  if (!isAdmin(await requireSession())) return NOT_ADMIN;
  if (newPassword.length < MIN_PASSWORD) return { ok: false, error: `비밀번호는 ${MIN_PASSWORD}자 이상이에요.` };
  await auth.api.setUserPassword({ body: { userId, newPassword }, headers: await headers() });
  return { ok: true };
}

export async function removeAccount(userId: string): Promise<Result> {
  const session = await requireSession();
  if (!isAdmin(session)) return NOT_ADMIN;
  if (session.user.id === userId) return { ok: false, error: "지금 로그인한 계정은 지울 수 없어요." };
  const target = sqlite.prepare("select name, username, role from user where id = ?").get(userId) as { name: string; username: string | null; role: string | null } | undefined;
  await auth.api.removeUser({ body: { userId }, headers: await headers() });
  const warn = await saveRoster(target ? [{ action: "지움", name: target.name, username: target.username ?? "", role: target.role ?? undefined }] : [], session.user.name);
  revalidatePath("/accounts");
  revalidatePath("/users");
  return { ok: true, message: warn ? `계정을 지웠어요.${warn}` : undefined };
}
