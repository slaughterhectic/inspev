import { conf, num, stage, template, text } from "../dsl";

/** Checklist SUMOB — Coletivo convencional, rev. 01 (PBH / ABNT NBR 14040). */
export default template({
  key: "sumob-coletivo",
  family: "Cliente",
  name: "Checklist SUMOB — Coletivo Convencional",
  sourceForm: "Checklist SUMOB — Coletivo convencional rev. 01",
  serviceType: "cliente_especifico",
  description:
    "Lista para inspeção de veículos de transporte coletivo convencional regulamentados pela SUMOB " +
    "(Prefeitura de Belo Horizonte), complementar à ABNT NBR 14040 e à legislação de trânsito. " +
    "Legenda: A = Aprovado · R = Reprovado · NA = Não aplicável.",
  stages: [
    stage(
      "1. Identificação da amostra",
      text(
        "1.1 Classificação do serviço (convencional – Básico / BRT MOVE – Padron / BRT MOVE – Articulado / " +
          "BRT MOVE – Bi-articulado)",
      ),
    ),
    stage(
      "2. Requisitos específicos",
      conf("2.1 Passageiros sentados (mínimo) — verificar lotação na plaqueta"),
      num("2.2 Idade do veículo (máximo 12 anos)", {
        unit: "anos", decimals: 0, max: 12, code: "sumob.idade_veiculo",
      }),
      conf("2.3 Roleta lacrada (assoalho e caixa) e com visor contador permitindo leitura (quando aplicável)"),
      conf("2.4 Bloqueador de portas — não pode abrir portas em circulação"),
      conf("2.5 Sistema de abertura de emergência das portas — próximo às portas, com proteção contra acionamento acidental"),
      conf(
        "2.6 Portas MOVE — sistema anti-esmagamento (porta deslizante), alerta sonoro de fechamento; " +
          "não pode abrir portas simultaneamente dos dois lados (quando aplicável)",
      ),
      conf("2.7 Saídas de emergência e dispositivos de destruição — vide tabela 11 do Decreto 15.019 (MOVE)"),
      conf(
        "2.8 Dispositivos de solicitação de parada — sinais visuais e sonoros junto às portas, área reservada, " +
          "assentos preferenciais e em 50% dos demais balaústres, em lados alternados (MOVE)",
      ),
      conf("2.9 Funcionamento do elevador"),
      conf("2.10 Conforme manuais de padronização visual interno e externo"),
      conf("2.11 Requisitos de acessibilidade"),
      conf("2.12 Bancos para idosos"),
      conf(
        "2.13 Sistema de climatização — ar-condicionado obrigatório a partir de 2017, exceto miniônibus " +
          "convencional, que deve ter climatizadores",
      ),
      conf("2.14 Tipo de suspensão — suspensão pneumática obrigatória, exceto miniônibus convencional"),
      conf("2.15 Lixeiras — próximas às portas, sem interferir na passagem"),
      conf("2.16 Sistemas de iluminação interna"),
      conf("2.17 Pontos de apoio (corrimãos e balaústres)"),
      num("2.18 Ruído interno (MOVE) — máx. 85 dB(A) em qualquer regime de rotação do motor (medir se necessário)", {
        unit: "dB(A)", decimals: 1, max: 85, code: "sumob.ruido_interno",
      }),
      num(
        "2.19 Temperatura nas superfícies — máx. 45 °C a 50 mm das superfícies: motor, exaustão, transmissão, " +
          "piso, teto (medir se necessário)",
        { unit: "°C", decimals: 1, max: 45, code: "sumob.temperatura_superficies" },
      ),
    ),
  ],
});
