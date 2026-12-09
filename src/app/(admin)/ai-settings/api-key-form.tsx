"use client";

// Claude API 키 넣기·확인·지우기 (관리자만). 키는 서버에서 암호화해 데이터베이스에 저장하고, 화면으로는 다시 보내지 않습니다.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { removeApiKey, setApiKey, testApiKey } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";

export function ApiKeyForm({ hasKey }: { hasKey: boolean }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);

  function save() {
    start(async () => {
      const res = await setApiKey(key);
      if (!res.ok) { toast.error(res.error); return; }
      setKey("");
      if (res.message?.includes("실패")) toast.warning(res.message);
      else toast.success(res.message ?? "저장했어요.");
      router.refresh();
    });
  }

  function test() {
    start(async () => {
      const res = await testApiKey();
      if (res.ok) toast.success(res.message ?? "연결됐어요.");
      else toast.error(res.error);
    });
  }

  function remove() {
    start(async () => {
      const res = await removeApiKey();
      if (res.ok) { toast.success(res.message ?? "지웠어요."); setOpen(false); router.refresh(); }
      else toast.error(res.error);
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && key.trim()) save(); }}
          placeholder={hasKey ? "새 키로 바꾸려면 붙여 넣으세요 (sk-ant-…)" : "Claude API 키를 붙여 넣으세요 (sk-ant-…)"}
          autoComplete="off"
          spellCheck={false}
          aria-label="Claude API 키"
          className="sm:flex-1"
        />
        <Button onClick={save} disabled={pending || !key.trim()}>{pending ? "처리 중…" : hasKey ? "키 바꾸기" : "키 저장"}</Button>
      </div>
      {hasKey && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={test} disabled={pending}>연결 확인</Button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button variant="ghost" size="sm" className="text-destructive" disabled={pending}>키 지우기</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>API 키를 지울까요?</DialogTitle>
                <DialogDescription>지우면 AI 질문에 답하지 못해요. 다시 쓰려면 키를 새로 넣어야 해요.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild><Button variant="outline">취소</Button></DialogClose>
                <Button variant="destructive" onClick={remove} disabled={pending}>지우기</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      )}
    </div>
  );
}
