import { conf, num, stage, table, template, text } from "../dsl";

/** FORM-TEC-002 rev. 03 — Modificação ou Fabricação Artesanal de Veículos Leves (PT-01 e PT-03). */
export default template({
  key: "form-tec-002",
  family: "CSV",
  name: "Modificação ou Fabricação Artesanal de Veículos Leves",
  sourceForm: "FORM-TEC-002 rev. 03",
  serviceType: "csv",
  description:
    "Lista para inspeção de veículos rodoviários automotores — modificação ou fabricação artesanal de " +
    "veículos leves (formulário vinculado aos PT's 01 e 03). Legenda: A = Aprovado · R = Reprovado · NA = Não aplicável.",
  stages: [
    stage(
      "01. Identificação / Documentação da amostra",
      conf("01.01 Identificação do veículo (placa e chassi)", { photos: ["Placa", "Chassi"] }),
      conf("01.02 Documentação: documentos fiscais, CRLV/CRV, identificação do proprietário/condutor"),
    ),
    stage(
      "02. Equipamentos obrigatórios e proibidos",
      conf("02.01 Para-choques"),
      conf("02.03 Espelhos retrovisores"),
      conf("02.04 Para-brisa (integridade)"),
      conf("02.05 Limpador (veloc. 01 / veloc. 02) e lavador de para-brisa (conservação) — EIME PI022"),
      conf("02.06 Para-sol"),
      conf("02.07 Velocímetro"),
      conf("02.08 Buzina"),
      conf("02.09 Cintos de segurança"),
      conf("02.10 Extintor de incêndio (quando aplicável)"),
      conf("02.11 Triângulo de segurança"),
      conf("02.12 Ferramentas"),
      conf("02.13 Estepe (conjunto pneu/roda sobressalente)"),
      conf("02.15 Tacógrafo (quando aplicável)"),
      conf("02.16 Cinta de segurança da árvore de transmissão (quando aplicável)"),
      conf("02.17 Encosto de cabeça (a partir de 01/01/1999)"),
      conf("02.18 Farol traseiro"),
      conf("02.19 Luzes intermitentes de sinalização de teto (giroflex) (quando aplicável)"),
      conf("02.21 Detector de radar"),
    ),
    stage(
      "03. Sistema de sinalização",
      conf("03.01 Lanternas indicadoras de direção"),
      conf("03.02 Lanternas de posição"),
      conf("03.03 Lanternas de freio"),
      conf("03.04 Lanternas de marcha à ré"),
      conf("03.05 Lanterna de freio elevada (brake light) (quando aplicável)"),
      conf("03.07 Luzes intermitentes de advertência"),
      conf("03.08 Faixas refletivas (cobertura lateral e traseira)"),
      conf("03.10 Retrorrefletores"),
    ),
    stage(
      "04. Sistema de iluminação",
      conf("04.01 Faróis principais / inspeção visual"),
      conf("04.02 Luzes do painel"),
      conf("04.03 Faróis de longo alcance"),
      conf("04.04 Faróis de neblina (quando aplicável)"),
      conf("04.05 Lanterna de iluminação da placa traseira"),
      num("04.06 Intensidade luminosa — farol baixo direito (máx. 1 lux)", {
        unit: "lux", decimals: 2, max: 1, instrument: "PI066", code: "iluminacao.intensidade.dir",
      }),
      num("04.06 Intensidade luminosa — farol baixo esquerdo (máx. 1 lux)", {
        unit: "lux", decimals: 2, max: 1, instrument: "PI066", code: "iluminacao.intensidade.esq",
      }),
      conf("04.07 Alinhamento horizontal/vertical dos faróis"),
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
    ),
    stage(
      "06. Sistema de direção",
      num("06.01 Inspeção mecanizada — alinhamento (≤ 7 m/km)", {
        unit: "m/km", decimals: 1, min: -7, max: 7, instrument: "PI063", code: "direcao.alinhamento",
      }),
      conf("06.02 Volante e coluna"),
      conf("06.03 Inspeção de funcionamento do sistema"),
      conf("06.04 Mecanismo, barras, braços e articulações (PI024)"),
      conf("06.05 Servo da direção hidráulica (quando aplicável)"),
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
      conf("07.14 Inspeção em pista (quando aplicável)"),
    ),
    stage(
      "08. Pneus e rodas",
      conf("08.01 Estado geral das rodas e aros desmontáveis"),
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
      conf("09.06 Sistema de engate do veículo trator"),
      conf("09.07 Carroceria (fixação)"),
      conf("09.07.01 Painel de instrumentos"),
      conf("09.07.02 Para-lamas (quando aplicável)"),
      conf("09.07.02.01 Dimensões"),
      conf("09.07.03 Componentes gerais"),
      conf("09.07.03.01 Chassi / monobloco (inspeção visual)"),
      conf("09.07.03.02 Sistema de arrefecimento"),
      conf("09.07.03.03 Sistema de transmissão"),
      conf("09.07.03.04 Instalação elétrica e bateria"),
      conf("09.07.03.05 Funcionamento mecânico operacional (quando aplicável)"),
    ),
    stage(
      "10. Ensaios de ruído e poluentes",
      conf("10.01 Análise de gases (PI001) (quando aplicável)"),
      num("10.02 Análise de ruído (quando aplicável)", {
        unit: "dB(A)", decimals: 1, instrument: "PI023", code: "emissao.ruido",
      }),
      num("10.03 Análise de opacidade (quando aplicável)", {
        unit: "m⁻¹", decimals: 2, instrument: "PI058", code: "emissao.opacidade",
      }),
    ),
    stage(
      "11. Pesos e dimensões",
      num("11.01 Altura da base inferior à superfície do solo — rebaixamento (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.rebaixamento",
      }),
      num("11.02 Altura do veículo (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.altura",
      }),
      num("11.02 Largura do veículo (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.largura",
      }),
      num("11.02 Comprimento do veículo (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.comprimento",
      }),
      num("11.03 Distância entre eixos (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.entre_eixos",
      }),
      num("11.04 Balanço traseiro (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.balanco_traseiro",
      }),
      num("11.05 Comprimento total (externo) (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.comprimento_total",
      }),
      num("11.06 Largura da carroceria (externa) (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.largura_carroceria",
      }),
      num("11.06 Altura da carroceria (externa) (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.altura_carroceria",
      }),
      num("11.07 Comprimento da carroceria (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.comprimento_carroceria",
      }),
      num("11.08 Altura do veículo com peso em ordem de marcha (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.altura_ordem_marcha",
      }),
    ),
    stage(
      "13. Pneus",
      table({
        title: "Tipo de pneu",
        rows: ["1º eixo", "2º eixo", "Estepe"],
        cols: ["Esquerdo", "Direito"],
        kind: "conformidade",
        cell: "Tipo de pneu — {row} {col}",
      }),
      table({
        title: "Sulco dos pneus (mm)",
        rows: ["1º eixo", "2º eixo", "Estepe"],
        cols: ["Esquerdo", "Direito"],
        kind: "numerico",
        unit: "mm",
        decimals: 1,
        min: 1.6,
        cell: "Sulco — {row} {col}",
        code: "pneu.sulco.{row}.{col}",
      }),
    ),
    stage(
      "17. Modificação inspecionada no veículo",
      text("Modificação inspecionada no veículo"),
    ),
  ],
});
