-- Blocks inside a section (text, heading, photo, button, quote, divider), shown after its layout:
-- [{ "type": "text"|"heading"|"photo"|"button"|"quote"|"divider", "text", "photo", "caption", "cite", "link" }]
-- Plus layouts copied from the page's own sections:
-- family (two photos + story), darksplit (dark quote + about band), special (holiday-special banner),
-- steps (numbered steps), strip (red banner of short phrases), collage (Facebook-card style with 3 photos).
alter table public.sections add column if not exists blocks jsonb not null default '[]'::jsonb;
alter table public.sections drop constraint if exists sections_layout_check;
alter table public.sections add constraint sections_layout_check
  check (layout in ('split', 'text', 'callout', 'cards', 'gallery', 'quote', 'faq',
                    'family', 'darksplit', 'special', 'steps', 'strip', 'collage'));
