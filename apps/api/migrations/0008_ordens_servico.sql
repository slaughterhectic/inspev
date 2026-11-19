-- Service orders (ordens de serviço): the entry point opened by an atendente that
-- ties a client + vehicle to an inspection service, then flows through assignment,
-- inspection and emission. Mirrors the OrdemServico Zod schema in @inspec/schema
-- (kept honest by repo tests). `touch_updated_at` is defined in 0004.

-- Human-friendly OS number, independent of the uuid id.
create sequence if not exists ordens_servico_numero_seq;

create table if not exists ordens_servico (
  id                    uuid primary key default gen_random_uuid(),
  numero                bigint not null unique default nextval('ordens_servico_numero_seq'),
  status                text not null default 'aberta'
                          check (status in ('aberta','atribuida','em_inspecao','reprovada',
                                            'aprovada','emitida','entregue','cancelada')),
  tipo_servico          text not null
                          check (tipo_servico in ('csv','civ','cipp','mercosul','antt','escolar','outro')),
  modalidade            text check (modalidade in ('inicial','periodica','retorno','complementar')),
  cliente_nome          text not null,
  cliente_documento     text,
  cliente_contato       text,
  veiculo_placa         text,
  veiculo_descricao     text,
  inspetor_id           uuid references inspectors(id) on delete set null,
  checklist_template_id uuid references checklist_templates(id) on delete set null,
  agendada_para         timestamptz,
  observacoes           text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create index if not exists ordens_servico_status_idx on ordens_servico(status);
create index if not exists ordens_servico_inspetor_idx on ordens_servico(inspetor_id);
create index if not exists ordens_servico_created_at_idx on ordens_servico(created_at);

drop trigger if exists ordens_servico_touch on ordens_servico;
create trigger ordens_servico_touch
  before update on ordens_servico
  for each row execute function touch_updated_at();
