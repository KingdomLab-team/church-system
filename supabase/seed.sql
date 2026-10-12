-- Starter content for a freshly provisioned church instance.
-- Run once after `supabase db push`:
--   npx supabase db query --linked --file supabase/seed.sql
-- Idempotent: safe to run more than once.

-- Sensible operational defaults (church-specific text is set in
-- src/config/church.config.ts and Admin → Site Content).
insert into public.app_settings (key, value) values
  ('site.hero_rotation_period', '6'),
  ('site.hero_rotation_count', '5'),
  ('checkin.restricted_pickup_enabled', 'false')
on conflict (key) do nothing;

-- A starter "Welcome" About section so the About page isn't empty on day one.
insert into public.about_sections (title, body, display_order)
select
  'Welcome',
  'We are glad you are here. Edit this welcome message in Admin → Site Content → About Page.',
  20
where not exists (select 1 from public.about_sections where title = 'Welcome');
