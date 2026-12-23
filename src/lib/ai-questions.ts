// AI 질문: 질문을 저장할 때 함께 보낼 로트 데이터를 만들고, 파이썬(ai_worker/answer.py)을 실행합니다.
// 답은 이 서버의 로컬 모델(Ollama의 Gemma 4) 또는 Claude가 써요. 관리자가 「AI 설정」에서 고릅니다.
import "server-only";
import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { desc, eq } from "drizzle-orm";
import { db } from "./db/client";
import { DB_FILE } from "./db/connection";
import { questions, type Question } from "./db/schema";
import { getAlerts, getDevices, getLotRows, sensorReadings, type LotRow } from "./queries";
import { fmtAgo, fmtDate, fmtDateTime, fmtPh, ALERT_KIND_LABEL, DECISION_LABEL, DEVICE_KIND_LABEL, LOT_STATUS_LABEL, MODE_LABEL, RIPENESS_LABEL, SENSOR_STATUS } from "./format";
import { RIPE_RANGE } from "./ripening";
import { aiOptions, apiKeyInfo, readApiKey, type AiEngine } from "./settings";

const WORKER_DIR = path.join(process.cwd(), "ai_worker");
const PYTHON = path.join(WORKER_DIR, ".venv", "bin", "python");
const SCRIPT = path.join(WORKER_DIR, "answer.py");

// 로컬 모델: 이 PC에서만 접속되는 Ollama (127.0.0.1)
export const LOCAL_MODEL = "gemma4:26b";
export const LOCAL_MODEL_LABEL = "Gemma 4 26B";
const OLLAMA_URL = "http://127.0.0.1:11434";

export type LocalStatus = { running: boolean; hasModel: boolean };

// Ollama가 켜져 있는지, 모델을 받아 뒀는지 (1.5초 안에 답이 없으면 꺼진 것으로 봄)
export async function localStatus(): Promise<LocalStatus> {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`, { cache: "no-store", signal: AbortSignal.timeout(1500) });
    if (!res.ok) return { running: false, hasModel: false };
    const { models = [] } = (await res.json()) as { models?: { name: string }[] };
    return { running: true, hasModel: models.some((m) => m.name === LOCAL_MODEL) };
  } catch {
    return { running: false, hasModel: false };
  }
}

export const hasWorker = () => existsSync(PYTHON) && existsSync(SCRIPT);

export type AiReady = { engine: AiEngine; think: boolean; python: boolean; ready: boolean; local: LocalStatus; key: boolean };

// 지금 고른 엔진으로 답을 받을 수 있는지 (키 값은 화면에 보내지 않음)
export async function aiReady(): Promise<AiReady> {
  const { engine, think } = aiOptions();
  const python = hasWorker();
  const info = apiKeyInfo();
  const key = info.set && info.readable;
  const local = await localStatus();
  const ready = python && (engine === "local" ? local.running && local.hasModel : key);
  return { engine, think, python, ready, local, key };
}

// 파이썬에 넘길 환경: 데이터베이스 위치, 고른 엔진, (Claude일 때만) 데이터베이스에서 꺼낸 API 키. 사이트의 다른 비밀 값은 넘기지 않음
function workerEnv(): NodeJS.ProcessEnv {
  const { engine, think } = aiOptions();
  const key = engine === "claude" ? readApiKey() : null;
  return {
    NODE_ENV: process.env.NODE_ENV,
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    HOME: process.env.HOME ?? "",
    LANG: "C.UTF-8",
    KIMCHI_DB: DB_FILE,
    AI_ENGINE: engine,
    AI_LOCAL_MODEL: LOCAL_MODEL,
    AI_LOCAL_THINK: think ? "1" : "0",
    OLLAMA_URL,
    ...(key ? { ANTHROPIC_API_KEY: key } : {}),
  };
}

// 「AI 설정」의 Claude 연결 확인: 파이썬이 그 키로 모델 정보를 읽어 봄 (요금 없음)
export function checkApiKey(): Promise<{ ok: boolean; message: string }> {
  if (!existsSync(PYTHON)) return Promise.resolve({ ok: false, message: "서버에 파이썬 환경이 없어요." });
  const key = readApiKey();
  const env = { ...workerEnv(), ...(key ? { ANTHROPIC_API_KEY: key } : {}) };
  return new Promise((resolve) => {
    execFile(PYTHON, [SCRIPT, "--check"], { cwd: WORKER_DIR, env, timeout: 30_000 }, (_err, stdout) => {
      try {
        resolve(JSON.parse(stdout.trim().split("\n").pop() ?? "") as { ok: boolean; message: string });
      } catch {
        resolve({ ok: false, message: "확인 프로그램이 응답하지 않았어요." });
      }
    });
  });
}

// 질문 번호를 주고 파이썬을 따로 실행합니다. 사이트는 기다리지 않고, 화면이 몇 초마다 답을 확인합니다.
export function runAnswer(id: number) {
  const child = spawn(PYTHON, [SCRIPT, String(id)], {
    cwd: WORKER_DIR,
    env: workerEnv(),
    detached: true,
    stdio: "ignore",
  });
  child.on("error", (e) => {
    console.error("[AI 질문] 파이썬을 실행하지 못했어요:", e.message);
    db.update(questions).set({ status: "error", error: "답변 프로그램을 실행하지 못했어요.", answeredAt: new Date() }).where(eq(questions.id, id)).run();
  });
  child.unref();
}

function lotLines(r: LotRow) {
  const where = r.containerId ? `컨테이너 ${r.containerId} ${r.slot}번 칸, ` : "";
  const delay = r.estimate.delayDays > 0 ? ` (배 ${Math.round(r.estimate.delayDays)}일 지연)` : "";
  const ship = r.shippedAt
    ? `출하 완료 ${fmtDate(r.shippedAt)} (이미 출하돼서 출하 일정은 바꿀 수 없음)`
    : `출하 예정 ${fmtDate(r.plannedShipAt)} (아직 공장에 있음)`;
  return [
    `[로트 ${r.id}] ${where}${r.route.name} ${MODE_LABEL[r.route.mode]}, 지금 ${r.estimate.currentLabel}${delay}`,
    `- 담금 ${fmtDate(r.brinedAt)}, ${ship}, 소비 예정 ${fmtDate(r.estimate.consumeAt)}`,
    `- 목표 pH ${fmtPh(r.targetPh)}, 현재 pH(추정) ${fmtPh(r.estimate.phNow)}, 소비 때 pH(예측) ${fmtPh(r.estimate.phAtConsume)}: ${RIPENESS_LABEL[r.estimate.status]}`,
    `- 처리 상태: ${LOT_STATUS_LABEL[r.status]}${r.note ? `, 메모: ${r.note}` : ""}`,
  ];
}

// 판매 순서는 모델에게 맡기지 않고 사이트가 계산합니다: 소비 때 pH가 낮은(더 익을) 로트부터
export const byPh = (a: LotRow, b: LotRow) => a.estimate.phAtConsume - b.estimate.phAtConsume || a.id.localeCompare(b.id, "ko", { numeric: true });
const phTag = (r: LotRow) => `${r.id} ${fmtPh(r.estimate.phAtConsume)}${r.estimate.status === "ripe" ? "" : ` ${RIPENESS_LABEL[r.estimate.status]}`}`;

function salesOrderLines(rows: LotRow[]) {
  const groups = new Map<string, LotRow[]>();
  for (const r of rows) {
    const k = r.containerId ? `c:${r.containerId}` : `r:${r.route.id}:${fmtDate(r.estimate.consumeAt)}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.values()]
    .map((g) => ({ g: [...g].sort(byPh), first: Math.min(...g.map((r) => r.estimate.consumeAt.getTime())) }))
    .sort((a, b) => a.first - b.first)
    .map(({ g, first }) => {
      const r0 = g[0];
      const name = r0.containerId ? `컨테이너 ${r0.containerId}` : "컨테이너 없음";
      return `- ${name} (${r0.route.name} ${MODE_LABEL[r0.route.mode]}, 소비 예정 ${fmtDate(first)}): ${g.map(phTag).join(" → ")}`;
    });
}


