/**
 * Seeds a realistic, production-shaped checklist built from the client's own
 * form FORM-TEC-002.1 "Inspeção Técnica de Veículos Leves" (INSPEV, rev. 00).
 * Its sections map 1:1 onto stages (etapas). Most items are the Aprovado /
 * Reprovado / Não se Aplica checks the operator judges in the field; the
 * instrumented measurements (sulco, desequilíbrio de freio, alinhamento, …) are
 * `numerico` questions whose measured number drives the verdict and is recovered
 * into the laudo by its `code` (see FORM_TEC_002_1_MEASUREMENTS).
 *
 *   bun scripts/seed-veic-leves.ts
 *
 * Idempotent: skips if a template with the same name already exists.
 */
import { MEASUREMENT_BY_CODE, type NewChecklistTemplate, type NewQuestion } from "@inspec/schema";
import { insertTemplate, listTemplates } from "../apps/api/src/modules/checklists/checklist.repo";

const NAME = "Inspeção Técnica de Veículos Leves (FORM-TEC-002.1)";

/** An A/R/NA judgement item. */
const conf = (text: string, photoRequired = false): NewQuestion => ({
  kind: "conformidade",
  text,
  photoRequired,
});

/** A measured item; unit/decimals/limits come from the shared catalog by `code`. */
const num = (code: string, text: string, photoRequired = false): NewQuestion => {
  const m = MEASUREMENT_BY_CODE[code];
  if (!m) throw new Error(`código de medição desconhecido: ${code}`);
  return {
    kind: "numerico",
    text,
    photoRequired,
    unit: m.unit,
    decimals: m.decimals,
    min: m.min,
    max: m.max,
    code,
  };
};

