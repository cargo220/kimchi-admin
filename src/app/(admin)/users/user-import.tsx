"use client";

// 사용자 등록: 표에 바로 이름·아이디·비밀번호를 적고 한꺼번에 등록합니다.
// 등록하면 서버가 계정을 만들고, 서버의 명단 엑셀(data/users.xlsx)도 함께 저장합니다.
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, EyeOff, Plus, X } from "lucide-react";
import { createUsersBulk } from "../actions";
import { BULK_LIMIT, MIN_PASSWORD, USERNAME_RE } from "@/lib/accounts";
import { SectionHeader } from "@/components/status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Row = { key: number; name: string; username: string; password: string; serverError?: string };
type Field = "name" | "username" | "password";
const FIELDS: Field[] = ["name", "username", "password"];

let nextKey = 1;
const blank = (): Row => ({ key: nextKey++, name: "", username: "", password: "" });
const isEmpty = (r: Row) => !r.name.trim() && !r.username.trim() && !r.password;

// 엑셀에서 여러 칸을 복사해 붙여넣으면 탭·줄바꿈으로 나눠 여러 줄에 채웁니다.
function splitPaste(text: string) {
  return text.replace(/\r/g, "").split("\n").filter((l) => l.trim()).map((l) => l.split("\t").map((c) => c.trim()));
}

