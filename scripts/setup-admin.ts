// 데이터는 그대로 두고 관리자 계정만 .env.local 값에 맞춥니다.
// 실행: npm run db:admin
import { setupAdmin } from "./admin-account";

setupAdmin().catch((e) => {
  console.error(e);
  process.exit(1);
});
