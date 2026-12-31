# Changelog

All notable changes to the template are recorded here. Churches running a
copy: read the entry for every version between yours and the latest before
you update (see `docs/UPDATING.md`). Your current version is shown at
Admin → Settings → Ownership and at `/api/version`.

## Unreleased

### Security: pre-public audit (December 2026)

- **Return links can no longer point at someone else's site (SEC-08).** The
  public Give page, receipts, check-in, background-check consent and email
  unsubscribe links were built from the address the request claimed to come
  from. Anyone could ask for a real Stripe checkout for your church that
  sent the giver on to a lookalike page afterwards. Links now use your
  `PUBLIC_SITE_URL` unless the request came from that address, this Vercel
  deployment, or localhost. **Make sure `PUBLIC_SITE_URL` is set** (Admin →
  Settings → Diagnostics warns when it is not).
- The secret in the Twilio SMS and voice webhook addresses is now compared in
  constant time.
- Dependency updates for published advisories: `zod` 4 (a memory-exhaustion
  issue in validation), `seroval` (used to send page data to the browser),
  `sanitize-html`, `dompurify`, `source-map-js` and `vite`. Nothing to do
  beyond updating.

### Docs & help card

- The card has a fourth link, **Learn to do it yourself**, to Hand It to AI,
  Kingdom Lab's optional free community. It has a free course on this setup, and
  a paid membership adds live calls. The README, guides, AI instructions and
  the end of `npm run setup` mention it too. Nothing in the platform depends on it.
- The admin dashboard card is now **Docs & help**. Its third link points to
  Kingdom Lab's optional paid setup for churches instead of the Kingdom Lab
  community, and the README, docs, agent guides and issue template say the
  same. Nothing in the platform depends on it, and a church that hid the card
  keeps it hidden.

### Security: update before your church goes live

- **Vercel refuses to deploy until you update.** `@tanstack/react-start`
  1.168.56 has a cross-site scripting flaw (CVE-2026-102989), and Vercel now
  blocks deployments that include it ("Build Failed ... Update to 1.168.60 or
  later"). This release pins 1.168.61. Do not set Vercel's
  `DANGEROUSLY_DEPLOY_VULNERABLE_TANSTACK_START_XSS` override.

A pre-release audit found problems that let an ordinary member reach other
families' data or pay less than they owed. All are fixed here. Details for
each are in `docs/LAUNCH_READINESS.md`.

**Things you must do after updating:**

1. **Confirm every family with children.** Typing a family's street address
   used to be enough to read and edit their children's records. Now a person
   reaches a household with children only after staff confirm the link. No
   existing link is grandfathered in, so parents will not see their children
   in the app until you confirm them at **Admin → Household Links**. Do this
   before Sunday check-in.
2. **If you applied migrations before this release**, run
   `supabase migration repair --status applied 20260916000001` before
   `supabase db push`. Two migrations shared one version number; one was
   renumbered (`docs/UPDATING.md`).
3. **New installs set an owner claim code.** Claiming owner access at
   `/onboarding` now needs `OWNER_CLAIM_CODE`, an environment variable the
   Deploy button asks for. Until it is set, `/onboarding` refuses every claim.
   Already-claimed installs need do nothing. `npm run setup` handles it.
4. **If `supabase db push` stops at the donation migration**, your books
   already hold duplicate online gifts. The error names the query that finds
   them. Decide which to keep, then push again.

**What was fixed:**

- Members could read the auth email queue, which holds password-reset links
  (account takeover). Locked to the server.
- An address match granted access to another family's children (above). A
  parent link could also be repointed at another family's child, and the
  check-in and child-photo endpoints trusted the unconfirmed address match.
  All closed.
- Registrants could set their own price on a paid event, and a paid event
  could be registered for free by leaving out the ticket.
- The last place at an event could be sold twice, and a payment arriving after
  a hold expired was lost.
- A failed database write on a Stripe gift returned success, so Stripe never
  retried and the gift went unrecorded. A redelivered gift could be recorded
  twice.
- A member's Stripe billing account was looked up by an email they could edit.
- Suspending someone signed them out but left their access in place.
- The directory showed a household's address when a resident had opted out.
- Backups could be silently incomplete past 1,000 files, and a restore made
  private buckets (including children's photos) public.
- Members-only events refused signed-in members.
- Whoever signed up first on a brand-new site could claim owner access to the
  church's data. The claim now requires the installer's `OWNER_CLAIM_CODE`
  and runs on the server; the database function a browser used to call is
  no longer reachable. `npm run setup` also refuses to report success if
  somebody other than the owner you named holds the owner role.

### Fixed after live testing

- **Members can register for events from the app.** The app's event sheet
  showed details only; it now carries the same registration form as the
  public event page.
- **Members-only events ask visitors to sign in** instead of letting them fill
  in the whole form and refusing it on submit.
- **/onboarding no longer tells every signed-in person they have owner
  access.** Once a site has an owner, others see "This site already has an
  owner"; admins can still edit the church details there.
- **Household Links shows the address the person entered** next to the
  family's address, and no longer lists the person asking to join as already
  on the household. A different flat number is exactly what staff need to
  spot before confirming.

- **Staff no longer see "Staff access only" for a few seconds** when opening
  an admin page directly. The app now waits for a person's roles before
  deciding what they may see.
- **The no-access screen only offers "Claim owner access" while a site has no
  owner.** The claim itself was already locked (SEC-05).
- **Suspending someone asks for confirmation**, and the suspended person's
  "contact the church office" message stays on screen until dismissed.
- **Sermons with no YouTube captions show a calm "No captions" note** with
  what to do, instead of a red "Notes failed" and a technical error.
- **The directory explains itself to non-members** instead of saying
  "Forbidden". Giving report axes show "$250" instead of a row of "$0k". The
  dashboard asks for a Resend key, matching Email Center, not "SMTP".

### Public demo mode

- **A demo anyone can explore, admin console included.** A database marked
  `demo.instance` (or a build with `VITE_DEMO_MODE=true`) shows a "demo site, fictional data" banner linking to
  the repository and one-click "Explore as a church admin / member" buttons
  on the sign-in page. `supabase/demo/showcase.sql` creates the demo logins,
  protects them from being locked or deleted, and resets the database every
  night. See `docs/DEMO.md`. Real installs are unaffected: nothing turns
  demo mode on except that mark, and the script refuses to run without it.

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
