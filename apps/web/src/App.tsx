import { useState } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { DashboardPage } from "@/routes/DashboardPage";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Sidebar } from "@/components/Sidebar";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { NotificationToggle, WorkOrderAlerts } from "@/components/WorkOrderAlerts";
import { Menu } from "lucide-react";

/** Gate the whole app behind a session: loading → spinner, none → /login. */
export function RequireAuth() {
  const { session, loading } = useSession();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Carregando…
      </div>
    );
  }
  if (!session) return <Navigate to="/login" replace />;
  return <Outlet />;
}

/**
 * Routes to the right shell once a session exists.
 */
export function RoleAwareShell() {
  const { isInspectorMode } = useSession();
  return isInspectorMode ? <InspectorShell /> : <AdminLayout />;
}

/** "/" resolves to the admin dashboard or straight to the inspector's queue. */
export function HomeRoute() {
  const { isInspectorMode } = useSession();
  if (isInspectorMode) return <Navigate to="/minhas-os" replace />;
  return <DashboardPage />;
}

export function AdminLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="flex min-h-screen">
      <WorkOrderAlerts />
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onMobileClose={() => setMobileMenuOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top header — only visible on small screens */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/90 px-4 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <Menu className="size-5" />
            </button>
            <img src="/logo.jpg" alt="Inspev" className="h-7 w-auto rounded-md shrink-0" />
            <span className="truncate text-sm font-semibold tracking-tight text-foreground">Inspev</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher />
          </div>
        </header>
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 md:px-8 lg:px-10 lg:py-10">
          <div className="mx-auto max-w-5xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}

/**
 * Deliberately minimal — the inspector persona (web or mobile) should never
 * see admin density. One header, one big content area for the queue/wizard.
 */
export function InspectorShell() {
  const { session, logout } = useSession();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4 sm:px-5">
          <img src="/logo.jpg" alt="Inspev" className="h-8 w-auto rounded-md shadow-soft" />
          <WorkOrderAlerts />
          <div className="flex items-center gap-2 sm:gap-3">
            <NotificationToggle compact />
            <LanguageSwitcher />
            <span className="hidden text-sm text-muted-foreground sm:inline">{session?.user.name}</span>
            <Button variant="ghost" size="sm" onClick={logout}>Sair</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-5 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
