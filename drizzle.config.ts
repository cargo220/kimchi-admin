import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  dialect: "sqlite",
  // KIMCHI_DB 로 다른 데이터베이스 파일(예: 시험용 복사본)을 쓸 수 있습니다.
  dbCredentials: { url: process.env.KIMCHI_DB ?? "./data/kimchi.db" },
  // 로그인 테이블(user, session …)은 Better Auth가 관리하므로 건드리지 않음
  tablesFilter: ["routes", "containers", "lots", "devices", "temperature_readings", "rfid_scans", "ship_positions", "ph_samples", "alerts", "questions", "app_settings"],
});
