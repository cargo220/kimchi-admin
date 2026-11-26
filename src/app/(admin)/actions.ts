"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth, isAdmin, requireSession } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { alerts, lots, routes } from "@/lib/db/schema";
import { reverseShipment, RIPE_RANGE } from "@/lib/ripening";
import { DAY } from "@/lib/lot-estimate";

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

// 출하 역산기 결과로 새 로트 등록
const newLotSchema = z.object({
  routeId: z.string().min(1),
  targetPh: z.number().min(RIPE_RANGE.min).max(RIPE_RANGE.max),
  factoryTempC: z.number().min(-2).max(15),
  brinedAt: z.string().min(1),
  boxes: z.number().int().min(1).max(10000),
});

export async function createLot(input: z.infer<typeof newLotSchema>): Promise<Result & { id?: string }> {
  await requireSession();
  const parsed = newLotSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "입력값을 확인하세요." };
  const { routeId, targetPh, factoryTempC, brinedAt, boxes } = parsed.data;
  const route = db.select().from(routes).where(eq(routes.id, routeId)).get();
  if (!route) return { ok: false, error: "경로를 찾을 수 없어요." };

  const plan = reverseShipment({ targetPh, transport: route.segments, factoryTempC });
  if (plan.tooLate) return { ok: false, error: "이 경로는 담그자마자 보내도 도착 때 과숙이에요. 경로나 온도를 바꾸세요." };

  const brined = new Date(brinedAt);
  const d = new Date();
  const prefix = `L-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}-`;
  const taken = db.select({ id: lots.id }).from(lots).all().filter((l) => l.id.startsWith(prefix)).length;
  const id = `${prefix}${String(taken + 20).padStart(2, "0")}`;

  db.insert(lots).values({
    id, routeId, targetPh, factoryTempC, boxes,
    brinedAt: brined,
    plannedShipAt: new Date(brined.getTime() + plan.daysAfterBrining * DAY),
    stage: "factory",
    status: "normal",
  }).run();
  revalidatePath("/", "layout");
  return { ok: true, id };
}

// ---- 계정 (관리자만) ----
const ROLE_LABEL = { admin: "관리자", user: "사용자" } as const;
const NOT_ADMIN = { ok: false, error: "계정은 관리자만 관리할 수 있어요." } as const;
const MIN_PASSWORD = 4; // auth-options.ts 의 minPasswordLength 와 같게
const userSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력하세요."),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.]{3,30}$/, "아이디는 영문 소문자·숫자·_·. 로 3~30자예요."),
  password: z.string().min(MIN_PASSWORD, `비밀번호는 ${MIN_PASSWORD}자 이상이에요.`),
  role: z.enum(["admin", "user"]),
});

export async function createAccount(input: z.input<typeof userSchema>): Promise<Result> {
  if (!isAdmin(await requireSession())) return NOT_ADMIN;
  const parsed = userSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { name, username, password, role } = parsed.data;
  try {
    // 로그인은 아이디로 합니다. 이메일은 로그인 시스템에 꼭 있어야 해서 아이디로 채워 둡니다.
    await auth.api.createUser({
      body: { name, password, email: `${username}@kimchi.local`, role, data: { username, displayUsername: username } },
      headers: await headers(),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return { ok: false, error: /exist|unique/i.test(msg) ? "이미 있는 아이디예요." : "계정을 만들지 못했어요." };
  }
  revalidatePath("/accounts");
  return { ok: true, message: `${name} ${ROLE_LABEL[role]} 계정을 만들었어요.` };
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
  await auth.api.removeUser({ body: { userId }, headers: await headers() });
  revalidatePath("/accounts");
  return { ok: true };
}
