import type { Metadata } from "next";
import { isAdmin, requireSession } from "@/lib/auth";
import { getLotRows } from "@/lib/queries";
import { aiReady, listQuestions } from "@/lib/ai-questions";
import { MODE_LABEL } from "@/lib/format";
import { PageHeader } from "@/components/status";
import { AskPanel } from "@/components/ask-panel";

export const metadata: Metadata = { title: "AI 질문" };
export const dynamic = "force-dynamic";

// 질문은 데이터베이스에 저장되고, 서버가 파이썬(ai_worker/answer.py)을 실행해 고른 AI(로컬 Gemma 4 또는 Claude)에게 묻습니다.
export default async function AskPage() {
  const session = await requireSession();
  const lots = (await getLotRows())
    .filter((r) => r.stage !== "done")
    .map((r) => ({ id: r.id, label: `${r.id} ${r.route.name} ${MODE_LABEL[r.route.mode]}` }));
  const { engine, think, ready } = await aiReady();

  return (
    <div className="space-y-8">
      <PageHeader title="AI 질문" description="로트 데이터를 함께 보내서 AI에게 물어봐요. 답은 데이터에 있는 내용만 근거로 해요." />
      <div className="max-w-3xl">
        <AskPanel
          initial={listQuestions()}
          lots={lots}
          userId={session.user.id}
          isAdmin={isAdmin(session)}
          ai={{ engine, think, ready }}
        />
      </div>
    </div>
  );
}
