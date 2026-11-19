-- A response currently gets re-joined against the *live* checklist_templates/
-- questions rows by id. Editing a template later (which deletes and re-inserts
-- its questions with new ids) silently corrupts historical laudos/PDFs for any
-- response submitted against an older version. Fix: snapshot the full template
-- (stages + questions, as the public ChecklistTemplate shape) at submission
-- time, and have laudo/PDF assembly prefer it over the live template.
alter table checklist_responses add column template_snapshot jsonb;
