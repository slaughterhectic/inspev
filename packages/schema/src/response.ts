import { z } from "zod";
import { Id, Timestamp } from "./common";
import { VehiclePlate, VehicleChassis } from "./plate";
import { AnswerValue } from "./checklist";

/**
 * One answered question within a response. The photo is referenced by its
 * stored object path; the binary is uploaded/downloaded through a dedicated
 * photo endpoint, never embedded in this JSON. On-device the path may be a
 * local URI until uploaded.
 */
export const Answer = z.object({
  id: Id,
  responseId: Id,
  questionId: Id,
  /**
   * The A/R/NA verdict. For a numeric question this is the value *derived* from
   * the question's limits (see `deriveNumericVerdict`), so rollups and counts
   * treat measured items the same as conformity items.
   */
  value: AnswerValue,
  /**
   * The measured number for a `numerico` question; null for conformity answers.
   * Read back from a `double precision` column, so coerce defensively.
   */
  numberValue: z.coerce.number().nullable(),
  note: z.string().max(2000).nullable(),
  photoPath: z.string().max(1024).nullable(),
});
export type Answer = z.infer<typeof Answer>;

export const ResponseStatus = z.enum(["draft", "completed"]);
export type ResponseStatus = z.infer<typeof ResponseStatus>;

/**
 * A filled-out checklist. Created on the operator's device (offline) and pushed
 * to the server; the server treats responses as append-only, which is what
 * makes the daily sync conflict-free (templates flow down, responses flow up).
 */
export const ChecklistResponse = z.object({
  id: Id,
  templateId: Id,
  /**
   * The service order this inspection fulfils. Nullable on read for responses
   * created before inspections were OS-gated (and any ad-hoc/legacy row); every
   * new response carries one (see `NewChecklistResponse`).
   */
  ordemServicoId: Id.nullable(),
  /** The template content version that was answered. */
  templateVersion: z.number().int().positive(),
  vehiclePlate: z.string().max(16).nullable(),
  /** Alternate identifier when the vehicle has no plate (e.g. a new truck). */
  vehicleChassis: z.string().max(24).nullable(),
  status: ResponseStatus,
  /** Who filled it: resolved server-side from the device token, not client input. */
  inspectorId: Id.nullable(),
  startedAt: Timestamp,
  completedAt: Timestamp.nullable(),
  createdAt: Timestamp,
  answers: z.array(Answer),
});
export type ChecklistResponse = z.infer<typeof ChecklistResponse>;

/** List-row shape: a response with its answer count instead of the answers. */
export const ChecklistResponseSummary = ChecklistResponse.omit({ answers: true }).extend({
  /** Denormalized for the dashboard; null for responses created before device auth. */
  inspectorName: z.string().nullable(),
  /** Human OS number of the linked service order; null for legacy/unlinked rows. */
  ordemServicoNumero: z.coerce.number().int().positive().nullable(),
  answerCount: z.number().int().nonnegative(),
  atencaoCount: z.number().int().nonnegative(),
  nonConformingCount: z.number().int().nonnegative(),
  naCount: z.number().int().nonnegative(),
});
export type ChecklistResponseSummary = z.infer<typeof ChecklistResponseSummary>;

// ---- Input shape (what the device pushes on sync) ----

export const NewAnswer = z.object({
  questionId: Id,
  /** The verdict; for numeric answers the device sends the derived verdict. */
  value: AnswerValue,
  /** The measured number for a numeric answer; omitted/null for conformity ones. */
  numberValue: z.number().nullable().optional(),
  note: z.string().max(2000).nullable().optional(),
  photoPath: z.string().max(1024).nullable().optional(),
});
export type NewAnswer = z.infer<typeof NewAnswer>;

export const NewChecklistResponse = z
  .object({
    /** Client-generated UUID so retried pushes are idempotent. */
    id: Id,
    templateId: Id,
    /** The assigned service order this inspection fulfils — required, since a fill
     * can only be started from an OS handed to the inspector. */
    ordemServicoId: Id,
    templateVersion: z.number().int().positive(),
    vehiclePlate: VehiclePlate.nullable().optional(),
    vehicleChassis: VehicleChassis.nullable().optional(),
    startedAt: Timestamp,
    completedAt: Timestamp.nullable().optional(),
    answers: z.array(NewAnswer).min(1),
  })
  // A vehicle must be identifiable: plate for the common case, chassis when it
  // arrives without one.
  .refine((r) => Boolean(r.vehiclePlate || r.vehicleChassis), {
    message: "Informe a placa ou o chassi do veículo",
    path: ["vehiclePlate"],
  });
export type NewChecklistResponse = z.infer<typeof NewChecklistResponse>;
