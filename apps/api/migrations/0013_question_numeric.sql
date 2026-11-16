-- Numeric question type. A question is now either 'conformidade' (the classic
-- A/R/NA judgement) or 'numerico' (a measured value with a unit and optional
-- approval limits). Existing rows backfill to 'conformidade'. The measured
-- number is stored per answer; the answer's `value` still holds the A/R/NA
-- verdict (derived from the limits for numeric questions), so every existing
-- rollup/count over answers.value keeps working unchanged.

alter table questions
  add column if not exists kind     text not null default 'conformidade'
    check (kind in ('conformidade', 'numerico')),
  add column if not exists unit     text,
  add column if not exists decimals integer,
  add column if not exists num_min  double precision,
  add column if not exists num_max  double precision,
  add column if not exists code     text;

alter table answers
  add column if not exists number_value double precision;
