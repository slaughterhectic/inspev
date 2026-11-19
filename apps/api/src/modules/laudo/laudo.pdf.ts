import { ValidationError } from "../../platform/http";
import { renderLaudoPdf } from "../../platform/pdf/laudo-pdf";
import { getLaudo, resolveTemplateForResponse } from "./laudo.service";

/**
 * Renders the current laudo for an OS to a PDF buffer. Requires a completed
 * (or at least started) inspection — there's nothing to print otherwise.
 * Renders against the response's own template *snapshot* (not the live
 * template), so editing a checklist after an inspection was submitted can't
 * change how that inspection's PDF looks — see `resolveTemplateForResponse`.
 */
export async function generateLaudoPdf(osId: string): Promise<Buffer> {
  const view = await getLaudo(osId);
  if (!view.response) {
    throw new ValidationError("Esta ordem de serviço ainda não tem uma inspeção preenchida.");
  }
  const template = await resolveTemplateForResponse(view.response);
  return renderLaudoPdf(view, template);
}
