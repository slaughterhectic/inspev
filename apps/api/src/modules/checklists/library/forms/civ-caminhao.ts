import { conf, num, stage, table, template, text } from "../dsl";

/** Formulário Técnico 011 (PT-11) rev. 13 — CIV: carga, tração e caminhonete (Portaria 127/2022). */
export default template({
  key: "civ-caminhao",
  family: "CIV",
  name: "Inspeção CIV — Caminhão, Trator e Caminhonete (Produto Perigoso)",
  sourceForm: "Formulário Técnico 011 (PT-11) CIV Caminhão rev. 13",
  serviceType: "civ",
  description:
    "Lista de inspeção para veículos de carga, tração e caminhonetes destinados ao transporte de produto perigoso " +
    "(em conformidade com a Portaria Inmetro nº 127, de março de 2022). " +
    "Legenda: A = Aprovado · R = Reprovado · NA = Não aplicável.",
  stages: [
    stage(
      "01. Identificação",
      text("01.01 Quantidade de eixos e rodas"),
      conf("01.02 Placa", { photos: ["Placa"] }),
      conf("01.03 Chassi", { photos: ["Chassi"] }),
      text("01.04 Alteração não autorizada"),
      conf("01.05 Inspeção de recebimento"),
      conf("01.06 Horário de identificação da placa do veículo"),
      conf("01.07 Identificação do veículo: chassi legível"),
      conf("01.08 Conferência OS / documentos do veículo"),
    ),
    stage(
      "02. Equipamentos obrigatórios e proibidos",
      conf("02.01 Para-choques"),
      conf("02.02 Protetor lateral"),
      conf("02.03 Espelhos retrovisores"),
      conf("02.04 Limpador e lavador de para-brisa — EIME PI022"),
      conf("02.05 Para-sol, velocímetro e buzina"),
      conf("02.06 Cintos de segurança"),
      conf("02.07 Extintor de incêndio"),
      conf("02.08 Triângulo de segurança e ferramentas"),
      conf("02.09 Existência de modificação não constante no CRLV"),
      conf("02.10 Estepe (conjunto pneu/roda sobressalente)"),
      conf("02.11 Tacógrafo (quando aplicável)"),
      conf("02.12 Espelho de lona de freio"),
      conf("02.13 Cinta de segurança da árvore de transmissão (quando aplicável)"),
      conf("02.14 Encosto de cabeça (a partir de 01/01/1999)"),
      conf("02.15 Luzes intermitentes de teto (giroflex) (quando aplicável)"),
      conf("02.16 Detector de radar"),
      conf("02.17 Farol traseiro/dianteiro irregulares"),
      conf("02.18 Fixação do tanque suplementar (quando aplicável)"),
      conf("02.19 Basculamento da cabine"),
    ),
    stage(
      "03. Sistema e componentes complementares",
      conf("03.01 Portas, tampas, janelas e bancos"),
      conf("03.02 Sistema de alimentação de combustível"),
      conf("03.03 Sistema de exaustão de gases"),
      conf("03.04 Painel de instrumentos"),
      conf("03.05 Para-lamas (quando aplicável)"),
      num("03.06 Altura do para-barro (quando aplicável)", {
        unit: "mm", decimals: 0, code: "dimensao.para_barro",
      }),
      conf("03.07 Sistema de arrefecimento"),
      conf("03.08 Sistema de transmissão"),
      conf("03.09 Carroceria"),
      conf("03.10 Carroceria basculante (quando aplicável)"),
      conf("03.11 Sistema de engate do veículo trator (quando aplicável)"),
      conf("03.12 Chassi / monobloco"),
    ),
    stage(
      "04. Sistema de sinalização",
      conf("04.01 Lanternas indicadoras de direção"),
      conf("04.02 Lanternas de posição"),
      conf("04.03 Lanternas de freio"),
      conf("04.04 Lanternas de marcha à ré (quando obrigatório)"),
      conf("04.05 Lanternas delimitadoras"),
      conf("04.06 Lanternas laterais"),
      conf("04.07 Luzes intermitentes de advertência"),
      conf("04.08 Faixas refletivas (cobertura lateral e traseira)"),
      conf("04.09 Faixa refletiva do para-choque (quando obrigatória)"),
    ),
    stage(
      "05. Sistema de iluminação",
      conf("05.01 Faróis principais / inspeção visual"),
      conf("05.02 Luzes do painel"),
      num("05.03 Regloscópio (lux) — valor direito", {
        unit: "lux", decimals: 2, instrument: "PI066", code: "iluminacao.intensidade.dir",
      }),
      num("05.03 Regloscópio (lux) — valor esquerdo", {
        unit: "lux", decimals: 2, instrument: "PI066", code: "iluminacao.intensidade.esq",
      }),
      conf("05.04 Faróis de neblina (uso facultativo)"),
      conf("05.05 Lanterna de iluminação da placa traseira"),
      conf("05.06 Alinhamento horizontal/vertical dos faróis"),
    ),
    stage(
      "06. Sistema de freios",
      conf("06.01 Reservatório do líquido de freio (quando aplicável)"),
      conf("06.02 Circuito de freio (tubulações/conexões, etc.)"),
      conf("06.03 Inspeção visual — comando / servofreio hidráulico"),
      conf("06.04 Discos, tambores e outros"),
      conf("06.05 Manômetro(s) / válvula(s) (funcionamento)"),
      conf("06.06 Estanqueidade do sistema de ar/vácuo/líquido"),
      num("06.07 Desequilíbrio freios de serviço — eixo 1 (≤ 20%)", {
        unit: "%", decimals: 0, max: 20, instrument: "PI039", code: "freio.deseq_eixo1",
      }),
      num("06.08 Desequilíbrio freios de serviço — eixo 2 (≤ 20%)", {
        unit: "%", decimals: 0, max: 20, instrument: "PI039", code: "freio.deseq_eixo2",
      }),
      num("06.09 Desequilíbrio freios de serviço — eixo 3 (≤ 20%)", {
        unit: "%", decimals: 0, max: 20, instrument: "PI039", code: "freio.deseq_eixo3",
      }),
      num("06.10 Desequilíbrio freios de serviço — eixo 4 (≤ 20%)", {
        unit: "%", decimals: 0, max: 20, instrument: "PI039", code: "freio.deseq_eixo4",
      }),
      num("06.11 Eficiência total do sistema de freio", {
        unit: "%", decimals: 0, instrument: "PI039", code: "freio.eficiencia_total",
      }),
      num("06.12 Inspeção mecanizada do freio de estacionamento (eficiência ≥ 18%)", {
        unit: "%", decimals: 0, min: 18, instrument: "PI039", code: "freio.estacionamento",
      }),
    ),
    stage(
      "07. Eixos e sistema de suspensão",
      conf("07.01 Eixos / mecanismo de elevação de eixo"),
      conf("07.02 Elementos elásticos (molas)"),
      conf("07.03 Elementos absorvedores de energia (amortecedores)"),
      conf("07.04 Elementos estruturais (braços, suportes…)"),
      conf("07.05 Elementos de articulação"),
      conf("07.06 Elementos de regulagem (excêntricos etc.)"),
      conf("07.07 Elementos limitadores (batentes)"),
      conf("07.08 Elementos de fixação (grampos, parafusos)"),
      conf("07.09 Elementos complementares (estabilizadores)"),
      conf("07.10 Suspensão pneumática (quando aplicável)"),
      num("07.11 Desequilíbrio suspensão dianteira (≤ 15%)", {
        unit: "%", decimals: 0, max: 15, instrument: "PI004", code: "suspensao.deseq_dianteira",
      }),
      num("07.12 Desequilíbrio suspensão traseira (≤ 15%)", {
        unit: "%", decimals: 0, max: 15, instrument: "PI004", code: "suspensao.deseq_traseira",
      }),
      num("07.13 Eficiência da suspensão individual por roda (≥ 15%)", {
        unit: "%", decimals: 0, min: 15, instrument: "PI004", code: "suspensao.eficiencia_roda",
      }),
    ),
    stage(
      "08. Sistema de direção",
      num("08.01 Alinhamento (≤ ±7 m/km)", {
        unit: "m/km", decimals: 1, min: -7, max: 7, instrument: "PI063", code: "direcao.alinhamento",
      }),
      conf("08.02 Mecanismo, barras, braços e articulações (PI024)"),
      conf("08.03 Volante e coluna"),
      conf("08.04 Inspeção de funcionamento do sistema"),
      conf("08.05 Setor de direção hidráulica (quando aplicável)"),
      conf("08.06 Amortecedor de direção (quando aplicável)"),
    ),
    stage(
      "09. Conjunto motor/caixa de mudança",
      conf("09.01 Ancoragem / proteção do motor"),
    ),
    stage(
      "10. Pedal de freio e embreagem",
      conf("10.01 Funcionamento irregular (rejeitado) / operacionalidade"),
    ),
    stage(
      "11. Pneus",
      conf("11.01 Estado geral das rodas/aros"),
      conf("11.02 Simetria de pneus e rodas"),
      conf("11.03 Estado geral dos pneus"),
    ),
    stage(
      "12. Quinta-roda",
      conf("12.01 Fixação e integridade (quando aplicável)"),
      conf("12.02 Integridade dos apoios (quando aplicável)"),
      conf("12.03 Funcionamento mecânico do engate (quando aplicável)"),
    ),
    stage(
      "13. Emissão de gases e ruído",
      num("13.01 Emissões de ruído — decibelímetro", {
        unit: "dB(A)", decimals: 1, instrument: "PI023", code: "emissao.ruido",
      }),
      conf("13.02 Emissão de gases — analisador de gases (PI001)"),
      num("13.03 Opacidade", {
        unit: "m⁻¹", decimals: 2, instrument: "PI058", code: "emissao.opacidade",
      }),
      conf("13.04 Funcionamento irregular (rejeitado)"),
    ),
    stage(
      "14. Instalação elétrica",
      conf("14.01 Chave geral (quando aplicável)"),
      conf("14.02 Blindagem da chave geral"),
      conf("14.03 Operacionalidade da chave geral"),
      conf("14.04 Estado da fiação elétrica"),
      conf("14.05 Isolamento da fiação elétrica"),
    ),
    stage(
      "15. Para-choque e protetor lateral para veículos de carga",
      num("15.01 Altura do para-choque", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.altura",
      }),
      num("15.01 Comprimento do para-choque", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.comprimento",
      }),
      num("15.01 Largura do para-choque", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.largura",
      }),
      num("15.01 Recuo do para-choque", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "parachoque.recuo",
      }),
      num("15.02 Altura do protetor lateral", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.altura",
      }),
      num("15.02 Perfil da barra", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.perfil_barra",
      }),
      num("15.02 Distância entre barras", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.entre_barras",
      }),
      num("15.02 Distância até os pneus", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.dist_pneus",
      }),
      num("15.02 Distância até a carroceria", {
        unit: "mm", decimals: 0, instrument: "PI077", code: "protetor_lateral.dist_carroceria",
      }),
    ),
    stage(
      "16. Pneus",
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
        cols: ["Esquerdo externo", "Esquerdo interno", "Direito externo", "Direito interno"],
        kind: "numerico",
        unit: "mm",
        decimals: 1,
        min: 1.6,
        cell: "Sulco — {row} {col}",
        code: "pneu.sulco.{row}.{col}",
      }),
    ),
    stage(
      "17. Sistema de freio de serviço",
      num("17.01 Pressão de trabalho", {
        unit: "bar", decimals: 1, code: "freio.ar.pressao_trabalho",
      }),
      num("17.01 Pressão após acionar o freio completamente", {
        unit: "bar", decimals: 1, code: "freio.ar.pressao_apos_acionamento",
      }),
      num("17.01 Perda percentual da pressão de freio (variação máxima 20%)", {
        unit: "%", decimals: 1, max: 20, code: "freio.ar.perda_pressao",
      }),
      num("17.02 Pressão inicial", {
        unit: "bar", decimals: 1, code: "freio.ar.pressao_inicial",
      }),
      num("17.02 Pressão de trabalho retomada", {
        unit: "bar", decimals: 1, code: "freio.ar.pressao_retomada",
      }),
      num("17.02 Tempo de enchimento até retomar a pressão de trabalho (máximo 45 s)", {
        unit: "s", decimals: 0, max: 45, instrument: "PI022", code: "freio.ar.tempo_enchimento",
      }),
    ),
  ],
});
