import { useTranslation } from "react-i18next";
import { setLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({ collapsed = false }: { collapsed?: boolean }) {
  const { i18n } = useTranslation();
  const current = (i18n.language || "pt").startsWith("pt") ? "pt" : "en";

  return (
    <div
      className={cn(
        "flex items-center rounded-lg border border-border/80 bg-muted/40 p-0.5 text-xs font-semibold",
        collapsed ? "flex-col gap-0.5 w-full" : "gap-1",
      )}
    >
      <button
        type="button"
        onClick={() => setLanguage("pt")}
        className={cn(
          "flex items-center justify-center rounded-md px-2 py-1 transition-all",
          current === "pt"
            ? "bg-primary text-primary-foreground shadow-xs font-bold"
            : "text-muted-foreground hover:text-foreground",
          collapsed && "w-full text-[10px] px-1 py-0.5",
        )}
        title="Português (Brasil)"
      >
        🇧🇷 PT
      </button>
      <button
        type="button"
        onClick={() => setLanguage("en")}
        className={cn(
          "flex items-center justify-center rounded-md px-2 py-1 transition-all",
          current === "en"
            ? "bg-primary text-primary-foreground shadow-xs font-bold"
            : "text-muted-foreground hover:text-foreground",
          collapsed && "w-full text-[10px] px-1 py-0.5",
        )}
        title="English"
      >
        🇺🇸 EN
      </button>
    </div>
  );
}
