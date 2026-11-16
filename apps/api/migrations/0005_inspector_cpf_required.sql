-- Inspector model change: CPF becomes the required, unique dedup key; the
-- matrícula (code) column is dropped.
alter table inspectors drop column if exists code;

-- CPF must be present to satisfy the new model. Pre-production demo rows without
-- a CPF can't be carried forward, so remove them before enforcing NOT NULL.
-- (No responses reference inspectors yet, so this is safe.)
delete from inspectors where cpf is null;
alter table inspectors alter column cpf set not null;
