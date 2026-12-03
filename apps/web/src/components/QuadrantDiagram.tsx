import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A `quadrantes` question group drawn like the paper "Grade de inspeção"
 * (RTQ 6i / CIPP): one circle per row — tank head, cover… — split into four
 * quadrants (the group's columns, in reading order), each showing its
 * reading. `cell` renders a quadrant's content: an input when filling, the
 * recorded value when reviewing.
 */
// centre of each quadrant: top-left, top-right, bottom-left, bottom-right
const SLOT = [
  "left-[30%] top-[30%] -translate-x-1/2 -translate-y-1/2",
  "left-[70%] top-[30%] -translate-x-1/2 -translate-y-1/2",
  "left-[30%] top-[70%] -translate-x-1/2 -translate-y-1/2",
  "left-[70%] top-[70%] -translate-x-1/2 -translate-y-1/2",
];

export function QuadrantDiagram({
  rows,
  cols,
  cell,
  min,
  unit,
  minLabel,
  size = 220,
}: {
  rows: string[];
  cols: string[];
  cell: (row: string, col: string) => ReactNode;
  min: number | null;
  unit?: string;
  minLabel: string;
  size?: number;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap justify-center gap-6">
        {rows.map((row) => (
          <figure key={row} className="flex flex-col items-center gap-1.5">
            <figcaption className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{row}</figcaption>
            <div className="relative" style={{ width: size, height: size }}>
              <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" aria-hidden>
                <circle cx="50" cy="50" r="48.5" className="fill-background stroke-foreground/50" strokeWidth="1.2" />
                <line x1="1.5" y1="50" x2="98.5" y2="50" className="stroke-border" strokeWidth="0.8" />
                <line x1="50" y1="1.5" x2="50" y2="98.5" className="stroke-border" strokeWidth="0.8" />
              </svg>
              {cols.slice(0, 4).map((col, i) => (
                <div key={col} className={cn("absolute", SLOT[i])} title={`${row} — ${col}`}>
                  {cell(row, col)}
                </div>
              ))}
            </div>
          </figure>
        ))}
      </div>
      <p className="text-center text-sm font-medium">
        {minLabel}:{" "}
        <span className="font-semibold tabular-nums">
          {min == null ? "—" : `${min.toLocaleString("pt-BR")}${unit ? ` ${unit}` : ""}`}
        </span>
      </p>
    </div>
  );
}
