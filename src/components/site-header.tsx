"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { NAV } from "@/components/nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { SidebarTrigger } from "@/components/ui/sidebar";

const LABELS = new Map(NAV.flatMap((g) => g.items.map((i) => [i.href, i.label] as const)));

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
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <ThemeToggle />
      </div>
    </header>
  );
}
