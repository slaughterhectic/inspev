-- Security hardening: pin the trigger function's search_path.
-- A mutable search_path on a function lets a caller's session settings change
-- which objects unqualified names resolve to. Setting it to '' forces fully
-- controlled resolution (pg_catalog is always implicitly searched, so the
-- built-in now() still resolves). Flagged by Supabase advisor 0011.
create or replace function bump_template_version() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;
