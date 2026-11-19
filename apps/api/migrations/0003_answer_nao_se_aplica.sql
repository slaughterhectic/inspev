-- Add the "Não se Aplica" (not-applicable) answer option.
-- Widens the answers.value check to accept the new key. The constraint is
-- named so it can be replaced cleanly; the original (0001) created it inline
-- with Postgres's default name `answers_value_check`.
alter table answers drop constraint if exists answers_value_check;
alter table answers add constraint answers_value_check
  check (value in ('conforme', 'atencao', 'nao_conforme', 'nao_se_aplica'));
