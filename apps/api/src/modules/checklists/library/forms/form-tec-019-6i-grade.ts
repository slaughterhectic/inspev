import { QUADRANTES } from "@inspev/schema";
import { num, stage, table, template, text } from "../dsl";

/**
 * FORM TEC 019 — RTQ 6i Inspeção Periódica, folha 2/2 "Grade de inspeção":
 * thickness readings on the tank heads (one circle per head, four quadrants)
 * and the shell grid (rows A–D × weld sections 1–10), with the minimum found.
 */
export default template({
  key: "form-tec-019-6i-grade",
  family: "CIPP",
  name: "CIPP — RTQ 6i Grade de inspeção (espessuras)",
  sourceForm: "FORM TEC 019 6i Periódico — folha 2/2",
  serviceType: "cipp",
  description:
    "Grade de inspeção do tanque (RTQ 6i, inspeção periódica): espessuras medidas por quadrante nas calotas " +
    "dianteira e traseira e na tampa, e na grade do costado (linhas A–D × cordões de solda 1–10). " +
    "A espessura mínima encontrada é calculada automaticamente no laudo.",
  stages: [
    stage(
      "01. Calotas e tampa",
      ...table({
        title: "Espessura das calotas",
        rows: ["Dianteira", "Traseira", "Tampa"],
        cols: [...QUADRANTES],
        cell: "Espessura — {row} ({col})",
        kind: "numerico",
        unit: "mm",
        decimals: 1,
        code: "espessura.calota.{row}.{col}",
        layout: "quadrantes",
      }),
    ),
    stage(
      "02. Costado",
      ...table({
        title: "Espessura do costado",
        rows: ["A", "B", "C", "D"],
        cols: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
        cell: "Espessura costado — linha {row}, cordão {col}",
        kind: "numerico",
        unit: "mm",
        decimals: 1,
        code: "espessura.costado.{row}.{col}",
      }),
      num("02.02 Espessura mínima de projeto do costado", { unit: "mm", decimals: 1, code: "espessura.costado.projeto" }),
      text("02.03 Cordões de solda / quebra-ondas / descontinuidades encontradas"),
    ),
  ],
});
