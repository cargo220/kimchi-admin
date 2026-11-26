import type { BetterAuthOptions } from "better-auth";
import { admin, username } from "better-auth/plugins";
import { sqlite } from "./db/connection";
import { BRAND } from "./brand";

// 로그인 설정. 사이트(auth.ts)와 초기 데이터 스크립트(seed)가 함께 씁니다.
export const authOptions = {
  appName: BRAND.name,
  database: sqlite,
  emailAndPassword: {
    enabled: true,
    // 시연용 사이트라 짧은 비밀번호도 허용합니다 (로그인 시도는 아래에서 1분에 5번으로 막음).
    minPasswordLength: 4,
    // 아무나 가입할 수 없게 막고, 관리자가 계정을 만들어 줍니다.
    disableSignUp: true,
  },
  session: {
    expiresIn: 60 * 60 * 8, // 8시간 뒤 다시 로그인
    updateAge: 60 * 60,
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    // 비밀번호 대입 공격을 막기 위해 로그인 시도는 1분에 5번까지
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-in/username": { window: 60, max: 5 },
    },
  },
  // username: 이메일 대신 아이디로 로그인 (user 테이블에 username 칸이 생김)
  plugins: [admin(), username()],
} satisfies BetterAuthOptions;
