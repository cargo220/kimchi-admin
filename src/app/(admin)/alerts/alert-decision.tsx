"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { decideAlert } from "../actions";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { DECISION_LABEL } from "@/lib/format";

type Decision = keyof typeof DECISION_LABEL;

export function AlertDecision({ alertId, shipped }: { alertId: number; shipped: boolean }) {
  const [pending, start] = useTransition();
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<Decision | null>(null);

  // 이미 출발한 로트는 출하를 앞당길 수 없으므로 보류·유지만 의미가 있음
  const options: Decision[] = shipped ? ["keep", "hold"] : ["expedite", "hold", "keep"];

  function confirm(decision: Decision) {
    start(async () => {
      const res = await decideAlert(alertId, decision, note.trim() || undefined);
      if (res.ok) {
        toast.success(`${DECISION_LABEL[decision]}(으)로 처리했어요.`);
        setOpen(null);
        setNote("");
      } else toast.error(res.error);
    });
  }

  return (
    <div className="flex flex-wrap items-start gap-2 md:flex-col md:items-stretch">
      {options.map((d) => (
        <Dialog key={d} open={open === d} onOpenChange={(o) => setOpen(o ? d : null)}>
          <DialogTrigger asChild>
            <Button variant={d === "keep" ? "outline" : d === "hold" ? "secondary" : "default"} className="min-w-28">
              {shipped && d === "hold" ? "현지 보관 요청" : DECISION_LABEL[d]}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{shipped && d === "hold" ? "현지 보관 요청" : DECISION_LABEL[d]}(으)로 처리할까요?</DialogTitle>
              <DialogDescription>
                처리하면 알림이 닫히고 로트 상태가 바뀌어요. 누가 언제 처리했는지 기록에 남아요.
              </DialogDescription>
            </DialogHeader>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="메모 (선택)" rows={3} />
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">취소</Button></DialogClose>
              <Button onClick={() => confirm(d)} disabled={pending}>{pending ? "처리 중…" : "처리"}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ))}
    </div>
  );
}
