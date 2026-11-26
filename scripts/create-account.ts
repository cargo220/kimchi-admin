// 계정 하나를 만들거나 비밀번호·이름·역할을 다시 맞춥니다. 데이터는 지우지 않습니다.
// 실행: npm run db:account -- <아이디> <비밀번호> [이름] [user|admin]
//   예: npm run db:account -- hong 새비밀번호 홍길동 user
// 사이트의 「계정 관리」 화면에서 관리자가 만들어도 됩니다.
import { upsertAccount, type Role } from "./admin-account";

const [username, password, name = "사용자", role = "user"] = process.argv.slice(2);
if (!username || !password || (role !== "user" && role !== "admin")) {
  console.error("사용법: npm run db:account -- <아이디> <비밀번호> [이름] [user|admin]");
  process.exit(1);
}

upsertAccount({ username, password, name, role: role as Role }).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
