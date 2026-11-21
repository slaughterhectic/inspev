import { useTranslation } from "react-i18next";
import type { VehicleRegistration } from "@inspev/schema";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Key = keyof VehicleRegistration;
type FieldDef = { key: Key; label: string; numeric?: boolean; placeholder?: string };

/**
 * The CRLV ("dados atuais do veículo") inputs, shared by the OS form (reception
 * fills them once) and the laudo review page.
 */
export function VehicleRegistrationFields({
  value,
  onChange,
  readOnly = false,
}: {
  value: VehicleRegistration;
  onChange: (next: VehicleRegistration) => void;
  readOnly?: boolean;
}) {
  const { t } = useTranslation();
  const fields: FieldDef[] = [
    { key: "renavam", label: t("laudo.fields.renavam"), placeholder: "00123456789" },
    { key: "marcaModelo", label: t("laudo.fields.marcaModelo"), placeholder: "VW/GOL 1.0" },
    { key: "cor", label: t("laudo.fields.cor") },
    { key: "anoFabricacao", label: t("laudo.fields.anoFabricacao"), numeric: true, placeholder: "2019" },
    { key: "anoModelo", label: t("laudo.fields.anoModelo"), numeric: true, placeholder: "2020" },
    { key: "especieTipo", label: t("laudo.fields.especieTipo"), placeholder: "Passageiro/Automóvel" },
    { key: "combustivel", label: t("laudo.fields.combustivel") },
    { key: "potenciaCilindrada", label: t("laudo.fields.potenciaCilindrada"), placeholder: "82cv/999cc" },
    { key: "numLugares", label: t("laudo.fields.numLugares"), numeric: true },
    { key: "carroceria", label: t("laudo.fields.carroceria") },
    { key: "qtdEixos", label: t("laudo.fields.qtdEixos"), numeric: true },
    { key: "qtdRodas", label: t("laudo.fields.qtdRodas"), numeric: true },
    { key: "taraKg", label: t("laudo.fields.taraKg"), numeric: true },
    { key: "pbtKg", label: t("laudo.fields.pbtKg"), numeric: true },
    { key: "cmtKg", label: t("laudo.fields.cmtKg"), numeric: true },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {fields.map((f) => {
        const v = value[f.key];
        return (
          <div key={f.key} className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">{f.label}</Label>
            <Input
              disabled={readOnly}
              inputMode={f.numeric ? "decimal" : undefined}
              value={v == null ? "" : String(v)}
              placeholder={f.placeholder}
              onChange={(e) => {
                const raw = e.target.value;
                let next: string | number | null = raw;
                if (f.numeric) {
                  const n = Number(raw.replace(",", "."));
                  next = raw.trim() === "" ? null : Number.isFinite(n) ? n : (v as number | null);
                }
                onChange({ ...value, [f.key]: next });
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

/** True when any CRLV field carries a value. */
export function hasVehicleRegistration(v: VehicleRegistration): boolean {
  return Object.values(v).some((x) => x != null && x !== "");
}
