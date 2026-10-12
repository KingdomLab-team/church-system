-- Demo content for the fictional "Grace Community Church" showcase instance.
--
-- Run on a DEMO database only:
--   npx supabase db query --linked --file supabase/seed.demo.sql
--
-- Unlike seed.sql (neutral operational defaults), this fills in a complete,
-- fictional church: people and households, groups with rosters and attendance,
-- a term of events, sermons, volunteer slots with sign-ups, eighteen months of
-- giving across funds and a campaign, announcements, check-in history, a
-- workflow and a custom field. Everything is obviously fake: example.org
-- emails, 555-01xx phone numbers, made-up street names.
--
-- It never runs automatically. It is not referenced by config.toml, the
-- verification harness or any npm script, and it REFUSES to run on a database
-- that has completed onboarding unless that database already carries the
-- `demo.instance` marker this file sets. Re-running it resets the demo to a
-- known state: every demo row is deleted and recreated.
--
-- Demo logins have no password. To look around, create your own account on the
-- demo site and claim owner access (docs/ONBOARDING.md step 6a).

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.app_settings WHERE key = 'onboarding.completed' AND value = 'true')
     AND NOT EXISTS (SELECT 1 FROM public.app_settings WHERE key = 'demo.instance' AND value = 'true') THEN
    RAISE EXCEPTION 'seed.demo.sql refused: this database is a configured church, not a demo. Set app_settings demo.instance = true first if you really mean it.';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 0. Reset: remove everything a previous run created.
-- ---------------------------------------------------------------------------
DELETE FROM public.workflow_cards WHERE workflow_id::text LIKE 'd0000000-%';
DELETE FROM public.workflows WHERE id::text LIKE 'd0000000-%';
DELETE FROM public.pledges WHERE campaign_id::text LIKE 'd0000000-%';
DELETE FROM public.donations WHERE source_system = 'demo';
DELETE FROM public.campaigns WHERE id::text LIKE 'd0000000-%';
DELETE FROM public.checkin_sessions WHERE source_system = 'demo';
DELETE FROM public.checkin_rooms WHERE id::text LIKE 'd0000000-%';
DELETE FROM public.volunteer_signups WHERE opportunity_id::text LIKE 'd0000000-%';
DELETE FROM public.volunteer_opportunities WHERE id::text LIKE 'd0000000-%';
DELETE FROM public.programs WHERE id::text LIKE 'd0000000-%';
DELETE FROM public.scheduled_jobs WHERE dedupe_key LIKE 'announcement.push:d0000000-%';
DELETE FROM public.announcements WHERE id::text LIKE 'd0000000-%';
DELETE FROM public.sermons WHERE id::text LIKE 'd0000000-%';
DELETE FROM public.events WHERE id::text LIKE 'd0000000-%';
DELETE FROM public.group_meetings WHERE group_id::text LIKE 'd0000000-%';
DELETE FROM public.groups WHERE source_system = 'demo';
DELETE FROM public.custom_field_values WHERE definition_id::text LIKE 'd0000000-%';
DELETE FROM public.custom_field_definitions WHERE id::text LIKE 'd0000000-%';
DELETE FROM public.household_members WHERE source_system = 'demo';
DELETE FROM public.households WHERE source_system = 'demo';
DELETE FROM public.contacts WHERE source_system = 'demo' OR email LIKE '%@gracecommunity.example.org';
DELETE FROM auth.users WHERE email LIKE '%@gracecommunity.example.org';

-- ---------------------------------------------------------------------------
-- 1. Church settings and theme.
-- ---------------------------------------------------------------------------
INSERT INTO public.app_settings (key, value) VALUES
  ('church.name',          'Grace Community Church'),
  ('church.short_name',    'Grace Community'),
  ('church.initials',      'GC'),
  ('church.portal_name',   'Grace Portal'),
  ('church.location',      'Franklin, Tennessee'),
  ('church.tagline',       'A welcoming family of faith in Franklin, Tennessee. Come as you are.'),
  ('church.phone',         '(615) 555-0100'),
  ('church.email',         'hello@gracecommunity.example.org'),
  ('church.website_url',   'https://gracecommunity.example.org'),
  ('church.address',       '100 Example Street, Franklin, TN 37064'),
  ('church.mailing_address','P.O. Box 100, Franklin, TN 37064'),
  ('church.service_times', E'Sunday Worship · 10:30 AM\nWednesday Bible Study · 6:30 PM'),
  ('church.facebook_url',  'https://www.facebook.com/example'),
  ('church.instagram_url', 'https://www.instagram.com/example'),
  ('site.domain',          'gracecommunity.example.org'),
  ('site.seo_title',       'Grace Community Church · Franklin, TN'),
  ('site.seo_description', 'A welcoming family of faith in Franklin, Tennessee. Join us this Sunday at 10:30 AM.'),
  ('theme.primary',        '#1e3a5f'),
  ('theme.secondary',      '#eef1f5'),
  ('theme.accent',         '#b8860b'),
  ('theme.background',     '#fbfaf7'),
  ('theme.header',         '#1e3a5f'),
  ('theme.gold',           '#b8860b'),
  ('theme.display_font',   '"Fraunces", Georgia, serif'),
  ('theme.body_font',      '"Inter", system-ui, sans-serif'),
  ('theme.fonts_href',     'https://fonts.googleapis.com/css2?family=Fraunces:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap'),
  ('giving.funds',         'General Fund,Missions,Building Fund,Benevolence'),
  ('onboarding.completed', 'true'),
  ('demo.instance',        'true'),
  ('demo.seeded_at',       now()::text)
