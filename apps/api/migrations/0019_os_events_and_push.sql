-- Audit trail per service order (schema/audit.ts): append-only.
create table if not exists os_events (
  id                uuid primary key default gen_random_uuid(),
  ordem_servico_id  uuid not null references ordens_servico(id) on delete cascade,
  at                timestamptz not null default now(),
  action            text not null,
  actor_type        text not null check (actor_type in ('usuario', 'inspetor', 'sistema')),
  actor_id          uuid,
  actor_name        text not null default '',
  details           jsonb not null default '{}'::jsonb
);
create index if not exists os_events_os_idx on os_events(ordem_servico_id, at);

-- Backfill what can be reconstructed for orders that predate the trail.
insert into os_events (ordem_servico_id, at, action, actor_type, actor_name, details)
select o.id, o.created_at, 'criada', 'sistema', 'Registro anterior à auditoria', '{}'::jsonb
from ordens_servico o
where not exists (select 1 from os_events e where e.ordem_servico_id = o.id);

insert into os_events (ordem_servico_id, at, action, actor_type, actor_id, actor_name, details)
select r.ordem_servico_id, coalesce(r.completed_at, r.created_at), 'inspecao_enviada', 'inspetor', r.inspector_id,
       coalesce(i.name, ''),
       jsonb_build_object('resultado',
         case when exists (select 1 from answers a where a.response_id = r.id and a.value = 'nao_conforme')
              then 'reprovada' else 'aprovada' end)
from checklist_responses r
left join inspectors i on i.id = r.inspector_id
where r.ordem_servico_id is not null
  and not exists (select 1 from os_events e where e.ordem_servico_id = r.ordem_servico_id and e.action = 'inspecao_enviada');

-- Expo push tokens of paired devices (FCM on Android), one row per device token.
create table if not exists device_push_tokens (
  token         text primary key,
  inspector_id  uuid not null references inspectors(id) on delete cascade,
  platform      text not null default 'android',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists device_push_tokens_inspector_idx on device_push_tokens(inspector_id);