// 최근 온도 요약: 센서 기록(저장분 + InfluxDB 1시간 평균)에서 최근 48시간만 추립니다.
function tempSummaryLines(
  readings: { recordedAt: Date; tempC: number; humidity: number | null }[],
  label: string,
) {
  const since = Date.now() - 48 * 3_600_000;
  const recent = readings.filter((r) => r.recordedAt.getTime() >= since);
  if (!recent.length) return [`- ${label}: 최근 48시간 온도 기록 없음`];
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  let over = 0;
  for (const r of recent) {
    sum += r.tempC;
    if (r.tempC < min) min = r.tempC;
    if (r.tempC > max) max = r.tempC;
    if (r.tempC > 8) over++;
  }
  const avg = sum / recent.length;
  const last = recent[recent.length - 1];
  const hum = last.humidity != null ? `, 습도 ${Math.round(last.humidity)}%` : "";
  return [
    `- ${label}: 최근 48시간 ${recent.length}건, 평균 ${avg.toFixed(1)}℃, 최저 ${min.toFixed(1)}℃, 최고 ${max.toFixed(1)}℃${over ? `, 8℃ 초과 ${over}건` : ""}, 마지막 ${fmtDateTime(last.recordedAt)} ${last.tempC.toFixed(1)}℃${hum}`,
  ];
}

function deviceLines(containerIds: (string | null)[]) {
  const wanted = new Set(containerIds.filter(Boolean));
  const list = getDevices().filter((d) => d.containerId && wanted.has(d.containerId));
  if (!list.length) return ["- 없음"];
  return list.map((d) => {
    const status = d.sensorStatus ? `, 센서 상태 ${SENSOR_STATUS[d.sensorStatus]?.label ?? d.sensorStatus}` : "";
    const seen = d.lastSeenAt ? `, 마지막 신호 ${fmtAgo(d.lastSeenAt)}` : ", 신호 기록 없음";
    return `- ${d.name} (${DEVICE_KIND_LABEL[d.kind]}, 컨테이너 ${d.containerId})${status}${seen}`;
  });
}

