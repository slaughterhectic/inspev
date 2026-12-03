/**
 * Tiny authoring DSL for the built-in template library — the regulatory forms in
 * `inspection-regulation-brazil/` transcribed into `NewChecklistTemplate`s.
 * Each form file reads like the paper it reproduces: one `stage()` per numbered
 * section, `conf()` for an A/R/NA line, `num()` for a measured value, `text()`
 * for a blank to fill and `table()` for the per-axle / per-compartment grids.
 * Item numbers ("05.02") are derived from position, matching the forms.
 */
import {
  expandGroupGenerator,
  type GroupLayout,
  type NewChecklistTemplate,
  type NewQuestion,
  type NewStage,
  type ServiceType,
} from "@inspev/schema";

export type LibraryTemplate = {
  /** Stable slug used by the import endpoint (e.g. `form-tec-002-1`). */
  key: string;
  /** Regime family shown as a chip in the library UI. */
  family: string;
  template: NewChecklistTemplate;
};

type Opts = { photos?: string[] };

/**
 * Splits a leading form item number off the label: `"02.12 Ferramentas"` →
 * `{ itemCode: "02.12", text: "Ferramentas" }`. Lets each form file be written
 * as it reads on paper while still storing the number as data.
 */
function split(label: string): { itemCode: string | null; text: string } {
  const m = /^(\d{1,2}(?:\.\d{1,2})+)\.?\s+(.+)$/.exec(label.trim());
  return m ? { itemCode: m[1]!, text: m[2]! } : { itemCode: null, text: label.trim() };
}

/** A/R/NA judgement item. */
export const conf = (label: string, opts: Opts = {}): NewQuestion => ({
  kind: "conformidade",
  ...split(label),
  photoSlots: opts.photos ?? [],
  groupKey: null,
  rowLabel: null,
  columnLabel: null,
  groupLayout: null,
});

type NumOpts = Opts & {
  unit: string;
  decimals?: number;
  min?: number | null;
  max?: number | null;
  /** EIME / instrument reference printed on the form (e.g. "PI039"). */
  instrument?: string | null;
  /** Stable measurement key for the laudo (e.g. `freio.deseq_dianteiro`). */
  code?: string | null;
};

/** Measured item; the verdict is derived from `min`/`max`. */
export const num = (label: string, o: NumOpts): NewQuestion => ({
  kind: "numerico",
  ...split(label),
  photoSlots: o.photos ?? [],
  groupKey: null,
  rowLabel: null,
  columnLabel: null,
  groupLayout: null,
  unit: o.unit,
  decimals: o.decimals ?? 1,
  min: o.min ?? null,
  max: o.max ?? null,
  code: o.code ?? null,
  instrumentCode: o.instrument ?? null,
});

/** Free-text blank (descriptions, values written by hand on the form). */
export const text = (label: string, opts: Opts = {}): NewQuestion => ({
  kind: "texto_livre",
  ...split(label),
  photoSlots: opts.photos ?? [],
  groupKey: null,
  rowLabel: null,
  columnLabel: null,
  groupLayout: null,
});

type TableOpts = {
  /** Table title, shown above the grid (also its `groupKey`). */
  title: string;
  rows: string[];
  cols: string[];
  /** Per-cell label; `{row}` and `{col}` are substituted. */
  cell?: string;
  /** Drawn as a grid (default) or as quadrant circles, one per row. */
  layout?: GroupLayout;
} & (
  | { kind: "conformidade" }
  | { kind: "numerico"; unit: string; decimals?: number; min?: number | null; max?: number | null; code?: string }
);

/** Row × column grid (tyres per axle, tank compartments, …). Returns its cells. */
export const table = (o: TableOpts): NewQuestion[] =>
  expandGroupGenerator({
    groupKey: o.title,
    rowLabels: o.rows,
    columnLabels: o.cols,
    textTemplate: o.cell ?? `${o.title} — {row} {col}`,
    kind: o.kind,
    layout: o.layout,
    ...(o.kind === "numerico"
      ? { unit: o.unit, decimals: o.decimals ?? 1, min: o.min ?? null, max: o.max ?? null, codeTemplate: o.code }
      : {}),
  });

/** One numbered section of the form. Accepts items and spread `table()` results. */
export const stage = (name: string, ...items: (NewQuestion | NewQuestion[])[]): NewStage => ({
  name,
  questions: items.flat(),
});

export const template = (t: {
  key: string;
  family: string;
  name: string;
  sourceForm: string;
  serviceType: ServiceType;
  description: string;
  stages: NewStage[];
}): LibraryTemplate => ({
  key: t.key,
  family: t.family,
  template: {
    name: t.name,
    description: t.description,
    serviceType: t.serviceType,
    sourceForm: t.sourceForm,
    isActive: true,
    stages: t.stages,
  },
});
