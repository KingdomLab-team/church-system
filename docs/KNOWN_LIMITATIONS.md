# Known limitations

What this platform has _not_ been proven to do, stated plainly, so nobody
finds out the hard way. Everything here is accurate as of the version in
`package.json`.

This is not a bug list. Bugs go in GitHub issues. This is the honest edge of
what has been verified, which is a different thing and easy to lose track of
once a test suite is green.

## What "tested" means here

The automated suite is large and it passes: `npm test` runs several hundred
assertions, `supabase/tests/` holds RLS assertion scripts that `npm run
db:verify` applies to a throwaway database, and CI runs typecheck, lint,
tests and a production build on every push.

All of that tests **pure logic and database policy**. Almost none of it
tests **wiring to a third-party service**. The gap matters most in the
places listed below.

## Never exercised against the real service

### Stripe (giving, event tickets, refunds, ACH)

No Stripe API call has ever been made by this codebase outside of unit
tests with mocked inputs. Specifically unproven:

- **Webhook idempotency.** `confirmHoldIntoRegistration` is argued safe from
  a unique index, an early return and a hold deletion, and it is unit
  tested. It has never been driven by a real retried webhook, which is the
  thing it exists to survive.
- **The ACH sequence.** `pending → succeeded → receipt` is modeled and
  tested in isolation. A real bank transfer takes days and changes state
  through Stripe's webhooks; that round trip has not happened.
- **Refunds and oversell protection** under real concurrent load.

**Before taking real money:** run a full pass in Stripe test mode. At
minimum one card gift, one refund, one event registration to capacity, and
one webhook replayed from the Stripe CLI. `docs/EVENT_REGISTRATION.md` and
`docs/BANK_TRANSFER_AND_ATTENDANCE.md` describe the intended behavior to
check against. Turn on ACH Direct Debit in Stripe _before_ enabling bank
transfer here; doing it in the other order stops online giving working.

### Supabase Storage signed URLs

The private `song-files` bucket's privacy is asserted in SQL and covered by
an RLS script. `createSignedUploadUrl` and `createSignedUrl` have never been
called against real Supabase Storage.

### The browser

No screen in the worship services, event registration, multi-site,
background-check or group-notices areas has been opened in a browser and
clicked through. Their logic is tested; their wiring is not. Expect to find
layout and data-loading problems that no unit test can catch.

### Full-fidelity database verification

`npm run db:verify` has only ever been run against the plain-Postgres shim
in `scripts/db/supabase-shim.sql`, never with `--mode=supabase` (which needs
Docker and reproduces the real platform). Under the shim,
`applied_migration_count()` returns NULL and `email_queue_depths()` only
ever sees the pgmq shim, so neither has been observed returning a true
value.

## Accepted and deliberate

These are known, decided, and not going to change soon.

- **No recurring ACH.** It needs an authorization step the product does not
  have. Half-supporting it would produce monthly gifts that silently stop,
  which is worse than not offering it.
- **No chord transposition** in the song library. A chart is stored per key.
  A subtly wrong chart on a Sunday morning is worse than no chart.
- **Per-occurrence RSVPs for repeating group events** exist in the database
  (`event_rsvps.occurrence_date`) and in tested logic (`rsvpsForOccurrence`),
  but the UI only answers for the event as a whole.
- **No member-to-member chat**, anywhere. Leader-to-group broadcast only.
  This is a child-safety decision, not a missing feature.
- **Login and password-reset rate limiting** is whatever Supabase Auth does.
  There is no application-level throttle.
- **Backups beyond Supabase's own.** `npm run backup` is manual and
  scheduling it is the church's job (`docs/BACKUPS.md`).
- **Around 113 `any` warnings** in legacy code. Lint is warn-level for that
  rule. They are migrated to generated Supabase types opportunistically.

## Operational traps

Things that have actually broken a deploy, kept here so they do not break
yours.

- **Vercel's Hobby plan allows one cron run per day** and fails the entire
  deployment if `vercel.json` asks for more. The shipped schedule is daily
  and `src/lib/cron-schedule.test.ts` is the regression guard. Do not make
  it hourly unless you are on Pro.
- **Declare the cron in exactly one place per deploy path.** `vercel.json`
  for a Git deploy, the build output for `vercel deploy --prebuilt`, never
  both. Doing both failed every deployment with no error message anywhere.
- **The production build needs more than Node's default heap.** Both
  `.github/workflows/ci.yml` and `vercel.json` set
  `NODE_OPTIONS=--max-old-space-size=4096`. Raise them together.
- **A deeply nested PostgREST select can make `tsc` take over ten minutes.**
  Four flat queries joined in TypeScript are faster than one nested select.
- **A `UNIQUE` constraint does not bite on NULL.** Anything scoped by
  `campus_id` needs a partial unique index for the `campus_id IS NULL` case,
  which is every church not using multi-site.
- `src/integrations/supabase/types.ts` and `src/routeTree.gen.ts` are
  generated. Never hand-edit them; run `npm run db:types` or a build.

## Reporting

If you hit something here and have a fix, a pull request is welcome
(`CONTRIBUTING.md`). If you hit something _not_ here, that is a bug worth
opening an issue for. Security problems go through `SECURITY.md`, not the
issue tracker.
