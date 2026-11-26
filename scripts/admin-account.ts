// 계정을 만들거나 다시 맞춥니다. 로그인 테이블(Better Auth)도 여기서 만들거나 새 칸을 더합니다.
// - setupAdmin: .env.local 의 ADMIN_USERNAME(아이디)·ADMIN_PASSWORD·ADMIN_NAME·ADMIN_EMAIL(없으면 아이디@kimchi.local)
// - upsertAccount: 아이디·비밀번호·이름·역할을 직접 받아서 (scripts/create-account.ts)
// 계정이 없으면 만들고, 있으면 비밀번호·이름·역할을 다시 맞춥니다.
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import { authOptions } from "../src/lib/auth-options";
import { sqlite } from "../src/lib/db/connection";

type Row = { id: string };
export type Role = "admin" | "user";

export async function upsertAccount(input: { username: string; password: string; name: string; role: Role; email?: string }) {
  const { runMigrations } = await getMigrations(authOptions);
  await runMigrations();

  const username = input.username.trim().toLowerCase();
  const email = input.email?.trim() || `${username}@kimchi.local`;
  const { password, name, role } = input;
  if (!/^[a-z0-9_.]{3,30}$/.test(username)) throw new Error("아이디는 영문 소문자·숫자·_·. 로 3~30자예요.");
  if (password.length < authOptions.emailAndPassword.minPasswordLength) {
    throw new Error(`비밀번호는 ${authOptions.emailAndPassword.minPasswordLength}자 이상이에요.`);
  }

  // 사이트는 가입을 막아 두었으므로, 이 스크립트에서만 가입을 잠깐 열어 계정을 만듭니다.
  const seeder = betterAuth({ ...authOptions, emailAndPassword: { ...authOptions.emailAndPassword, disableSignUp: false } });
  let user = sqlite.prepare("select id from user where username = ? or email = ?").get(username, email) as Row | undefined;
  const created = !user;
  if (!user) {
    await seeder.api.signUpEmail({ body: { name, email, password, username } });
    user = sqlite.prepare("select id from user where username = ?").get(username) as Row;
  } else {
    const ctx = await seeder.$context;
    await ctx.internalAdapter.updatePassword(user.id, await ctx.password.hash(password));
  }
  sqlite.prepare("update user set username = ?, displayUsername = ?, name = ?, role = ? where id = ?").run(username, username, name, role, user.id);
  console.log(`${role === "admin" ? "관리자" : "사용자"} 계정 ${created ? "만듦" : "다시 맞춤"}: 아이디 ${username}`);
}

export async function setupAdmin() {
  const username = process.env.ADMIN_USERNAME;
  const password = process.env.ADMIN_PASSWORD;
  if (!username || !password) throw new Error(".env.local 에 ADMIN_USERNAME, ADMIN_PASSWORD 가 필요합니다.");
  await upsertAccount({ username, password, name: process.env.ADMIN_NAME ?? "관리자", role: "admin", email: process.env.ADMIN_EMAIL });
}
