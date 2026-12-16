-- Layout templates for added sections.
-- split: story beside a photo · text: one centred column · callout: dark announcement band with call/text buttons
-- cards: intro plus cards (items) · gallery: grid of captioned photos (items)
-- items: [{ "photo": url, "title": text, "text": text }] — used by cards and gallery.
alter table public.sections add column if not exists layout text not null default 'split'
  check (layout in ('split', 'text', 'callout', 'cards', 'gallery'));
alter table public.sections add column if not exists items jsonb not null default '[]'::jsonb;
