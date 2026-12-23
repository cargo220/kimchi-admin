import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // 관리자 화면은 모두 요청 때마다 최신 데이터를 보여 주므로 캐시 컴포넌트는 끕니다.
  cacheComponents: false,
  // 개발 서버를 Tailscale 주소로 열 때 클라이언트 자원이 막히지 않게 합니다. (운영 빌드에는 영향 없음)
  allowedDevOrigins: ["3301.tail21ddaa.ts.net"],
  // 공개 서버는 빌드 폴더를 두 칸(.next-a, .next-b)으로 번갈아 써서, 새로 빌드하는 동안에도 공개 서버가 내려가지 않게 합니다.
  // (scripts/public.sh 가 NEXT_DIST_DIR 를 정함. 개발 서버와 npm run build 는 원래대로 .next)
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // 엑셀 저장 라이브러리는 묶지 않고 node_modules 에서 그대로 씁니다.
  serverExternalPackages: ["exceljs"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
