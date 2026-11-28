import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  LayoutDashboard,
  CalendarDays,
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
  X,
  Globe,
} from "lucide-react";
import { useSession } from "@/lib/session";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { NotificationToggle } from "@/components/WorkOrderAlerts";
import { ExperimentalBadge } from "@/components/ExperimentalBadge";
import { cn } from "@/lib/utils";
import { countSolicitacoesNovas } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useLiveUpdates } from "@/lib/live";
import type { Permission } from "@inspev/schema";

type NavItemDef = {
  to: string;
  end?: boolean;
  key: string;
  icon: typeof LayoutDashboard;
  permission?: Permission;
  experimental?: boolean;
  /** Shows a live count of new website requests next to the label. */
  countsSolicitacoes?: boolean;
};

const NAV_ITEMS: NavItemDef[] = [
  { to: "/", end: true, key: "nav.dashboard", icon: LayoutDashboard },
  { to: "/ordens-servico", key: "nav.workOrders", icon: ClipboardList, permission: "os.view" },
  { to: "/pedidos-site", key: "nav.siteRequests", icon: Globe, permission: "os.view", countsSolicitacoes: true },
  { to: "/agenda", key: "nav.agenda", icon: CalendarDays, permission: "os.view", experimental: true },
  { to: "/checklists", key: "nav.checklists", icon: ListChecks, permission: "templates.view" },
  { to: "/certificados", key: "nav.certificates", icon: Award, permission: "certificates.view", experimental: true },
  { to: "/nao-conformidades", key: "nav.nonconformities", icon: AlertTriangle, permission: "nonconformities.view", experimental: true },
  { to: "/inspetores", key: "nav.inspectors", icon: Users, permission: "inspectors.manage" },
  { to: "/instrumentos", key: "nav.instruments", icon: Gauge, permission: "instruments.manage", experimental: true },
];

const STORAGE_KEY = "inspev_sidebar_collapsed";

