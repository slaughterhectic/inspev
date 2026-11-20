import { MEASUREMENT_BY_CODE } from "../packages/schema/src/laudo-form-tec-002-1";
import { type NewChecklistTemplate, type NewQuestion, type NewOrdemServico } from "@inspev/schema";

const API_BASE = "https://inspev-api.onrender.com";
const SESSION_TOKEN = "3S_EVM9fpy8vf_FO6ac7wdrozUcMEX_33xTmkekf8GM";

const headers = {
  "Content-Type": "application/json",
  "x-inspev-schema-version": "1.0",
  "x-inspev-session": SESSION_TOKEN,
};

// 1. Checklist Template
const conf = (text: string, photoRequired = false): NewQuestion => ({
  kind: "conformidade",
  text,
  photoRequired,
});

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
  name: "Inspeção Técnica de Veículos Leves (FORM-TEC-002.1)",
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
        conf("Estepe, macaco e chave de roda presentes?"),
      ],
    },
    {
      name: "Sistema de iluminação",
      questions: [
        conf("Faróis principais (baixo e alto) funcionando?"),
        conf("Alinhamento horizontal e vertical dos faróis dentro do limite?"),
        num("iluminacao.intensidade", "Intensidade luminosa do farol (PI066)"),
        conf("Luzes do painel funcionando?"),
        conf("Lanterna da placa traseira funcionando?"),
      ],
    },
    {
      name: "Sistema de freios",
      questions: [
        conf("Reservatório de fluido de freio em nível e sem vazamento?"),
        conf("Circuito hidráulico sem vazamentos?"),
        num("freio.deseq_dianteiro", "Desequilíbrio de frenagem — eixo dianteiro (PI039)"),
        num("freio.deseq_traseiro", "Desequilíbrio de frenagem — eixo traseiro (PI039)"),
        num("freio.eficiencia_total", "Eficiência total de frenagem"),
      ],
    },
    {
      name: "Pneus e rodas",
      questions: [
        conf("Rodas e aros sem trincas ou deformações?"),
        conf("Pneus simétricos por eixo (mesma medida/tipo)?"),
        num("pneu.eixo1.esq", "Profundidade do sulco — 1º eixo esquerdo", true),
        num("pneu.eixo1.dir", "Profundidade do sulco — 1º eixo direito", true),
        num("pneu.estepe", "Profundidade do sulco — estepe"),
      ],
    },
  ],
};

async function main() {
  // Check existing checklists
  const chRes = await fetch(`${API_BASE}/checklists`, { headers });
  const checklists = (await chRes.json()) as any[];
  let checklistId = checklists[0]?.id;

  if (!checklistId) {
    console.log("Criando template de checklist...");
    const createChRes = await fetch(`${API_BASE}/checklists`, {
      method: "POST",
      headers,
      body: JSON.stringify(template),
    });
    if (!createChRes.ok) throw new Error(`Falha ao criar checklist: ${await createChRes.text()}`);
    const created = await createChRes.json();
    checklistId = created.id;
    console.log("Checklist criado:", checklistId);
  } else {
    console.log("Checklist existente:", checklistId);
  }

  // Get or create Inspector Carlos Silva
  const insRes = await fetch(`${API_BASE}/inspectors`, { headers });
  const inspectors = (await insRes.json()) as any[];
  let inspector = inspectors[0];
  console.log("Inspetor:", inspector.id, inspector.name);

  // Generate Enrollment ticket
  const enrollRes = await fetch(`${API_BASE}/inspectors/${inspector.id}/enrollment`, {
    method: "POST",
    headers,
  });
  const ticket = await enrollRes.json();
  console.log("Ticket de acesso:", ticket);

  // Payload for pairing QR
  const pairingPayload = JSON.stringify({
    v: 1,
    url: API_BASE,
    code: ticket.code,
  });
  console.log("\n--- PAIRING QR PAYLOAD ---");
  console.log(pairingPayload);

  // Create Work Order (Ordem de Serviço)
  const osPayload: NewOrdemServico = {
    tipoServico: "csv",
    modalidade: "periodica",
    clienteNome: "Transportadora Confiança Ltda",
    clienteDocumento: "12345678000195", // CNPJ
    clienteContato: "(11) 98765-4321",
    veiculoPlaca: "BRA2E19",
    veiculoChassi: "9BWZZZ377VT004251",
    veiculoDescricao: "VW Gol 1.0 MPI Flex 2022/2023 - Prata",
    checklistTemplateId: checklistId,
    inspetorId: inspector.id,
    observacoes: "Inspeção técnica periódica de segurança veicular. Verificar alinhamento e sistema de iluminação.",
  };

  const createOsRes = await fetch(`${API_BASE}/ordens-servico`, {
    method: "POST",
    headers,
    body: JSON.stringify(osPayload),
  });

  if (!createOsRes.ok) {
    throw new Error(`Falha ao criar OS: ${await createOsRes.text()}`);
  }
  const createdOs = await createOsRes.json();
  console.log("\n--- ORDEM DE SERVIÇO CRIADA ---");
  console.log(`OS Nº: ${createdOs.numero} (ID: ${createdOs.id})`);
  console.log(`Placa: ${createdOs.veiculoPlaca}`);
  console.log(`Cliente: ${createdOs.clienteNome}`);

  // Work Order QR Payload
  const osQrPayload = JSON.stringify({
    v: 1,
    ordemServicoId: createdOs.id,
  });
  console.log("\n--- WORK ORDER QR PAYLOAD ---");
  console.log(osQrPayload);
}

main().catch(console.error);
