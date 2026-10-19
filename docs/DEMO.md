# Running a public demo ("showcase")

A showcase is a normal install of this platform with fictional data that
anyone can click around, including the admin console, without signing up.
Visitors can change anything; the database puts itself back every night.

Nothing here affects a real church. Demo mode turns on only when the database
is marked as a demo (`app_settings` key `demo.instance` = `true`, which the app
never sets), and the database script refuses to run without that mark.

## What visitors get

- A banner on every page: every name is fictional, changes reset nightly,
  and a link to this repository. Under it, a bright strip with **Explore as a
  church admin** and **Explore as a church member** buttons, so nobody has to
  guess that Sign In is the way in. Once signed in it offers a way back to
  that view and a one-click switch to the other one.
- On the sign-in page, **Explore as a church admin** and **Explore as a church
  member**: one click, no password to type. The accounts are
  `demo-admin@example.org` and `demo-member@example.org`, and their shared
  password is deliberately public (`src/lib/demo.ts`).

## What protects it

- **Nightly reset.** A `pg_cron` job (`demo-nightly-reset`, 08:00 UTC)
  restores every public table from a snapshot and removes any login created
  since. Dates move forward by whole weeks so events stay upcoming and Sunday
  services stay on Sundays.
- **The demo logins protect themselves.** They cannot be deleted, suspended,
  archived, re-passworded or stripped of a role, so no visitor can lock the
  next one out.
- **Nothing can leave the demo.** Leave the email (Resend), text (Twilio),
  payment (Stripe) and AI keys unset, so nothing is ever sent or charged.
- **Sign-ups off** in Supabase (Authentication → Sign In / Providers →
  _Allow new users to sign up_), so the only accounts are the demo ones.

## Setting one up

1. Deploy the platform as usual, with its own Supabase project.
2. Mark the database as a demo and load the fictional church:
   ```sql
   INSERT INTO public.app_settings (key, value) VALUES ('demo.instance', 'true')
     ON CONFLICT (key) DO UPDATE SET value = 'true';
   ```
   then run `supabase/seed.demo.sql`.
3. Remove any real accounts you do not want visitors to see, then run
   `supabase/demo/showcase.sql`. It creates the demo logins, the guards, the
   snapshot and the nightly job. Re-run it any time you change the demo data
   on purpose: it takes a fresh snapshot.
4. Turn off sign-ups in Supabase.

The banner and demo buttons appear as soon as the database carries the mark;
no hosting setting or redeploy is needed. (`VITE_DEMO_MODE=true` at build time
also turns them on, for a demo whose database you cannot mark.)

## Keeping it awake

Supabase's free plan pauses a project after about a week with no activity.
`.github/workflows/keep-demo-awake.yml` (in the repository that hosts the
demo) visits it every three days. Change the two URLs at the top of that
file for a different demo.

## Retiring it

Delete the Supabase project and the Vercel project. Nothing else depends on
them.
