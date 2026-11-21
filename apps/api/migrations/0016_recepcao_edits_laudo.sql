-- Reception types the vehicle's CRLV data when opening the OS and reviews the
-- laudo before emission, so the seeded "Recepção" role gains laudos.edit.
-- `roles.permissions` holds the array as a JSON-encoded *string* (that's how the
-- app writes it — see roles.repo), so normalize either shape, append the key,
-- and store it back in the app's string form. Idempotent.
with r as (
  select id,
         case when jsonb_typeof(permissions) = 'string' then (permissions #>> '{}')::jsonb
              else permissions end as perms
  from roles
  where name = 'Recepção'
)
update roles
set permissions = to_jsonb((r.perms || '["laudos.edit"]'::jsonb)::text)
from r
where roles.id = r.id
  and not (r.perms ? 'laudos.edit');
