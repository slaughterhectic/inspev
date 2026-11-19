import { NotFoundError, ValidationError } from "../../platform/http";
import { savePdf } from "../../platform/storage";
import type { Certificate, IssueCertificate } from "@inspev/schema";
import * as repo from "./certificate.repo";

export const listAll = repo.listAll;

export function listCertificatesForOs(osId: string): Promise<Certificate[]> {
  return repo.listForOs(osId);
}

export async function issueCertificate(input: IssueCertificate): Promise<Certificate> {
  const certificate = await repo.insertCertificate({
    ordemServicoId: input.ordemServicoId,
    tipo: input.tipo,
    validoAte: input.validoAte ?? null,
    responsavelTecnicoId: input.responsavelTecnicoId ?? null,
  });

  // Generate the PDF right away so it's ready to download; a failure here
  // leaves the certificate issued (its number is reserved either way) and
  // just without a cached PDF — the laudo PDF route can still render on demand.
  try {
    // Lazy import to keep the laudo<->certificates cycle resolved at call time.
    const { generateLaudoPdf } = await import("../laudo/laudo.pdf");
    const pdf = await generateLaudoPdf(input.ordemServicoId);
    const pdfPath = `${certificate.id}.pdf`;
    await savePdf(pdfPath, pdf);
    await repo.setPdfPath(certificate.id, pdfPath);
    return { ...certificate, pdfPath };
  } catch (e) {
    console.warn(`[certificates] PDF generation deferred for ${certificate.id}:`, e);
    return certificate;
  }
}

export async function cancelCertificate(id: string): Promise<Certificate> {
  const cancelled = await repo.cancel(id);
  if (!cancelled) throw new NotFoundError("Certificate");
  return cancelled;
}

export async function getCertificatePdfPath(id: string): Promise<string> {
  const certificate = await repo.findCertificate(id);
  if (!certificate) throw new NotFoundError("Certificate");
  if (!certificate.pdfPath) throw new ValidationError("PDF ainda não foi gerado para este certificado.");
  return certificate.pdfPath;
}
