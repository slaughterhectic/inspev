-- A signature on file per inspector (drawn or uploaded once by the admin, see
-- schema/signature.ts). Used for the inspector's line when the app didn't
-- capture one, and as the RT's signature for inspectors flagged as RT.
alter table inspectors add column if not exists signature jsonb;