function resolvedAlertLines(alerts: ReturnType<typeof getAlerts>, lotIds?: Set<string>) {
  const since = Date.now() - 7 * 86_400_000;
  const list = alerts
    .filter((a) => a.status === "resolved" && a.createdAt.getTime() >= since && (!lotIds || lotIds.has(a.lotId)))
    .slice(0, 10);
  if (!list.length) return ["- 없음"];
  return list.map(
    (a) => `- [${ALERT_KIND_LABEL[a.kind]}] 로트 ${a.lotId}: ${a.message}${a.decision ? ` (처리: ${DECISION_LABEL[a.decision]})` : ""}`,
  );
}

// 함께 보낼 데이터. 로트를 고르면 그 로트와 같은 컨테이너, 안 고르면 진행 중 로트 전체 요약.
// 여기에 최근 48시간 온도 요약, 장치 상태, 최근 7일 처리된 알림을 더해 AI가 센서 상황을 볼 수 있게 합니다.
export async function buildQuestionContext(lotId?: string | null) {
  const rows = (await getLotRows()).filter((r) => r.stage !== "done");
  const alerts = getAlerts();
  const openAlerts = alerts.filter((a) => a.status === "open");
  const readings = await sensorReadings();
  const head = [`기준 시각: ${fmtDateTime(Date.now())} (한국 시간)`, `적숙 pH 범위: ${RIPE_RANGE.min}~${RIPE_RANGE.max}`];
  const alertLine = (a: (typeof openAlerts)[number]) => `- [${ALERT_KIND_LABEL[a.kind]}] 로트 ${a.lotId}: ${a.message}`;

  const lot = lotId ? rows.find((r) => r.id === lotId) : undefined;
  if (lot) {
    const group = (lot.containerId ? rows.filter((r) => r.containerId === lot.containerId) : [lot]).sort(byPh);
    const related = openAlerts.filter((a) => group.some((m) => m.id === a.lotId));
    return [
      ...head,
      "",
      "질문 대상 로트:",
      ...lotLines(lot),
      ...(group.length > 1
        ? ["", `같은 컨테이너 판매 순서 (사이트가 계산, 소비 때 pH가 낮은 로트부터, 이 로트는 ${group.length}개 중 ${group.indexOf(lot) + 1}번째): ${group.map((m) => `${phTag(m)}${m.id === lot.id ? " (이 로트)" : ""}`).join(" → ")}`]
        : []),
      "",
      "최근 온도 (센서 기록 요약):",
      ...tempSummaryLines(readings.forLot(lot), lot.containerId ? `컨테이너 ${lot.containerId}` : `로트 ${lot.id}`),
      "",
      "장치 상태:",
      ...deviceLines([lot.containerId]),
      "",
      "처리하지 않은 알림:",
      ...(related.length ? related.map(alertLine) : ["- 없음"]),
      "",
      "최근 7일 처리된 알림:",
      ...resolvedAlertLines(alerts, new Set(group.map((m) => m.id))),
    ].join("\n");
  }

  const containerIds = [...new Set(rows.map((r) => r.containerId).filter(Boolean))] as string[];
  return [
    ...head,
    "",
    `진행 중 로트 ${rows.length}개:`,
    ...rows.flatMap(lotLines),
    "",
    "판매 순서 (사이트가 계산: 소비 예정일이 빠른 컨테이너부터, 같은 컨테이너 안에서는 소비 때 pH가 낮은 로트부터. 표시가 없는 로트는 적숙 예정):",
    ...salesOrderLines(rows),
    "",
    "최근 온도 (컨테이너별 센서 기록 요약):",
    ...(containerIds.length
      ? containerIds.flatMap((cid) => tempSummaryLines(readings.byContainer.get(cid) ?? [], `컨테이너 ${cid}`))
      : ["- 없음"]),
    "",
    "장치 상태:",
    ...deviceLines(containerIds),
    "",
    "처리하지 않은 알림:",
    ...(openAlerts.length ? openAlerts.map(alertLine) : ["- 없음"]),
    "",
    "최근 7일 처리된 알림:",
    ...resolvedAlertLines(alerts),
  ].join("\n");
}

export type QuestionView = Pick<Question, "id" | "lotId" | "question" | "status" | "answer" | "error" | "askedById" | "askedBy" | "model"> & {
  createdAt: number;
  answeredAt: number | null;
};

export function listQuestions({ lotId, limit = 30 }: { lotId?: string; limit?: number } = {}): QuestionView[] {
  return db.select().from(questions)
    .where(lotId ? eq(questions.lotId, lotId) : undefined)
    .orderBy(desc(questions.createdAt))
    .limit(limit)
    .all()
    .map((q) => ({
      id: q.id, lotId: q.lotId, question: q.question, status: q.status, answer: q.answer, error: q.error,
      askedById: q.askedById, askedBy: q.askedBy, model: q.model,
      createdAt: q.createdAt.getTime(), answeredAt: q.answeredAt?.getTime() ?? null,
    }));
}
