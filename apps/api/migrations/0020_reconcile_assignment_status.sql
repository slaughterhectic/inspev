-- Orders edited to have an inspector + checklist while still "aberta" never
-- reached the inspector's phone queue (it pulls only atribuída/em inspeção),
-- yet showed the inspector's name. Bring them in line; the service now keeps
-- this consistent on every edit (reconcileAssignmentStatus).
update ordens_servico set status = 'atribuida', updated_at = now()
where status = 'aberta' and inspetor_id is not null and checklist_template_id is not null;

update ordens_servico set status = 'aberta', updated_at = now()
where status = 'atribuida' and inspetor_id is null;
