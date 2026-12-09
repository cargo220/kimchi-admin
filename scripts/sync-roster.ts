// 서버 명단 엑셀(data/users.xlsx)을 지금 데이터베이스 계정 목록에 맞춰 다시 저장합니다.
// 데이터베이스를 스크립트로 직접 고쳤을 때 씁니다. 실행: npm run db:roster
import { syncUserRoster } from "../src/lib/user-roster";

syncUserRoster([], "스크립트")
  .then(({ count }) => console.log(`명단 엑셀 저장: 계정 ${count}개 (data/users.xlsx)`))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
