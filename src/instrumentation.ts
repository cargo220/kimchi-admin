// 서버가 켜질 때 한 번 실행됩니다.
// SENSOR_SOURCE=influx 일 때만 센서 수집기를 시작합니다. (빌드 중에는 시작하지 않음)
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.SENSOR_SOURCE !== "influx") return;
  const { startSensorCollector } = await import("./lib/sensors/collector");
  startSensorCollector();
}
