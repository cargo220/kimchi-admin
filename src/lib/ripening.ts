// 김치 출하 pH 역산기 — 발표자료(03 · pH 기준과 숙성 모델)의 수식.
//   w(T)  = exp[Ea/R · (1/278.15 − 1/(T+273.15))]   온도 T의 하루가 5℃의 며칠인지
//   Ts    = Σ (h_i/24) × w(T_i)                        5℃ 환산 저장일수
//   pH(t) = pH0 × e^(−k·Ts)
// 원본과 테스트: ~/kimchi/역산기_계산/ripening.mjs

export const PH0 = 5.8;
export const K_REF = 0.0165; // 5℃ 속도 계수 (1/일)
export const EA = 94000; // J/mol
export const R = 8.314;
export const T_REF_K = 278.15;
export const RIPE_RANGE = { min: 4.3, max: 4.5 } as const;
export const RIPE_TARGET = 4.4;

export type TempSpan = { days?: number; hours?: number; tempC: number; label?: string; land?: boolean };
export type Ripeness = "under" | "ripe" | "over";

const spanDays = (s: TempSpan) => s.days ?? (s.hours ?? 0) / 24;

export function weight(tempC: number) {
  return Math.exp((EA / R) * (1 / T_REF_K - 1 / (tempC + 273.15)));
}

export function rateAt(tempC: number) {
  return K_REF * weight(tempC);
}

export function equivalentDays(spans: TempSpan[]) {
  return spans.reduce((sum, s) => sum + spanDays(s) * weight(s.tempC), 0);
}

export function phAfter(equivDays: number, ph0 = PH0) {
  return ph0 * Math.exp(-K_REF * equivDays);
}

export function equivalentDaysBetween(phFrom: number, phTo: number) {
  return Math.log(phFrom / phTo) / K_REF;
}

export function daysToReach(targetPh: number, tempC: number, ph0 = PH0) {
  return equivalentDaysBetween(ph0, targetPh) / weight(tempC);
}

export function ripeness(ph: number): Ripeness {
  if (ph < RIPE_RANGE.min) return "over";
  if (ph > RIPE_RANGE.max) return "under";
  return "ripe";
}

// 구간을 지나며 pH가 어떻게 바뀌는지 (그래프용 점 목록)
export function phCurve(spans: TempSpan[], ph0 = PH0, stepDays = 0.25) {
  const points: { day: number; ph: number; label: string }[] = [{ day: 0, ph: ph0, label: spans[0]?.label ?? "" }];
  let day = 0;
  let equiv = 0;
  for (const s of spans) {
    const total = spanDays(s);
    const w = weight(s.tempC);
    let done = 0;
    while (done < total - 1e-9) {
      const step = Math.min(stepDays, total - done);
      done += step;
      day += step;
      equiv += step * w;
      points.push({ day: +day.toFixed(3), ph: phAfter(equiv, ph0), label: s.label ?? "" });
    }
  }
  return points;
}

// 역산: 소비일 목표 pH와 운송 구간 → 출하 pH, 담근 뒤 출하까지 일수
export function reverseShipment({
  targetPh = RIPE_TARGET,
  transport,
  factoryTempC = 5,
  ph0 = PH0,
}: {
  targetPh?: number;
  transport: TempSpan[];
  factoryTempC?: number;
  ph0?: number;
}) {
  const transportEquiv = equivalentDays(transport);
  const shipPh = targetPh * Math.exp(K_REF * transportEquiv);
  const daysAfterBrining = equivalentDaysBetween(ph0, shipPh) / weight(factoryTempC);
  const transportDays = transport.reduce((n, s) => n + spanDays(s), 0);
  return { shipPh, daysAfterBrining, transportDays, transportEquiv, tooLate: shipPh > ph0 };
}

export function forwardConsumption(shipPh: number, transport: TempSpan[]) {
  return phAfter(equivalentDays(transport), shipPh);
}

// 위험 평가: 육상 구간(land) 온도 상승과 지연을 더한 소비 시점 pH
export function riskCheck(
  shipPh: number,
  transport: TempSpan[],
  { landRiseC = 0, delay }: { landRiseC?: number; delay?: TempSpan } = {},
) {
  const worst = transport.map((s) => (s.land ? { ...s, tempC: s.tempC + landRiseC } : s));
  if (delay && spanDays(delay) > 0) worst.push(delay);
  const ph = forwardConsumption(shipPh, worst);
  return { ph, status: ripeness(ph) };
}
