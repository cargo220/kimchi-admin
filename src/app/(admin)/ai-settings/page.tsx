import type { Metadata } from "next";
import { count, like, notLike, sum } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { questions } from "@/lib/db/schema";
import { apiKeyInfo } from "@/lib/settings";
import { aiReady, LOCAL_MODEL, LOCAL_MODEL_LABEL } from "@/lib/ai-questions";
import { fmtDateTime } from "@/lib/format";
import { PageHeader, SectionHeader } from "@/components/status";
import { ApiKeyForm } from "./api-key-form";
import { EngineForm } from "./engine-form";

export const metadata: Metadata = { title: "AI 설정" };
export const dynamic = "force-dynamic";

// Claude Opus 5.5 요금 (100만 토큰당, 미국 달러): 입력 4, 출력 20
const PRICE_IN = 4 / 1_000_000;
const PRICE_OUT = 20 / 1_000_000;

function usageWhere(claude: boolean) {
  return db.select({ total: count(), inTok: sum(questions.inputTokens), outTok: sum(questions.outputTokens) })
    .from(questions)
    .where(claude ? like(questions.model, "claude%") : notLike(questions.model, "claude%"))
    .get();
}

const ok = (t: string) => <span className="text-ripe">{t}</span>;
const bad = (t: string) => <span className="text-destructive">{t}</span>;

export default async function AiSettingsPage() {
  await requireAdmin();
  const info = apiKeyInfo();
  const status = await aiReady();
  const { local } = status;

  const claudeUse = usageWhere(true);
  const localUse = usageWhere(false);
  const inTok = Number(claudeUse?.inTok ?? 0);
  const outTok = Number(claudeUse?.outTok ?? 0);
  const cost = inTok * PRICE_IN + outTok * PRICE_OUT;

  return (
    <div className="max-w-3xl space-y-12">
      <PageHeader title="AI 설정" description="AI 질문에 어떤 모델로 답할지 고르고, Claude API 키를 관리해요. 관리자만 볼 수 있어요." />

      <section className="space-y-4">
        <SectionHeader title="답변 엔진" description="지금 고른 엔진으로 모든 사용자의 질문에 답해요." />
        <dl className="grid gap-x-10 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">지금 쓰는 엔진</dt>
            <dd className="mt-0.5 font-medium">{status.engine === "local" ? `로컬 ${LOCAL_MODEL_LABEL}${status.think ? " · 생각 후 답" : " · 바로 답"}` : "Claude"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">로컬 AI 서버 (Ollama)</dt>
            <dd className="mt-0.5 font-medium">{local.running ? ok("켜짐") : bad("꺼짐")}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">로컬 모델 ({LOCAL_MODEL})</dt>
            <dd className="mt-0.5 font-medium">{!local.running ? "—" : local.hasModel ? ok("있음") : bad("없음")}</dd>
          </div>
        </dl>
        <EngineForm engine={status.engine} think={status.think} localLabel={LOCAL_MODEL_LABEL} />
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground marker:text-muted-foreground/60">
          <li>로컬 모델은 이 서버 PC 안에서만 돌고, 질문과 데이터가 밖으로 나가지 않아요.</li>
          <li>판매 순서처럼 계산이 필요한 내용은 사이트가 미리 계산해서 함께 보내요.</li>
          <li>로컬 모델은 질문을 한 번에 하나씩 처리해요. 질문이 몰리면 앞 질문이 끝날 때까지 기다려요.</li>
          {!status.python && <li className="text-destructive">서버에 답변 프로그램(파이썬 환경)이 없어서 지금은 답을 받을 수 없어요.</li>}
        </ul>
      </section>

      <section className="space-y-4">
        <SectionHeader title="Claude API 키" description="답변 엔진을 Claude로 고를 때만 필요해요." />
        <dl className="grid gap-x-10 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">상태</dt>
            <dd className="mt-0.5 font-medium">
              {!info.set ? <span className="text-muted-foreground">없음</span> : info.readable ? ok("저장됨") : bad("읽을 수 없음 (다시 넣어 주세요)")}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">키</dt>
            <dd className="mt-0.5 font-medium tabular-nums">{info.set && info.masked ? info.masked : "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">넣은 사람</dt>
            <dd className="mt-0.5 font-medium">{info.set ? `${info.updatedBy ?? "—"}, ${fmtDateTime(info.updatedAt)}` : "—"}</dd>
          </div>
        </dl>
        <ApiKeyForm hasKey={info.set} />
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground marker:text-muted-foreground/60">
          <li>키는 서버에서 암호화해서 데이터베이스에 저장하고, 화면으로는 앞뒤 몇 글자만 보여 줘요.</li>
          <li>Claude로 답할 때만 서버가 키를 풀어서 답변 프로그램(파이썬)에 넘겨요.</li>
          <li>저장하면 바로 연결을 확인해요. 확인은 모델 정보만 읽어서 요금이 들지 않아요.</li>
        </ul>
      </section>

      <section className="space-y-4">
        <SectionHeader title="사용량" description="엔진별로 답한 질문과 토큰이에요." />
        <div className="space-y-2">
          <h3 className="text-sm font-medium">로컬 {LOCAL_MODEL_LABEL}</h3>
          <dl className="grid gap-x-10 gap-y-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted-foreground">답한 질문</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">{localUse?.total ?? 0}개</dd></div>
            <div><dt className="text-xs text-muted-foreground">읽은 토큰</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">{Number(localUse?.inTok ?? 0).toLocaleString("ko-KR")}</dd></div>
            <div><dt className="text-xs text-muted-foreground">쓴 토큰</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">{Number(localUse?.outTok ?? 0).toLocaleString("ko-KR")}</dd></div>
            <div><dt className="text-xs text-muted-foreground">요금</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">0원</dd></div>
          </dl>
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Claude (Opus 5.5 기준)</h3>
          <dl className="grid gap-x-10 gap-y-3 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-muted-foreground">답한 질문</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">{claudeUse?.total ?? 0}개</dd></div>
            <div><dt className="text-xs text-muted-foreground">보낸 토큰</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">{inTok.toLocaleString("ko-KR")}</dd></div>
            <div><dt className="text-xs text-muted-foreground">받은 토큰</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">{outTok.toLocaleString("ko-KR")}</dd></div>
            <div><dt className="text-xs text-muted-foreground">요금 (대략)</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">${cost.toFixed(2)}</dd></div>
          </dl>
        </div>
      </section>
    </div>
  );
}
