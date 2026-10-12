# Deploying this platform for many churches

For agencies, marketing shops, AI consultancies, and denominational offices
that set this platform up for more than one church. If you are a church
setting up your own copy, you want [`ONBOARDING.md`](ONBOARDING.md) instead
(or point your AI assistant at [`../AGENTS.md`](../AGENTS.md)).

## The model

One codebase (this template), deployed **one copy per church**:

```
                     ┌──────────────── the template (your fork of the upstream repo) ────────────────┐
                     │  code · migrations · docs · churches/<slug>.church.json definitions           │
                     └───────────────┬──────────────────────────┬──────────────────────────┬─────────┘
                                     │ clone                    │ clone                    │ clone
                              ┌──────▼──────┐            ┌──────▼──────┐            ┌──────▼──────┐
                              │  grace repo │            │  hope repo  │            │  ...        │
                              │  Supabase   │            │  Supabase   │            │             │
                              │  Vercel     │            │  Vercel     │            │             │
                              │  domain     │            │  domain     │            │             │
                              └─────────────┘            └─────────────┘            └─────────────┘
```

Each church = its own Git repository, its own Supabase project, its own
Vercel project, its own domain, and its own integration accounts (Stripe,
Resend, Twilio). There is deliberately **no shared database and no
`church_id` column**; isolation is at the project level. That is what lets
a church walk away with its whole installation on the day it wants to
([`HANDOFF.md`](HANDOFF.md)), and it is why you should never point two
churches at one Supabase project.

What you maintain once: the template. What you do per church: a definition
file, three cloud projects, a domain, and a deploy.

## Standing up a church

The full procedure is [`ONBOARDING.md`](ONBOARDING.md) (for a person) and
[`../agents/setup-runbook.md`](../agents/setup-runbook.md) (for an AI
assistant; it can do most of it). What changes when you do it for many
churches is that the branding and feature choices come from a **definition
file** instead of the Settings screens, so a new church is repeatable:

```bash
# 1. A definition per church, from the example
cp churches/example.church.json churches/grace.church.json
#    edit name, location, domain, contact, service times, theme, features

# 2. Validate it and read the runbook it prints
node scripts/provision-church.mjs churches/grace.church.json

# 3. Point this clone at the church's Supabase project and apply the schema
node scripts/provision-church.mjs churches/grace.church.json --project-ref <ref> --execute-db
npx supabase db query --linked --file supabase/seed.sql

# 4. Write the build-time branding and feature flags, and an env template
node scripts/provision-church.mjs churches/grace.church.json --write-config --tier full --env
cp .env.grace.example .env     # fill in the Supabase values

# 5. Hosting: env vars, deploy, domain
npx vercel link
#    vercel env add for every variable in .env.example (all three environments)
npm run build && npx vercel deploy --prebuilt --prod     # or --execute-deploy
npx vercel domains add gracecommunity.org

# 6. Supabase Auth site URL, redirect list and the email hook, from .env:
npx supabase config diff && npx supabase config push --yes

# 7. Email-queue cron, owner account, integration keys:
#    ONBOARDING steps 5 through 7, or let the agent runbook do them
```

Flags: `--project-ref` writes `supabase/config.toml`; `--write-config`
regenerates `src/config/church.config.ts` from the JSON; `--tier website`
turns the CRM off (public site only) and `--tier full` turns everything on;
`--env` writes `.env.<slug>.example`; `--execute-db` runs `supabase db
push`; `--execute-deploy` builds and deploys. Moving a church from `website`
to `full` later is re-running with `--tier full` and having them add their
integration keys. No migration, no rebuild of data.

**Each church's copy should be its own repository** (not a branch of yours):
fork or "Use this template" into an org or account the church can be given
later, then clone that. Commit the generated `church.config.ts` there. Keep
the definition JSON out of the template repo if it contains anything you
would not want another church to see; `churches/` in the template holds only
the example.

**Owner account.** The first user to click **Claim owner access** becomes
the owner, and it only works once. Make that the church's account (their
email), not yours, even if you are doing all the work. Add yourself as
`admin` afterwards (Admin → Settings → Roles). It makes the eventual handoff
a role change instead of an account migration.

## Keeping churches updated

