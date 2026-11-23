-- Checklist edits now update questions in place (stable ids) and retire removed
-- ones instead of deleting them, so an inspection filled on a phone against the
-- previous version (possibly offline) still resolves every answered question.
alter table questions add column if not exists deleted_at timestamptz;

-- Earlier edits "detached" answered questions (stage_id null) to keep their
-- answers' foreign keys valid; those were removed by the author, so mark them
-- retired. Templates with no stages at all (legacy) keep stage-less questions live.
update questions q
set deleted_at = now()
where q.stage_id is null
  and q.deleted_at is null
  and exists (select 1 from checklist_stages s where s.template_id = q.template_id);

create index if not exists questions_template_live_idx on questions (template_id) where deleted_at is null;
