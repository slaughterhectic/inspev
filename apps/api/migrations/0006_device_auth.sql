-- QR-based device pairing for the mobile app.
--   enrollment_codes: short-lived, single-use codes carried in the pairing QR.
--   device_tokens:    long-lived credentials a paired device sends as a Bearer.
-- Only a sha256 hash of each secret is stored, so a DB leak exposes no live one.

create table if not exists enrollment_codes (
  id           uuid primary key default gen_random_uuid(),
  inspector_id uuid not null references inspectors(id) on delete cascade,
  code_hash    text not null unique,
  expires_at   timestamptz not null,
  used_at      timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists enrollment_codes_inspector_idx on enrollment_codes(inspector_id);

create table if not exists device_tokens (
  id           uuid primary key default gen_random_uuid(),
  inspector_id uuid not null references inspectors(id) on delete cascade,
  token_hash   text not null unique,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null,
  revoked_at   timestamptz,
  last_seen_at timestamptz
);
create index if not exists device_tokens_inspector_idx on device_tokens(inspector_id);

-- Each filled inspection is stamped with the inspector resolved from the device
-- token (server-authoritative). Nullable: responses created before auth have none.
alter table checklist_responses add column if not exists inspector_id uuid references inspectors(id);
create index if not exists responses_inspector_idx on checklist_responses(inspector_id);
