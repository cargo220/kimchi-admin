import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { BRAND } from "@/lib/brand";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, CardContent } from "@/components/ui/card";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "로그인" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getSession()) redirect("/");
  const { next } = await searchParams;
  const nextPath = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  return (
    <main className="relative flex min-h-svh flex-col items-center justify-center bg-muted px-4 py-10 dark:bg-background">
      <ThemeToggle className="absolute top-4 right-4 md:top-6 md:right-6" />

      <div className="flex w-full max-w-sm flex-col items-center">
        <BrandMark className="size-11 rounded-xl" />
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">{BRAND.name}</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">아이디와 비밀번호로 로그인하세요.</p>

        <Card className="mt-8 w-full shadow-xs [--card-spacing:--spacing(6)]">
          <CardContent>
            <LoginForm nextPath={nextPath} />
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-xs leading-relaxed text-muted-foreground">
          계정이 필요하면 관리자에게 요청하세요.
        </p>
      </div>
    </main>
  );
}
