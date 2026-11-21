import { conf, num, stage, table, template } from "../dsl";

/** FORM-TEC-004 rev. 04 — Inspeção de veículos automotores recuperados de sinistro (PT-04). */
export default template({
  key: "form-tec-004",
  family: "CSV",
  name: "Inspeção de Veículos Automotores Recuperados de Sinistro",
  sourceForm: "FORM-TEC-004 rev. 04",
  serviceType: "csv",
  description:
    "Lista para inspeção de veículos automotores recuperados de sinistro (formulário vinculado ao PT-04). " +
    "Legenda: A = Aprovado · R = Reprovado · NA = Não aplicável.",
  stages: [
    stage(
      "01. Identificação / Documentação da amostra",
      conf("01.01 Identificação (placa e chassi)", { photos: ["Placa", "Chassi"] }),
      conf("01.02 Documentação do sinistro"),
    ),
    stage(
      "02. Equipamentos obrigatórios e proibidos",
      conf("02.01 Para-choques"),
      conf("02.02 Protetor lateral"),
      conf("02.03 Espelhos retrovisores"),
      conf("02.04 Para-brisa (integridade)"),
      conf("02.05 Limpador e lavador de para-brisa (funcionamento e conservação) — EIME PI022"),
      conf("02.06 Para-sol"),
      conf("02.07 Velocímetro"),
      conf("02.08 Buzina"),
      conf("02.09 Cintos de segurança"),
      conf("02.10 Extintor de incêndio"),
      conf("02.11 Triângulo de segurança"),
      conf("02.12 Ferramentas"),
      conf("02.13 Estepe (conjunto pneu/roda sobressalente)"),
      conf("02.14 Protetor de rodas traseiras (quando aplicável)"),
      conf("02.15 Tacógrafo (quando aplicável)"),
      conf("02.16 Cinta de segurança da árvore de transmissão"),
      conf("02.17 Encosto de cabeça (a partir de 01/01/1999)"),
      conf("02.18 Farol traseiro"),
      conf("02.19 Luzes intermitentes de sinalização de teto"),
      conf("02.20 Tanque suplementar não regulamentado"),
      num("02.21 Capacidade total do tanque suplementar (máx. 1.200 L)", {
        unit: "L", decimals: 0, max: 1200, code: "tanque.suplementar_capacidade",
      }),
      conf("02.22 Detector de radar"),
    ),
    stage(
      "03. Sistema de sinalização",
      conf("03.01 Lanternas indicadoras de direção"),
      conf("03.02 Lanternas de posição"),
      conf("03.03 Lanternas de freio"),
      conf("03.04 Lanternas de marcha à ré (quando obrigatório)"),
      conf("03.05 Lanterna de freio elevada"),
      conf("03.06 Lanternas delimitadoras e lanternas laterais"),
      conf("03.07 Luzes intermitentes de advertência"),
      conf("03.08 Retrorrefletores"),
      conf("03.09 Faixas refletivas (cobertura lateral e traseira)"),
      conf("03.10 Faixa refletiva do para-choque (quando obrigatória)"),
    ),
    stage(
      "04. Sistema de iluminação",
      conf("04.01 Faróis principais / inspeção visual"),
      conf("04.02 Luzes do painel"),
      conf("04.03 Faróis de longo alcance"),
      conf("04.04 Faróis de neblina (uso facultativo)"),
      conf("04.05 Lanterna de iluminação da placa traseira"),
      num("04.06 Intensidade luminosa — farol baixo direito", {
        unit: "lux", decimals: 2, instrument: "PI066", code: "iluminacao.intensidade.dir",
      }),
      num("04.06 Intensidade luminosa — farol baixo esquerdo", {
        unit: "lux", decimals: 2, instrument: "PI066", code: "iluminacao.intensidade.esq",
      }),
      conf("04.07 Alinhamento horizontal/vertical dos faróis (PI066)"),
    ),
    stage(
      "05. Sistema de freios",
      num("05.01 Desequilíbrio freios de serviço — dianteiro (≤ 20%)", {
        unit: "%", decimals: 0, max: 20, instrument: "PI039", code: "freio.deseq_dianteiro",
      }),
      num("05.02 Desequilíbrio freios de serviço — traseiro (≤ 20%)", {
        unit: "%", decimals: 0, max: 20, instrument: "PI039", code: "freio.deseq_traseiro",
      }),
      num("05.03 Eficiência total de frenagem", {
        unit: "%", decimals: 0, instrument: "PI039", code: "freio.eficiencia_total",
      }),
      num("05.04 Inspeção mecanizada do freio de estacionamento (eficiência ≥ 18%)", {
        unit: "%", decimals: 0, min: 18, instrument: "PI039", code: "freio.estacionamento",
      }),
      conf("05.05 Estanqueidade do sistema de ar/vácuo/líquido"),
      conf("05.06 Reservatório do líquido de freio"),
      conf("05.07 Circuito de freio (tubulações/conexões, etc.)"),
      conf("05.08 Inspeção visual — comando"),
      conf("05.09 Inspeção visual — servofreio"),
      conf("05.10 Discos, tambores e outros"),
      conf("05.11 Manômetro(s) / válvula(s) (funcionamento)"),
      num("05.12 Reservatório de ar/vácuo — tempo para elevar a pressão de 0 a 1 bar (máx. 60 s)", {
        unit: "s", decimals: 0, max: 60, instrument: "PI022", code: "freio.ar.tempo_0_1bar",
      }),
    ),
    stage(
      "06. Sistema de direção",
      num("06.01 Inspeção mecanizada — alinhamento (≤ 7 m/km)", {
        unit: "m/km", decimals: 1, min: -7, max: 7, instrument: "PI063", code: "direcao.alinhamento",
      }),
      conf("06.02 Volante e coluna"),
      conf("06.03 Inspeção de funcionamento do sistema"),
      conf("06.04 Mecanismo, barras, braços e articulações"),
      conf("06.05 Setor de direção hidráulica (quando aplicável)"),
      conf("06.06 Amortecedor de direção (quando aplicável)"),
    ),
    stage(
      "07. Eixos e sistema de suspensão",
      num("07.01 Desequilíbrio suspensão dianteira (≤ 15%)", {
        unit: "%", decimals: 0, max: 15, instrument: "PI004", code: "suspensao.deseq_dianteira",
      }),
      num("07.02 Desequilíbrio suspensão traseira (≤ 15%)", {
        unit: "%", decimals: 0, max: 15, instrument: "PI004", code: "suspensao.deseq_traseira",
      }),
      num("07.03 Eficiência da suspensão individual por roda (≥ 15%)", {
        unit: "%", decimals: 0, min: 15, instrument: "PI004", code: "suspensao.eficiencia_roda",
      }),
      conf("07.04 Eixos"),
      conf("07.05 Elementos elásticos (molas)"),
      conf("07.06 Elementos absorvedores de energia (amortecedores)"),
      conf("07.07 Elementos estruturais (braços, suportes, tensores)"),
      conf("07.08 Elementos de articulação"),
      conf("07.09 Elementos de regulagem (excêntricos etc.)"),
      conf("07.10 Elementos limitadores (batentes)"),
      conf("07.11 Elementos de fixação (grampos, parafusos)"),
      conf("07.12 Elementos complementares (estabilizadores)"),
      conf("07.13 Suspensão pneumática (quando aplicável)"),
    ),
    stage(
      "08. Pneus e rodas",
      conf("08.01 Estado geral das rodas/aros"),
      conf("08.02 Simetria de pneus e rodas"),
      conf("08.03 Estado geral dos pneus"),
      conf("08.04 Desgaste da banda de rodagem"),
    ),
    stage(
      "09. Componentes complementares",
      conf("09.01 Portas e tampas"),
      conf("09.02 Vidros e janelas"),
      conf("09.03 Bancos (assentos)"),
      conf("09.04 Sistema de alimentação de combustível"),
      conf("09.05 Sistema de exaustão de gases"),
      conf("09.06 Sistema de engate do veículo trator / 5ª roda"),
      conf("09.07 Carroçaria (fixação)"),
      conf("09.07.01 Painel de instrumentos"),
      conf("09.07.02 Para-lamas (quando aplicável)"),
      conf("09.07.02.01 Dimensões"),
      conf("09.07.03 Componentes gerais"),
      conf("09.07.03.01 Chassi / monobloco (inspeção visual)"),
      conf("09.07.03.02 Sistema de arrefecimento"),
      conf("09.07.03.03 Sistema de transmissão"),
      conf("09.07.03.04 Instalação elétrica e bateria"),
      conf("09.07.03.05 Funcionamento mecânico operacional"),
    ),
    stage(
      "10. Emissões de gases e ruído",
      conf("10.01 Emissão de gases (PI001)"),
      num("10.02 Emissões de ruído", {
        unit: "dB(A)", decimals: 1, instrument: "PI023", code: "emissao.ruido",
      }),
      num("10.03 Opacidade", {
        unit: "m⁻¹", decimals: 2, instrument: "PI058", code: "emissao.opacidade",
      }),
      conf("10.04 Funcionamento irregular (rejeitado)"),
    ),
    stage(
      "12. Medições complementares",
      num("12.01.01 Altura livre do solo à borda inferior do para-choque", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.altura",
      }),
      num("12.01.01 Comprimento do para-choque", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.comprimento",
      }),
      num("12.01.01 Largura do para-choque", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.largura",
      }),
      num("12.01.02 Altura livre do solo do protetor lateral", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.altura",
      }),
      num("12.01.02 Perfil da barra", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.perfil_barra",
      }),
      num("12.01.02 Distância livre entre barras longitudinais", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.entre_barras",
      }),
      num("12.01.02 Distância livre do pneu (aresta frontal)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.dist_pneus",
      }),
      num("12.01.02 Distância à carroceria", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.dist_carroceria",
      }),
      num("12.02.01 Altura da base inferior à superfície do solo — rebaixamento (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.rebaixamento",
      }),
      num("12.02.02 Altura (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.altura",
      }),
      num("12.02.02 Largura (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.largura",
      }),
      num("12.02.02 Comprimento (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.comprimento",
      }),
      num("12.02.03 Distância entre eixos (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.entre_eixos",
      }),
      num("12.02.04 Balanço traseiro (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.balanco_traseiro",
      }),
      num("12.02.05 Comprimento total externo (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.comprimento_total",
      }),
      num("12.02.06 Largura da carroceria — externa (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.carroceria_largura",
      }),
      num("12.02.06 Altura da carroceria — externa (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.carroceria_altura",
      }),
      num("12.02.07 Comprimento da carroceria (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.carroceria_comprimento",
      }),
      num("12.02.08 Altura do veículo com peso em ordem de marcha (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.altura_ordem_marcha",
      }),
    ),
    stage(
      "13. Pneus",
      table({
        title: "Tipo de pneu",
        rows: [
          "1º eixo",
          "2º eixo externo", "2º eixo interno",
          "3º eixo externo", "3º eixo interno",
          "4º eixo externo", "4º eixo interno",
          "Estepe",
        ],
        cols: ["Esquerdo", "Direito"],
        kind: "conformidade",
        cell: "Tipo de pneu — {row} {col}",
      }),
      table({
        title: "Sulco dos pneus (mm)",
        rows: [
          "1º eixo",
          "2º eixo externo", "2º eixo interno",
          "3º eixo externo", "3º eixo interno",
          "4º eixo externo", "4º eixo interno",
          "Estepe",
        ],
        cols: ["Esquerdo", "Direito"],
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
