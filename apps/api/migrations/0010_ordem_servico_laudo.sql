-- Laudo: the technical inspection document generated per service order. The whole
-- inspection — A/R/NA judgements AND measured values — stays in checklist_responses
-- (offline-first): measured items are `numerico` questions whose answers carry the
-- number, recovered into the laudo by the question's stable `code`. This table holds
-- only what is NOT captured in the field: the vehicle identity, the environmental/time
-- metadata, and the emission block. 1:1 with an OS, populated on the web side.

create table if not exists ordem_servico_laudo (
  id                     uuid primary key default gen_random_uuid(),
  ordem_servico_id       uuid not null unique references ordens_servico(id) on delete cascade,

  -- Bloco A — identificação do objeto inspecionado (veículo). Transcrito do CRLV.
  proprietario_nome      text,
  proprietario_documento text,
  chassi                 text,
  renavam                text,
  marca_modelo           text,
  ano_fabricacao         integer,
  ano_modelo             integer,
  cor                    text,
  especie_tipo           text,
  combustivel            text,
  potencia_cilindrada    text,
  num_lugares            integer,
  carroceria             text,
  qtd_eixos              integer,
  qtd_rodas              integer,
  tara_kg                numeric,
  pbt_kg                 numeric,
  cmt_kg                 numeric,

  -- Bloco C — condições ambientais e horários das etapas (jsonb: etapa→hora). As
  -- medições impressas vêm das respostas numéricas do checklist, não daqui.
  ambiente_temperatura   numeric,
  ambiente_umidade       numeric,
  horarios               jsonb not null default '{}'::jsonb,

  -- Bloco D — emissão. numero_certificado vem do SISCSV (CSV) / Inmetro (CIV/CIPP).
  resultado              text check (resultado in ('aprovado','reprovado')),
  numero_certificado     text,
  data_emissao           timestamptz,
  data_validade          timestamptz,
  responsavel_tecnico_id uuid references inspectors(id) on delete set null,

  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index if not exists ordem_servico_laudo_os_idx on ordem_servico_laudo(ordem_servico_id);

drop trigger if exists ordem_servico_laudo_touch on ordem_servico_laudo;
create trigger ordem_servico_laudo_touch
  before update on ordem_servico_laudo
  for each row execute function touch_updated_at();

-- Link the filled A/R/NA checklist (pushed from the device) back to the OS it fulfils,
-- so the laudo can assemble the inspection grid alongside the measured data. Nullable:
-- ad-hoc responses and rows created before this column have no OS.
alter table checklist_responses
  add column if not exists ordem_servico_id uuid references ordens_servico(id) on delete set null;

create index if not exists checklist_responses_os_idx on checklist_responses(ordem_servico_id);
