// 센서 데이터베이스(InfluxDB 1.x) 읽기
//
// 팀원 파이프라인: 라즈베리파이 → CSV → influx_sync.py → InfluxDB
//   measurement "dht11_sensor"
//   tags   sensor_id, gpio_bcm, physical_pin, status
//   fields temperature_c, raw_temperature_c, humidity_pct, is_valid(1/0), error
//
// 온도는 실측값(raw_temperature_c)을 씁니다. 라즈베리파이가 --room으로 보내면 temperature_c는
// 운송 구간 온도로 바꾼 값이고 실측은 raw_temperature_c에 따로 있습니다. --room 없이 보내면
// raw_temperature_c가 없고 temperature_c가 곧 실측이라 그 값을 씁니다.
// 바꾼 값(시나리오 온도)을 쓰려면 .env.local에 SENSOR_TEMP=scenario
//
// InfluxDB 1.x의 HTTP API(/query, InfluxQL)를 fetch로 바로 부르므로 따로 설치할 라이브러리가 없습니다.
// 이 파일은 서버 화면과 서버 수집기(instrumentation) 양쪽에서 씁니다.

export const influxEnabled = () => process.env.SENSOR_SOURCE === "influx";
const useRawTemp = () => process.env.SENSOR_TEMP !== "scenario";

function config() {
  return {
    url: (process.env.INFLUX_URL ?? "http://localhost:8086").replace(/\/$/, ""),
    db: process.env.INFLUX_DB ?? "dht11_db",
    measurement: process.env.INFLUX_MEASUREMENT ?? "dht11_sensor",
    user: process.env.INFLUX_USER,
    password: process.env.INFLUX_PASSWORD ?? "",
  };
}

export class InfluxError extends Error {}

type Series = { name: string; tags?: Record<string, string>; columns: string[]; values: unknown[][] };
type StatementResult = { statement_id: number; series?: Series[]; error?: string };

async function query(statements: string[]): Promise<StatementResult[]> {
  const { url, db, user, password } = config();
  const params = new URLSearchParams({ db, epoch: "ms", q: statements.join(";\n") });
  const headers: Record<string, string> = {};
  if (user) headers.Authorization = `Basic ${Buffer.from(`${user}:${password}`).toString("base64")}`;

  let res: Response;
  try {
    res = await fetch(`${url}/query?${params}`, { headers, cache: "no-store", signal: AbortSignal.timeout(3000) });
  } catch (e) {
    throw new InfluxError(`센서 데이터베이스(${url})에 연결하지 못했어요: ${(e as Error).message}`);
  }
  const json = (await res.json().catch(() => null)) as { results?: StatementResult[]; error?: string } | null;
  if (!res.ok || !json?.results) throw new InfluxError(`센서 데이터베이스 응답 오류 (HTTP ${res.status}) ${json?.error ?? ""}`.trim());
  const failed = json.results.find((r) => r.error);
  // 아직 데이터가 한 번도 안 들어와 DB가 없을 때는 빈 결과로 봅니다.
  if (failed && !/database not found/.test(failed.error!)) throw new InfluxError(`센서 데이터베이스 질의 오류: ${failed.error}`);
  return json.results;
}

// 결과 행을 { 열이름: 값 } 객체로 (그룹 태그 포함)
function rowsOf(result: StatementResult | undefined) {
  const out: Record<string, unknown>[] = [];
  for (const s of result?.series ?? []) {
    for (const v of s.values) {
      const row: Record<string, unknown> = { ...s.tags };
      s.columns.forEach((c, i) => (row[c] = v[i]));
      out.push(row);
    }
  }
  return out;
}

const SAFE_ID = /^[\w.-]{1,64}$/;
function sensorFilter(ids: string[]) {
  const safe = ids.filter((id) => SAFE_ID.test(id));
  if (!safe.length) return null;
  return `(${safe.map((id) => `"sensor_id" = '${id}'`).join(" OR ")})`;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);

export type SensorLatest = {
  sensorId: string;
  status: string | null; // 마지막 기록의 상태
  statusAt: number | null; // 마지막 기록 시각 (ms)
  error: string | null;
  gpio: string | null;
  pin: string | null;
  tempC: number | null; // 마지막 정상 측정값 (read_error 때는 직전 정상값 유지)
  humidity: number | null;
  measuredAt: number | null;
};

// 센서마다 마지막 상태와 마지막 정상 측정값
export async function latestBySensor(ids: string[]): Promise<Map<string, SensorLatest>> {
  const where = sensorFilter(ids);
  const out = new Map<string, SensorLatest>();
  if (!where) return out;
  const m = `"${config().measurement}"`;
  const [last, valid] = await query([
    `SELECT "is_valid", "error", "status", "gpio_bcm", "physical_pin" FROM ${m} WHERE ${where} AND time > now() - 30d GROUP BY "sensor_id" ORDER BY time DESC LIMIT 1`,
    `SELECT "temperature_c", "raw_temperature_c", "humidity_pct" FROM ${m} WHERE ${where} AND "is_valid" = 1 AND time > now() - 30d GROUP BY "sensor_id" ORDER BY time DESC LIMIT 1`,
  ]);
  for (const r of rowsOf(last)) {
    const id = String(r.sensor_id);
    out.set(id, {
      sensorId: id, status: str(r.status), statusAt: num(r.time), error: str(r.error), gpio: str(r.gpio_bcm), pin: str(r.physical_pin),
      tempC: null, humidity: null, measuredAt: null,
    });
  }
  for (const r of rowsOf(valid)) {
    const id = String(r.sensor_id);
    const cur = out.get(id);
    if (!cur) continue;
    cur.tempC = (useRawTemp() ? num(r.raw_temperature_c) : null) ?? num(r.temperature_c);
    cur.humidity = num(r.humidity_pct);
    cur.measuredAt = num(r.time);
  }
  return out;
}

export type SensorBucket = { sensorId: string; t: number; tempC: number; humidity: number | null };

// 구간별 평균 (pH 계산은 1시간, 실시간 그래프는 1분)
export async function bucketsBySensor(ids: string[], { since, every }: { since: number; every: "1m" | "1h" }): Promise<SensorBucket[]> {
  const where = sensorFilter(ids);
  if (!where) return [];
  const [res] = await query([
    `SELECT mean("raw_temperature_c") AS "r", mean("temperature_c") AS "t", mean("humidity_pct") AS "h" FROM "${config().measurement}" WHERE ${where} AND "is_valid" = 1 AND time >= ${Math.floor(since)}ms GROUP BY time(${every}), "sensor_id" fill(none)`,
  ]);
  return rowsOf(res).flatMap((r) => {
    const t = num(r.time);
    const tempC = (useRawTemp() ? num(r.r) : null) ?? num(r.t);
    return t !== null && tempC !== null ? [{ sensorId: String(r.sensor_id), t, tempC, humidity: num(r.h) }] : [];
  });
}
