import { Outlet } from "react-router-dom";
import { Sidebar } from "@/components/Sidebar";

export function AppLayout() {
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Sidebar />
      <main className="min-w-0 flex-1 px-5 py-8 md:px-8 lg:px-10 overflow-x-hidden">
        <div className="mx-auto max-w-6xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
