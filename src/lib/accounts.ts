// 계정 규칙: 화면(입력 확인)과 서버 동작이 함께 씁니다.
export const MIN_PASSWORD = 4; // auth-options.ts 의 minPasswordLength 와 같게
export const USERNAME_RE = /^[a-z0-9_.]{3,30}$/; // 소문자로 바꾼 뒤 확인
export const BULK_LIMIT = 200; // 사용자 등록 화면에서 한 번에 만들 수 있는 수

export type BulkRow = { name: string; username: string; password: string };
export type BulkRowResult = { username: string; name: string; error: string | null };
export type BulkResult = { ok: true; results: BulkRowResult[]; warning?: string } | { ok: false; error: string };
