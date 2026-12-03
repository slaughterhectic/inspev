-- Work-order priority and the inspector's arranged queue (schema/ordem-servico.ts
-- `compareFila`): fila_posicao is the place in the assigned inspector's queue as
-- arranged on the board; null = not arranged (sorted by priority, then time).
alter table ordens_servico
  add column if not exists prioridade text not null default 'normal'
    check (prioridade in ('baixa', 'normal', 'alta', 'urgente')),
  add column if not exists fila_posicao integer check (fila_posicao > 0);
create index if not exists ordens_servico_fila_idx on ordens_servico(inspetor_id, fila_posicao);
