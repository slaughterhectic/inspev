-- Core checklist/template engine -------------------------------------------

create table checklist_templates (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  description  text,
  service_type text check (service_type in (
                 'csv','civ','cipp','mercosul','antt','escolar','prototipo','cliente_especifico','outro'
               )),
  source_form  text,
  is_active    boolean not null default true,
  version      integer not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table checklist_stages (
  id          uuid primary key default gen_random_uuid(),
  template_id uuid not null references checklist_templates(id) on delete cascade,
  position    integer not null,
  name        text not null
);
create index checklist_stages_template_idx on checklist_stages(template_id, position);

-- One flat question list per template. Numeric-only columns (unit/decimals/
-- min/max/code/instrument_code) are populated only when kind = 'numerico'.
-- group_key/row_label/column_label pivot a set of questions into a table in
-- the fill screen, the review screen and the PDF without changing how an
-- individual answer is stored (see packages/schema/src/checklist.ts).
create table questions (
  id            uuid primary key default gen_random_uuid(),
  template_id   uuid not null references checklist_templates(id) on delete cascade,
  stage_id      uuid references checklist_stages(id) on delete set null,
  position      integer not null,
  kind          text not null check (kind in ('conformidade', 'numerico', 'texto_livre')),
  text          text not null,
  photo_slots   jsonb not null default '[]'::jsonb,
  group_key     text,
  row_label     text,
  column_label  text,
  unit          text,
  decimals      integer,
  min           double precision,
  max           double precision,
  code          text,
  instrument_code text
);
create index questions_template_idx on questions(template_id, position);
create index questions_group_idx on questions(template_id, group_key) where group_key is not null;

-- Bump a template's content version on every edit, so a response can record
-- which version of the questions it answered.
create function bump_template_version() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.version = old.version then
    new.version := old.version + 1;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger checklist_templates_bump_version
  before update on checklist_templates
  for each row execute function bump_template_version();

-- Inspectors & device pairing ------------------------------------------------

create table inspectors (
  id                      uuid primary key default gen_random_uuid(),
  name                    text not null,
  cpf                     text not null unique,
  email                   text,
  is_responsavel_tecnico  boolean not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create table enrollment_codes (
  id            uuid primary key default gen_random_uuid(),
  code_hash     text not null unique,
  inspector_id  uuid not null references inspectors(id) on delete cascade,
  expires_at    timestamptz not null,
  used_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index enrollment_codes_inspector_idx on enrollment_codes(inspector_id);

create table device_tokens (
  id            uuid primary key default gen_random_uuid(),
  token_hash    text not null unique,
  inspector_id  uuid not null references inspectors(id) on delete cascade,
  expires_at    timestamptz not null,
  revoked_at    timestamptz,
  last_seen_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index device_tokens_inspector_idx on device_tokens(inspector_id);

-- Service orders --------------------------------------------------------------

create sequence ordens_servico_numero_seq;

create table ordens_servico (
  id                   uuid primary key default gen_random_uuid(),
  numero               bigint not null default nextval('ordens_servico_numero_seq') unique,
  status               text not null check (status in (
                         'rascunho','aberta','atribuida','em_inspecao',
                         'reprovada','aprovada','emitida','entregue','cancelada'
                       )),
  tipo_servico         text not null check (tipo_servico in (
                         'csv','civ','cipp','mercosul','antt','escolar','prototipo','cliente_especifico','outro'
                       )),
  modalidade           text check (modalidade in ('inicial','periodica','retorno','complementar')),
  cliente_nome         text not null,
  cliente_documento    text,
  cliente_contato      text,
  veiculo_placa        text,
  veiculo_chassi       text,
  veiculo_descricao    text,
  inspetor_id          uuid references inspectors(id),
  checklist_template_id uuid references checklist_templates(id),
  agendada_para        timestamptz,
  observacoes          text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index ordens_servico_inspetor_idx on ordens_servico(inspetor_id, status);

-- Responses & answers ---------------------------------------------------------

create table checklist_responses (
  id                     uuid primary key,
  template_id            uuid not null references checklist_templates(id),
  ordem_servico_id       uuid references ordens_servico(id),
  template_version       integer not null,
  vehicle_plate          text,
  vehicle_chassis        text,
  status                 text not null default 'draft' check (status in ('draft', 'completed')),
  inspector_id           uuid references inspectors(id),
  supersedes_response_id uuid references checklist_responses(id),
  started_at             timestamptz not null,
  completed_at           timestamptz,
  created_at             timestamptz not null default now()
);
create index checklist_responses_os_idx on checklist_responses(ordem_servico_id);

create table answers (
  id           uuid primary key default gen_random_uuid(),
  response_id  uuid not null references checklist_responses(id) on delete cascade,
  question_id  uuid not null references questions(id),
  value        text check (value in ('conforme','atencao','nao_conforme','nao_se_aplica')),
  number_value double precision,
  text_value   text,
  note         text
);
create index answers_response_idx on answers(response_id);
create index answers_question_idx on answers(question_id);

create table answer_photos (
  id          uuid primary key default gen_random_uuid(),
  answer_id   uuid not null references answers(id) on delete cascade,
  slot        text not null,
  photo_path  text not null
);
create index answer_photos_answer_idx on answer_photos(answer_id);

-- Laudo (vehicle identity + environment blocks, generalized) -----------------

create table ordem_servico_laudo (
  id                   uuid primary key default gen_random_uuid(),
  ordem_servico_id     uuid not null unique references ordens_servico(id),
  proprietario_nome    text,
  proprietario_documento text,
  chassi               text,
  renavam              text,
  marca_modelo         text,
  ano_fabricacao       integer,
  ano_modelo           integer,
  cor                  text,
  especie_tipo         text,
  combustivel          text,
  potencia_cilindrada  text,
  num_lugares          integer,
  carroceria           text,
  qtd_eixos            integer,
  qtd_rodas            integer,
  tara_kg              double precision,
  pbt_kg               double precision,
  cmt_kg               double precision,
  ambiente_temperatura double precision,
  ambiente_umidade     double precision,
  horarios             jsonb not null default '{}'::jsonb,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

-- Certificates (CSV/CIV/CIPP), numbered per type, never reused ---------------

create sequence certificate_numero_csv_seq;
create sequence certificate_numero_civ_seq;
create sequence certificate_numero_cipp_seq;

create table certificates (
  id                      uuid primary key default gen_random_uuid(),
  ordem_servico_id        uuid not null references ordens_servico(id),
  tipo                    text not null check (tipo in ('csv','civ','cipp')),
  numero                  bigint not null,
  status                  text not null default 'ativo' check (status in ('ativo','cancelado')),
  emitido_em              timestamptz,
  valido_ate              timestamptz,
  pdf_path                text,
  responsavel_tecnico_id  uuid references inspectors(id),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (tipo, numero)
);
create index certificates_os_idx on certificates(ordem_servico_id);

-- Non-conformities (RNC) ------------------------------------------------------

create table nonconformities (
  id                          uuid primary key default gen_random_uuid(),
  ordem_servico_id            uuid not null references ordens_servico(id),
  question_id                 uuid references questions(id),
  descricao                   text not null,
  evidencia_photo_path        text,
  disposicao                  text,
  status                      text not null default 'aberta' check (
                                 status in ('aberta','corrigida','reinspecao_agendada')
                               ),
  reinspecao_ordem_servico_id uuid references ordens_servico(id),
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now()
);
create index nonconformities_os_idx on nonconformities(ordem_servico_id);

-- Instruments ------------------------------------------------------------------

create table instruments (
  id          uuid primary key default gen_random_uuid(),
  codigo      text not null unique,
  nome        text not null,
  tipo        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Government hand-off stub (ANTT / SISCSV) ------------------------------------

create table gov_submissions (
  id                uuid primary key default gen_random_uuid(),
  ordem_servico_id  uuid not null references ordens_servico(id),
  authority         text not null check (authority in ('antt','siscsv')),
  mode              text not null default 'manual' check (mode in ('api','manual')),
  status            text not null default 'pendente' check (
                      status in ('pendente','enviado','confirmado','erro')
                    ),
  protocolo         text,
  attempts          integer not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index gov_submissions_os_idx on gov_submissions(ordem_servico_id);

-- RBAC: configurable roles/permissions + web user accounts --------------------

create table roles (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  is_system   boolean not null default false,
  permissions jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table users (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  email         text not null unique,
  password_hash text not null,
  role_id       uuid not null references roles(id),
  -- Set only for an Inspector/Responsável Técnico persona who also (or only)
  -- works through the web app instead of a paired device: links the web
  -- login to the field-signing identity that `inspector_id` columns elsewhere
  -- (responses, certificates, OS assignment) all point to.
  inspector_id  uuid references inspectors(id),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  last_login_at timestamptz
);

create table user_sessions (
  token_hash  text primary key,
  user_id     uuid not null references users(id) on delete cascade,
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index user_sessions_user_idx on user_sessions(user_id);
