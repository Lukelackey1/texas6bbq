-- Custom page sections (added from edit mode) and customer reviews.

-- Sections admins add themselves. Drafts are only shown to admins in edit mode.
create table if not exists public.sections (
  id uuid primary key default gen_random_uuid(),
  label text not null default '',
  heading text not null default '',
  body text not null default '',
  photo_url text not null default '',
  status text not null default 'draft' check (status in ('draft', 'live')),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Reviews. Anyone can submit one; it shows on the site once an admin approves it.
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  body text not null check (char_length(body) between 3 and 1500),
  event text not null default '' check (char_length(event) <= 120),
  stars smallint not null default 5 check (stars between 1 and 5),
  status text not null default 'pending' check (status in ('pending', 'approved', 'hidden')),
  source text not null default 'site' check (source in ('site', 'admin')),
  created_at timestamptz not null default now()
);

alter table public.sections enable row level security;
alter table public.reviews enable row level security;

create policy "public read live sections" on public.sections for select using (status = 'live' or public.is_admin());
create policy "admin write sections" on public.sections for all using (public.is_admin()) with check (public.is_admin());

create policy "public read approved reviews" on public.reviews for select using (status = 'approved' or public.is_admin());
create policy "anyone submits a review" on public.reviews for insert to anon, authenticated
  with check (status = 'pending' and source = 'site');
create policy "admin write reviews" on public.reviews for all using (public.is_admin()) with check (public.is_admin());

grant select, insert on public.reviews to anon;
grant select on public.sections to anon;

create trigger sections_touch before update on public.sections for each row execute function public.touch_updated_at();

-- Wording for the reviews section (editable in place like everything else).
insert into public.site_text (key, value, label, section, sort, multiline) values
  ('reviews_label', 'Reviews', 'Reviews label', 'Reviews', 1, false),
  ('reviews_heading', 'What folks are saying', 'Reviews heading', 'Reviews', 2, false),
  ('reviews_intro', 'Real words from people we’ve cooked for.', 'Reviews intro', 'Reviews', 3, true),
  ('reviews_form_heading', 'Ate with us? Leave a review', 'Review form heading', 'Reviews', 4, false),
  ('reviews_thanks', 'Thank you! Your review will show up here once Casey or Jammie read it.', 'Message after someone sends a review', 'Reviews', 5, true)
on conflict (key) do nothing;

-- The food truck story starts as a draft for the family to finish and publish.
insert into public.sections (label, heading, body, status, sort)
select 'The food truck', 'Texas 6 is hitting the road',
  'We started Texas 6 cooking for families, graduation parties and rehearsal dinners around Waco. Now we’re putting the pit on wheels.' || chr(10) || chr(10) ||
  '[Tell the food truck story here: how the idea started, when it opens, and where people can find it.]' || chr(10) || chr(10) ||
  'Same brisket, same **real wood, low and slow**, just a little closer to you. Follow us on Facebook to see where the truck will be each week.',
  'draft', 0
where not exists (select 1 from public.sections);

-- Photos and wording in the Facebook card ("Fresh off the pit"), changeable in edit mode.
insert into public.site_text (key, value, label, section, sort, multiline) values
  ('fb_photo_1', 'img/brisket-sliced.jpg', 'Facebook photo 1 (big)', 'Facebook', 10, false),
  ('fb_photo_2', 'img/butts-pit.jpg', 'Facebook photo 2', 'Facebook', 11, false),
  ('fb_photo_3', 'img/ribs-smoke.jpg', 'Facebook photo 3', 'Facebook', 12, false),
  ('fb_card_heading', 'Texas 6 on Facebook', 'Facebook card heading', 'Facebook', 13, false),
  ('fb_card_text', 'New specials, pickup times and what came off the smoker this week go up on Facebook first.', 'Facebook card text', 'Facebook', 14, true)
on conflict (key) do nothing;
