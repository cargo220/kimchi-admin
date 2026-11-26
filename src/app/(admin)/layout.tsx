import { cookies } from "next/headers";
import { requireSession } from "@/lib/auth";
import { countOpenAlerts } from "@/lib/queries";
import { AppSidebar } from "@/components/app-sidebar";
import { SiteHeader } from "@/components/site-header";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

export default async function AdminLayout({ children }: LayoutProps<"/">) {
  const session = await requireSession();
  const openAlerts = countOpenAlerts();
  // 사이드바를 접어 두었으면 새로고침해도 접힌 채로
  const defaultOpen = (await cookies()).get("sidebar_state")?.value !== "false";

  return (
    <SidebarProvider defaultOpen={defaultOpen}>
      <AppSidebar
        user={{
          name: session.user.name,
          loginId: session.user.displayUsername ?? session.user.username ?? session.user.email,
          isAdmin: session.user.role === "admin",
        }}
        openAlerts={openAlerts}
      />
      <SidebarInset className="min-w-0">
        <SiteHeader />
        <div className="@container/main flex min-w-0 flex-1 flex-col p-4 md:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
