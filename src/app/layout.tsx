import type { Metadata } from "next";
import { IBM_Plex_Sans_KR } from "next/font/google";
import { BRAND } from "@/lib/brand";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

// 글꼴은 IBM Plex Sans KR 하나: 계측기·물류 표기 느낌. 한글 글자는 많아서 미리 받지 않고 쓰는 만큼 받습니다.
const plex = IBM_Plex_Sans_KR({ variable: "--font-plex", weight: ["400", "500", "600", "700"], subsets: ["latin"], preload: false });

export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: BRAND.description,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${plex.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full overflow-x-hidden overscroll-none bg-background font-sans">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange enableColorScheme>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster richColors position="top-right" />
        </ThemeProvider>
      </body>
    </html>
  );
}
