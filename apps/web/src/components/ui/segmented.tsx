import * as React from "react";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { cn } from "@/lib/utils";

/**
 * Single-choice segmented control on Radix ToggleGroup (roving focus, arrow
 * keys, ARIA radio semantics). Each option may carry its own active colour
 * classes so A/R/NA read at a glance.
 */
export type SegmentOption<T extends string> = {
  value: T;
  label: React.ReactNode;
  title?: string;
  activeClassName?: string;
};

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
  className,
  "aria-label": ariaLabel,
}: {
  value: T | null | undefined;
  onChange: (v: T) => void;
  options: SegmentOption<T>[];
  size?: "sm" | "md";
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <ToggleGroup.Root
      type="single"
      value={value ?? ""}
      onValueChange={(v) => v && onChange(v as T)}
      aria-label={ariaLabel}
      className={cn("inline-flex shrink-0 rounded-lg border border-border bg-background p-0.5", className)}
    >
      {options.map((o) => (
        <ToggleGroup.Item
          key={o.value}
          value={o.value}
          title={o.title}
          className={cn(
            "inline-flex items-center justify-center rounded-md font-bold text-muted-foreground transition-colors",
            "hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            size === "sm" ? "h-7 min-w-8 px-2 text-xs" : "h-9 min-w-11 px-3 text-sm",
            "data-[state=on]:text-white",
            value === o.value && (o.activeClassName ?? "bg-primary"),
          )}
        >
          {o.label}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}