ON CONFLICT (key) DO UPDATE SET value = excluded.value;

-- ---------------------------------------------------------------------------
-- 2. People with app logins (24 adults). The handle_new_user trigger creates
--    their profile, member role and CRM contact; we then fill in details.
--    ids: d0000000-0000-4000-8000-0000000001NN
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE demo_people (n int, first_name text, last_name text, affiliation text, phone text, household int, is_primary bool, staff_role text) ON COMMIT DROP;
INSERT INTO demo_people VALUES
  ( 1, 'Miriam',  'Okafor',     'member',   '(615) 555-0101', 1, true,  'admin'),
  ( 2, 'Daniel',  'Okafor',     'member',   '(615) 555-0102', 1, false, NULL),
  ( 3, 'Ruth',    'Castellano', 'member',   '(615) 555-0103', 2, true,  'leader'),
  ( 4, 'Marco',   'Castellano', 'member',   '(615) 555-0104', 2, false, NULL),
  ( 5, 'Esther',  'Lindqvist',  'member',   '(615) 555-0105', 3, true,  'leader'),
  ( 6, 'Samuel',  'Lindqvist',  'member',   '(615) 555-0106', 3, false, NULL),
  ( 7, 'Naomi',   'Abernathy',  'member',   '(615) 555-0107', 4, true,  NULL),
  ( 8, 'Caleb',   'Abernathy',  'member',   '(615) 555-0108', 4, false, NULL),
  ( 9, 'Hannah',  'Petrova',    'member',   '(615) 555-0109', 5, true,  'editor'),
  (10, 'Isaac',   'Petrova',    'attendee', '(615) 555-0110', 5, false, NULL),
  (11, 'Deborah', 'Mwangi',     'member',   '(615) 555-0111', 6, true,  NULL),
  (12, 'Joel',    'Mwangi',     'member',   '(615) 555-0112', 6, false, NULL),
  (13, 'Lydia',   'Brannigan',  'attendee', '(615) 555-0113', 7, true,  NULL),
  (14, 'Micah',   'Brannigan',  'attendee', '(615) 555-0114', 7, false, NULL),
  (15, 'Abigail', 'Sørensen',   'member',   '(615) 555-0115', 8, true,  NULL),
  (16, 'Nathan',  'Sørensen',   'member',   '(615) 555-0116', 8, false, NULL),
  (17, 'Priya',   'Venkataraman','member',  '(615) 555-0117', 9, true,  NULL),
  (18, 'Thomas',  'Whitfield',  'member',   '(615) 555-0118', 10, true, NULL),
  (19, 'Grace',   'Whitfield',  'member',   '(615) 555-0119', 10, false, NULL),
  (20, 'Jonah',   'Delacroix',  'attendee', '(615) 555-0120', 11, true, NULL),
  (21, 'Phoebe',  'Nakamura',   'member',   '(615) 555-0121', 12, true, NULL),
  (22, 'Eli',     'Nakamura',   'member',   '(615) 555-0122', 12, false, NULL),
  (23, 'Tabitha', 'Oyelaran',   'interested','(615) 555-0123', 13, true, NULL),
  (24, 'Silas',   'Marchetti',  'visitor',  '(615) 555-0124', 14, true, NULL);

