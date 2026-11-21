import { z } from "zod";

/**
 * The vehicle's registration data as printed on its CRLV — the "dados atuais do
 * veículo" block of every form. Reception types it once when opening the OS
 * (it's paperwork, not an inspection finding); it lands on the OS's laudo row.
 * Every field optional/nullable so it can be filled progressively.
 */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional();
const int = z.number().int().nonnegative().nullable().optional();
const kg = z.number().nonnegative().nullable().optional();

export const VehicleRegistration = z.object({
  renavam: text(20),
  marcaModelo: text(120),
  anoFabricacao: z.number().int().nullable().optional(),
  anoModelo: z.number().int().nullable().optional(),
  cor: text(40),
  especieTipo: text(80),
  combustivel: text(40),
  potenciaCilindrada: text(40),
  numLugares: int,
  carroceria: text(80),
  qtdEixos: int,
  qtdRodas: int,
  taraKg: kg,
  pbtKg: kg,
  cmtKg: kg,
});
export type VehicleRegistration = z.infer<typeof VehicleRegistration>;

export const VEHICLE_REGISTRATION_KEYS = Object.keys(VehicleRegistration.shape) as (keyof VehicleRegistration)[];

/**
 * Ambient conditions and stage times recorded by the inspector during the fill
 * (forms' "requisitos ambientais" / "horário de inspeção"). Sent with the
 * response and copied onto the laudo — only into fields still empty there.
 */
export const InspectionAmbient = z.object({
  temperatura: z.number().min(-50).max(80).nullable().optional(),
  umidade: z.number().min(0).max(100).nullable().optional(),
});
export type InspectionAmbient = z.infer<typeof InspectionAmbient>;
