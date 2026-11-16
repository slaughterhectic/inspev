import { Link, NavLink, Outlet } from "react-router-dom";
import { cn } from "@/lib/utils";

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "text-sm font-medium transition-colors",
    isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
  );

export function AppLayout() {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-white/5 bg-background/70 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
          <div className="flex items-center gap-6">
            <Link
              to="/"
              aria-label="Início"
              className="rounded-lg bg-white px-3 py-1.5 shadow-soft ring-1 ring-white/10 transition-opacity hover:opacity-90"
            >
              <img src="/logo.jpg" alt="Inspev — Inspeção Veicular" className="h-7 w-auto" />
            </Link>
            <nav className="hidden items-center gap-5 sm:flex">
              <NavLink to="/" end className={navLinkClass}>
                Painel
              </NavLink>
              <NavLink to="/ordens-servico" className={navLinkClass}>
                Ordens de serviço
              </NavLink>
              <NavLink to="/checklists" className={navLinkClass}>
                Checklists
              </NavLink>
              <NavLink to="/inspetores" className={navLinkClass}>
                Inspetores
              </NavLink>
            </nav>
          </div>
          <span className="hidden rounded-full border border-white/10 px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground sm:inline">
            Inspeção Veicular
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-10">
        <Outlet />
      </main>
    </div>
  );
}
