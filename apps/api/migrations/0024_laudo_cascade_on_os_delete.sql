-- ordem_servico_laudo was first created in 0001 with a plain FK to
-- ordens_servico; 0010's "create table if not exists … on delete cascade" never
-- replaced it, so deleting any OS whose laudo holds data (e.g. CRLV typed by
-- reception or carried over from a website booking) failed. The laudo row is
-- part of the OS, so it goes with it.
do $$
declare c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_class ref on ref.oid = con.confrelid
    where rel.relname = 'ordem_servico_laudo' and ref.relname = 'ordens_servico' and con.contype = 'f'
  loop
    execute format('alter table ordem_servico_laudo drop constraint %I', c.conname);
  end loop;
end $$;

alter table ordem_servico_laudo
  add constraint ordem_servico_laudo_ordem_servico_id_fkey
  foreign key (ordem_servico_id) references ordens_servico(id) on delete cascade;
