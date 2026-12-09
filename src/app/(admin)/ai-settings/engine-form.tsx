"use client";

// 답변 엔진 고르기 (관리자만): 이 서버의 로컬 모델(무료) 또는 Claude(유료, API 키 필요)
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Cpu, Cloud } from "lucide-react";
import { setAiOptions, testLocalAi } from "../actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Engine = "local" | "claude";

export function EngineForm({ engine, think, localLabel }: { engine: Engine; think: boolean; localLabel: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sel, setSel] = useState<Engine>(engine);
  const [thinkSel, setThinkSel] = useState(think);
  const dirty = sel !== engine || thinkSel !== think;

  function save() {
    start(async () => {
      const res = await setAiOptions({ engine: sel, think: thinkSel });
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(res.message ?? "저장했어요.");
      router.refresh();
    });
  }

  function test() {
    start(async () => {
      const res = await testLocalAi();
      if (res.ok) toast.success(res.message ?? "연결됐어요.");
      else toast.error(res.error);
    });
  }

  const choices = [
    { id: "local" as const, icon: Cpu, title: `로컬 ${localLabel}`, desc: "이 서버의 그래픽카드로 답해요. 요금이 없고 API 키도 필요 없어요." },
    { id: "claude" as const, icon: Cloud, title: "Claude", desc: "Anthropic 서버에 물어요. 더 자세하지만 질문마다 요금이 들고 API 키가 필요해요." },
  ];

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="답변 엔진" className="grid gap-3 sm:grid-cols-2">
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={sel === c.id}
            onClick={() => setSel(c.id)}
            className={cn(
              "flex gap-3 rounded-lg border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              sel === c.id ? "border-ripe-solid bg-ripe-bg/60" : "hover:bg-muted/60",
            )}
          >
            <c.icon className={cn("mt-0.5 size-5 shrink-0", sel === c.id ? "text-ripe" : "text-muted-foreground")} aria-hidden />
            <span className="space-y-1">
              <span className="block text-sm font-semibold">{c.title}</span>
              <span className="block text-xs leading-relaxed text-muted-foreground">{c.desc}</span>
            </span>
          </button>
        ))}
      </div>

      {sel === "local" && (
        <label className="flex items-start gap-3 rounded-lg border p-4 text-sm">
          <input type="checkbox" checked={thinkSel} onChange={(e) => setThinkSel(e.target.checked)} className="mt-0.5 size-4 accent-ripe-solid" />
          <span className="space-y-1">
            <span className="block font-medium">생각한 뒤 답하기</span>
            <span className="block text-xs leading-relaxed text-muted-foreground">
              켜면 더 정확하지만 답이 20초~3분 걸려요. 끄면 5~25초 안에 답하지만 판매 순서 같은 판단은 덜 꼼꼼해요.
            </span>
          </span>
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        <Button onClick={save} disabled={pending || !dirty}>{pending ? "처리 중…" : "저장"}</Button>
        <Button variant="outline" onClick={test} disabled={pending}>로컬 AI 연결 확인</Button>
      </div>
    </div>
  );
}
