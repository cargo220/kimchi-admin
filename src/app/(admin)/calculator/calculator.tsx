"use client";

import { useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, useFieldArray, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { createLot } from "../actions";
import type { Route } from "@/lib/db/schema";
import { phCurve, reverseShipment, riskCheck, RIPE_RANGE, type TempSpan } from "@/lib/ripening";
import { fmtDate, fmtPh, MODE_LABEL } from "@/lib/format";
import { RipenessBadge } from "@/components/status";
import { PhChart } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

const num = (min: number, max: number) => z.number({ error: "숫자를 입력하세요." }).min(min).max(max);
const schema = z.object({
  routeId: z.string(),
  targetPh: num(RIPE_RANGE.min, RIPE_RANGE.max),
  factoryTempC: num(-2, 15),
  segments: z.array(z.object({ label: z.string(), days: num(0, 90), tempC: num(-5, 30), land: z.boolean().optional() })),
  landRiseC: num(0, 20),
  delayDays: num(0, 60),
  brinedAt: z.string(),
  containerId: z.string(),
  slot: z.number(),
});
type FormValues = z.infer<typeof schema>;

const today = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

export type ContainerChoice = { id: string; name: string; routeId: string; freeSlots: number[] };

export function Calculator({ routes, containers }: { routes: Route[]; containers: ContainerChoice[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const first = routes.find((r) => r.id === "la-sea") ?? routes[0];
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: {
      routeId: first.id, targetPh: 4.4, factoryTempC: 5, segments: first.segments,
      landRiseC: 3.5, delayDays: 6, brinedAt: today(),
      containerId: containers.find((c) => c.freeSlots.length)?.id ?? containers[0]?.id ?? "",
      slot: containers.find((c) => c.freeSlots.length)?.freeSlots[0] ?? 0,
    },
  });
  const { fields, replace } = useFieldArray({ control: form.control, name: "segments" });
  const v = useWatch({ control: form.control }) as FormValues;

  const result = useMemo(() => {
    const parsed = schema.safeParse(v);
    if (!parsed.success) return null;
    const { segments, targetPh, factoryTempC, landRiseC, delayDays } = parsed.data;
    const plan = reverseShipment({ targetPh, transport: segments, factoryTempC });
    const main = segments.find((s) => !s.land) ?? segments[0];
    const risk = riskCheck(plan.shipPh, segments, { landRiseC, delay: { days: delayDays, tempC: main?.tempC ?? 0, label: "지연" } });
    const factorySpan: TempSpan = { days: plan.daysAfterBrining, tempC: factoryTempC, label: "공장 숙성" };
    const worstSegs = segments.map((s) => (s.land ? { ...s, tempC: s.tempC + landRiseC } : s));
    const shipDate = new Date(new Date(parsed.data.brinedAt).getTime() + plan.daysAfterBrining * 86_400_000);
    return {
      plan, risk, shipDate,
      curves: plan.tooLate ? [] : [
        { key: "plan", label: "계획", points: phCurve([factorySpan, ...segments]) },
        { key: "worst", label: "최악 조건", points: phCurve([factorySpan, ...worstSegs, { days: delayDays, tempC: main?.tempC ?? 0 }]), dashed: true },
      ],
      shipDay: plan.daysAfterBrining,
    };
  }, [v]);

  function onRouteChange(id: string) {
    const r = routes.find((x) => x.id === id);
    if (!r) return;
    form.setValue("routeId", id);
    replace(r.segments);
  }

  function register() {
    if (!result || result.plan.tooLate) return;
    start(async () => {
      const res = await createLot({ routeId: v.routeId, targetPh: v.targetPh, factoryTempC: v.factoryTempC, brinedAt: v.brinedAt, containerId: v.containerId, slot: v.slot });
      if (res.ok && res.id) {
        toast.success(`${res.id} 로트를 등록했어요.`);
        router.push(`/lots/${res.id}`);
      } else if (!res.ok) toast.error(res.error);
    });
  }

  const edited = JSON.stringify(v.segments) !== JSON.stringify(routes.find((r) => r.id === v.routeId)?.segments);
  // 등록할 컨테이너: 같은 배를 타므로 목적지가 같아야 하고, 빈 칸이 있어야 합니다.
  const box = containers.find((c) => c.id === v.containerId);
  const boxRoute = routes.find((r) => r.id === box?.routeId);
  const placeProblem = !box
    ? "컨테이너가 없어요."
    : box.freeSlots.length === 0
      ? `${box.name}에는 빈 칸이 없어요.`
      : box.routeId !== v.routeId
        ? `${box.name}는 ${boxRoute?.name ?? "다른 목적지"}로 가요. 목적지를 맞추거나 다른 컨테이너를 고르세요.`
        : !box.freeSlots.includes(v.slot)
          ? "빈 칸을 고르세요."
          : null;

  return (
    <div className="grid items-start gap-10 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <section>
        <div className="border-b pb-3"><h2 className="text-lg font-semibold">조건</h2></div>
        <div className="pt-4 space-y-5">
          <Field>
            <FieldLabel>목적지와 운송 방법</FieldLabel>
            <Select value={v.routeId} onValueChange={onRouteChange}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {routes.map((r) => (
                  <SelectItem key={r.id} value={r.id}>{r.name} {MODE_LABEL[r.mode]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium">운송 구간</span>
              {edited && (
                <button type="button" className="text-xs text-primary hover:underline" onClick={() => onRouteChange(v.routeId)}>기본값으로</button>
              )}
            </div>
            <div className="overflow-hidden rounded-lg border">
              <div className="grid grid-cols-[1fr_76px_76px] gap-2 bg-muted px-3 py-1.5 text-xs text-muted-foreground">
                <span>구간</span><span>일수</span><span>온도 ℃</span>
              </div>
              {fields.map((f, i) => (
                <div key={f.id} className="grid grid-cols-[1fr_76px_76px] items-center gap-2 border-t px-3 py-1.5">
                  <span className="text-sm">{f.label}{f.land && <span className="ml-1 text-xs text-muted-foreground">(육상)</span>}</span>
                  <Input type="number" step="0.5" aria-label={`${f.label} 일수`} className="h-8" {...form.register(`segments.${i}.days`, { valueAsNumber: true })} />
                  <Input type="number" step="0.5" aria-label={`${f.label} 온도`} className="h-8" {...form.register(`segments.${i}.tempC`, { valueAsNumber: true })} />
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field>
              <FieldLabel htmlFor="targetPh">소비일 목표 pH</FieldLabel>
              <Input id="targetPh" type="number" step="0.01" {...form.register("targetPh", { valueAsNumber: true })} />
              <FieldDescription>적숙 {RIPE_RANGE.min}~{RIPE_RANGE.max}</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="factoryTempC">공장 숙성 온도 ℃</FieldLabel>
              <Input id="factoryTempC" type="number" step="0.5" {...form.register("factoryTempC", { valueAsNumber: true })} />
            </Field>
          </div>

          <div className="rounded-lg bg-muted/60 p-3">
            <p className="mb-2 text-sm font-medium">위험 평가 (최악 조건)</p>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor="landRiseC" className="text-xs">육상 구간 온도 상승 ℃</FieldLabel>
                <Input id="landRiseC" type="number" step="0.5" {...form.register("landRiseC", { valueAsNumber: true })} />
              </Field>
              <Field>
                <FieldLabel htmlFor="delayDays" className="text-xs">선박 지연 일수</FieldLabel>
                <Input id="delayDays" type="number" step="1" {...form.register("delayDays", { valueAsNumber: true })} />
              </Field>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t pt-4">
            <Field>
              <FieldLabel htmlFor="brinedAt">담금일</FieldLabel>
              <Input id="brinedAt" type="date" {...form.register("brinedAt")} />
            </Field>
            <Field>
              <FieldLabel>컨테이너와 칸</FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                <Select
                  value={v.containerId}
                  onValueChange={(id) => {
                    form.setValue("containerId", id);
                    form.setValue("slot", containers.find((c) => c.id === id)?.freeSlots[0] ?? 0);
                  }}
                >
                  <SelectTrigger className="w-full" aria-label="컨테이너"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {containers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={String(v.slot)} onValueChange={(s) => form.setValue("slot", Number(s))} disabled={!box?.freeSlots.length}>
                  <SelectTrigger className="w-full" aria-label="칸"><SelectValue placeholder="빈 칸 없음" /></SelectTrigger>
                  <SelectContent>
                    {box?.freeSlots.map((s) => <SelectItem key={s} value={String(s)}>{s}번 칸 ({box.id}-{s})</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </Field>
          </div>
          {placeProblem && <p className="text-xs text-warn">{placeProblem}</p>}
          {edited && <p className="text-xs text-muted-foreground">로트 등록은 경로의 기본 구간으로 저장돼요. 바꾼 구간 값은 계산에만 쓰여요.</p>}
          <Button className="w-full" onClick={register} disabled={!result || result.plan.tooLate || pending || !!placeProblem}>
            {pending ? "등록 중…" : "이 조건으로 로트 등록"}
          </Button>
        </div>
      </section>

      <div className="space-y-10">
        {!result && (
          <Alert><AlertDescription>입력값을 확인하세요. 목표 pH는 {RIPE_RANGE.min}~{RIPE_RANGE.max} 사이여야 해요.</AlertDescription></Alert>
        )}
        {result?.plan.tooLate && (
          <Alert variant="destructive">
            <AlertTriangle />
            <AlertTitle>이 조건으로는 맞출 수 없어요</AlertTitle>
            <AlertDescription>
              운송 중에 너무 많이 익어서, 담그자마자(pH 5.8) 보내도 소비일에는 목표보다 낮아져요.
              필요한 출하 pH가 {fmtPh(result.plan.shipPh)}예요. 운송 온도를 낮추거나 항공으로 바꾸세요.
            </AlertDescription>
          </Alert>
        )}
        {result && !result.plan.tooLate && (
          <>
            <section>
              <div className="grid gap-6 border-y py-4 sm:grid-cols-3">
                <div>
                  <p className="text-sm text-muted-foreground">출하할 때 맞출 pH</p>
                  <p className="mt-1 text-5xl font-semibold tracking-tight tabular-nums">{fmtPh(result.plan.shipPh)}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">담근 뒤 출하까지</p>
                  <p className="mt-1 text-3xl font-semibold tabular-nums">{result.shipDay.toFixed(1)}일</p>
                  <p className="text-xs text-muted-foreground">출하일 {fmtDate(result.shipDate)}</p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">출하부터 소비까지</p>
                  <p className="mt-1 text-3xl font-semibold tabular-nums">{result.plan.transportDays.toFixed(1)}일</p>
                </div>
              </div>
            </section>

            <section>
              <div className="border-b pb-3">
                <h2 className="flex flex-wrap items-center gap-3 text-lg font-semibold">
                  최악 조건에서 소비 시점 pH {fmtPh(result.risk.ph)}
                  <RipenessBadge status={result.risk.status} />
                </h2>
                <p className="text-sm text-muted-foreground">
                  육상 구간 +{v.landRiseC}℃, 선박 {v.delayDays}일 지연일 때.
                  {result.risk.status === "over" && " 이 경로는 지연이 생기면 바로 과숙이 되므로 운송 중 알림을 꼭 확인하세요."}
                </p>
              </div>
              <div className="pt-4">
                <PhChart curves={result.curves} markers={[{ day: result.shipDay, label: "출하" }]} />
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
