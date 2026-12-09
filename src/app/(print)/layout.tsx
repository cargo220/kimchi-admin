import { requireSession } from "@/lib/auth";

// 인쇄용 화면 (QR 라벨): 사이드바와 머리글 없이 종이 모양만. 로그인한 사람만 볼 수 있어요.
export default async function PrintLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  return <div className="min-h-svh bg-muted/50 print:min-h-0 print:bg-white">{children}</div>;
}
