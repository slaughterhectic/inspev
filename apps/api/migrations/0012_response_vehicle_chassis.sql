-- Vehicles that arrive without a plate (e.g. a brand-new truck) are identified
-- by their chassis instead. Nullable and additive: existing plate-only
-- responses are unaffected.
alter table checklist_responses add column if not exists vehicle_chassis text;
