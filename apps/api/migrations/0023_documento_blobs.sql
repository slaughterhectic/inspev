-- Booking documents stored in Postgres (Supabase) when no object storage is
-- configured: Render's free-plan disk is wiped on every restart, and this needs
-- no extra credentials. Keyed by the same object path solicitacao_documentos.path uses.
create table if not exists documento_blobs (
  path          text primary key,
  content_type  text not null,
  data          bytea not null,
  created_at    timestamptz not null default now()
);
