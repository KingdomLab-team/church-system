# Church Platform

<!-- TODO(kingdom-lab): confirm the public product name -->

A free, open-source (MIT) platform for churches: a public website, a church
management system (people, giving, check-in, groups, events, sermons,
facilities, email and SMS), and a member-facing **church app** (an installable
PWA at `/app`). It replaces the usual stack of a website builder, a church
management subscription, an app subscription, and a giving processor markup
with one codebase the church runs on its own accounts.

It is built to be deployed **one copy per church**. Each church gets its own
repository, its own Supabase project, its own Vercel deploy, and its own
domain. Data is isolated at the project level, the church owns everything, and
nobody can switch it off or raise the price.

**Who it is for**

- A church that wants to own its website and member system outright.
- An agency, marketing shop, or AI consultancy that sets this up for churches
  (see [`docs/AGENCY_GUIDE.md`](docs/AGENCY_GUIDE.md)).
- Anyone who wants to see how a full church platform is put together.

## Start here: set it up

> [!IMPORTANT]
> **Use an AI assistant that can run commands on your computer.** These work:
> **Claude Code**, **Codex CLI**, **Cursor** (Agent mode), **GitHub Copilot**
> (agent mode in VS Code), **Gemini CLI**, **Windsurf**. A chat website
> (ChatGPT, claude.ai, Gemini in the browser) cannot run the setup. It can
> only talk you through the [by-hand guide](docs/ONBOARDING.md), which takes
> 2 to 3 hours instead of about 30 minutes.
>
> **Rather not do it yourself?** [Kingdom Lab](https://www.kingdomlab.io/church-setup) will set the platform
> up for your church for a one-time fee.
>
> **Want to learn to do it yourself, with help?**
> [Hand It to AI](https://www.kingdomlab.io/community) is Kingdom Lab's free community on
> using AI in your church or business. The course on this setup is free. A paid
> membership adds live calls where you can bring what's stuck.
>
> Both are optional. Everything you need to set it up yourself is on this page.

**How long:** about **30 to 45 minutes** to a live site on a free
`yourchurch.vercel.app` address, of which about **15 minutes is you**. Your
own web address (`yourchurch.org`) comes after that and takes about 10 more
minutes, plus a wait while the internet catches up (usually under an hour).

### 1. Check for Node.js (1 minute)

Open **Terminal** (Mac) or **PowerShell** (Windows) and type `node --version`.
If it prints `v20.19` or higher, skip ahead. Otherwise install it (or ask your
assistant to):

| Computer | Install command                                                                 |
| -------- | ------------------------------------------------------------------------------- |
| Mac      | `brew install node`, or the LTS download from https://nodejs.org                |
| Windows  | `winget install OpenJS.NodeJS.LTS`, or the LTS download from https://nodejs.org |
| Linux    | `curl -fsSL https://fnm.vercel.app/install \| bash && fnm install --lts`        |

Close and reopen the terminal afterwards.

### 2. Get your copy and open it in your assistant

Pick one:

- **Simplest:** on this project's GitHub page click **Use this template**
  (or **Fork**; a free GitHub account), then open your copy in your assistant.
- **Fewest accounts:** click
  [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FKingdomLab-team%2Fchurch-system&project-name=my-church&repository-name=my-church-platform&env=OWNER_CLAIM_CODE&envDescription=A%20private%20code%20of%20at%20least%2012%20characters.%20You%20will%20enter%20it%20to%20claim%20owner%20access%2C%20so%20nobody%20else%20can.%20Save%20it%20in%20your%20password%20manager.&products=%5B%7B%22type%22%3A%22integration%22%2C%22protocol%22%3A%22storage%22%2C%22productSlug%22%3A%22supabase%22%2C%22integrationSlug%22%3A%22supabase%22%7D%5D).
  Vercel copies the project into your GitHub, creates the Supabase database
  for you, and puts a first version online, all in the browser. It asks for
  an **owner claim code**: make up a private code of at least 12 characters
  and keep it. You enter it to claim owner access, so a stranger who finds
  your new site cannot claim it first. Then open the
  new GitHub repo in your assistant and tell it the Vercel project name.

### 3. Paste this to your assistant

```text
Set up this church platform for me. Read AGENTS.md, then run `npm run setup`
and follow what it prints. Ask me all your questions at once, do everything
you can yourself, and only stop for things that truly need me.
```

Claude Code users can type `/setup` instead.

**What you will be asked to do** (everything else is automatic):

1. Answer three questions: church name, time zone, and the owner's email.
2. Approve two browser sign-ins, Vercel and Supabase (a free account each if
   you don't have one).
3. Paste one key for email (a free Resend account).
4. Later, for your own web address: add a few DNS records where you bought
   the domain, **or** change its nameservers once and let setup add them all.

`npm run setup` can be stopped and rerun at any point; it picks up where it
left off. `npm run setup -- status` shows the checklist. The details are in
[`agents/setup-runbook.md`](agents/setup-runbook.md).

## Stack

- **TanStack Start** (React Router file-based routing) + **Vite 7** + **React 19**
- **TypeScript** (strict)
- **Tailwind CSS v4** + **shadcn/ui** (Radix primitives)
- **Supabase** (Postgres, Auth, Storage, RLS)
- **Deploy target:** Vercel (Nitro `vercel` preset → `.vercel/output`)
- Integrations (per-church, stored in the DB, not env): Stripe (giving),
  Resend (email), Twilio (SMS), YouTube (sermons), an OpenAI-compatible LLM
  (AI assistant + sermon notes), Web Push (`web-push`, VAPID keys generated
  in-app), Planning Center (one-click migration at **Admin → Import**, using
  a Personal Access Token)

## The church app (`/app`)

A mobile-first progressive web app modeled on Church Center that people add to
their phone's home screen. No app store, no native wrapper: the manifest,
service worker, and icons are served from this codebase and branded from
`app_settings`, so a church launches it from **Admin → Church App** without a
developer. It ships free with the CRM (`features.app`, on in the `full` preset).

| Route                                                | What it is                                                                  |
| ---------------------------------------------------- | --------------------------------------------------------------------------- |
| `/app`                                               | Home feed: service times, latest sermon, this week, inbox, check-in card    |
| `/app/groups`                                        | Browse/join groups; `/app/groups/:id` has roster + leader tools             |
| `/app/serve`                                         | Volunteer sign-ups and mission trips                                        |
| `/app/give`                                          | In-app giving (Stripe Checkout with saved cards); `/app/giving` is history  |
| `/app/inbox`                                         | Announcements with read state; push notifications open here                 |
| `/app/checkin`                                       | Parent pre-check-in: QR + short code, confirmed at the kiosk                |
| `/app/more`                                          | Profile, children, households, notifications & preferences, invite, install |
| `/app/install`                                       | Per-platform install instructions (the QR poster points here)               |
| `/manifest.webmanifest`, `/sw.js`, `/app-icon/:size` | Dynamic manifest, versioned service worker, fallback icons                  |

`/portal` is retired and permanently redirects into the app. Admin surfaces:
`/admin/app` (identity, icon, QR poster, push keys, sections), `/admin/groups`,
`/admin/announcements`, and the "From the App" tab on `/admin/checkin`.

## Quickstart (local dev)

```bash
npm install
cp .env.example .env        # fill in Supabase URL + keys (see below)
npm run dev                 # http://localhost:8080
```

Required environment variables (see `.env.example`):

| Variable                        | Where used  | Notes                                                         |
| ------------------------------- | ----------- | ------------------------------------------------------------- |
| `VITE_SUPABASE_URL`             | browser     | public                                                        |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | browser     | public (`sb_publishable_...`, or the legacy `anon` key)       |
| `SUPABASE_URL`                  | server      | same project URL                                              |
| `SUPABASE_PUBLISHABLE_KEY`      | server      | same publishable key                                          |
| `SUPABASE_SERVICE_ROLE_KEY`     | server only | **secret** (`sb_secret_...`, or the legacy `service_role`)    |
| `SUPABASE_AUTH_HOOK_SECRET`     | server      | verifies the Supabase Send Email Hook; `v1,whsec_...` format  |
| `CRON_SECRET`                   | server      | authenticates Vercel Cron calls to the scheduler              |
| `PUBLIC_SITE_URL`               | server      | the site's own address, for links in emails and after payment |

`supabase/config.toml` declares the Supabase Auth settings every install
needs (site URL, redirect allow-list, the email hook) from the same `.env`;
`npx supabase config push` applies them, so nothing has to be clicked in the
Supabase dashboard.

All other integration secrets (Stripe/Twilio/Resend/YouTube/LLM) are entered
in-app at **Admin → Settings → Integrations** and stored in the `app_settings`
table, so they travel with a database dump at handoff.

## Scripts

```bash
npm run setup        # stand up a new install (resumable; `npm run setup -- status`)
npm run dev          # Vite dev server (port 8080)
npm run build        # production build → .vercel/output (regenerates routeTree.gen.ts,
                     #   adds the Vercel cron schedule)
npm run preview      # preview the production build
npm run typecheck    # tsc --noEmit
npm run lint         # eslint
npm test             # vitest (recurrence, webhook signatures, validation, app manifest,
                     #   install detection, push, groups, check-in, giving, setup)
npm run format       # prettier --write .
npm run db:verify    # apply every migration + run supabase/tests/*.sql on a throwaway DB
npm run db:types     # same, then regenerate src/integrations/supabase/types.ts
npm run update:check # compare this copy with the upstream template (docs/UPDATING.md)
npm run backup       # encrypted backup of the database and storage (docs/BACKUPS.md)
```

## Documentation

- [`docs/UPDATING.md`](docs/UPDATING.md): pulling template updates into a church's copy (`npm run update:check`), and the `src/custom/` extension seam that survives them.
- [`docs/HANDOFF.md`](docs/HANDOFF.md): handing an installation to the church (ownership, secret rotation, hosting).
- [`docs/DEMO_DATA.md`](docs/DEMO_DATA.md): the fictional demo church in `supabase/seed.demo.sql`, how to load and reset it, and why it can never run on a real instance.
- [`docs/BACKUPS.md`](docs/BACKUPS.md): encrypted backups with `npm run backup`, scheduling and restore drills.
- [`CHANGELOG.md`](CHANGELOG.md): what changed in each release. Read it before you update.

**If you are the church that owns this install, start at
[`docs/OWNING_THIS_PLATFORM.md`](docs/OWNING_THIS_PLATFORM.md).** It is the
front door to everything below: first-week checks, the routine, and what to do
when something breaks.

Docs live in [`docs/`](docs/):

| Doc                                                                                | Purpose                                                    |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| [`docs/OWNING_THIS_PLATFORM.md`](docs/OWNING_THIS_PLATFORM.md)                     | Front door for a church that owns its install              |
| [`docs/ONBOARDING.md`](docs/ONBOARDING.md)                                         | Step-by-step setup for a church (non-technical)            |
| [`docs/AGENCY_GUIDE.md`](docs/AGENCY_GUIDE.md)                                     | Deploying and maintaining the platform for many churches   |
| [`agents/setup-runbook.md`](agents/setup-runbook.md)                               | The same setup, written for an AI assistant to execute     |
| [`agents/customizing.md`](agents/customizing.md)                                   | Changing the platform safely (for you or your assistant)   |
| [`docs/DB_VERIFICATION.md`](docs/DB_VERIFICATION.md)                               | Running migrations and RLS tests locally (`db:verify`)     |
| [`docs/MIGRATING_FROM_PLANNING_CENTER.md`](docs/MIGRATING_FROM_PLANNING_CENTER.md) | Moving a church's data out of Planning Center (for staff)  |
| [`docs/CHURCH_APP_GUIDE.md`](docs/CHURCH_APP_GUIDE.md)                             | Launching the church app to a congregation (for staff)     |
| [`docs/WORSHIP_SERVICES.md`](docs/WORSHIP_SERVICES.md)                             | Song library, service plans, team scheduling (for staff)   |
| [`docs/EVENT_REGISTRATION.md`](docs/EVENT_REGISTRATION.md)                         | Event registration, tickets, waitlists, refunds (staff)    |
| [`docs/MULTI_SITE.md`](docs/MULTI_SITE.md)                                         | Multi-site campuses, for a church with more than one site  |
| [`docs/BANK_TRANSFER_AND_ATTENDANCE.md`](docs/BANK_TRANSFER_AND_ATTENDANCE.md)     | Bank transfer (ACH) giving, and the Sunday headcount       |
| [`docs/BACKGROUND_CHECKS.md`](docs/BACKGROUND_CHECKS.md)                           | Tracking, ordering and enforcing background checks (staff) |
| [`docs/GROUP_LEADERS.md`](docs/GROUP_LEADERS.md)                                   | Running a group: notices, calendar, RSVPs (for leaders)    |
| [`docs/KNOWN_LIMITATIONS.md`](docs/KNOWN_LIMITATIONS.md)                           | What is not proven yet: read before taking real money      |
| [`docs/SHIP_READINESS.md`](docs/SHIP_READINESS.md)                                 | Ship-readiness audit findings and severities               |
| [`docs/APP_BACKLOG.md`](docs/APP_BACKLOG.md)                                       | Deliberately deferred work                                 |
| [`docs/security-auth-model.md`](docs/security-auth-model.md)                       | Roles, RLS, secrets, the intended auth model               |
| [`docs/seo-aeo-implementation.md`](docs/seo-aeo-implementation.md)                 | SEO/AEO coverage, schema, robots/sitemap, per-church SEO   |

## Quality gates

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every push
and PR: `npm ci` → `npm run typecheck` → `npm run lint` → `npm test` →
`npm run build`. Tests cover the recurrence engine, webhook signature
verification, input validation, and the church app's pure logic (manifest
resolution, install detection, push payloads/preferences/pruning, group
permissions, check-in eligibility and expiry, giving summaries). Database
policies have assertion scripts under `supabase/tests/`; `npm run db:verify`
applies every migration to a throwaway database and runs them (see
[`docs/DB_VERIFICATION.md`](docs/DB_VERIFICATION.md); not in CI).

## Repository layout (high level)

```
src/
  routes/            file-based routes (public site, /admin, /app, API handlers);
                     routes/custom/ is the church's own, like src/custom/
  components/        UI (site/, admin/, app/, checkin/, ui/ = shadcn)
  sw/                hand-written service worker (served at /sw.js with the build id)
  hooks/             useAuth, useChurchSettings, useFeatures, …
  lib/               seo.ts, theme.ts, church-settings.ts, features.ts, …
  config/            church.config.ts (per-church branding/features), community.ts
  custom/            this church's extension seam; template updates never touch it
  utils/             server functions (createServerFn) + helpers
  integrations/      supabase clients (browser + server) + auth middleware
supabase/
  migrations/        schema + RLS (additive, idempotent)
  tests/             RLS assertion scripts (run by npm run db:verify)
  seed.sql           starter content (neutral defaults)
  seed.demo.sql      fictional demo church (manual, refuses real instances; docs/DEMO_DATA.md)
churches/            example definition JSON (provisioning input format)
scripts/             setup.mjs (npm run setup), update-check.mjs, backup.mjs,
                     provision-church.mjs, verify-db.mjs (+ db/supabase-shim.sql)
agents/              instructions written for AI assistants (setup runbook, customizing)
docs/                guides for churches, staff, agencies and contributors
.claude/skills/      Claude Code's /setup and /update commands
```

## Keep going

Everything you need to run this platform is in this repository and its docs.
If you would rather have it set up for you, Kingdom Lab does the setup for a
church for a one-time fee: your site, the church management system and the
member app, live on your own accounts. It is optional, and the platform never
depends on it.
https://www.kingdomlab.io/church-setup

If you would rather learn to run it yourself with help, Kingdom Lab also has a
free community, Hand It to AI, with a free course on this setup. A paid
membership adds live calls. Also optional.
https://www.kingdomlab.io/community

## Contributing, security, license

- Found a bug or want to improve something for every church? See
  [`CONTRIBUTING.md`](CONTRIBUTING.md) and open an issue or pull request.
  Church-specific changes belong in your own copy (`src/custom/`), not here.
- Found a security problem? Please read [`SECURITY.md`](SECURITY.md) and
  report it privately rather than in a public issue.
- This project is free and community-maintained. There is no support desk.
  The source lives at https://github.com/KingdomLab-team/church-system.
- Released under the [MIT License](LICENSE). Copyright Kingdom Lab and
  Mustard Seed Business Solutions (Reliant Business Group LLC).
