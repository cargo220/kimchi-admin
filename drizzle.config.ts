import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/lib/db/schema.ts",
  dialect: "sqlite",
  dbCredentials: { url: "./data/kimchi.db" },
  // 로그인 테이블(user, session …)은 Better Auth가 관리하므로 건드리지 않음
  tablesFilter: ["routes", "lots", "devices", "temperature_readings", "rfid_scans", "ship_positions", "ph_samples", "alerts"],
});