interface SidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps) {
  const { t } = useTranslation();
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
      // ignore
    }
  }, [collapsed]);

  // Close mobile drawer on route changes
  useEffect(() => {
    if (mobileOpen && onMobileClose) {
      // Will be called when a NavLink is clicked via the nav click handler
    }
  }, [mobileOpen, onMobileClose]);

  const canSeeAccess = has("users.manage") || has("roles.manage");
  const canViewOs = has("os.view");
  const novasQ = useAsync(() => (canViewOs ? countSolicitacoesNovas() : Promise.resolve({ novas: 0 })), [canViewOs]);
  useLiveUpdates(novasQ.reload, ["solicitacoes"]);
  const novas = novasQ.data?.novas ?? 0;

  const navContent = (isMobile: boolean) => (
    <aside
      className={cn(
        "flex h-full flex-col border-r border-sidebar-border bg-sidebar",
        isMobile ? "w-72" : cn(
          "sticky top-0 h-screen shrink-0 transition-[width] duration-200",
          collapsed ? "w-[68px]" : "w-64",
        ),
      )}
    >
      <div className={cn("flex h-16 shrink-0 items-center border-b border-sidebar-border", (isMobile || !collapsed) ? "gap-3 px-5" : "justify-center px-0")}>
        <Link
          to="/"
          aria-label={t("nav.home")}
          className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-white shadow-soft", (!isMobile && collapsed) ? "size-9 p-1" : "")}
          onClick={isMobile ? onMobileClose : undefined}
        >
          <img src="/logo.jpg" alt="Inspev" className={cn((!isMobile && collapsed) ? "h-full w-full object-contain" : "h-8 w-auto")} />
        </Link>
        {(isMobile || !collapsed) && <span className="truncate text-sm font-semibold tracking-tight text-foreground">{t("nav.appSubtitle")}</span>}
        {isMobile && (
          <button
            type="button"
            onClick={onMobileClose}
            className="ml-auto flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
            aria-label="Close menu"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-4">
        <ul className="space-y-0.5">
          {NAV_ITEMS.filter((item) => !item.permission || has(item.permission)).map((item) => {
            const label = t(item.key);
            const itemTitle = (!isMobile && collapsed)
              ? (item.experimental ? `${label} (${t("common.experimental")})` : label)
              : undefined;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  title={itemTitle}
                  onClick={isMobile ? onMobileClose : undefined}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                      (!isMobile && collapsed) && "justify-center px-0",
                      isActive
                        ? "bg-primary/15 text-primary font-semibold"
                        : "text-muted-foreground hover:bg-accent hover:text-foreground",
                    )
                  }
                >
                  <div className="relative flex shrink-0 items-center justify-center">
                    <item.icon className="size-[18px]" strokeWidth={2} />
                    {(!isMobile && collapsed && item.experimental) && (
                      <ExperimentalBadge variant="dot" className="absolute -top-1 -right-1 ring-2 ring-sidebar" />
                    )}
                    {(!isMobile && collapsed && item.countsSolicitacoes && novas > 0) && (
                      <span className="absolute -top-1 -right-1 size-2 rounded-full bg-primary ring-2 ring-sidebar" />
                    )}
                  </div>
                  {(isMobile || !collapsed) && (
                    <>
                      <span className="truncate">{label}</span>
                      {item.experimental && (
                        <ExperimentalBadge size="xs" className="ml-auto shrink-0" />
                      )}
                      {item.countsSolicitacoes && novas > 0 && (
                        <span className="ml-auto shrink-0 rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground">
                          {novas}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              </li>
            );
          })}
          {canSeeAccess && (
            <li>
              <NavLink
                to="/acessos"
                title={(!isMobile && collapsed) ? t("nav.access") : undefined}
                onClick={isMobile ? onMobileClose : undefined}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                    (!isMobile && collapsed) && "justify-center px-0",
                    isActive
                      ? "bg-primary/15 text-primary font-semibold"
                      : "text-muted-foreground hover:bg-accent hover:text-foreground",
                  )
                }
              >
                <ShieldCheck className="size-[18px] shrink-0" strokeWidth={2} />
                {(isMobile || !collapsed) && <span className="truncate">{t("nav.access")}</span>}
              </NavLink>
            </li>
          )}
        </ul>
      </nav>

      <div className="shrink-0 space-y-2 border-t border-sidebar-border p-2.5">
        <div className={cn("px-1", (!isMobile && collapsed) && "flex justify-center")}>
          <LanguageSwitcher collapsed={!isMobile && collapsed} />
        </div>
        <div className={cn("px-1", (!isMobile && collapsed) && "flex justify-center")}>
          <NotificationToggle compact={!isMobile && collapsed} />
        </div>

        {(isMobile || !collapsed) && (
          <div className="truncate px-2.5 pt-1 text-xs text-muted-foreground">
            {session?.user.name} · {session?.user.roleName}
          </div>
        )}
        <div className={cn("flex items-center gap-1", (!isMobile && collapsed) ? "flex-col" : "justify-between")}>
          <button
            type="button"
            onClick={() => { logout(); if (isMobile) onMobileClose?.(); }}
            title={t("nav.logout")}
            className={cn(
              "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
              (!isMobile && collapsed) && "justify-center px-0",
            )}
          >
            <LogOut className="size-4 shrink-0" />
            {(isMobile || !collapsed) && <span>{t("nav.logout")}</span>}
          </button>
          {!isMobile && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? t("nav.expandMenu") : t("nav.collapseMenu")}
              title={collapsed ? t("nav.expandMenu") : t("nav.collapseMenu")}
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
            </button>
          )}
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop sidebar — hidden on mobile */}
      <div className="hidden lg:flex">
        {navContent(false)}
      </div>

      {/* Mobile drawer overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          {/* Backdrop */}
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onMobileClose}
            aria-hidden="true"
          />
          {/* Drawer panel */}
          <div className="absolute inset-y-0 left-0 flex h-full">
            {navContent(true)}
          </div>
        </div>
      )}
    </>
  );
}
