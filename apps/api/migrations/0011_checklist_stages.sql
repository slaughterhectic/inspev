-- Stages (etapas): named groups of questions within a template. A checklist is
-- authored and filled out one stage at a time. Questions link to a stage via
-- stage_id; the flat questions list is kept so older clients still work.
create table if not exists checklist_stages (
  id          uuid primary key default gen_random_uuid(),
  template_id uuid not null references checklist_templates(id) on delete cascade,
  position    integer not null,
  name        text not null,
  unique (template_id, position)
);

create index if not exists checklist_stages_template_id_idx on checklist_stages(template_id);

alter table questions add column if not exists stage_id uuid
  references checklist_stages(id) on delete cascade;

-- Backfill: wrap every existing template's questions into a single "Etapa 1".
insert into checklist_stages (template_id, position, name)
  select id, 0, 'Etapa 1' from checklist_templates;

update questions q
  set stage_id = s.id
  from checklist_stages s
  where s.template_id = q.template_id;
