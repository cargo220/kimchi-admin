import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authOptions } from "./auth-options";

// 로그인 테이블 칸이 모자라면 Better Auth가 그 결과를 기억해 둡니다.
// npm run db:admin 으로 칸을 더한 뒤에도 오류가 나면 개발 서버를 다시 시작하세요.
export const auth = betterAuth({
  ...authOptions,
  plugins: [...authOptions.plugins, nextCookies()],
});

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}

// 로그인한 사람만 볼 수 있는 화면과 서버 동작에서 부릅니다.
export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

// 계정 관리처럼 관리자(role = admin)만 쓰는 화면. 사용자 계정은 대시보드로 돌려보냅니다.
export async function requireAdmin() {
  const session = await requireSession();
  if (session.user.role !== "admin") redirect("/");
  return session;
}

export const isAdmin = (session: { user: { role?: string | null } }) => session.user.role === "admin";
