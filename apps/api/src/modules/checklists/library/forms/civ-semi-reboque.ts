import { conf, num, stage, table, template, text } from "../dsl";

/** Formulário Técnico 011 rev. 01 — CIV reboque/semirreboque para produtos perigosos (PT-11). */
export default template({
  key: "civ-semi-reboque",
  family: "CIV",
  name: "CIV — Reboque / Semirreboque (Produtos Perigosos)",
  sourceForm: "Formulário Técnico 011 (PT-11) rev. 01",
  serviceType: "civ",
  description:
    "Lista de inspeção para reboques e semirreboques destinados ao transporte de produtos perigosos, " +
    "em conformidade com a Portaria Inmetro nº 127/2022. " +
    "Legenda: A = Aprovado · R = Reprovado · NA = Não aplicável.",
  stages: [
    stage(
      "01. Identificação",
      text("01.01 Quantidade de eixos e rodas (eixos / rodas)"),
      conf("01.02 Placa", { photos: ["Placa"] }),
      conf("01.03 Chassi", { photos: ["Chassi"] }),
      conf("01.04 Alteração não autorizada"),
      conf("01.05 Inspeção de recebimento"),
      conf("01.06 Horário de identificação da placa do veículo"),
      conf("01.07 Identificação do veículo: chassi legível"),
      conf("01.08 Conferência OS/documentos do veículo"),
    ),
    stage(
      "02. Equipamentos obrigatórios e proibidos",
      conf("02.01 Para-choques"),
      conf("02.02 Protetor lateral"),
      conf("02.03 Extintor de incêndio"),
      conf("02.04 Triângulo de segurança e ferramentas"),
      conf("02.05 Existência de modificação não constante no CRLV"),
      conf("02.06 Espelho de lona de freio"),
      conf("02.07 Farol traseiro"),
      conf("02.08 Estepe (conjunto pneu/roda sobressalente)"),
    ),
    stage(
      "03. Sistema e componentes complementares",
      conf("03.01 Chassi / monobloco"),
      conf("03.02 Para-lamas (quando aplicável)"),
      num("03.03 Altura do para-barro (quando aplicável)", {
        unit: "mm", decimals: 0, code: "dimensao.para_barro",
      }),
      conf("03.04 Carroceria"),
      conf("03.05 Carroceria basculante (quando aplicável)"),
    ),
    stage(
      "04. Sistema de sinalização e iluminação",
      conf("04.01 Lanternas indicadoras de direção"),
      conf("04.02 Lanternas de posição"),
      conf("04.03 Lanternas de freio"),
      conf("04.04 Lanternas de marcha à ré (quando obrigatório)"),
      conf("04.05 Lanterna de iluminação da placa traseira"),
      conf("04.06 Lanternas delimitadoras e lanternas laterais"),
      conf("04.07 Luzes intermitentes de advertência"),
      conf("04.08 Faixas refletivas (cobertura lateral e traseira)"),
      conf("04.09 Faixa refletiva do para-choque (quando obrigatória)"),
      conf("04.10 Instalação elétrica"),
    ),
    stage(
      "05. Sistema de freios",
      num("05.01 Desequilíbrio freios de serviço — eixo 1 (≤ 20%)", {
        unit: "%", decimals: 0, max: 20, instrument: "PI039", code: "freio.deseq_eixo1",
      }),
      num("05.02 Desequilíbrio freios de serviço — eixo 2 (≤ 20%)", {
        unit: "%", decimals: 0, max: 20, instrument: "PI039", code: "freio.deseq_eixo2",
      }),
      num("05.03 Desequilíbrio freios de serviço — eixo 3 (≤ 20%)", {
        unit: "%", decimals: 0, max: 20, instrument: "PI039", code: "freio.deseq_eixo3",
      }),
      num("05.04 Desequilíbrio freios de serviço — eixo 4 (≤ 20%)", {
        unit: "%", decimals: 0, max: 20, instrument: "PI039", code: "freio.deseq_eixo4",
      }),
      num("05.05 Inspeção mecanizada do freio de estacionamento (eficiência ≥ 18%)", {
        unit: "%", decimals: 0, min: 18, instrument: "PI039", code: "freio.estacionamento",
      }),
      num("05.06 Eficiência total do sistema de freio", {
        unit: "%", decimals: 0, instrument: "PI039", code: "freio.eficiencia_total",
      }),
      conf("05.07 Circuito de freio (tubulações/conexões etc.)"),
      conf("05.08 Discos, tambores e outros"),
      conf("05.09 Estanqueidade do sistema de ar/vácuo/líquido"),
    ),
    stage(
      "06. Eixos e sistema de suspensão",
      conf("06.01 Eixos / mecanismo de elevação de eixo"),
      conf("06.02 Elementos elásticos (molas)"),
      conf("06.03 Elementos absorvedores de energia (amortecedores)"),
      conf("06.04 Elementos estruturais (braços, suportes…)"),
      conf("06.05 Elementos de articulação"),
      conf("06.06 Elementos de regulagem (excêntricos etc.)"),
      conf("06.07 Elementos limitadores (batentes)"),
      conf("06.08 Elementos de fixação (grampos, parafusos)"),
      conf("06.09 Elementos complementares (estabilizadores)"),
      conf("06.10 Suspensão pneumática (quando aplicável)"),
    ),
    stage(
      "07. Pneus",
      conf("07.01 Estado geral das rodas/aros"),
      conf("07.02 Simetria de pneus e rodas"),
      conf("07.03 Estado geral dos pneus"),
    ),
    stage(
      "08. Quinta-roda",
      conf("08.01 Fixação e integridade (quando aplicável)"),
      conf("08.02 Integridade dos apoios (quando aplicável)"),
      conf("08.03 Funcionamento mecânico do engate (quando aplicável)"),
    ),
    stage(
      "09. Veículo chassi porta-contêiner",
      conf("09.01 Atendimento à Res. CONTRAN 725/88 (quando aplicável)"),
      conf("09.02 Dispositivos de fixação operacionais (quando aplicável)"),
    ),
    stage(
      "10. Dolly",
      conf("10.01 Estado do cambão"),
      conf("10.02 Estado do engate"),
    ),
    stage(
      "11. Pino-rei e mesa",
      num("11.01 Diâmetro mínimo do pescoço do pino-rei (48 mm) — 1ª medida", {
        unit: "mm", decimals: 2, min: 48, instrument: "PI060", code: "pino_rei.diametro_1",
      }),
      num("11.01 Diâmetro mínimo do pescoço do pino-rei (48 mm) — 2ª medida", {
        unit: "mm", decimals: 2, min: 48, instrument: "PI060", code: "pino_rei.diametro_2",
      }),
      num("11.01 Diâmetro mínimo do pescoço do pino-rei (48 mm) — 3ª medida", {
        unit: "mm", decimals: 2, min: 48, instrument: "PI060", code: "pino_rei.diametro_3",
      }),
      conf("11.02 Mesa do pino-rei — fixação, conservação e empenamento"),
      conf("11.02 Mesa do pino-rei — existência de trincas observáveis"),
    ),
    stage(
      "12. Para-choque e protetor lateral para veículos de carga",
      num("12.01 Altura do para-choque", { unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.altura" }),
      num("12.01 Comprimento do para-choque", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.comprimento",
      }),
      num("12.01 Largura do para-choque", { unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.largura" }),
      num("12.01 Recuo do para-choque", { unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.recuo" }),
      num("12.02 Altura do protetor lateral", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.altura",
      }),
      num("12.02 Perfil da barra do protetor lateral", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.perfil",
      }),
      num("12.02 Distância entre barras do protetor lateral", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.dist_barras",
      }),
      num("12.02 Distância do protetor lateral até os pneus", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.dist_pneus",
      }),
      num("12.02 Distância do protetor lateral até a carroceria", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.dist_carroceria",
      }),
    ),
    stage(
      "13. Pneus (avaliação por eixo)",
      conf("Pneus avaliados visualmente"),
      table({
        title: "Tipo de pneus",
        rows: ["1º eixo", "2º eixo", "3º eixo", "4º eixo", "Estepe"],
        cols: ["Tipo de pneus"],
        kind: "conformidade",
        cell: "Tipo de pneus — {row}",
      }),
      table({
        title: "Menor profundidade do sulco (mm)",
        rows: ["1º eixo", "2º eixo", "3º eixo", "4º eixo", "Estepe"],
        cols: ["Esquerdo externo", "Esquerdo interno", "Direito externo", "Direito interno"],
        kind: "numerico",
        unit: "mm",
        decimals: 1,
        min: 1.6,
        cell: "Sulco — {row} {col}",
        code: "pneu.sulco.{row}.{col}",
      }),
    ),
  ],
});
