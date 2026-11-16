-- Inspections are now assigned, not self-started: a checklist is filled only from
-- an OS handed to the inspector. Two supporting changes on ordens_servico:
--   • add `rascunho` — an OS still missing client data/documentation, which can't
--     yet be assigned (widen the status CHECK).
--   • add `veiculo_chassi` — a vehicle may arrive without a plate, and the phone
--     reads the vehicle identity straight off the OS.
-- The responses↔OS link (`checklist_responses.ordem_servico_id`) already exists
-- from 0010, so ingest just needs to populate it.

alter table ordens_servico drop constraint if exists ordens_servico_status_check;
alter table ordens_servico
  add constraint ordens_servico_status_check
  check (status in ('rascunho','aberta','atribuida','em_inspecao','reprovada',
                    'aprovada','emitida','entregue','cancelada'));

alter table ordens_servico add column if not exists veiculo_chassi text;