Improvements land in the template; each church's copy pulls them. Every copy
needs a git remote named `upstream` pointing at the template:

```bash
git remote add upstream https://github.com/KingdomLab-team/church-system.git   # or your fork
npm run update:check                      # how far behind, which migrations are new
npm run update:check -- --url https://gracecommunity.org   # also read the live /api/version
npm run update:check -- --strict          # exit 1 when behind, for a loop over all churches
```

The procedure per church is [`UPDATING.md`](UPDATING.md): back up, merge
`upstream/main`, run the gates, `supabase db push`, deploy, check
`/api/version`. Read [`../CHANGELOG.md`](../CHANGELOG.md) between versions
for manual steps (a renamed route, a new env var). Because migrations are
additive and every church's customizations live in `src/custom/`, a routine
update is usually ten minutes.

`GET https://<church domain>/api/version` is public and secret-free, so a
script can list every church's version in one loop.

## Handing a church its installation

[`HANDOFF.md`](HANDOFF.md) is the checklist: make their account the owner,
rotate every integration secret from the Ownership tab, rotate the Supabase
service-role key, transfer the Supabase, Vercel, GitHub, and domain accounts,
take a fresh backup with the new owner's passphrase, mark the handoff date.
Because every integration secret lives in the database (not in env), the
handoff is a data copy plus rotation, not a reconfiguration. Rotation is the
step that is not optional: old backups contain the old keys.

## Backups

The template ships `npm run backup` (encrypted database dump plus storage
buckets; [`BACKUPS.md`](BACKUPS.md)). Free Supabase projects have no
point-in-time recovery, so if you host for churches, schedule that backup
per church and do the restore drill once. Treat backups as credentials.

## Limitations to know before you scale

- **Single-tenant by design.** No multi-tenant mode, no shared database. If
  you want one deploy serving many churches you are building a different
  product; this one trades that for clean ownership.
- **Database dumps contain live secrets** (Stripe, Twilio, Resend, LLM keys
  in `app_settings`). Store them encrypted, rotate after any handoff.
- **Auth rate limiting is Supabase's built-in only.** No app-level IP
  throttling. Fine at church scale; watch the logs if abuse appears.
- **`supabase/config.toml` is per church.** The template's `project_id` is
  blank; `--project-ref` writes each church's. Never commit a real ref back
  to the template, and never point two churches at one project.
- **Automated tests cover logic, not screens.** CI runs typecheck, lint,
  vitest, and build; `npm run db:verify` runs the RLS tests. There are no
  browser tests, so click through Admin → Settings → Diagnostics and the
  go-live list after each update.

## Troubleshooting the things that come up in practice

| Symptom                                            | Usual cause                                                                                                                                                                                   |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-up / reset emails never arrive                | Send Email Hook URL wrong, or its secret does not match `SUPABASE_AUTH_HOOK_SECRET` exactly; or the `process-email-queue` cron is not scheduled (Diagnostics → Email worker → **Set up now**) |
| Stripe webhook returns 400                         | The webhook **signing secret** in Admin → Settings → Stripe does not match the endpoint in the Stripe dashboard; each endpoint has its own                                                    |
| `robots.txt` / `sitemap.xml` show the wrong domain | Both are generated at build time from `church.config.domain` (the `domain` in the definition); fix it, re-run `--write-config`, redeploy. There is no static file                             |
| A "missing" admin section                          | A module flag is off: Admin → Settings → Modules, or `features` in `church.config.ts`                                                                                                         |
| Brand color "did not apply"                        | Colors save live in the current tab; other tabs pick them up on next load. Contrast is derived automatically, so an unreadable button is a hue choice, not a bug                              |
| Nothing scheduled sends                            | On Vercel the daily cron is automatic; check Admin → Settings → Scheduler for the last heartbeat and `CRON_SECRET` in env                                                                     |

Diagnostics (Admin → Settings → Diagnostics) checks most of this and says
what to do.

## Working with an AI assistant across many churches

The agent runbook is written for one church at a time, but nothing stops
you from opening each church's repo in Claude Code (or any tool that reads
`AGENTS.md`) and saying "update this to the latest template" or "set this
up from `churches/grace.church.json`". The definition file plus the runbook
is enough context for it to do the whole job.
