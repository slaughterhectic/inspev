import { conf, num, stage, table, template, text } from "../dsl";

/** FORM-TEC-012 rev. 07 — Relatório de inspeção de equipamentos para transporte de sólidos (PT-12). */
export default template({
  key: "form-tec-12",
  family: "CIPP",
  name: "RTQ — Carroçaria para Transporte de Sólidos (FORM-TEC-12)",
  sourceForm: "FORM-TEC-12 rev. 07",
  serviceType: "cipp",
  description:
    "Relatório de inspeção de equipamentos destinados ao transporte de sólidos (carroçarias), conforme " +
    "Portaria Inmetro nº 128/2022 — formulário vinculado ao PT-12. " +
    "Legenda: A = Aprovado · R = Reprovado · NA = Não aplicável.",
  stages: [
    stage(
      "02. Carroçaria",
      num("02.01 Afastamento mínimo de 50 mm da cabina", {
        unit: "mm", decimals: 0, min: 50, instrument: "PI077", code: "carrocaria.afastamento_cabina",
      }),
      conf("02.02 Fixação dos componentes"),
    ),
    stage(
      "03. Assoalho",
      conf("03.01 Conservação"),
      conf("03.02 Fixação"),
      conf("03.03 Espaçamento (madeira)"),
      conf("03.04 Reparo (sobreposição)"),
      conf("03.05 Furos, trincas, rachaduras, corrosão"),
    ),
    stage(
      "04. Componentes — laterais, teto, guardas, sobreguardas, painel dianteiro, tampas, portas etc.",
      conf("04.01 Fixação"),
      conf("04.02 Furos, trincas, corrosão, decomposição"),
      conf("04.03 Elementos (ausência, incompletos, emendas)"),
      conf("04.04 Fixação (parafusos, porcas)"),
      conf("04.05 Integridade (soldas, rebites)"),
    ),
    stage(
      "05. Dispositivo de amarração — cabos, correntes, ganchos, catracas, arcos, perfis superiores etc.",
      conf("05.01 Fixação"),
      conf("05.02 Operação"),
      conf("05.03 Conservação"),
      conf("05.04 Pontos de amarração (quantidade/medidas)"),
    ),
    stage(
      "06. Dispositivo de travamento — dispositivos roscados, cupilhados, trincos etc.",
      conf("06.01 Conservação"),
      conf("06.02 Atuação"),
      conf("06.03 Fixação (cupilhas)"),
      conf("06.04 Operacionalidade (porcas)"),
    ),
    stage(
      "07. Calços de grampos \"U\"",
      conf("07.01 Integridade"),
      conf("07.02 Posicionamento"),
      conf("07.03 Existência de canal central"),
    ),
    stage(
      "08. Elementos de apoio e fixação ao chassi",
      conf("08.01 Instalação/apoio"),
      conf("08.02 Integridade"),
    ),
    stage(
      "09. Grampos de fixação",
      conf("09.01 Integridade"),
      conf("09.02 Fixação"),
      conf("09.03 Existência (porca e contraporca autotravante)"),
      conf("09.04 Lâminas (trinca, rachadura, deformação)"),
    ),
    stage(
      "10. Juntas de apoio",
      conf("10.01 Material (resistência/finalidade)"),
      conf("10.02 Alinhamento"),
      conf("10.03 Conservação"),
      conf("10.04 Empeno, rachadura, decomposição"),
      conf("10.05 Faiscamento (explosivos)"),
    ),
    stage(
      "11. Placas metálicas ou parafusos",
      conf("11.01 Conservação"),
      conf("11.02 Fixação (parafusos e porcas)"),
      conf("11.03 Integridade (soldas)"),
      conf("11.04 Elementos (completos)"),
      conf("11.05 Fixação (parafusos passantes)"),
    ),
    stage(
      "12. Elementos de articulação — pinos e dobradiças",
      conf("12.01 Completos"),
      conf("12.02 Integridade"),
      conf("12.03 Fixação"),
      conf("12.04 Corrosão"),
    ),
    stage(
      "13. Elementos estruturais — longarinas, travessas, colunas e anéis de reforço",
      conf("13.01 Conservação"),
      conf("13.03 Emenda (carroçarias metálicas)"),
    ),
    stage(
      "14. Retenção",
      conf("14.01 Condição (derramamento, perda de produto)"),
      conf("14.02 Conservação"),
    ),
    stage(
      "15. Tirante (reforço estrutural longitudinal para veículos com PBT acima de 4500 kgf)",
      conf("15.01 Existência"),
      conf("15.02 Conservação"),
      conf("15.03 Fixação (elementos/componentes)"),
      conf("15.04 Completos"),
      conf("15.05 Integridade"),
      conf("15.06 Fixação"),
    ),
    stage(
      "15. Dados do equipamento",
      text("Tipo"),
      text("Material"),
      text("Fabricante"),
      text("Grupos aptos a transportar"),
      num("Comprimento", { unit: "mm", decimals: 0, instrument: "PI077", code: "equipamento.comprimento" }),
      num("Largura", { unit: "mm", decimals: 0, instrument: "PI077", code: "equipamento.largura" }),
      num("Altura", { unit: "mm", decimals: 0, instrument: "PI077", code: "equipamento.altura" }),
      num("Distância topo/solo", { unit: "mm", decimals: 0, instrument: "PI077", code: "equipamento.topo_solo" }),
    ),
    stage(
      "16. Simbologia de risco",
      table({
        title: "Simbologia de risco",
        rows: ["Dianteira", "Traseira", "Esquerda", "Direita"],
        cols: ["Painel de segurança (400 × 300 mm)", "Rótulo de risco (300 × 300 mm)"],
        kind: "conformidade",
        cell: "Simbologia de risco — {row}: {col}",
      }),
    ),
  ],
});
