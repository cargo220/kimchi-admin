import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

// 운송 구간 하나: 이름, 일수, 온도, 육상 여부(위험 평가 때 온도 상승을 더함)
export type Segment = { label: string; days: number; tempC: number; land?: boolean };

// 목적지별 운송 경로
export const routes = sqliteTable("routes", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  mode: text("mode", { enum: ["sea", "air"] }).notNull(),
  segments: text("segments", { mode: "json" }).$type<Segment[]>().notNull(),
});

// 로트 = 한 번에 담가 함께 출하하는 김치 묶음
export const lots = sqliteTable("lots", {
  id: text("id").primaryKey(),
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
});

export const devices = sqliteTable("devices", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind", {
    enum: ["sensor", "gateway", "rfid-reader", "scan-pc", "ship-receiver"],
  }).notNull(),
  location: text("location").notNull(),
  lotId: text("lot_id").references(() => lots.id),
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

export type Route = typeof routes.$inferSelect;
export type Lot = typeof lots.$inferSelect;
export type Device = typeof devices.$inferSelect;
export type Alert = typeof alerts.$inferSelect;
