import { Suspense } from "react";
import { AppSidebar } from "@/components/app/app-sidebar";
import { PipelineStatus, PipelineStatusFallback } from "@/components/app/pipeline-status";
import { TopBar } from "@/components/app/top-bar";
import { UserMenu } from "@/components/app/user-menu";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSession } from "@/lib/auth/session";

async function SidebarUser() {
  const session = await requireSession();
  return <UserMenu email={session.user.email} workspace={session.workspaceName} />;
}

/** Static app shell; session-dependent pieces stream in behind Suspense (Cache Components). */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SidebarProvider>
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-background px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:border"
      >
        Skip to content
      </a>
      <AppSidebar
        footer={
          <Suspense fallback={<Skeleton className="h-12 w-full" />}>
            <SidebarUser />
          </Suspense>
        }
      />
      <SidebarInset>
        <TopBar
          status={
            <Suspense fallback={<PipelineStatusFallback />}>
              <PipelineStatus />
            </Suspense>
          }
        />
        <div id="main" tabIndex={-1} className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 outline-none md:px-6 lg:px-8">
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
