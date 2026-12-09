import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// 세션 쿠키가 없으면 로그인 화면으로 보냅니다(빠른 1차 확인).
// 실제 권한 확인은 각 화면의 requireSession()이 합니다.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // zxing: 상자 스캔의 QR 인식 파일(공개 라이브러리)이라 로그인 확인 없이 내려줌
  matcher: ["/((?!login|api|zxing|_next/static|_next/image|favicon.ico).*)"],
};
