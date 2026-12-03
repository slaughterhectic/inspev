-- How a groupKey group is drawn: 'tabela' (rows × columns, the default) or
-- 'quadrantes' (one circle per row split into four quadrant readings, as on the
-- RTQ 6i / CIPP "Grade de inspeção" tank-head thickness diagrams). Null = tabela.
alter table questions add column if not exists group_layout text
  check (group_layout in ('tabela', 'quadrantes'));
