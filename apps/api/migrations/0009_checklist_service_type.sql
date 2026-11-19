-- Tag checklist templates with the inspection service they belong to, so the OS
-- form can filter (and auto-pick) the checklist from the chosen service type.
-- A service maps to several checklists (by vehicle category/situation), so this
-- is a many-to-one tag, not a 1:1 link. NULL = generic (offered for any service).

alter table checklist_templates
  add column if not exists service_type text
    check (service_type in ('csv','civ','cipp','mercosul','antt','escolar','outro'));

create index if not exists checklist_templates_service_type_idx
  on checklist_templates(service_type);
