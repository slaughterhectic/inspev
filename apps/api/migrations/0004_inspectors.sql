-- Inspector directory: identifies who carries out an inspection.
-- Mirrors the Inspector Zod schema in @inspev/schema (kept honest by repo tests).
-- Not auth — see the README auth roadmap. code/cpf/email are optional but unique
-- when present (NULLs are distinct in Postgres, so many blanks are allowed).

create table if not exists inspectors (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  code       text unique,
  cpf        text unique,
  email      text unique,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inspectors_name_idx on inspectors(name);

-- Generic updated_at touch trigger (unlike templates, inspectors have no version).
create or replace function touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists inspectors_touch on inspectors;
create trigger inspectors_touch
  before update on inspectors
  for each row execute function touch_updated_at();
