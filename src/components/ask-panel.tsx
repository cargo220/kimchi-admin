"use client";

// AI 질문 칸: 질문을 보내면 서버가 저장하고 파이썬이 고른 AI(로컬 Gemma 4 또는 Claude)에게 묻습니다. 답이 올 때까지 몇 초마다 확인합니다.
import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { askQuestion, retryQuestion } from "@/app/(admin)/actions";
import type { QuestionView } from "@/lib/ai-questions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const POLL_MS = 2_500;
const ALL = "__all__";

function ago(t: number, now: number) {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "방금";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}시간 전` : `${Math.floor(h / 24)}일 전`;
}

function modelLabel(model: string | null) {
  if (!model) return null;
  if (model.startsWith("claude")) return "Claude";
  if (model.startsWith("gemma4")) return "Gemma 4 · 로컬";
  return model;
}

export function AskPanel({
  initial, lots, fixedLotId, userId, isAdmin, ai, compact = false,
}: {
  initial: QuestionView[];
  lots?: { id: string; label: string }[];
  fixedLotId?: string;
  userId: string;
  isAdmin: boolean;
  ai: { engine: "local" | "claude"; think: boolean; ready: boolean };
  compact?: boolean;
}) {
  const [items, setItems] = useState(initial);
  const [text, setText] = useState("");
  const [lotId, setLotId] = useState<string>(fixedLotId ?? ALL);
  const [pending, start] = useTransition();
  const [now, setNow] = useState(() => initial[0]?.createdAt ?? 0);

  const refresh = useCallback(async () => {
    const url = `/api/questions${fixedLotId ? `?lotId=${encodeURIComponent(fixedLotId)}&limit=10` : ""}`;
    const res = await fetch(url, { cache: "no-store" });
    if (res.ok) setItems(((await res.json()) as { questions: QuestionView[] }).questions);
    setNow(Date.now());
  }, [fixedLotId]);

  // 답을 기다리는 질문이 있는 동안만 몇 초마다 확인
  const waiting = items.some((q) => q.status === "pending" || q.status === "answering");
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [waiting, refresh]);

  function submit() {
    const question = text.trim();
    if (question.length < 2) return;
    start(async () => {
      const res = await askQuestion({ question, lotId: lotId === ALL ? null : lotId });
      if (!res.ok) { toast.error(res.error); return; }
      setText("");
      await refresh();
    });
  }

  function retry(id: number) {
    start(async () => {
      const res = await retryQuestion(id);
      if (!res.ok) toast.error(res.error);
      await refresh();
    });
  }

  return (
    <div className="space-y-6">
      {!ai.ready && (
        <p className="rounded-md bg-warn-bg px-3 py-2 text-sm text-warn">
          {ai.engine === "local"
            ? "지금 로컬 AI 서버가 꺼져 있거나 모델이 없어서, 질문은 저장되지만 답변은 오류로 끝나요."
            : "아직 Claude API 키가 없어서, 질문은 저장되지만 답변은 오류로 끝나요."}{" "}
          {isAdmin
            ? <Link href="/ai-settings" className="font-medium underline underline-offset-2">AI 설정 열기</Link>
            : "관리자가 「AI 설정」을 고치면 「다시 묻기」로 답을 받을 수 있어요."}
        </p>
      )}

      <div className="space-y-3">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }}
          rows={compact ? 2 : 3}
          maxLength={1000}
          placeholder={fixedLotId ? `${fixedLotId} 로트에 대해 물어보세요. 예: 출하를 앞당겨야 할까요?` : "예: 과숙 위험인 로트가 어디예요? 무엇부터 처리할까요?"}
          aria-label="질문"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          {!fixedLotId && lots ? (
            <Select value={lotId} onValueChange={setLotId}>
              <SelectTrigger className="w-56" aria-label="질문할 로트"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>진행 중 로트 전체</SelectItem>
                {lots.map((l) => <SelectItem key={l.id} value={l.id}>{l.label}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : <span className="text-xs text-muted-foreground">이 로트의 데이터를 함께 보내요.</span>}
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-muted-foreground sm:inline">Ctrl + Enter로 보내기</span>
            <Button onClick={submit} disabled={pending || text.trim().length < 2}>{pending ? "보내는 중…" : "질문하기"}</Button>
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">아직 질문이 없어요.</p>
      ) : (
        <ol className="divide-y border-y">
          {items.map((q) => (
            <li key={q.id} className="space-y-2 py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="text-sm font-medium text-pretty">{q.question}</p>
                <span className="flex shrink-0 gap-3 text-xs text-muted-foreground">
                  {!fixedLotId && (q.lotId ? <Link href={`/lots/${q.lotId}`} className="hover:underline">{q.lotId}</Link> : <span>전체</span>)}
                  <span>{q.askedBy}</span>
                  <span className="tabular-nums">{now ? ago(q.createdAt, now) : ""}</span>
                </span>
              </div>
              {q.status === "answered" && (
                <div className="space-y-1">
                  <div className="border-l-2 border-ripe-solid/60 pl-3 text-sm leading-relaxed whitespace-pre-wrap text-foreground/90">{q.answer}</div>
                  {modelLabel(q.model) && <p className="pl-3 text-xs text-muted-foreground">{modelLabel(q.model)}</p>}
                </div>
              )}
              {(q.status === "pending" || q.status === "answering") && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="relative flex size-2" aria-hidden>
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-under-solid opacity-60 motion-reduce:hidden" />
                    <span className="relative inline-flex size-2 rounded-full bg-under-solid" />
                  </span>
                  {q.status === "pending"
                    ? "질문을 보냈어요. 곧 답을 쓰기 시작해요."
                    : ai.engine === "local"
                      ? ai.think ? "로컬 AI가 생각하고 있어요… 길면 2~3분 걸려요." : "로컬 AI가 답을 쓰고 있어요…"
                      : "Claude가 답을 쓰고 있어요…"}
                </p>
              )}
              {q.status === "error" && (
                <div className={cn("flex flex-wrap items-center justify-between gap-2 text-sm text-destructive")}>
                  <span>{q.error ?? "답변을 받지 못했어요."}</span>
                  {(q.askedById === userId || isAdmin) && (
                    <Button variant="outline" size="sm" onClick={() => retry(q.id)} disabled={pending}>다시 묻기</Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
