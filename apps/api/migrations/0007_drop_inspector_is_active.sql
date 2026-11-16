-- Drop the inspector "active" flag: an inspector's active/inactive state is now
-- fully derived from device pairings (paired = active, revoked = inactive), so
-- the boolean was a redundant second source of truth.
alter table inspectors drop column if exists is_active;
