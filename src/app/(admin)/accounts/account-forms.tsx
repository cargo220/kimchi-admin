"use client";

import { useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { createAccount, removeAccount, resetPassword } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";

const MIN_PASSWORD = 4;
const schema = z.object({
  name: z.string().trim().min(1, "이름을 입력하세요."),
  username: z.string().trim().regex(/^[A-Za-z0-9_.]{3,30}$/, "영문·숫자·_·. 로 3~30자 입력하세요."),
  password: z.string().min(MIN_PASSWORD, `${MIN_PASSWORD}자 이상 입력하세요.`),
  role: z.enum(["admin", "user"]),
});

export function AddAdminForm() {
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { name: "", username: "", password: "", role: "user" } });
  const { errors, isSubmitting } = form.formState;

  async function onSubmit(values: z.infer<typeof schema>) {
    const res = await createAccount(values);
    if (res.ok) {
      toast.success(res.message ?? `${values.name} 계정을 만들었어요.`);
      form.reset();
    } else toast.error(res.error);
  }

  return (
    <Card>
      <CardHeader><CardTitle>계정 추가</CardTitle></CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
          <FieldGroup>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="name">이름</FieldLabel>
              <Input id="name" {...form.register("name")} />
              <FieldError errors={[errors.name]} />
            </Field>
            <Field data-invalid={!!errors.username}>
              <FieldLabel htmlFor="new-username">아이디</FieldLabel>
              <Input id="new-username" autoComplete="off" autoCapitalize="none" spellCheck={false} {...form.register("username")} />
              <FieldDescription>로그인할 때 씁니다. 영문·숫자로 3자 이상.</FieldDescription>
              <FieldError errors={[errors.username]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="new-role">역할</FieldLabel>
              <Controller
                control={form.control}
                name="role"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="new-role" className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">사용자 (계정 관리 빼고 모두)</SelectItem>
                      <SelectItem value="admin">관리자 (계정 관리 포함)</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field data-invalid={!!errors.password}>
              <FieldLabel htmlFor="new-password">처음 비밀번호</FieldLabel>
              <Input id="new-password" type="password" autoComplete="new-password" {...form.register("password")} />
              <FieldDescription>{MIN_PASSWORD}자 이상. 받은 사람이 로그인 뒤 바꾸도록 안내하세요.</FieldDescription>
              <FieldError errors={[errors.password]} />
            </Field>
            <Button type="submit" disabled={isSubmitting}>{isSubmitting ? "만드는 중…" : "계정 만들기"}</Button>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}

export function AccountRowActions({ userId, name, isSelf }: { userId: string; name: string; isSelf: boolean }) {
  const [pending, start] = useTransition();
  const [pw, setPw] = useState("");
  const [open, setOpen] = useState<"reset" | "remove" | null>(null);

  return (
    <div className="flex gap-2">
      <Dialog open={open === "reset"} onOpenChange={(o) => setOpen(o ? "reset" : null)}>
        <DialogTrigger asChild><Button variant="outline" size="sm">비밀번호 바꾸기</Button></DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{name} 비밀번호 바꾸기</DialogTitle>
            <DialogDescription>새 비밀번호를 {MIN_PASSWORD}자 이상으로 입력하세요.</DialogDescription>
          </DialogHeader>
          <Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label="새 비밀번호" />
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">취소</Button></DialogClose>
            <Button
              disabled={pending || pw.length < MIN_PASSWORD}
              onClick={() => start(async () => {
                const res = await resetPassword(userId, pw);
                if (res.ok) { toast.success("비밀번호를 바꿨어요."); setPw(""); setOpen(null); }
                else toast.error(res.error);
              })}
            >
              바꾸기
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {!isSelf && (
        <Dialog open={open === "remove"} onOpenChange={(o) => setOpen(o ? "remove" : null)}>
          <DialogTrigger asChild><Button variant="ghost" size="sm" className="text-destructive">삭제</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{name} 계정을 삭제할까요?</DialogTitle>
              <DialogDescription>삭제하면 되돌릴 수 없고, 이 계정으로 더 이상 로그인할 수 없어요.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">취소</Button></DialogClose>
              <Button
                variant="destructive"
                disabled={pending}
                onClick={() => start(async () => {
                  const res = await removeAccount(userId);
                  if (res.ok) { toast.success("계정을 삭제했어요."); setOpen(null); }
                  else toast.error(res.error);
                })}
              >
                삭제
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
