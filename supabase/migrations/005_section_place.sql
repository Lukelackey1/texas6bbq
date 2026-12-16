-- Sections can sit anywhere on the page. place = the built-in section it follows:
-- start (above the menu), menu, about, owners, reviews, facebook (last, above the footer).
-- Within one place, sort orders them. Also adds the quote and faq layouts.
alter table public.sections add column if not exists place text not null default 'owners'
  check (place in ('start', 'menu', 'about', 'owners', 'reviews', 'facebook'));
alter table public.sections drop constraint if exists sections_layout_check;
alter table public.sections add constraint sections_layout_check
  check (layout in ('split', 'text', 'callout', 'cards', 'gallery', 'quote', 'faq'));
