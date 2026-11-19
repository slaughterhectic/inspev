import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  ClipboardList,
  ListChecks,
  Award,
  AlertTriangle,
  Users,
  Gauge,
  ShieldCheck,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
} from "lucide-react";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";
import type { Permission } from "@inspev/schema";

type NavItem = {
  to: string;
  end?: boolean;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: Permission;
};

const NAV_ITEMS: NavItem[] = [
  { to: "/", end: true, label: "Painel", icon: LayoutDashboard },
  { to: "/ordens-servico", label: "Ordens de serviço", icon: ClipboardList, permission: "os.view" },
  { to: "/checklists", label: "Checklists", icon: ListChecks, permission: "templates.view" },
  { to: "/certificados", label: "Certificados", icon: Award, permission: "certificates.view" },
  { to: "/nao-conformidades", label: "Não conformidades", icon: AlertTriangle, permission: "nonconformities.view" },
  { to: "/inspetores", label: "Inspetores", icon: Users, permission: "inspectors.manage" },
  { to: "/instrumentos", label: "Instrumentos", icon: Gauge, permission: "instruments.manage" },
];

const STORAGE_KEY = "inspev_sidebar_collapsed";

/**
 * Persistent left rail, the app's primary navigation (replaces a top nav bar
 * — a horizontal list couldn't hold 8 permission-gated links without wrapping
 * or scrolling). Collapses to an icon-only rail; the open/closed state
 * persists across reloads via localStorage, a per-viewer convenience, not
 * state that needs to survive anywhere else.
 */
export function Sidebar() {
  const { session, has, logout } = useSession();
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      // ignore (private window / storage blocked)
    }
  }, [collapsed]);

  const canSeeAccess = has("users.manage") || has("roles.manage");

  return (
    <aside
      className={cn(
        "sticky top-0 flex h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200",
        collapsed ? "w-[68px]" : "w-64",
      )}
    >
      <div className={cn("flex h-16 shrink-0 items-center border-b border-sidebar-border", collapsed ? "justify-center px-0" : "gap-3 px-5")}>
        <Link to="/" aria-label="Início" className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-white shadow-soft", collapsed ? "size-9 p-1" : "")}>
          <img src="/logo.jpg" alt="Inspev" className={cn(collapsed ? "h-full w-full object-contain" : "h-8 w-auto")} />
        </Link>
        {!collapsed && <span className="truncate text-sm font-medium text-muted-foreground">Inspeção Veicular</span>}
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-4">
        <ul className="space-y-0.5">
          {NAV_ITEMS.filter((item) => !item.permission || has(item.permission)).map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    collapsed && "justify-center px-0",
                    isActive
                      ? "bg-primary/12 text-primary"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )
                }
              >
                <item.icon className="size-[18px] shrink-0" strokeWidth={2} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            </li>
          ))}
          {canSeeAccess && (
            <li>
              <NavLink
                to="/acessos"
                title={collapsed ? "Acessos" : undefined}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    collapsed && "justify-center px-0",
                    isActive
                      ? "bg-primary/12 text-primary"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )
                }
              >
                <ShieldCheck className="size-[18px] shrink-0" strokeWidth={2} />
                {!collapsed && <span className="truncate">Acessos</span>}
              </NavLink>
            </li>
          )}
        </ul>
      </nav>

      <div className="shrink-0 border-t border-sidebar-border p-2.5">
        {!collapsed && (
          <div className="truncate px-2.5 pb-2 pt-1 text-xs text-muted-foreground">
            {session?.user.name} · {session?.user.roleName}
          </div>
        )}
        <div className={cn("flex items-center gap-1", collapsed ? "flex-col" : "justify-between")}>
          <button
            type="button"
            onClick={logout}
            title="Sair"
            className={cn(
              "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
              collapsed && "justify-center px-0",
            )}
          >
            <LogOut className="size-4 shrink-0" />
            {!collapsed && <span>Sair</span>}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            title={collapsed ? "Expandir menu" : "Recolher menu"}
            className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        </div>
      </div>
    </aside>
  );
}
