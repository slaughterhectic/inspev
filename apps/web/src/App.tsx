import { Navigate, Outlet } from "react-router-dom";
import { DashboardPage } from "@/routes/DashboardPage";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Sidebar } from "@/components/Sidebar";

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
 * Routes to the right shell once a session exists: a user linked to a field
 * inspector identity (`inspectorId`) always gets the dead-simple wizard shell
 * — on web the same as on mobile — everyone else gets the admin-dense one.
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
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="min-w-0 flex-1 px-6 py-10 md:px-10">
        <div className="mx-auto max-w-5xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

import { LanguageSwitcher } from "@/components/LanguageSwitcher";

/**
 * Deliberately minimal — the inspector persona (web or mobile) should never
 * see admin density. One header, one big content area for the queue/wizard.
 */
export function InspectorShell() {
  const { session, logout } = useSession();
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-xl items-center justify-between px-5">
          <img src="/logo.jpg" alt="Inspev" className="h-8 w-auto rounded-md shadow-soft" />
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <span className="text-sm text-muted-foreground">{session?.user.name}</span>
            <Button variant="ghost" size="sm" onClick={logout}>Sair</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-5 py-8">
        <Outlet />
      </main>
    </div>
  );
}
