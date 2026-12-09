"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronsUpDown, LogOut, Users } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { BRAND } from "@/lib/brand";
import { BrandMark } from "@/components/brand-mark";
import { NAV } from "@/components/nav";
import { useIsPhone } from "@/hooks/use-phone";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail,
} from "@/components/ui/sidebar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

function Initial({ name }: { name: string }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-accent text-xs font-semibold text-sidebar-accent-foreground">
      {name.slice(0, 1)}
    </span>
  );
}

export function AppSidebar({ user, openAlerts }: { user: { name: string; loginId: string; isAdmin: boolean }; openAlerts: number }) {
  const pathname = usePathname();
  const router = useRouter();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const phone = useIsPhone();
  // 계정 관리처럼 관리자만 쓰는 메뉴는 사용자 계정에서, 상자 스캔처럼 휴대폰용 메뉴는 PC에서 숨깁니다.
  const groups = NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) => (user.isAdmin || !("adminOnly" in i && i.adminOnly)) && (phone || !("phoneOnly" in i && i.phoneOnly))),
  })).filter((g) => g.items.length);

  async function signOut() {
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader className="group-data-[collapsible=icon]:px-1">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip={BRAND.name}>
              <Link href="/">
                <BrandMark className="bg-sidebar-primary text-sidebar-primary-foreground" />
                <span className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-sm font-semibold">{BRAND.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{user.isAdmin ? "관리자 콘솔" : "숙성 관제"}</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="overflow-x-hidden">
        {groups.map((g) => (
          <SidebarGroup key={g.group}>
            <SidebarGroupLabel>{g.group}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {g.items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        asChild
                        isActive={active}
                        tooltip={item.label}
                        className="text-sidebar-foreground/80 hover:bg-sidebar-accent/60 data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground"
                      >
                        <Link href={item.href}>
                          <item.icon />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                      {"badge" in item && openAlerts > 0 && (
                        <SidebarMenuBadge className="rounded-md bg-over-bg px-1.5 text-over">{openAlerts}</SidebarMenuBadge>
                      )}
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
                  <Initial name={user.name} />
                  <span className="grid flex-1 text-left leading-tight">
                    <span className="truncate text-sm font-medium">{user.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{user.loginId}</span>
                  </span>
                  <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="right" align="end" sideOffset={8} className="w-60">
                <DropdownMenuLabel className="flex items-center gap-2 font-normal">
                  <Initial name={user.name} />
                  <span className="grid min-w-0 leading-tight">
                    <span className="truncate text-sm font-medium text-foreground">{user.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{user.loginId}</span>
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {user.isAdmin && (
                  <DropdownMenuItem asChild>
                    <Link href="/accounts"><Users />계정 관리</Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={signOut}>
                  <LogOut />로그아웃
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail className="hover:after:bg-transparent" />
    </Sidebar>
  );
}
