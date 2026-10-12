# Changelog

All notable changes to the template are recorded here. Churches running a
copy: read the entry for every version between yours and the latest before
you update (see `docs/UPDATING.md`). Your current version is shown at
Admin → Settings → Ownership and at `/api/version`.

## Unreleased

### New home

- The template now lives at
  **https://github.com/KingdomLab-team/church-system**. If your copy has an
  `upstream` remote pointing at the old placeholder address, update it:
  `git remote set-url upstream https://github.com/KingdomLab-team/church-system.git`.
  The docs, the update check, the community card and the Deploy with Vercel
  button all point at the new address.

### Setup is now one command

- **`npm run setup`** (`scripts/setup.mjs`) does every predictable step of a
  new install itself: creates or finds the Supabase project, writes `.env`,
  applies migrations, sets Vercel's environment variables, deploys, points
  Supabase's auth settings and email hook at the site, creates and claims the
  owner account, saves the church's details, schedules the email worker, and
  runs the final checks. It stops with a clear `NEEDS YOU` message only where
  a person is required, and resumes from there when run again. See the fast
  path at the top of `agents/setup-runbook.md`.
- **Live first, domain last.** Setup puts the site live on the free
  `.vercel.app` address before asking about DNS, then switches everything
  (site URL, Supabase auth URLs, email worker, sending address) over to the
  church's domain once it resolves.
- **Optional Vercel nameservers.** `dns.mode=vercel` lets the person change
  nameservers once instead of adding records; setup copies the domain's
  existing MX and TXT records first so current email keeps working.
- **Deploy with Vercel button** in the README, with the Supabase integration.
  Builds accept the integration's variable names (`NEXT_PUBLIC_SUPABASE_URL`,
  `SUPABASE_ANON_KEY`, ...) through `src/lib/supabase-env.ts`, and setup pulls
  its keys into `.env`.
- **README "Start here"** says which AI assistants can run the setup (ones
  that run terminal commands) and how to install Node.js first.
- `.env.example` gains two local-only lines, `SUPABASE_DB_PASSWORD` and
  `RESEND_API_KEY`, used by `npm run setup`. Nothing changes for existing
  installs.

### Added

- **One-click Planning Center migration.** Admin → Import now has a
  "Migrate automatically" card. The church pastes a Planning Center Personal
  Access Token (App ID and Secret) and the app pulls people and households,
  groups, group memberships, giving history and check-ins straight from the
  Planning Center API. No CSV exports. It runs through the same importer as
  CSV files, so re-running ("Re-sync now") updates records and never
  duplicates them, and CSV and API imports recognise each other's records.
  The token is stored under the new owner-only `pco.*` settings keys and is
  listed with the other integration secrets under Ownership.

### Fixed

- **The Web Push private key is an owner-only secret again.** Migration
  `20260919000000_background_check_requests.sql` rebuilt the secret-key list
  without `push.%`, which let any admin's browser read
  `push.vapid_private_key`. Migration `20260929000000_pco_api_secret_prefix.sql`
  restores it. Apply migrations as usual (`supabase db push`); nothing else to do.

## 2.0.0

The open-source release. The code is now published under the MIT license
(see `LICENSE`).

### Breaking changes: things you must update after pulling this version

- **Email routes moved.** `/lovable/email/auth/webhook` is now
  `/api/email/auth/webhook`, `/lovable/email/queue/process` is now
  `/api/email/queue/process`, and `/lovable/email/auth/preview` is now
  `/api/email/auth/preview`. After deploying, update two places:
  1. Supabase → Authentication → Hooks → Send Email Hook → URL.
  2. The `pg_cron` job that drains the email queue (`select * from cron.job`
     in the SQL editor; `cron.alter_job` or unschedule and re-run the
     `cron.schedule` from `docs/ONBOARDING.md` step 5c with the new URL).
     The old paths return 404 once you deploy, so do this right after the deploy.
- **The `LOVABLE_API_KEY` environment fallback is gone.** The AI assistant
  and sermon notes read `llm.api_key` (and optional `llm.base_url`,
  `llm.model`) from Admin → Settings → Integrations only. If you never set
  that key in-app, set it now.
- **Feature flag renamed.** `features.sermonStack` is now
  `features.sermonContent`, and the admin page moved from
  `/admin/sermon-stack` to `/admin/sermon-content`. If you have a
  `churches/<slug>.church.json`, rename the key. Database tables are
  unchanged.
- **The Website Cloner is removed** along with its `site_previews` table
  (a new migration drops it). It was an internal sales tool, never enabled
  for a church install. Nothing a church uses depended on it.

### Added

- `AGENTS.md`, `CLAUDE.md`, and the `agents/` folder: an AI assistant with
  the repo open can now run most of the setup and explain the rest. Claude
  Code users get `/setup` and `/update`.
- `docs/AGENCY_GUIDE.md` for anyone deploying the platform for more than one
  church.
- `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, and GitHub issue
  and pull request templates.
- A small "Learn & community" card on the admin dashboard (hideable).
- `PUBLIC_SITE_URL` and `CRON_SECRET` are now documented in
  `docs/ONBOARDING.md` step 3 and the key map.
- `supabase/config.toml` declares the Supabase Auth settings every install
  needs (site URL, redirect allow-list, the Send Email Hook) from `.env`, so
  `npx supabase config push` sets them without a dashboard visit. Two
  local-only lines were added to `.env.example` for it
  (`SUPABASE_AUTH_HOOK_URL`, `SUPABASE_AUTH_REDIRECT_URLS`), plus
  `SUPABASE_DB_URL` for backups.
- The email-queue worker (the `process-email-queue` pg_cron job) is now
  scheduled by the site itself: automatically when the owner claims the
  install, from a **Set up now** button on the new Diagnostics **Email
  worker** row, or by `POST /api/email/worker/install` with the service-role
  key (what the agent runbook uses). The SQL snippet in ONBOARDING step 5c is
  now only a fallback. Migrations `20260921000000_email_worker_cron_status`
  and `20260921000100_email_worker_cron_install`.
- Auth emails (confirmation, reset, invite) read the church's name and site
  address from `app_settings`, so a fresh install never mails the template's
  placeholder church.

### Changed

- All documentation rewritten for a self-serve reader. There is no vendor
  in the loop anymore: you clone it, you own it.
- The Send Email Hook secret is documented in Supabase's own
  `v1,whsec_<base64>` form everywhere. The app decodes the secret as base64,
  as Supabase does, so the "invent any random string" the old guides gave
  never verified.
- Supabase's newer `sb_publishable_` / `sb_secret_` keys are documented
  alongside the legacy `anon` / `service_role` pair; either works.
- Removed the unused `@cloudflare/vite-plugin` dependency.
