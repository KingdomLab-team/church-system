# Customizing the platform (for AI assistants and the people directing them)

Every church runs its own copy of this repo and pulls improvements from the
template over time (`docs/UPDATING.md`). The whole point of this page is to
make changes in a way that does not fight those updates.

## The one rule

**Church-specific code goes in `src/custom/` and `src/routes/custom/`.**
Template updates never modify those paths, so anything there merges cleanly
forever. `src/custom/README.md` documents the hooks: extra admin nav items,
extra Settings tabs, extra church-app tabs, pages inside the app shell
(`/app/p/<slug>`), More-menu rows, and public pages under `/custom/...`.
All of them are registered from `src/custom/index.ts`.

Editing shared files (anything else under `src/`) is allowed. It just means
the church owns a merge on every future update. Do it when the change is
genuinely about how the shared code works, and consider contributing it
upstream instead if every church would want it (`CONTRIBUTING.md`).

## Before changing anything

1. Read `AGENTS.md`.
2. Find out whether the thing already exists as a setting. Most look-and-feel
   and behaviour lives in `app_settings` and is edited at Admin → Settings
   (Church Info, Branding, Website, Modules, Integrations, Church App). Feature
   areas are flags in `src/config/church.config.ts`. Do not write code for
   something a setting already does.
3. Check `src/custom/README.md` for the hook that fits.

## Common requests and where they go

| Request                                                  | Where                                                                                                             |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Change colors, fonts, logo, hero text                    | Admin → Settings → Branding / Website (no code)                                                                   |
| Turn a whole area on or off (CRM, giving, check-in, app) | Admin → Settings → Modules, or `features` in `src/config/church.config.ts`                                        |
| Add a page to the public website                         | `src/routes/custom/<name>.tsx`                                                                                    |
| Add a page inside the church app                         | `appPages` in `src/custom/index.ts`                                                                               |
| Add an admin screen                                      | `adminNavItems` + a route under `src/routes/custom/`                                                              |
| Add a Settings tab                                       | `settingsSections` in `src/custom/index.ts`                                                                       |
| Store new data                                           | A migration named `<timestamp>_<church>_<thing>.sql` in `supabase/migrations/`, with RLS, plus `npm run db:types` |
| Change an email template                                 | `src/lib/email-templates/` (shared; expect merges)                                                                |
| Change how a shared screen works                         | The shared file (expect merges), or propose it upstream                                                           |

## Database changes

- Migrations are applied to many independent databases and are never
  rolled back. Write them additive and idempotent (`create table if not
exists`, `add column if not exists`, `drop policy if exists` before
  `create policy`).
- Every table gets row-level security. Copy the pattern from a similar
  existing table and its test in `supabase/tests/`.
- Never add a column that mixes one church's data with another's. This
  install is one church, by design.
- Run `npm run db:verify` (needs Docker). It applies every migration to a
  throwaway database and runs the RLS tests. Then `npm run db:types`.
- Apply to the live database with `npx supabase db push` after the code that
  uses it is ready to deploy, not before.

## Finishing a change

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

All four must pass. Then deploy (push to the branch Vercel deploys from, or
`npm run build && npx vercel deploy --prebuilt --prod`) and confirm the
change on the live site. If the change added a setting, a cron job, or an
env var, write it down for the church in their own notes; `CHANGELOG.md` is
for the template, not for one church's customizations.

## Things that look editable but are generated

- `src/routeTree.gen.ts`: delete it and run a build.
- `src/integrations/supabase/types.ts`: `npm run db:types`.
- `.vercel/output/`: build output, gitignored.
