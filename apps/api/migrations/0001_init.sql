-- Initial schema for the checklists module.
-- Mirrors the Zod domain schemas in @inspec/schema (kept honest by repo tests).

create table if not exists checklist_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text,
  is_active   boolean not null default true,
  version     integer not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists questions (
  id             uuid primary key default gen_random_uuid(),
  template_id    uuid not null references checklist_templates(id) on delete cascade,
  position       integer not null,
  text           text not null,
  photo_required boolean not null default false,
  unique (template_id, position)
);

create index if not exists questions_template_id_idx on questions(template_id);

-- Responses flow up from devices; treated as append-only. id is client-generated
-- (provided by the device) so retried syncs are idempotent.
create table if not exists checklist_responses (
  id               uuid primary key,
  template_id      uuid not null references checklist_templates(id),
  template_version integer not null,
  vehicle_plate    text,
  status           text not null default 'completed',
  started_at       timestamptz not null,
  completed_at     timestamptz,
  created_at       timestamptz not null default now()
);

create index if not exists responses_template_id_idx on checklist_responses(template_id);
create index if not exists responses_created_at_idx on checklist_responses(created_at);

create table if not exists answers (
  id          uuid primary key default gen_random_uuid(),
  response_id uuid not null references checklist_responses(id) on delete cascade,
  question_id uuid not null references questions(id),
  value       text not null check (value in ('conforme', 'atencao', 'nao_conforme')),
  note        text,
  photo_path  text
);

create index if not exists answers_response_id_idx on answers(response_id);

-- Keep updated_at fresh and bump the content version on every template edit.
create or replace function bump_template_version() returns trigger as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$ language plpgsql;

drop trigger if exists checklist_templates_bump on checklist_templates;
create trigger checklist_templates_bump
  before update on checklist_templates
  for each row execute function bump_template_version();
