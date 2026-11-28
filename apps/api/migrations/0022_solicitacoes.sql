-- Online booking requests from the public website (see packages/schema/src/solicitacao.ts).
-- They live apart from ordens_servico on purpose: reception reviews each one and
-- converts it into an OS, so public input never consumes OS numbers by itself.

create sequence if not exists solicitacoes_numero_seq start 1000;

create table if not exists solicitacoes (
  id                      uuid primary key default gen_random_uuid(),
  numero                  bigint not null unique default nextval('solicitacoes_numero_seq'),
  status                  text not null default 'nova' check (status in ('nova','convertida','recusada')),
  tipo_servico            text not null,
  servicos                jsonb not null default '[]',
  agendada_para           timestamptz not null,
  cliente_nome            text not null,
  cliente_documento       text,
  cliente_telefone        text not null,
  cliente_email           text,
  motorista_nome          text,
  motorista_cpf           text,
  motorista_cnh           text,
  motorista_cnh_validade  text,
  veiculo_placa           text,
  veiculo_chassi          text,
  veiculo_registro        jsonb not null default '{}',
  certificado_anterior    jsonb,
  observacoes             text,
  origem                  jsonb not null default '{}',
  consentimento_em        timestamptz not null,
  -- sha256 of the one-time token the website uses to attach documents.
  upload_token_hash       text,
  upload_expira_em        timestamptz,
  ordem_servico_id        uuid references ordens_servico(id) on delete set null,
  motivo_recusa           text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create index if not exists solicitacoes_status_idx on solicitacoes(status);
create index if not exists solicitacoes_agendada_idx on solicitacoes(agendada_para);

drop trigger if exists solicitacoes_touch on solicitacoes;
create trigger solicitacoes_touch
  before update on solicitacoes
  for each row execute function touch_updated_at();

create table if not exists solicitacao_documentos (
  id              uuid primary key default gen_random_uuid(),
  solicitacao_id  uuid not null references solicitacoes(id) on delete cascade,
  tipo            text not null check (tipo in ('crlv','cnh','certificado_anterior','descontaminacao','cronotacografo','outro')),
  nome            text not null,
  content_type    text not null,
  tamanho         bigint not null,
  path            text not null,
  created_at      timestamptz not null default now()
);

create index if not exists solicitacao_documentos_sol_idx on solicitacao_documentos(solicitacao_id);

-- Single-row settings for the slots offered on the website (null row = defaults in code).
create table if not exists agenda_config (
  id          boolean primary key default true check (id),
  config      jsonb not null,
  updated_at  timestamptz not null default now()
);
