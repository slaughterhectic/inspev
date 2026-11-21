import { z } from "zod";
import { Id, Timestamp } from "./common";
import { VehiclePlate, VehicleChassis } from "./plate";
import { AnswerValue } from "./checklist";
import { InspectionAmbient } from "./vehicle-registration";
import { NewInspectorSignature } from "./signature";

/** One captured photo for a question's named shot slot (see `Question.photoSlots`). */
export const AnswerPhoto = z.object({
  slot: z.string().max(80),
  photoPath: z.string().max(1024),
});
export type AnswerPhoto = z.infer<typeof AnswerPhoto>;

/**
 * One answered question within a response. Photos are referenced by their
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
   * treat measured items the same as conformity items. Null for `texto_livre`
   * questions, which carry no judgement.
   */
  value: AnswerValue.nullable(),
  /**
   * The measured number for a `numerico` question; null otherwise. Read back
   * from a `double precision` column, so coerce defensively.
   */
  numberValue: z.coerce.number().nullable(),
  /** The free-text content for a `texto_livre` question; null otherwise. */
  textValue: z.string().max(4000).nullable(),
  note: z.string().max(2000).nullable(),
  photos: z.array(AnswerPhoto),
});
export type Answer = z.infer<typeof Answer>;

export const ResponseStatus = z.enum(["draft", "completed"]);
export type ResponseStatus = z.infer<typeof ResponseStatus>;

/**
 * A filled-out checklist. Created on the operator's device/browser (mobile may
 * be offline) and pushed to the server; the server treats a *completed*
 * response as immutable — a correction after completion is a new response that
 * `supersedesResponseId` links back to the original (brief §4: "amended by
 * adding a supplement, not by overwriting"), not an edit in place.
 */
export const ChecklistResponse = z.object({
  id: Id,
  templateId: Id,
  /**
   * The service order this inspection fulfils. Nullable on read for legacy/ad-hoc
   * rows; every new response carries one (see `NewChecklistResponse`).
   */
  ordemServicoId: Id.nullable(),
  /** The template content version that was answered. */
  templateVersion: z.number().int().positive(),
  vehiclePlate: z.string().max(16).nullable(),
  /** Alternate identifier when the vehicle has no plate (e.g. a new truck). */
  vehicleChassis: z.string().max(24).nullable(),
  status: ResponseStatus,
  /** Who filled it: resolved server-side from the device token/session, not client input. */
  inspectorId: Id.nullable(),
  /** The original response this one amends, if it's a correction/supplement. */
  supersedesResponseId: Id.nullable(),
  startedAt: Timestamp,
  completedAt: Timestamp.nullable(),
  createdAt: Timestamp,
  answers: z.array(Answer),
});
export type ChecklistResponse = z.infer<typeof ChecklistResponse>;

/** List-row shape: a response with its answer count instead of the answers. */
export const ChecklistResponseSummary = ChecklistResponse.omit({ answers: true }).extend({
  /** Denormalized for the dashboard; null for responses created before auth. */
  inspectorName: z.string().nullable(),
  /** Human OS number of the linked service order; null for legacy/unlinked rows. */
  ordemServicoNumero: z.coerce.number().int().positive().nullable(),
  answerCount: z.number().int().nonnegative(),
  atencaoCount: z.number().int().nonnegative(),
  nonConformingCount: z.number().int().nonnegative(),
  naCount: z.number().int().nonnegative(),
});
export type ChecklistResponseSummary = z.infer<typeof ChecklistResponseSummary>;

// ---- Input shape (what the client pushes on submit/sync) ----

export const NewAnswerPhoto = AnswerPhoto;
export type NewAnswerPhoto = z.infer<typeof NewAnswerPhoto>;

export const NewAnswer = z.object({
  questionId: Id,
  /** The verdict; for numeric answers the client sends the derived verdict. Omit/null for texto_livre. */
  value: AnswerValue.nullable().optional(),
  /** The measured number for a numeric answer; omitted/null otherwise. */
  numberValue: z.number().nullable().optional(),
  /** The free-text content for a texto_livre answer; omitted/null otherwise. */
  textValue: z.string().max(4000).nullable().optional(),
  note: z.string().max(2000).nullable().optional(),
  photos: z.array(NewAnswerPhoto).max(8).optional().default([]),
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
    supersedesResponseId: Id.nullable().optional(),
    startedAt: Timestamp,
    completedAt: Timestamp.nullable().optional(),
    answers: z.array(NewAnswer).min(1),
    /** Temperature/humidity measured on site (optional; pre-1.2 clients omit it). */
    ambiente: InspectionAmbient.optional(),
    /** When each stage was started, label → "HH:MM" (filled automatically by the app). */
    horarios: z.record(z.string().max(80), z.string().max(20)).optional(),
    /** The inspector's handwritten signature, captured at submit (optional for older apps). */
    inspectorSignature: NewInspectorSignature.optional(),
  })
  // A vehicle must be identifiable: plate for the common case, chassis when it
  // arrives without one.
  .refine((r) => Boolean(r.vehiclePlate || r.vehicleChassis), {
    message: "Informe a placa ou o chassi do veículo",
    path: ["vehiclePlate"],
  });
export type NewChecklistResponse = z.infer<typeof NewChecklistResponse>;
