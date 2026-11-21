import { conf, num, stage, table, template, text } from "../dsl";

/** FORM-TEC-001 rev. 08 — Modificação ou Fabricação Artesanal de Veículos Pesados (PT-01 e PT-03). */
export default template({
  key: "form-tec-001",
  family: "CSV",
  name: "Modificação ou Fabricação Artesanal de Veículos Pesados",
  sourceForm: "FORM-TEC-001 rev. 08",
  serviceType: "csv",
  description:
    "Lista para inspeção de veículos rodoviários automotores — modificação ou fabricação artesanal de " +
    "veículos pesados (formulário vinculado aos PT's 01 e 03). Legenda: A = Aprovado · R = Reprovado · NA = Não aplicável.",
  stages: [
    stage(
      "01. Identificação / Documentação da amostra",
      conf("01.01 Identificação (placa e chassi)", { photos: ["Placa", "Chassi"] }),
      conf("01.02 Documentação: documentos fiscais, CRLV/CRV, identificação do proprietário/condutor"),
    ),
    stage(
      "02. Equipamentos obrigatórios e proibidos",
      conf("02.01 Para-choques"),
      conf("02.02 Protetor lateral"),
      conf("02.03 Espelhos retrovisores"),
      conf("02.04 Para-brisa (integridade)"),
      conf("02.05 Limpador (veloc. 01 / veloc. 02) e lavador de para-brisa (conservação) — EIME PI022"),
      conf("02.06 Para-sol"),
      conf("02.07 Velocímetro"),
      conf("02.08 Buzina"),
      conf("02.09 Cintos de segurança"),
      conf("02.10 Extintor de incêndio"),
      conf("02.11 Triângulo de segurança"),
      conf("02.12 Ferramentas"),
      conf("02.13 Estepe (conjunto pneu/roda sobressalente)"),
      conf("02.14 Protetor de rodas traseiras"),
      conf("02.15 Tacógrafo"),
      conf("02.16 Cinta de segurança da árvore de transmissão"),
      conf("02.17 Encosto de cabeça (a partir de 01/01/1999)"),
      conf("02.18 Farol traseiro (proibido)"),
      conf("02.19 Luzes intermitentes de sinalização de teto"),
      conf("02.20 Tanque suplementar"),
      conf("02.21 Detector de radar"),
    ),
    stage(
      "03. Sistema de sinalização",
      conf("03.01 Lanternas indicadoras de direção"),
      conf("03.02 Lanternas de posição"),
      conf("03.03 Lanternas de freio"),
      conf("03.04 Lanternas de marcha à ré"),
      conf("03.05 Lanterna de freio elevada (brake light)"),
      conf("03.06 Lanternas delimitadoras"),
      conf("03.07 Lanternas laterais (veículos cujo comprimento exceda 6,0 m) (quando aplicável)"),
      conf("03.08 Luzes intermitentes de advertência"),
      conf("03.09 Faixas refletivas (cobertura lateral e traseira)"),
      conf("03.10 Faixa refletiva do para-choque"),
      conf("03.11 Retrorrefletores"),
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
      conf("05.07 Circuito de freio (tubulações/conexões, etc.)"),
      conf("05.08 Inspeção visual — comando"),
      conf("05.10 Discos, tambores e outros"),
      conf("05.11 Manômetro(s) / válvula(s) (funcionamento)"),
      num("05.12 Reservatório de ar/vácuo — tempo para elevar a pressão de 0 a 1 bar (máx. 60 s)", {
        unit: "s", decimals: 0, max: 60, instrument: "PFI022", code: "freio.tempo_reservatorio",
      }),
    ),
    stage(
      "06. Sistema de direção",
      num("06.01 Inspeção mecanizada — alinhamento (≤ 7 m/km)", {
        unit: "m/km", decimals: 1, min: -7, max: 7, instrument: "PI063", code: "direcao.alinhamento",
      }),
      conf("06.02 Volante e coluna"),
      conf("06.03 Inspeção de funcionamento do sistema (PI047)"),
      conf("06.04 Mecanismo, barras, braços e articulações (PI024)"),
      conf("06.05 Setor da direção hidráulica (quando aplicável)"),
    ),
    stage(
      "07. Eixos e sistema de suspensão",
      conf("07.04 Eixos"),
      conf("07.05 Elementos elásticos (molas)"),
      conf("07.06 Elementos absorvedores de energia (amortecedores)"),
      conf("07.07 Elementos estruturais (braços, suportes, tensores)"),
      conf("07.08 Elementos de articulação"),
      conf("07.09 Elementos de regulagem (excêntricos etc.)"),
      conf("07.10 Elementos limitadores (batentes)"),
      conf("07.11 Elementos de fixação (grampos, parafusos)"),
      conf("07.12 Elementos complementares (estabilizadores)"),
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
      conf("09.01 Portas, tampas, vidros e janelas"),
      conf("09.02 Bancos (assentos)"),
      conf("09.03 Sistema de alimentação de combustível"),
      conf("09.04 Sistema de exaustão de gases"),
      conf("09.05 Sistema de engate do veículo trator (quando aplicável)"),
      conf("09.06 Carroceria (fixação)"),
      conf("09.07 Painel de instrumentos"),
      num("09.07.01 Para-barro — altura", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.parabarro_altura",
      }),
      conf("09.07.02 Para-lamas (quando aplicável)"),
      conf("09.07.02.01 Dimensões"),
      conf("09.07.03 Componentes gerais"),
      conf("09.07.03.01 Chassi / monobloco (inspeção visual)"),
      conf("09.07.03.02 Sistema de arrefecimento"),
      conf("09.07.03.03 Sistema de transmissão"),
      conf("09.07.03.04 Instalação elétrica e bateria"),
      conf("09.07.03.05 Funcionamento mecânico operacional (quando aplicável)"),
      conf("09.07.03.06 Dispositivo de segurança contra acionamento involuntário"),
      conf("Carroceria basculante (quando aplicável)"),
    ),
    stage(
      "10. Ensaios de ruído e poluentes",
      num("10.02 Análise de ruído (quando aplicável)", {
        unit: "dB(A)", decimals: 1, instrument: "PI023", code: "emissao.ruido",
      }),
      num("10.03 Análise de opacidade (quando aplicável)", {
        unit: "m⁻¹", decimals: 2, instrument: "PI058", code: "emissao.opacidade",
      }),
    ),
    stage(
      "11. Pesos e dimensões",
      text("11.01 Quantidade de eixos e rodas"),
      text("11.02 Eixo(s) motriz(es) (quantidade e localização)"),
      num("11.03 Peso bruto total (PBT)", { unit: "kg", decimals: 0, code: "peso.pbt" }),
      num("11.04 Capacidade máxima de tração (CMT)", { unit: "kg", decimals: 0, code: "peso.cmt" }),
      num("11.05 Balanço dianteiro", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.balanco_dianteiro",
      }),
      num("11.06 Balanço traseiro", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.balanco_traseiro",
      }),
      num("11.07 Comprimento total (externo)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.comprimento_total",
      }),
      num("11.08 Distância entre eixos (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.entre_eixos",
      }),
      num("11.09 Largura da carroceria (externa)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.largura_carroceria",
      }),
      num("11.09 Altura da carroceria (externa)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.altura_carroceria",
      }),
      num("11.10 Comprimento da carroceria", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.comprimento_carroceria",
      }),
      num("11.11 Altura livre do solo", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.altura_livre_solo",
      }),
      num("11.14 Altura do veículo com peso em ordem de marcha", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.altura_ordem_marcha",
      }),
      num("11.15 Medida obtida para X − Y (veíc. com PBT > 3500 N com suspensão modificada) (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.x_y",
      }),
      num("11.16 Medida obtida entre o ponto mais elevado do chassi e o solo (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.altura_chassi",
      }),
      num("11.17 Comprimento total do chassi (no caso de redução/alongamento)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.comprimento_chassi",
      }),
      num("11.18 Cabine suplementar — comprimento (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.cabine_suplementar.comprimento",
      }),
      num("11.18 Cabine suplementar — largura (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.cabine_suplementar.largura",
      }),
      num("11.18 Cabine suplementar — altura (quando aplicável)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "dimensao.cabine_suplementar.altura",
      }),
    ),
    stage(
      "12. Para-choque e protetor lateral para veículos de carga",
      num("12.01 Altura livre do solo à borda inferior do para-choque", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.altura_solo",
      }),
      num("12.01 Comprimento do para-choque", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.comprimento",
      }),
      num("12.01 Largura do para-choque", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.largura",
      }),
      num("12.01 Recuo do para-choque à extremidade traseira (≤ 400 mm) (quando aplicável)", {
        unit: "mm", decimals: 0, max: 400, instrument: "PI077", code: "parachoque.recuo",
      }),
      num("12.02 Altura livre do solo do protetor lateral", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.altura_solo",
      }),
      num("12.02 Perfil da barra do protetor lateral", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.perfil_barra",
      }),
      num("12.02 Distância livre entre barras longitudinais", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.distancia_barras",
      }),
      num("12.02 Distância livre do pneu (aresta frontal)", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.distancia_pneu",
      }),
      num("12.02 Distância à carroceria", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.distancia_carroceria",
      }),
    ),
    stage(
      "13. Pneus",
      table({
        title: "Tipo de pneu",
        rows: ["1º eixo", "2º eixo", "3º eixo", "4º eixo", "Estepe"],
        cols: ["Tipo"],
        kind: "conformidade",
        cell: "Tipo de pneu — {row}",
      }),
      table({
        title: "Menor profundidade do sulco (mm)",
        rows: ["1º eixo", "2º eixo", "3º eixo", "4º eixo", "Estepe"],
        cols: ["Esquerdo externo", "Esquerdo interno", "Direito interno", "Direito externo"],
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