CREATE OR REPLACE FUNCTION pg_temp.pid(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$ SELECT ('d0000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid $$;
CREATE OR REPLACE FUNCTION pg_temp.hid(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$ SELECT ('d0000000-0000-4000-8000-0000000002' || lpad(n::text, 2, '0'))::uuid $$;
CREATE OR REPLACE FUNCTION pg_temp.gid(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$ SELECT ('d0000000-0000-4000-8000-0000000003' || lpad(n::text, 2, '0'))::uuid $$;
CREATE OR REPLACE FUNCTION pg_temp.did(prefix text, n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS
  $$ SELECT ('d0000000-0000-4000-8000-00000000' || prefix || lpad(n::text, 2, '0'))::uuid $$;
CREATE OR REPLACE FUNCTION pg_temp.demo_email(first_name text, last_name text) RETURNS text LANGUAGE sql IMMUTABLE AS
  $$ SELECT lower(regexp_replace(first_name || '.' || last_name, '[^a-zA-Z.]', '', 'g')) || '@gracecommunity.example.org' $$;
-- Deterministic "random" 0..99 from any text, so re-runs produce the same demo.
CREATE OR REPLACE FUNCTION pg_temp.roll(seed text) RETURNS int LANGUAGE sql IMMUTABLE AS
  $$ SELECT (hashtext(seed) & 2147483647) % 100 $$;
-- A local church time (Central) as timestamptz.
CREATE OR REPLACE FUNCTION pg_temp.local_ts(d date, t time) RETURNS timestamptz LANGUAGE sql IMMUTABLE AS
  $$ SELECT (d::timestamp + t) AT TIME ZONE 'America/Chicago' $$;
-- Last Sunday on or before today.
CREATE OR REPLACE FUNCTION pg_temp.last_sunday() RETURNS date LANGUAGE sql STABLE AS
  $$ SELECT (date_trunc('week', current_date)::date - 1) $$;

INSERT INTO auth.users (id, instance_id, email, aud, role, raw_user_meta_data, created_at, updated_at, email_confirmed_at)
SELECT pg_temp.pid(n), '00000000-0000-0000-0000-000000000000', pg_temp.demo_email(first_name, last_name),
       'authenticated', 'authenticated',
       jsonb_build_object('first_name', first_name, 'last_name', last_name, 'affiliation', CASE WHEN affiliation IN ('member','attendee','visitor') THEN affiliation ELSE 'visitor' END),
       now() - ((30 - n) * interval '20 days'), now(), now()
FROM demo_people;

-- The trigger normally creates these; make sure they exist even if it did not.
INSERT INTO public.profiles (id, email, first_name, last_name)
SELECT pg_temp.pid(n), pg_temp.demo_email(first_name, last_name), first_name, last_name FROM demo_people
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles (user_id, role)
SELECT pg_temp.pid(n), 'member' FROM demo_people
ON CONFLICT DO NOTHING;
INSERT INTO public.user_roles (user_id, role)
SELECT pg_temp.pid(n), staff_role::public.app_role FROM demo_people WHERE staff_role IS NOT NULL
ON CONFLICT DO NOTHING;
-- Membership requests opened by sign-up for non-members are noise in a demo.
DELETE FROM public.membership_requests WHERE user_id::text LIKE 'd0000000-%';

-- CRM contacts for every login (merged into the trigger-created row by email).
INSERT INTO public.contacts (first_name, last_name, email, phone, contact_type, source, source_system, source_id, created_at)
SELECT first_name, last_name, pg_temp.demo_email(first_name, last_name), phone,
       CASE WHEN affiliation = 'member' THEN 'member' WHEN affiliation = 'attendee' THEN 'guest' ELSE 'visitor' END::public.contact_type,
       'manual', 'demo', 'person:' || n, now() - ((30 - n) * interval '20 days')
FROM demo_people;
UPDATE public.contacts c SET
  contact_type = CASE WHEN d.affiliation = 'member' THEN 'member' WHEN d.affiliation = 'attendee' THEN 'guest' ELSE 'visitor' END::public.contact_type,
  phone = d.phone, source_system = 'demo', source_id = 'person:' || d.n,
  address = (d.household * 7) || ' Fictional Way, Franklin, TN 37064',
  created_at = now() - ((30 - d.n) * interval '20 days')
FROM demo_people d WHERE lower(c.email) = pg_temp.demo_email(d.first_name, d.last_name);

-- Visitors from connect cards over the last four months (no login).
INSERT INTO public.contacts (first_name, last_name, email, phone, contact_type, source, source_system, source_id, notes, created_at)
SELECT v.first_name, v.last_name, pg_temp.demo_email(v.first_name, v.last_name), '(615) 555-01' || (30 + v.n), 'visitor', 'connect_card', 'demo', 'visitor:' || v.n,
       'Visited on a Sunday; asked about ' || (ARRAY['small groups','kids ministry','serving','membership','the choir'])[1 + v.n % 5] || '.',
       now() - (v.n * interval '9 days')
FROM (VALUES
  (1,'Omar','Haddadin'),(2,'Beatrice','Quimby'),(3,'Levi','Fontaine'),(4,'Adaeze','Nwosu'),(5,'Rowan','Kilbride'),
  (6,'Ingrid','Halvorsen'),(7,'Mateo','Zubizarreta'),(8,'Clara','Ostrowski'),(9,'Kwame','Boateng'),(10,'Sunniva','Aalto'),
  (11,'Ezra','Blackwood'),(12,'Yara','Mansour')
) AS v(n, first_name, last_name);

-- ---------------------------------------------------------------------------
-- 3. Households and members. Households are created first with the same
--    normalized address the profile update below carries, so the platform's
--    own triggers (profiles_assign_household, profiles_sync_member) attach
--    each adult to the right household and create their member row.
-- ---------------------------------------------------------------------------
INSERT INTO public.households (id, name, sort_name, address_display, address_normalized, source_system, source_id)
SELECT pg_temp.hid(h), last_name || ' household', last_name,
       public.format_address_display((h * 7) || ' Fictional Way', NULL, 'Franklin', 'TN', '37064'),
       public.normalize_address((h * 7) || ' Fictional Way', 'Franklin', 'TN', '37064'), 'demo', 'household:' || h
FROM (SELECT DISTINCT ON (household) household AS h, last_name FROM demo_people ORDER BY household, is_primary DESC) x;

UPDATE public.profiles p SET
  first_name = d.first_name, last_name = d.last_name, phone = d.phone,
  affiliation = d.affiliation::public.affiliation_status,
  home_address_line1 = (d.household * 7) || ' Fictional Way', home_city = 'Franklin', home_state = 'TN', home_postal_code = '37064',
  mailing_same_as_home = true,
  share_phone_in_directory = (pg_temp.roll('share' || d.n) > 40), share_email_in_directory = true,
  created_at = now() - ((30 - d.n) * interval '20 days')
FROM demo_people d WHERE p.id = pg_temp.pid(d.n);
-- Approving a member queues a welcome email; demo addresses must never be mailed.
DELETE FROM public.pending_member_approval_emails WHERE user_id::text LIKE 'd0000000-%';
-- Tag the member rows the triggers just created.
UPDATE public.household_members m SET is_primary = d.is_primary, source_system = 'demo', source_id = 'member:' || d.n
FROM demo_people d WHERE m.profile_id = pg_temp.pid(d.n);


-- Children: ids d0000000-...-000000000600 + n
INSERT INTO public.household_members (id, household_id, first_name, last_name, is_primary, member_kind, date_of_birth, gender, allergies, affiliation, source_system, source_id)
SELECT pg_temp.did('06', c.n), pg_temp.hid(c.h), c.first_name, p.last_name, false, 'child', c.dob, c.gender, c.allergies, 'member', 'demo', 'child:' || c.n
FROM (VALUES
  (1, 1, 'Zoe',     date '2019-03-14', 'female', NULL),
  (2, 1, 'Ezekiel', date '2021-08-02', 'male',   'Peanuts'),
  (3, 2, 'Lucia',   date '2017-11-21', 'female', NULL),
  (4, 2, 'Mateo',   date '2020-05-09', 'male',   NULL),
  (5, 3, 'Freya',   date '2018-01-30', 'female', 'Dairy'),
  (6, 4, 'Jude',    date '2016-09-12', 'male',   NULL),
  (7, 4, 'Ada',     date '2022-02-18', 'female', NULL),
  (8, 5, 'Mila',    date '2019-06-25', 'female', NULL),
  (9, 6, 'Amani',   date '2017-04-03', 'male',   NULL),
  (10, 6, 'Neema',  date '2020-12-11', 'female', NULL),
  (11, 8, 'Soren',  date '2018-07-07', 'male',   'Eggs'),
  (12, 10, 'Eleanor', date '2021-10-19', 'female', NULL),
  (13, 12, 'Ren',   date '2016-02-27', 'male',   NULL),
  (14, 12, 'Hana',  date '2019-09-15', 'female', NULL)
) AS c(n, h, first_name, dob, gender, allergies)
JOIN demo_people p ON p.household = c.h AND p.is_primary;

UPDATE public.households h SET
  primary_member_id = (SELECT id FROM public.household_members m WHERE m.household_id = h.id AND m.is_primary LIMIT 1),
  secondary_member_id = (SELECT id FROM public.household_members m WHERE m.household_id = h.id AND NOT m.is_primary AND m.member_kind = 'adult' LIMIT 1)
WHERE h.source_system = 'demo';
UPDATE public.profiles p SET household_id = m.household_id, home_household_id = m.household_id
FROM public.household_members m WHERE m.profile_id = p.id AND m.source_system = 'demo';

-- ---------------------------------------------------------------------------
-- 4. Groups, rosters, twelve weeks of meetings and attendance.
-- ---------------------------------------------------------------------------
INSERT INTO public.groups (id, name, slug, description, group_type, meeting_schedule, meeting_day, meeting_time, location, is_public, is_open, capacity, created_by, source_system, source_id) VALUES
  (pg_temp.gid(1), 'Tuesday Night Bible Study', 'tuesday-night', 'A weekly walk through one book of the Bible at a time. Coffee provided.', 'small_group', 'Weekly on Tuesdays', 2, '19:00', 'Okafor home', true, true, 14, pg_temp.pid(1), 'demo', 'group:1'),
  (pg_temp.gid(2), 'Young Families', 'young-families', 'Parents of little ones. Kids play, grown-ups talk.', 'small_group', 'Every other Sunday after service', 0, '12:30', 'Fellowship Hall', true, true, 20, pg_temp.pid(3), 'demo', 'group:2'),
  (pg_temp.gid(3), 'Men''s Breakfast', 'mens-breakfast', 'First Saturday of the month. Pancakes and honest conversation.', 'fellowship', 'Monthly, first Saturday', 6, '08:00', 'Fellowship Hall', true, true, NULL, pg_temp.pid(6), 'demo', 'group:3'),
  (pg_temp.gid(4), 'Women''s Prayer Circle', 'womens-prayer', 'Thursday mornings. Bring a friend.', 'prayer', 'Weekly on Thursdays', 4, '09:30', 'Room 2', true, true, NULL, pg_temp.pid(5), 'demo', 'group:4'),
  (pg_temp.gid(5), 'Worship Team', 'worship-team', 'Musicians and vocalists. By invitation.', 'ministry', 'Thursday rehearsal', 4, '19:00', 'Sanctuary', false, false, 12, pg_temp.pid(9), 'demo', 'group:5'),
  (pg_temp.gid(6), 'Elders', 'elders', 'Church leadership.', 'leadership', 'Monthly', 1, '18:30', 'Office', false, false, NULL, pg_temp.pid(1), 'demo', 'group:6');

INSERT INTO public.group_members (group_id, person_id, role, status, added_by, joined_at)
SELECT pg_temp.gid(g), pg_temp.pid(p), r, 'active', pg_temp.pid(1), now() - (interval '200 days') + (p * interval '3 days')
FROM (VALUES
  (1, 1,'leader'),(1, 2,'member'),(1, 7,'member'),(1, 8,'member'),(1,11,'member'),(1,12,'member'),(1,17,'member'),(1,20,'member'),(1,23,'member'),
  (2, 3,'leader'),(2, 4,'co_leader'),(2, 1,'member'),(2, 2,'member'),(2, 9,'member'),(2,10,'member'),(2,15,'member'),(2,16,'member'),(2,21,'member'),(2,22,'member'),
  (3, 6,'leader'),(3, 2,'member'),(3, 4,'member'),(3, 8,'member'),(3,12,'member'),(3,14,'member'),(3,16,'member'),(3,18,'member'),(3,22,'member'),
  (4, 5,'leader'),(4, 3,'member'),(4, 7,'member'),(4,11,'member'),(4,13,'member'),(4,15,'member'),(4,19,'member'),(4,21,'member'),
  (5, 9,'leader'),(5,10,'member'),(5,14,'member'),(5,17,'member'),(5,22,'member'),
  (6, 1,'leader'),(6, 5,'member'),(6, 6,'member'),(6,18,'member')
) AS m(g, p, r);

-- Meetings: one per week for the last 12 weeks for the weekly groups, on their meeting day.
INSERT INTO public.group_meetings (id, group_id, meets_at, title, created_by)
SELECT pg_temp.did(lpad((70 + g.n)::text, 2, '0'), w), pg_temp.gid(g.n),
       pg_temp.local_ts((pg_temp.last_sunday() - (w * 7) + g.meeting_day), g.meeting_time::time),
       NULL, pg_temp.pid(1)
FROM (SELECT 1 AS n, 2 AS meeting_day, '19:00' AS meeting_time UNION ALL SELECT 4, 4, '09:30' UNION ALL SELECT 5, 4, '19:00') g
CROSS JOIN generate_series(1, 12) AS w;
-- Every-other-week and monthly groups.
INSERT INTO public.group_meetings (id, group_id, meets_at, title, created_by)
SELECT pg_temp.did('72', w), pg_temp.gid(2), pg_temp.local_ts((pg_temp.last_sunday() - (w * 14)), time '12:30'), NULL, pg_temp.pid(3)
FROM generate_series(1, 6) AS w;
INSERT INTO public.group_meetings (id, group_id, meets_at, title, created_by)
SELECT pg_temp.did('73', w), pg_temp.gid(3), (date_trunc('month', current_date) - (w * interval '1 month'))::date + time '08:00' AT TIME ZONE 'America/Chicago', 'Breakfast', pg_temp.pid(6)
FROM generate_series(1, 6) AS w;

-- Attendance: roughly 78% present, deterministic per person and meeting.
INSERT INTO public.group_attendance (meeting_id, person_id, present, recorded_by, recorded_at)
SELECT mt.id, gm.person_id, pg_temp.roll(mt.id::text || gm.person_id::text) < 78, pg_temp.pid(1), mt.meets_at + interval '2 hours'
FROM public.group_meetings mt
JOIN public.group_members gm ON gm.group_id = mt.group_id
WHERE mt.group_id::text LIKE 'd0000000-%' AND mt.meets_at < now();

-- ---------------------------------------------------------------------------
-- 5. A term of events and the sermon archive.
-- ---------------------------------------------------------------------------
INSERT INTO public.events (id, title, description, location, starts_at, duration_minutes, recurrence, is_service, event_type, published, created_by) VALUES
  (pg_temp.did('80', 1), 'Sunday Worship', 'Our weekly gathering. Kids check-in opens at 10:00.', 'Sanctuary', pg_temp.local_ts((pg_temp.last_sunday() - 182), time '10:30'), 90, 'weekly', true, 'service', true, pg_temp.pid(1)),
  (pg_temp.did('80', 2), 'Wednesday Bible Study', 'Midweek teaching and prayer.', 'Fellowship Hall', pg_temp.local_ts((pg_temp.last_sunday() - 179), time '18:30'), 75, 'weekly', true, 'service', true, pg_temp.pid(1));
INSERT INTO public.events (id, title, description, location, starts_at, duration_minutes, recurrence, is_service, event_type, published, registration_mode, created_by)
SELECT pg_temp.did('81', n), title, description, location, pg_temp.local_ts(pg_temp.last_sunday() + offset_days, t), mins, 'none', false, kind, true, reg, pg_temp.pid(1)
FROM (VALUES
  (1, 'Fall Kickoff Picnic', 'Bring a side dish; burgers and games provided.', 'Church lawn', -63, time '12:00', 180, 'event', 'rsvp'),
  (2, 'Membership Class', 'What we believe and how to join.', 'Room 2', -35, time '09:00', 120, 'event', 'registration'),
  (3, 'Youth Lock-In', 'Grades 6 to 12. Permission slip required.', 'Fellowship Hall', -14, time '19:00', 720, 'event', 'registration'),
  (4, 'Community Food Drive', 'Collecting non-perishables for the county pantry.', 'Parking lot', 6, time '09:00', 240, 'event', 'none'),
  (5, 'Marriage Enrichment Night', 'Dinner, a short talk, and time together. Childcare provided.', 'Fellowship Hall', 13, time '18:00', 150, 'event', 'rsvp'),
  (6, 'Men''s Retreat', 'A weekend away at the lake.', 'Camp Fictional', 27, time '17:00', 2400, 'retreat', 'registration'),
  (7, 'Thanksgiving Service', 'A service of gratitude followed by pie.', 'Sanctuary', 62, time '18:30', 75, 'service', 'none'),
  (8, 'Christmas Eve Candlelight', 'Two services: 4:00 and 6:00 PM.', 'Sanctuary', 97, time '16:00', 60, 'service', 'none')
) AS e(n, title, description, location, offset_days, t, mins, kind, reg);

INSERT INTO public.sermons (id, youtube_video_id, title, series, speaker, preached_on, notes, is_featured, display_order)
SELECT pg_temp.did('82', n), 'demo' || lpad(n::text, 7, '0'), title, series, speaker, pg_temp.last_sunday() - ((n - 1) * 7), 'Demo sermon; the video link is a placeholder.', n = 1, n
FROM (VALUES
  (1, 'The God Who Sees', 'Genesis: Beginnings', 'Pastor Jordan Ellery'),
  (2, 'Blessed to Be a Blessing', 'Genesis: Beginnings', 'Pastor Jordan Ellery'),
  (3, 'When Waiting Is the Work', 'Genesis: Beginnings', 'Pastor Jordan Ellery'),
  (4, 'Wrestling with God', 'Genesis: Beginnings', 'Rev. Alma Ferreira'),
  (5, 'Meant for Good', 'Genesis: Beginnings', 'Pastor Jordan Ellery'),
  (6, 'A Table in the Wilderness', 'Psalms of the Road', 'Pastor Jordan Ellery'),
  (7, 'Lift Up Your Eyes', 'Psalms of the Road', 'Rev. Alma Ferreira'),
  (8, 'Unless the Lord Builds', 'Psalms of the Road', 'Pastor Jordan Ellery'),
  (9, 'Out of the Depths', 'Psalms of the Road', 'Pastor Jordan Ellery'),
  (10, 'Neighbors', 'Standalone', 'Pastor Jordan Ellery'),
  (11, 'The Cost of Following', 'Standalone', 'Rev. Alma Ferreira'),
  (12, 'Rest', 'Standalone', 'Pastor Jordan Ellery')
) AS s(n, title, series, speaker);

-- ---------------------------------------------------------------------------
-- 6. Ministries, volunteer slots and sign-ups.
-- ---------------------------------------------------------------------------
INSERT INTO public.programs (id, kind, title, description, is_ongoing, is_active, display_order, audience, leader_name, leader_email, created_by) VALUES
  (pg_temp.did('83', 1), 'ministry', 'Grace Kids', 'Nursery through 5th grade, every Sunday during the service.', true, true, 1, 'children', 'Ruth Castellano', 'ruth.castellano@gracecommunity.example.org', pg_temp.pid(1)),
  (pg_temp.did('83', 2), 'ministry', 'Hospitality Team', 'Greeters, ushers and the coffee crew.', true, true, 2, 'adults', 'Esther Lindqvist', 'esther.lindqvist@gracecommunity.example.org', pg_temp.pid(1)),
  (pg_temp.did('83', 3), 'mission', 'County Food Pantry Partnership', 'We stock and staff the pantry one Saturday a month.', true, true, 3, 'everyone', 'Samuel Lindqvist', 'samuel.lindqvist@gracecommunity.example.org', pg_temp.pid(1));

-- Slots: next four Sundays for kids and hospitality, plus the pantry Saturday and two past Sundays.
INSERT INTO public.volunteer_opportunities (id, title, description, role, location, starts_at, ends_at, capacity, program_id, is_active, created_by)
SELECT pg_temp.did('84', ((w + 2) * 10) + s.n), s.title, s.description, s.role, s.location,
       pg_temp.local_ts((pg_temp.last_sunday() + (w * 7)), s.t),
       pg_temp.local_ts((pg_temp.last_sunday() + (w * 7)), s.t) + interval '2 hours',
       s.capacity, s.program, true, pg_temp.pid(1)
FROM generate_series(-2, 4) AS w
CROSS JOIN (VALUES
  (1, 'Nursery (babies to 2)', 'Hold, rock, and change little ones so parents can worship.', 'Nursery', 'Nursery', time '10:00', 3, pg_temp.did('83', 1)),
  (2, 'Grace Kids teacher (K to 2nd)', 'Lead the lesson and craft from the prepared kit.', 'Teacher', 'Room 4', time '10:00', 2, pg_temp.did('83', 1)),
  (3, 'Grace Kids helper (3rd to 5th)', 'Second adult in the room.', 'Helper', 'Room 5', time '10:00', 2, pg_temp.did('83', 1)),
  (4, 'Greeters', 'Smile, hold the door, hand out bulletins.', 'Greeter', 'Front doors', time '09:45', 4, pg_temp.did('83', 2)),
  (5, 'Coffee crew', 'Brew, set out, and clean up.', 'Hospitality', 'Lobby', time '09:15', 2, pg_temp.did('83', 2))
) AS s(n, title, description, role, location, t, capacity, program);
INSERT INTO public.volunteer_opportunities (id, title, description, role, location, starts_at, ends_at, capacity, program_id, is_active, created_by) VALUES
  (pg_temp.did('85', 1), 'Food pantry Saturday', 'Sort donations and serve neighbors.', 'Volunteer', 'County Food Pantry', pg_temp.local_ts((pg_temp.last_sunday() + 6), time '09:00'), pg_temp.local_ts((pg_temp.last_sunday() + 6), time '12:00'), 10, pg_temp.did('83', 3), true, pg_temp.pid(1));

-- Sign-ups: a rotating pool of members, well under capacity so coverage gaps show in reports.
INSERT INTO public.volunteer_signups (opportunity_id, user_id, name, email, phone, created_at)
SELECT o.id, pg_temp.pid(p.n), p.first_name || ' ' || p.last_name, pg_temp.demo_email(p.first_name, p.last_name), p.phone, o.starts_at - interval '9 days'
FROM public.volunteer_opportunities o
JOIN demo_people p ON p.n IN (1,2,3,4,5,6,7,9,11,12,15,16,18,19,21,22)
WHERE o.id::text LIKE 'd0000000-%'
  AND pg_temp.roll(o.id::text || p.n) < CASE WHEN o.starts_at < now() THEN 22 ELSE 10 END;

-- ---------------------------------------------------------------------------
-- 7. Giving: eighteen months across funds, a campaign with pledges, one batch.
-- ---------------------------------------------------------------------------
INSERT INTO public.campaigns (id, name, description, fund, goal_cents, starts_on, ends_on, is_public, active, created_by) VALUES
  (pg_temp.did('86', 1), 'Room to Grow', 'Finishing the second floor for Grace Kids and the youth.', 'Building Fund', 25000000, date_trunc('year', current_date)::date, (date_trunc('year', current_date) + interval '1 year' - interval '1 day')::date, true, true, pg_temp.pid(1));

INSERT INTO public.pledges (campaign_id, user_id, contact_id, pledger_name, amount_cents, frequency, start_on, end_on, created_by)
SELECT pg_temp.did('86', 1), pg_temp.pid(p.n), c.id, p.first_name || ' ' || p.last_name, (ARRAY[5000, 10000, 15000, 25000, 50000])[1 + p.n % 5], 'monthly', date_trunc('year', current_date)::date, (date_trunc('year', current_date) + interval '1 year' - interval '1 day')::date, pg_temp.pid(1)
FROM demo_people p
LEFT JOIN public.contacts c ON lower(c.email) = pg_temp.demo_email(p.first_name, p.last_name)
WHERE p.n IN (1, 3, 5, 7, 9, 11, 15, 18, 21);

-- Regular givers: a monthly gift per fund pattern for 18 months, with a gentle upward trend and a December bump.
INSERT INTO public.donations (user_id, contact_id, donor_name, donor_email, amount_cents, fund, is_recurring, payment_method, donated_at, campaign_id, source_system, source_id)
SELECT pg_temp.pid(p.n), c.id, p.first_name || ' ' || p.last_name, pg_temp.demo_email(p.first_name, p.last_name),
       (g.base * (100 + (17 - m) * 1 + CASE WHEN extract(month FROM (date_trunc('month', current_date) - (m * interval '1 month'))) = 12 THEN 35 ELSE 0 END) / 100)::int,
       g.fund, g.fund = 'General Fund', (ARRAY['card','card','ach','check'])[1 + p.n % 4],
       date_trunc('month', current_date) - (m * interval '1 month') + ((1 + p.n % 20) * interval '1 day') + interval '11 hours',
       CASE WHEN g.fund = 'Building Fund' AND date_trunc('month', current_date) - (m * interval '1 month') >= date_trunc('year', current_date) THEN pg_temp.did('86', 1) END,
       'demo', 'gift:' || p.n || ':' || m || ':' || g.fund
FROM demo_people p
LEFT JOIN public.contacts c ON lower(c.email) = pg_temp.demo_email(p.first_name, p.last_name)
CROSS JOIN generate_series(0, 17) AS m
CROSS JOIN LATERAL (
  SELECT 'General Fund' AS fund, (ARRAY[5000, 8000, 12000, 15000, 20000, 25000, 30000, 40000])[1 + p.n % 8] AS base
  UNION ALL SELECT 'Missions', 2500 WHERE p.n % 3 = 0
  UNION ALL SELECT 'Building Fund', (ARRAY[5000, 10000, 15000, 25000, 50000])[1 + p.n % 5] WHERE p.n IN (1, 3, 5, 7, 9, 11, 15, 18, 21)
  UNION ALL SELECT 'Benevolence', 2000 WHERE p.n % 7 = 0
) g
WHERE p.affiliation IN ('member', 'attendee')
  AND pg_temp.roll('gift' || p.n || m || g.fund) < 92
  AND now() - ((30 - p.n) * interval '20 days') < date_trunc('month', current_date) - (m * interval '1 month') + interval '1 month';

-- A counted plate offering per Sunday for the last 26 weeks (anonymous cash, checks from a few givers).
INSERT INTO public.donations (donor_name, amount_cents, fund, is_recurring, payment_method, donated_at, source_system, source_id, notes)
SELECT 'Anonymous', 18000 + pg_temp.roll('plate' || w) * 90, 'General Fund', false, 'cash', pg_temp.local_ts((pg_temp.last_sunday() - (w * 7)), time '11:45'), 'demo', 'plate:' || w, 'Loose plate offering'
FROM generate_series(0, 25) AS w;
INSERT INTO public.donations (user_id, donor_name, donor_email, amount_cents, fund, is_recurring, payment_method, check_number, donated_at, source_system, source_id)
SELECT pg_temp.pid(p.n), p.first_name || ' ' || p.last_name, pg_temp.demo_email(p.first_name, p.last_name), 10000 + (p.n * 500), 'General Fund', false, 'check', (1000 + w * 3 + p.n)::text,
       pg_temp.local_ts((pg_temp.last_sunday() - (w * 7)), time '11:45'), 'demo', 'check:' || p.n || ':' || w
FROM demo_people p CROSS JOIN generate_series(0, 25) AS w
WHERE p.n IN (18, 19, 22) AND pg_temp.roll('check' || p.n || w) < 70;

-- ---------------------------------------------------------------------------
-- 8. Check-in rooms and 26 Sundays of children's check-in history.
-- ---------------------------------------------------------------------------
INSERT INTO public.checkin_rooms (id, name, description, min_age_months, max_age_months, capacity, active, sort_order) VALUES
  (pg_temp.did('87', 1), 'Nursery', 'Babies through age 2', 0, 35, 10, true, 1),
  (pg_temp.did('87', 2), 'Preschool', 'Ages 3 to 5', 36, 71, 14, true, 2),
  (pg_temp.did('87', 3), 'Elementary', 'Kindergarten to 5th grade', 72, 143, 24, true, 3);

INSERT INTO public.checkin_sessions (child_id, room_id, service_date, security_code, checked_in_at, checked_in_by, checked_out_at, checked_out_by, checked_out_to, status, source_system, source_id)
SELECT ch.id,
       CASE WHEN age_months < 36 THEN pg_temp.did('87', 1) WHEN age_months < 72 THEN pg_temp.did('87', 2) ELSE pg_temp.did('87', 3) END,
       d, upper(substr(md5(ch.id::text || d), 1, 4)),
       pg_temp.local_ts(d, time '10:12') + (pg_temp.roll('in' || ch.id || d) * interval '9 seconds'),
       pg_temp.pid(3),
       pg_temp.local_ts(d, time '11:58') + (pg_temp.roll('out' || ch.id || d) * interval '9 seconds'),
       pg_temp.pid(3), 'Parent', 'checked_out', 'demo', 'checkin:' || ch.source_id || ':' || d
FROM public.household_members ch
CROSS JOIN LATERAL (SELECT pg_temp.last_sunday() - (w * 7) AS d FROM generate_series(0, 25) AS w) s
CROSS JOIN LATERAL (SELECT (extract(year FROM age(d, ch.date_of_birth)) * 12 + extract(month FROM age(d, ch.date_of_birth)))::int AS age_months) a
WHERE ch.source_system = 'demo' AND ch.member_kind = 'child'
  AND pg_temp.roll('attend' || ch.id || d) < 68;

-- ---------------------------------------------------------------------------
-- 9. Announcements, a workflow, a custom field.
-- ---------------------------------------------------------------------------
INSERT INTO public.announcements (id, title, body_html, publish_at, expires_at, audience_type, created_by) VALUES
  (pg_temp.did('88', 1), 'Food drive this Saturday', '<p>Drop non-perishables in the parking lot between 9 and 1. The county pantry is low on canned protein and cereal.</p>', now() - interval '2 days', now() + interval '5 days', 'everyone', pg_temp.pid(1)),
  (pg_temp.did('88', 2), 'Room to Grow: halfway there', '<p>Thanks to your generosity the second-floor campaign has passed the halfway mark. Pledge cards are in the lobby.</p>', now() - interval '9 days', NULL, 'everyone', pg_temp.pid(1)),
  (pg_temp.did('88', 3), 'Membership class next month', '<p>Curious about joining? The next class is a single Saturday morning. Sign up on the Events page.</p>', now() - interval '16 days', now() + interval '20 days', 'everyone', pg_temp.pid(1)),
  (pg_temp.did('88', 4), 'Worship team: set list posted', '<p>This Sunday''s set is in the shared folder. Rehearsal Thursday at 7.</p>', now() - interval '1 day', now() + interval '4 days', 'groups', pg_temp.pid(9)),
  (pg_temp.did('88', 5), 'Thank you, greeters', '<p>Every first-time visitor last month mentioned how welcome they felt. That is you.</p>', now() - interval '30 days', NULL, 'everyone', pg_temp.pid(1));
UPDATE public.announcements SET audience_group_ids = ARRAY[pg_temp.gid(5)] WHERE id = pg_temp.did('88', 4);
-- Announcements in the past were "already pushed"; drop the jobs the trigger queued.
DELETE FROM public.scheduled_jobs WHERE dedupe_key LIKE 'announcement.push:d0000000-%';
UPDATE public.announcements SET push_sent_at = publish_at WHERE id::text LIKE 'd0000000-%';

INSERT INTO public.workflows (id, name, description, trigger_type, active, created_by) VALUES
  (pg_temp.did('89', 1), 'New visitor follow-up', 'Every connect card gets a note, a call, and an invitation.', 'connect_card', true, pg_temp.pid(1));
INSERT INTO public.workflow_steps (id, workflow_id, name, sort_order, assignee_role, due_after_days, instructions) VALUES
  (pg_temp.did('90', 1), pg_temp.did('89', 1), 'Send a welcome note', 1, 'admin', 2, 'Handwritten card from the pastor. Mention what they asked about.'),
  (pg_temp.did('90', 2), pg_temp.did('89', 1), 'Phone call', 2, 'leader', 7, 'Ask how the visit went and whether they have questions.'),
  (pg_temp.did('90', 3), pg_temp.did('89', 1), 'Invite to a group', 3, 'leader', 14, 'Match them to a group by stage of life and pass the leader their name.');
-- Three cards in flight from recent visitors.
INSERT INTO public.workflow_cards (workflow_id, contact_id, current_step_id, assignee_user_id, status, due_at, history, source)
SELECT pg_temp.did('89', 1), c.id, pg_temp.did('90', 1 + (row_number() OVER (ORDER BY c.created_at DESC) % 3)::int), pg_temp.pid(1), 'open', c.created_at + interval '2 days', '[]'::jsonb, 'manual'
FROM public.contacts c WHERE c.source_system = 'demo' AND c.source_id LIKE 'visitor:%' ORDER BY c.created_at DESC LIMIT 3;

INSERT INTO public.custom_field_definitions (id, entity, key, label, type, help_text, required, sort_order, visibility, created_by) VALUES
  (pg_temp.did('91', 1), 'contact', 'baptized_on', 'Baptized on', 'date', 'Date of baptism, if known.', false, 1, 'member_visible', pg_temp.pid(1)),
  (pg_temp.did('91', 2), 'contact', 'shirt_size', 'T-shirt size', 'single_select', 'For retreat and volunteer shirts.', false, 2, 'member_editable', pg_temp.pid(1));
UPDATE public.custom_field_definitions SET options = '["S","M","L","XL","2XL"]'::jsonb WHERE id = pg_temp.did('91', 2);
INSERT INTO public.custom_field_values (definition_id, entity_id, value, updated_by)
SELECT pg_temp.did('91', 1), c.id, to_jsonb((date '2015-06-07' + (pg_temp.roll('bap' || c.id) * 30))::text), pg_temp.pid(1)
FROM public.contacts c WHERE c.source_system = 'demo' AND c.contact_type = 'member' AND pg_temp.roll('hasbap' || c.id) < 70;

COMMIT;
