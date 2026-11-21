-- Handwritten electronic signatures (SVG path + signer + time, see
-- schema/signature.ts): the inspector's arrives with the response, the
-- technical lead's (RT) is drawn on the laudo page.
alter table checklist_responses add column if not exists inspector_signature jsonb;
alter table ordem_servico_laudo add column if not exists rt_signature jsonb;
