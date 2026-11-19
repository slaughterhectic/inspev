import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  ClipboardList,
  ListChecks,
  Users,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Painel", icon: LayoutDashboard, end: true },
  { to: "/ordens-servico", label: "Ordens de serviço", icon: ClipboardList },
  { to: "/checklists", label: "Checklists", icon: ListChecks },
  { to: "/inspetores", label: "Inspetores", icon: Users },
];

export function Sidebar() {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("inspev_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const location = useLocation();

  useEffect(() => {
    try {
      localStorage.setItem("inspev_sidebar_collapsed", String(collapsed));
    } catch {
      // ignore localStorage errors
    }
  }, [collapsed]);

  return (
    <aside
      className={cn(
        "sticky top-0 flex h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 z-40 select-none",
        collapsed ? "w-16" : "w-64",
      )}
    >
      {/* Brand Header */}
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-sidebar-border",
          collapsed ? "justify-center px-0" : "gap-3 px-5",
        )}
      >
        <Link
          to="/"
          aria-label="Início"
          className={cn(
            "flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-white shadow-soft transition-all",
            collapsed ? "size-9 p-1" : "px-2 py-1",
          )}
        >
          <img
            src="/logo.jpg"
            alt="Inspev"
            className={cn(collapsed ? "h-full w-full object-contain" : "h-7 w-auto object-contain")}
          />
        </Link>
        {!collapsed && (
          <div className="flex flex-col min-w-0">
            <span className="font-display text-sm font-semibold tracking-tight text-foreground truncate">
              INSPEV
            </span>
            <span className="text-[11px] font-medium text-muted-foreground truncate">
              Inspeção Veicular
            </span>
          </div>
        )}
      </div>

      {/* Nav List */}
      <nav className="flex-1 space-y-1.5 overflow-y-auto px-2 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = item.end
            ? location.pathname === item.to
            : location.pathname.startsWith(item.to);

          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              title={collapsed ? item.label : undefined}
              className={({ isActive: navActive }) => {
                const active = isActive || navActive;
                return cn(
                  "group relative flex items-center rounded-md text-sm font-medium transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  collapsed ? "h-10 justify-center px-0" : "h-10 gap-3 px-3",
                  active
                    ? "bg-accent text-foreground font-semibold"
                    : "text-muted-foreground hover:bg-card/70 hover:text-foreground",
                );
              }}
            >
              {({ isActive: navActive }) => {
                const active = isActive || navActive;
                return (
                  <>
                    {/* Active pill indicator */}
                    {active && (
                      <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-primary" />
                    )}
                    <Icon
                      className={cn(
                        "size-4 shrink-0 transition-colors",
                        active ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
                      )}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </>
                );
              }}
            </NavLink>
          );
        })}
      </nav>

      {/* Footer with Collapse/Expand Toggle */}
      <div className="shrink-0 border-t border-sidebar-border p-2">
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          title={collapsed ? "Expandir menu" : "Recolher menu"}
          aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
          className={cn(
            "flex w-full items-center rounded-md text-xs font-medium text-muted-foreground transition-colors hover:bg-card/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            collapsed ? "h-10 justify-center px-0" : "h-10 gap-3 px-3",
          )}
        >
          {collapsed ? (
            <PanelLeftOpen className="size-4 shrink-0" />
          ) : (
            <>
              <PanelLeftClose className="size-4 shrink-0" />
              <span className="truncate">Recolher menu</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