export function UserImport() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => [blank(), blank(), blank()]);
  const [showPw, setShowPw] = useState(false);
  const [pending, start] = useTransition();
  const tableRef = useRef<HTMLDivElement>(null);
  // 한글 입력 중 Enter는 글자 조합을 끝내는 데 쓰이므로, 조합이 끝난 뒤에 다음 칸으로 옮깁니다.
  const moveAfterCompose = useRef<{ rowIndex: number; field: Field } | null>(null);
  const moves = useRef(0); // 칸을 옮길 때마다 1씩 늘어남

  // 줄마다 확인: 빈 줄은 건너뛰고, 아이디 형식·비밀번호 길이·겹치는 아이디를 봅니다.
  const checked = useMemo(() => {
    const count = new Map<string, number>();
    rows.forEach((r) => { const id = r.username.trim().toLowerCase(); if (id) count.set(id, (count.get(id) ?? 0) + 1); });
    return rows.map((r) => {
      if (isEmpty(r)) return { ...r, error: null as string | null, empty: true };
      const id = r.username.trim().toLowerCase();
      const error = !USERNAME_RE.test(id)
        ? "아이디는 영문·숫자·_·. 로 3~30자"
        : r.password.length < MIN_PASSWORD
          ? `비밀번호 ${MIN_PASSWORD}자 이상`
          : (count.get(id) ?? 0) > 1
            ? "아이디가 겹쳐요"
            : (r.serverError ?? null);
      return { ...r, error, empty: false };
    });
  }, [rows]);
  const ready = checked.filter((r) => !r.empty && !r.error);
  const filled = checked.filter((r) => !r.empty).length;

  const update = (key: number, field: Field, value: string) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, [field]: value, serverError: undefined } : r)));

  // 칸이 이미 있으면 바로, 방금 만든 줄이면 화면에 그려진 다음에 옮깁니다.
  const focusCell = (rowIndex: number, field: Field) => {
    const find = () => tableRef.current?.querySelector<HTMLInputElement>(`[data-cell="${rowIndex}-${field}"]`);
    const el = find();
    if (el) el.focus();
    else requestAnimationFrame(() => find()?.focus());
  };

  function addRow(focus = true) {
    setRows((rs) => [...rs, blank()]);
    if (focus) focusCell(rows.length, "name");
  }

  function removeRow(key: number) {
    setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.key !== key) : [blank()]));
  }

  function onPaste(e: React.ClipboardEvent<HTMLInputElement>, rowIndex: number, field: Field) {
    const text = e.clipboardData.getData("text");
    if (!/[\t\n]/.test(text)) return; // 한 칸짜리는 보통 붙여넣기
    e.preventDefault();
    const grid = splitPaste(text);
    const start = FIELDS.indexOf(field);
    setRows((rs) => {
      const next = [...rs];
      grid.forEach((cells, i) => {
        const at = rowIndex + i;
        if (!next[at]) next[at] = blank();
        const row = { ...next[at], serverError: undefined };
        cells.slice(0, FIELDS.length - start).forEach((c, j) => { row[FIELDS[start + j]] = c; });
        next[at] = row;
      });
      return next;
    });
  }

  // Enter: 다음 칸으로. 마지막 줄의 비밀번호 칸에서 누르면 새 줄을 만듭니다.
  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>, rowIndex: number, field: Field) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (e.nativeEvent.isComposing || e.keyCode === 229) { moveAfterCompose.current = { rowIndex, field }; return; }
    moveNext(rowIndex, field);
  }

  function onCompositionEnd(rowIndex: number, field: Field) {
    const m = moveAfterCompose.current;
    moveAfterCompose.current = null;
    // 브라우저에 따라 조합이 끝난 뒤 Enter가 한 번 더 들어오기도 해서, 이미 옮겼으면 건너뜁니다.
    if (m && m.rowIndex === rowIndex && m.field === field) {
      const before = moves.current;
      setTimeout(() => { if (moves.current === before) moveNext(rowIndex, field); }, 30);
    }
  }

  function moveNext(rowIndex: number, field: Field) {
    moves.current += 1;
    const fi = FIELDS.indexOf(field);
    if (fi < FIELDS.length - 1) focusCell(rowIndex, FIELDS[fi + 1]);
    else if (rowIndex === rows.length - 1) addRow();
    else focusCell(rowIndex + 1, "name");
  }

  function submit() {
    if (ready.length > BULK_LIMIT) { toast.error(`한 번에 ${BULK_LIMIT}명까지 등록할 수 있어요.`); return; }
    start(async () => {
      const send = ready.map((r) => ({ key: r.key, name: r.name.trim() || r.username.trim(), username: r.username.trim(), password: r.password }));
      const res = await createUsersBulk(send.map(({ name, username, password }) => ({ name, username, password })));
      if (!res.ok) { toast.error(res.error); return; }
      // 만든 줄은 지우고, 실패한 줄은 이유와 함께 남깁니다.
      const failed = new Map<number, string>();
      res.results.forEach((r, i) => { if (r.error) failed.set(send[i].key, r.error); });
      const made = res.results.length - failed.size;
      setRows((rs) => {
        const left = rs.filter((r) => !send.some((s) => s.key === r.key) || failed.has(r.key)).map((r) => (failed.has(r.key) ? { ...r, serverError: failed.get(r.key) } : r));
        return left.some(isEmpty) ? left : [...left, blank()];
      });
      if (failed.size === 0) toast.success(`사용자 ${made}명을 만들고 명단 엑셀에 저장했어요.`);
      else toast.warning(`${made}명을 만들고 ${failed.size}명은 만들지 못했어요. 표에 남은 줄을 확인하세요.`);
      if (res.warning) toast.error(res.warning);
      router.refresh();
    });
  }

  return (
    <section className="space-y-4">
      <SectionHeader
        title="새 사용자"
        description="한 줄에 한 사람씩 적어요. 엑셀에서 여러 칸을 복사해 붙여넣어도 돼요."
        action={
          <Button onClick={submit} disabled={pending || ready.length === 0}>
            {pending ? "등록 중…" : ready.length ? `${ready.length}명 등록` : "등록"}
          </Button>
        }
      />

      <div ref={tableRef} className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="w-10 py-2 font-normal">줄</th>
              <th className="py-2 pr-2 font-normal">이름</th>
              <th className="py-2 pr-2 font-normal">아이디</th>
              <th className="py-2 pr-2 font-normal">
                <span className="inline-flex items-center gap-1.5">
                  처음 비밀번호
                  <button type="button" onClick={() => setShowPw((v) => !v)} className="text-muted-foreground hover:text-foreground" aria-label={showPw ? "비밀번호 가리기" : "비밀번호 보기"}>
                    {showPw ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  </button>
                </span>
              </th>
              <th className="w-44 py-2 font-normal">확인</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody className="divide-y border-t">
            {checked.map((r, i) => (
              <tr key={r.key} className={cn(r.error && "bg-destructive/5")}>
                <td className="py-1.5 text-muted-foreground tabular-nums">{i + 1}</td>
                {FIELDS.map((f) => (
                  <td key={f} className="py-1.5 pr-2">
                    <Input
                      data-cell={`${i}-${f}`}
                      value={r[f]}
                      onChange={(e) => update(r.key, f, e.target.value)}
                      onPaste={(e) => onPaste(e, i, f)}
                      onKeyDown={(e) => onKeyDown(e, i, f)}
                      onCompositionEnd={() => onCompositionEnd(i, f)}
                      type={f === "password" && !showPw ? "password" : "text"}
                      autoComplete={f === "password" ? "new-password" : "off"}
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder={i === 0 ? { name: "홍길동", username: "hong", password: `${MIN_PASSWORD}자 이상` }[f] : undefined}
                      aria-label={`${i + 1}번째 줄 ${{ name: "이름", username: "아이디", password: "처음 비밀번호" }[f]}`}
                      aria-invalid={!!r.error && !r.empty}
                      className="h-8"
                    />
                  </td>
                ))}
                <td className={cn("py-1.5 text-xs", r.error ? "text-destructive" : "text-ripe")}>{r.empty ? "" : (r.error ?? "등록 가능")}</td>
                <td className="py-1.5 text-right">
                  <button type="button" onClick={() => removeRow(r.key)} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`${i + 1}번째 줄 지우기`}>
                    <X className="size-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" onClick={() => addRow()}><Plus /> 줄 추가</Button>
        <p className="text-xs text-muted-foreground">
          {filled ? `적은 ${filled}줄 중 ${ready.length}명 등록 가능. ` : ""}이름을 비우면 아이디를 이름으로 써요. 모두 사용자 역할로 만들어져요.
        </p>
      </div>
    </section>
  );
}