const template: NewChecklistTemplate = {
  name: NAME,
  description:
    "Baseado no formulário INSPEV FORM-TEC-002.1 (rev. 00), Portarias PT-01/PT-03. " +
    "Legenda: Aprovado (A) · Reprovado (R) · Não se Aplica (NA). Itens medidos registram o valor.",
  serviceType: "csv",
  isActive: true,
  stages: [
    {
      name: "Identificação e documentação",
      questions: [
        conf("Placa legível e compatível com a documentação?"),
        conf("Chassi legível e sem sinais de adulteração?", true),
        conf("CRLV/CRV conferido e compatível com o veículo?"),
        conf("Documentos fiscais e OS conferidos?"),
        conf("Identificação do proprietário/condutor conferida?"),
      ],
    },
    {
      name: "Equipamentos obrigatórios e proibidos",
      questions: [
        conf("Para-choques dianteiro e traseiro íntegros e fixados?"),
        conf("Espelhos retrovisores (interno e externos) presentes e íntegros?"),
        conf("Para-brisa sem trincas que comprometam a visão?"),
        conf("Limpadores e lavadores de para-brisa funcionando?"),
        conf("Velocímetro funcionando?"),
        conf("Buzina funcionando?"),
        conf("Cintos de segurança presentes e funcionais em todos os assentos?"),
        conf("Extintor de incêndio presente, carregado e no prazo (quando exigido)?", true),
        conf("Triângulo de sinalização presente?"),
        conf("Tacógrafo aferido e lacrado (quando aplicável)?", true),
        conf("Estepe, macaco e chave de roda presentes?"),
        conf("Encostos de cabeça presentes?"),
        conf("Ausência de equipamentos proibidos (detector de radar, faróis irregulares)?"),
      ],
    },
    {
      name: "Sistema de sinalização",
      questions: [
        conf("Lanternas de posição funcionando?"),
        conf("Indicadores de direção (setas) funcionando?"),
        conf("Luzes de freio funcionando?"),
        conf("Luz de marcha à ré funcionando?"),
        conf("Pisca-alerta (luzes intermitentes de advertência) funcionando?"),
        conf("Faixas refletivas e retrorrefletores presentes e visíveis?"),
      ],
    },
    {
      name: "Sistema de iluminação",
      questions: [
        conf("Faróis principais (baixo e alto) funcionando?"),
        conf("Alinhamento horizontal e vertical dos faróis dentro do limite?"),
        num("iluminacao.intensidade", "Intensidade luminosa do farol (PI066)"),
        conf("Luzes do painel funcionando?"),
        conf("Faróis de neblina/longo alcance regulares (quando presentes)?"),
        conf("Lanterna da placa traseira funcionando?"),
      ],
    },
    {
      name: "Sistema de freios",
      questions: [
        conf("Reservatório de fluido de freio em nível e sem vazamento?"),
        conf("Circuito hidráulico sem vazamentos?"),
        conf("Estanqueidade do sistema aprovada?"),
        num("freio.deseq_dianteiro", "Desequilíbrio de frenagem — eixo dianteiro (PI039)"),
        num("freio.deseq_traseiro", "Desequilíbrio de frenagem — eixo traseiro (PI039)"),
        num("freio.eficiencia_total", "Eficiência total de frenagem"),
        num("freio.estacionamento", "Eficiência do freio de estacionamento"),
      ],
    },
    {
      name: "Sistema de direção",
      questions: [
        num("direcao.alinhamento", "Alinhamento da direção (PI063)"),
        conf("Volante e coluna de direção sem folga excessiva?"),
        conf("Mecanismo/caixa de direção sem folga ou vazamento?"),
        conf("Servo-direção funcionando?"),
        conf("Amortecedor de direção íntegro (quando presente)?"),
      ],
    },
    {
      name: "Eixos e suspensão",
      questions: [
        conf("Elementos elásticos (molas) íntegros?"),
        conf("Amortecedores/absorvedores em bom estado?"),
        num("suspensao.deseq", "Desequilíbrio da suspensão (PI004)"),
        num("suspensao.eficiencia_roda", "Eficiência individual por roda (PI004)"),
        conf("Articulações, fixações e limitadores íntegros?"),
        conf("Suspensão pneumática sem vazamentos (quando aplicável)?"),
      ],
    },
    {
      name: "Pneus e rodas",
      questions: [
        conf("Rodas e aros sem trincas ou deformações?"),
        conf("Pneus simétricos por eixo (mesma medida/tipo)?"),
        num("pneu.eixo1.esq", "Profundidade do sulco — 1º eixo esquerdo", true),
        num("pneu.eixo1.dir", "Profundidade do sulco — 1º eixo direito", true),
        num("pneu.eixo2.esq", "Profundidade do sulco — 2º eixo esquerdo"),
        num("pneu.eixo2.dir", "Profundidade do sulco — 2º eixo direito"),
        num("pneu.estepe", "Profundidade do sulco — estepe"),
        conf("Ausência de bolhas, cortes ou desgaste irregular?"),
      ],
    },
    {
      name: "Componentes complementares",
      questions: [
        conf("Portas, vidros e bancos em bom estado e funcionais?"),
        conf("Sistema de combustível sem vazamentos?"),
        conf("Sistema de exaustão íntegro e sem vazamentos?"),
        conf("Carroceria/monobloco/chassi sem corrosão estrutural comprometedora?"),
        conf("Para-lamas presentes e íntegros?"),
        conf("Sistema de arrefecimento sem vazamentos?"),
        conf("Instalação elétrica com fiação isolada e sem emendas irregulares?"),
      ],
    },
    {
      name: "Ensaios de ruído e emissões",
      questions: [
        num("emissao.ruido", "Nível de ruído (decibelímetro PI023)"),
        conf("Emissão de gases dentro do limite (analisador PI001)?"),
        num("emissao.opacidade", "Opacidade — motor diesel (opacímetro PI058)"),
        conf("Ausência de vazamentos aparentes de fluidos?"),
      ],
    },
  ],
};

const existing = await listTemplates();
if (existing.some((t) => t.name === NAME)) {
  console.log(`já existe um checklist "${NAME}" — nada a fazer.`);
  process.exit(0);
}

const created = await insertTemplate(template);
const totalQuestions = template.stages.reduce((n, s) => n + s.questions.length, 0);
const numericCount = template.stages.reduce(
  (n, s) => n + s.questions.filter((q) => q.kind === "numerico").length,
  0,
);
console.log(
  `criado "${created.name}" (${created.id})\n` +
    `  ${template.stages.length} etapas · ${totalQuestions} perguntas (${numericCount} numéricas)`,
);
process.exit(0);
