/**
 * The built-in template library: every regulatory form transcribed from
 * `inspection-regulation-brazil/` (see `dsl.ts`). Imported on demand from the
 * web "Biblioteca" screen, and wholesale into an empty database on API boot.
 */
import type { LibraryTemplate } from "./dsl";
import formTec0021 from "./forms/form-tec-002-1";
import formTec0012 from "./forms/form-tec-001-2";
import formTec002 from "./forms/form-tec-002";
import formTec001 from "./forms/form-tec-001";
import formTec007 from "./forms/form-tec-007";
import formTec004 from "./forms/form-tec-004-sinistro";
import formTec009 from "./forms/form-tec-009-escolar";
import formTec0011 from "./forms/form-tec-001-1-antt";
import mercosulCaminhao from "./forms/mercosul-caminhao";
import civCaminhao from "./forms/civ-caminhao";
import civSemiReboque from "./forms/civ-semi-reboque";
import formTec12 from "./forms/form-tec-12-rtq-car";
import sumobColetivo from "./forms/sumob-coletivo";
import gerdauTratorCaminhao from "./forms/gerdau-trator-caminhao";
import formTec0196iGrade from "./forms/form-tec-019-6i-grade";

export type { LibraryTemplate } from "./dsl";

export const LIBRARY: LibraryTemplate[] = [
  formTec0021,
  formTec0012,
  formTec002,
  formTec001,
  formTec007,
  formTec004,
  formTec009,
  formTec0011,
  mercosulCaminhao,
  civCaminhao,
  civSemiReboque,
  formTec12,
  sumobColetivo,
  gerdauTratorCaminhao,
  formTec0196iGrade,
];

export function findLibraryTemplate(key: string): LibraryTemplate | undefined {
  return LIBRARY.find((t) => t.key === key);
}
