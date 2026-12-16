-- The public review form starts as a draft: hidden on the site, and the database refuses
-- reviews from the public until an admin publishes the form (site_text reviews_form_live = '1').
insert into public.site_text (key, value, label, section, sort, multiline)
values ('reviews_form_live', '0', 'Review form is on the site (1 = yes, 0 = draft)', 'Reviews', 905, false)
on conflict (key) do nothing;

drop policy if exists "anyone submits a review" on public.reviews;
create policy "anyone submits a review" on public.reviews for insert to anon, authenticated
  with check (
    status = 'pending' and source = 'site'
    and exists (select 1 from public.site_text where key = 'reviews_form_live' and value = '1')
  );
