-- The item number printed on the source regulatory form ("02.12",
-- "09.07.03.01"). Forms skip and nest numbers, so it can't be derived from
-- position; null = the UI/PDF numbers the item by position instead.
alter table questions add column if not exists item_code text;
