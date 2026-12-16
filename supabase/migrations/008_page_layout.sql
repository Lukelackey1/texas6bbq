-- Order of the built-in page sections and which ones are hidden, set from edit mode.
-- Each added section's slot travels with the built-in section above it.
insert into public.site_text (key, value, label, section, sort, multiline)
values ('page_layout', '{"order":["menu","about","owners","reviews","facebook"],"hidden":[]}', 'Order of the page sections and which are hidden', 'Page', 906, false)
on conflict (key) do nothing;
