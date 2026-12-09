"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, ScanLine, Search } from "lucide-react";
import { NAV } from "@/components/nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useIsPhone } from "@/hooks/use-phone";

const LABELS = new Map<string, string>([...NAV.flatMap((g) => g.items.map((i) => [i.href, i.label] as const)), ["/search", "검색"]]);

// 지금 주소 → 이동 경로 (예: 로트 관리 › L-2611-07)
function crumbsOf(pathname: string) {
  if (pathname === "/") return [{ href: "/", label: "대시보드" }];
  const parts = pathname.split("/").filter(Boolean);
  return parts.map((p, i) => {
    const href = "/" + parts.slice(0, i + 1).join("/");
    return { href, label: LABELS.get(href) ?? decodeURIComponent(p) };
  });
}

export function SiteHeader() {
  const crumbs = crumbsOf(usePathname());
  const phone = useIsPhone();
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 rounded-t-xl border-b bg-background/90 px-3 backdrop-blur md:px-4">
      <SidebarTrigger className="-ml-1" />
      <span className="mr-1 h-4 w-px bg-border" aria-hidden />
      <nav aria-label="이동 경로" className="flex min-w-0 items-center gap-1.5 text-sm">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <span key={c.href} className="flex min-w-0 items-center gap-1.5">
              {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />}
              {last ? (
                <span className="truncate font-medium">{c.label}</span>
              ) : (
                <Link href={c.href} className="truncate text-muted-foreground hover:text-foreground">{c.label}</Link>
              )}
            </span>
          );
        })}
      </nav>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {/* 휴대폰에서만: 상자 QR 스캔 바로 가기 */}
        {phone && (
          <Link
            href="/scan"
            aria-label="상자 스캔"
            className="grid size-8 place-items-center rounded-md border bg-background/70 text-muted-foreground hover:text-foreground"
          >
            <ScanLine className="size-4" />
          </Link>
        )}
        {/* 로트 번호(예: 2-3)나 컨테이너 번호로 찾기 */}
        <form action="/search" role="search" className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            name="q"
            placeholder="로트 검색"
            aria-label="로트 번호나 컨테이너 번호로 찾기"
            className="h-8 w-28 rounded-md border bg-background/70 pr-2 pl-8 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50 sm:w-52"
          />
        </form>
        <ThemeToggle />
      </div>
    </header>
  );
}
