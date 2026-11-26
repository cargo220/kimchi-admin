"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setLotStatus } from "../../actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { LOT_STATUS_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

type Status = keyof typeof LOT_STATUS_LABEL;
const OPTIONS: { value: Status; hint: string }[] = [
  { value: "normal", hint: "계획대로 진행" },
  { value: "expedite", hint: "덜 익어도 먼저 보냄" },
  { value: "hold", hint: "공장에서 더 두거나 출하 멈춤" },
];

export function LotActions({ lotId, status, note }: { lotId: string; status: Status; note: string }) {
  const [value, setValue] = useState<Status>(status);
  const [memo, setMemo] = useState(note);
  const [pending, start] = useTransition();
  const changed = value !== status || memo !== note;

  function save() {
    start(async () => {
      const res = await setLotStatus(lotId, value, memo);
      if (res.ok) toast.success(`${lotId}: ${LOT_STATUS_LABEL[value]}(으)로 저장했어요.`);
      else toast.error(res.error);
    });
  }

  return (
    <section>
      <div className="border-b pb-3"><h2 className="text-lg font-semibold">처리 상태 바꾸기</h2></div>
      <div className="pt-4 space-y-3">
        <div className="grid gap-2" role="radiogroup" aria-label="처리 상태">
          {OPTIONS.map((o) => (
            <button
              key={o.value}
              role="radio"
              aria-checked={value === o.value}
              onClick={() => setValue(o.value)}
              className={cn(
                "flex items-center justify-between rounded-lg border px-3 py-2 text-left text-sm",
                value === o.value ? "border-primary bg-primary/5" : "hover:bg-muted",
              )}
            >
              <span className="font-medium whitespace-nowrap">{LOT_STATUS_LABEL[o.value]}</span>
              <span className="text-right text-xs text-muted-foreground">{o.hint}</span>
            </button>
          ))}
        </div>
        <Textarea value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="메모 (예: 현지 창고 온도 1℃로 낮춤 요청)" rows={2} />
        <Button onClick={save} disabled={!changed || pending} className="w-full">
          {pending ? "저장 중…" : "저장"}
        </Button>
      </div>
    </section>
  );
}
