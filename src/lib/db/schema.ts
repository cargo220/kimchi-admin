import { sqliteTable, text, integer, real, uniqueIndex } from "drizzle-orm/sqlite-core";

// 운송 구간 하나: 이름, 일수, 온도, 육상 여부(위험 평가 때 온도 상승을 더함)
export type Segment = { label: string; days: number; tempC: number; land?: boolean };

// 목적지별 운송 경로
export const routes = sqliteTable("routes", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  mode: text("mode", { enum: ["sea", "air"] }).notNull(),
  segments: text("segments", { mode: "json" }).$type<Segment[]>().notNull(),
});

// 컨테이너: 축소 모형에서는 2개(1번, 2번), 칸마다 로트 하나씩 10칸
export const CONTAINER_SLOTS = 10;
export const containers = sqliteTable("containers", {
  id: text("id").primaryKey(), // "1", "2"
  name: text("name").notNull(),
  routeId: text("route_id").notNull().references(() => routes.id),
});

// 로트 = 한 번에 담가 함께 출하하는 김치 묶음. 축소 모형에서는 상자 하나가 로트 하나이고,
// 로트 번호는 「컨테이너-칸」(예: 2-3 = 2번 컨테이너 3번째 칸)입니다.
export const lots = sqliteTable("lots", {
  id: text("id").primaryKey(),
  containerId: text("container_id").references(() => containers.id),
  slot: integer("slot"), // 1~10
  routeId: text("route_id").notNull().references(() => routes.id),
  targetPh: real("target_ph").notNull(),
  factoryTempC: real("factory_temp_c").notNull(),
  brinedAt: integer("brined_at", { mode: "timestamp_ms" }).notNull(),
  plannedShipAt: integer("planned_ship_at", { mode: "timestamp_ms" }).notNull(),
  shippedAt: integer("shipped_at", { mode: "timestamp_ms" }),
  stage: text("stage", {
    enum: ["factory", "domestic", "sea", "customs", "warehouse", "done"],
  }).notNull(),
  status: text("status", { enum: ["normal", "hold", "expedite"] }).notNull().default("normal"),
  boxes: integer("boxes").notNull(),
  note: text("note"),
}, (t) => [uniqueIndex("lots_container_slot").on(t.containerId, t.slot)]);

export const devices = sqliteTable("devices", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", {
    enum: ["sensor", "gateway", "rfid-reader", "scan-pc", "ship-receiver"],
  }).notNull(),
  location: text("location").notNull(),
  lotId: text("lot_id").references(() => lots.id),
  // 컨테이너에 단 장치(센서·라즈베리파이)는 그 컨테이너 로트 전체의 온도로 씁니다.
  containerId: text("container_id").references(() => containers.id),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }),
  // 센서 데이터베이스(InfluxDB)의 sensor_id 태그 (예: dht11_01). 값이 있으면 실시간 센서로 봅니다.
  externalId: text("external_id").unique(),
  // 센서가 마지막으로 보낸 상태: ok, connected, reconnected, read_error, disconnected, device_error
  sensorStatus: text("sensor_status"),
});

export const temperatureReadings = sqliteTable("temperature_readings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  deviceId: text("device_id").notNull().references(() => devices.id),
  lotId: text("lot_id").references(() => lots.id),
  recordedAt: integer("recorded_at", { mode: "timestamp_ms" }).notNull(),
  tempC: real("temp_c").notNull(),
  humidity: real("humidity"), // 상대습도 %, 없으면 null
});

export const rfidScans = sqliteTable("rfid_scans", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tagId: text("tag_id").notNull(),
  lotId: text("lot_id").notNull().references(() => lots.id),
  readerId: text("reader_id").notNull().references(() => devices.id),
  point: text("point", { enum: ["출하", "선적", "하역", "입고"] }).notNull(),
  scannedAt: integer("scanned_at", { mode: "timestamp_ms" }).notNull(),
});

export const shipPositions = sqliteTable("ship_positions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  lotId: text("lot_id").notNull().references(() => lots.id),
  vessel: text("vessel").notNull(),
  recordedAt: integer("recorded_at", { mode: "timestamp_ms" }).notNull(),
  position: text("position").notNull(),
  eta: integer("eta", { mode: "timestamp_ms" }).notNull(),
  plannedEta: integer("planned_eta", { mode: "timestamp_ms" }).notNull(),
});

export const phSamples = sqliteTable("ph_samples", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  lotId: text("lot_id").notNull().references(() => lots.id),
  measuredAt: integer("measured_at", { mode: "timestamp_ms" }).notNull(),
  ph: real("ph").notNull(),
  kind: text("kind", { enum: ["출하 전", "도착 후"] }).notNull(),
});

export const alerts = sqliteTable("alerts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  lotId: text("lot_id").notNull().references(() => lots.id),
  kind: text("kind", { enum: ["delay", "temperature", "ripeness", "device"] }).notNull(),
  message: text("message").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  status: text("status", { enum: ["open", "resolved"] }).notNull().default("open"),
  decision: text("decision", { enum: ["expedite", "hold", "keep"] }),
  decidedBy: text("decided_by"),
  decidedAt: integer("decided_at", { mode: "timestamp_ms" }),
});

// AI 질문: 사이트가 질문을 저장하면 파이썬(ai_worker/answer.py)이 AI(로컬 Gemma 4 또는 Claude)에게 묻고 답을 같은 줄에 적습니다.
export const questions = sqliteTable("questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  lotId: text("lot_id").references(() => lots.id, { onDelete: "set null" }), // 없으면 전체 로트에 대한 질문
  question: text("question").notNull(),
  context: text("context").notNull(), // 질문할 때의 로트 데이터 (AI에게 함께 보냄)
  status: text("status", { enum: ["pending", "answering", "answered", "error"] }).notNull().default("pending"),
  answer: text("answer"),
  error: text("error"),
  model: text("model"),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  askedById: text("asked_by_id").notNull(),
  askedBy: text("asked_by").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  answeredAt: integer("answered_at", { mode: "timestamp_ms" }),
});

// 사이트 설정 (예: Claude API 키는 암호화해서 value 에 저장)
export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedBy: text("updated_by"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export type Route = typeof routes.$inferSelect;
export type Question = typeof questions.$inferSelect;
export type Container = typeof containers.$inferSelect;
export type Lot = typeof lots.$inferSelect;
export type Device = typeof devices.$inferSelect;
export type Alert = typeof alerts.$inferSelect;
