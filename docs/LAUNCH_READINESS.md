# Launch readiness tracker

Working tracker for the pre-release audit fixes. **This file is the handoff
document.** If this session dies, another agent should be able to read this
file, run `git log` on the working branch, and continue without re-deriving
anything.

- **Source audit:** Codex pre-release technical audit, October 13 2026, against
  commit `6f8a79326a07d7b7fc672ab4e2bb20aa9cc62b3a` on `main`.
- **Working branch:** `claude/kingdom-church-launch-audit-andh4q`. The earlier
  stack of PRs (#3 to #8) was based each on the one before. Merging #3 deleted
  its branch, GitHub auto-closed #4, and everything after it was merged into
  intermediate branches instead of `main`. SEC-06, SEC-07, PAY-01, PAY-02,
  PAY-03, OPS-01 and REL-02 never reached `main`. This branch brings them in.
  **Lesson: do not stack PRs here.** One branch, one PR, as originally planned.
- **Last updated:** 2026-10-14. Every finding fixed. PR #9 landed everything
  through SEC-02b; SEC-05's claim code follows on the same branch name.
  Remaining items are repository settings, not code (see REL-02).

## Status legend

`[ ]` not started · `[~]` in progress · `[x]` done and verified · `[!]` blocked

## Ground rules for whoever picks this up

1. Every finding gets its own commit, prefixed with the finding ID
   (`SEC-01: ...`). This keeps the PR reviewable finding by finding.
2. Gate before claiming any item done, per `CLAUDE.md`:
   `npm run typecheck && npm run lint && npm test`.
3. New SQL goes in a **new** migration file. Never edit a migration that has
   already shipped: churches have applied it and Supabase tracks history by
   version.
4. Update this file in the same commit as the fix it describes. Record what was
   verified, not just what was changed.
5. Findings verified against the real Supabase privilege model, not only the
   repo's `scripts/db/supabase-shim.sql`. The shim models platform defaults but
   is not authoritative.

## The core lesson from this audit

Two mistakes repeat across almost every finding:

- **Row-level checks with no column-level checks.** A policy proves _which row_
  you may touch and then lets you write _any column_ in it.
- **Self-reported data treated as proof of relationship.** An address you typed,
  an email you typed, a customer ID you typed.

Any new fix should be checked against both.

---

## P0: must ship before any church touches this

### [x] SEC-01 Email queue RPCs reachable by `anon` and `authenticated`

**Problem.** `supabase/migrations/20260509015021_email_infra.sql` creates four
`SECURITY DEFINER` functions (`enqueue_email`, `read_email_batch`,
`delete_email`, `move_to_dlq`) and revokes them `FROM PUBLIC`. On a real
Supabase project that revoke is not enough: Supabase sets
`ALTER DEFAULT PRIVILEGES ... GRANT ALL ON FUNCTIONS TO anon, authenticated,
service_role`, which is an _explicit_ grant to those roles, and revoking from
`PUBLIC` does not remove explicit role grants. The auth email queue holds
rendered password-reset and confirmation links, so this is an account-takeover
path, plus email injection and queue disruption.

Confirmed: no migration anywhere in the repo revokes anything from
`authenticated`.

**Fix.** New migration revoking all four functions from `PUBLIC, anon,
authenticated` and granting only `service_role`. Also sweep every other
`SECURITY DEFINER` function in `public` for the same gap.

**Fixed** in `20261013210000_sec01_privileged_rpc_grants.sql`. Revokes all four
from `PUBLIC, anon, authenticated` and grants `service_role`; locks the `pgmq`
schema and its tables away from the API roles; and revokes EXECUTE from the API
roles on every `RETURNS trigger` function in `public`, by return type so later
additions are covered.

Deliberately **not** revoked: `is_staff()`, `is_superadmin()`, `has_role()` and
the other RLS helpers. Policy expressions are evaluated with the privileges of
the querying role, so `authenticated` must keep EXECUTE on them or every policy
that calls one starts failing.

**Verified.** New suite `supabase/tests/rls-email-queue.sql`, 8 checks. Proven
to fail without the migration: with it removed the run stops at _"a member
cannot read the auth email queue (statement was allowed)"_, which is the
account-takeover path in the audit reproduced locally. With the migration,
member, admin and anon are all denied read, enqueue, delete and DLQ-move, and
the worker still reads its batch. Full gate green: typecheck clean, lint 0
errors, 587 tests, 98 migrations, all 16 RLS suites.

### [x] SEC-02 A self-edited address grants access to another family's children

**Problem.** `profiles_assign_household()`
(`20260509030928_973e8649-...sql`) assigns `home_household_id` by matching a
user-entered address normalized from line1/city/state/postal. Apartment line 2
is dropped. The `household_members` policy
(`20260628051038_household_members.sql`) is `FOR ALL` keyed on
`current_household_id()`. So typing a neighbour's street address joins you to
their household with read _and write_ on their members, including children's
records, authorized pickups and restricted pickups. `household_id` is also not
covered by the profile field guard, so it can be set directly.

**This is the finding that should stop the launch.** It needs no attacker
skill.

**Fix.** Address match must stop being an authorization decision. Household
membership needs an explicit, staff- or server-established link. Address
matches become staff-facing suggestions only.

**Blast radius mapped.** `current_household_id()`
(`20260506002727_e34f627f-...sql`) is one line: `SELECT household_id FROM
profiles WHERE id = auth.uid()`. Twenty-four policy clauses across five
migrations hang off it, covering `profiles`, `households`, `household_members`,
`children`, `authorized_pickups`, `restricted_pickups` and four storage object
policies for child photos. Every one of them inherits the address-match trust.

**Fixed** in `20261013220000_sec02_household_verification.sql`, to the scope the
project owner chose.

**Decision 1, taken: verification is required only to reach a household that
CONTAINS CHILDREN.** A household of adults keeps working on an address match.
This is a deliberate trade. It leaves co-resident adult profile data reachable
by an address match, and it keeps the common case friction-free. What it closes
is the path to other people's children. The gate is dynamic: the moment a child
is added to a household, every unconfirmed adult on it loses access.

**Decision 2, taken: no backfill.** Every existing link starts unconfirmed and
staff confirm each one. Stamping existing rows verified would have preserved any
wrongly-joined account that already exists.

How it works:

- `profiles.household_verified_at` / `household_verified_by` record that a
  person confirmed the link.
- `current_household_id()` returns the household only when the link is confirmed
  OR the household has no children. All twenty-four policy clauses route through
  this one function, which is the only reason the fix is this small.
- `household_has_children()` reads `household_members` directly. The `children`
  view is `security_invoker`, so using it inside the gate would re-enter the
  policies the gate feeds.
- A `BEFORE` trigger clears the stamp whenever `household_id` changes. Without
  this the fix is decorative: get confirmed at a quiet address, then edit your
  way into a family with children.
- `verify_household_membership()` / `revoke_household_membership()` are
  staff-only and are the sole writers of the stamp.
- The guard trigger locks `household_verified_at`, `household_verified_by`,
  `household_id`, `home_household_id` and `mailing_household_id`. The audit noted
  `household_id` was never covered, so a member could skip the address trigger
  and assign themselves a household outright.

**One real bug found while building this.** `SECURITY DEFINER` raises privileges
but does not change `auth.uid()`, so the guard trigger reverted the staff
confirmation like any other write and the gate could never open. The verify and
revoke functions now set a transaction-local flag that the guard honours. It is
not reachable from the API: PostgREST exposes functions in `public`, and
`set_config` lives in `pg_catalog`.

**Staff side shipped too**, in `src/utils/household-verification.functions.ts`:
`listPendingHouseholdLinks` (only unconfirmed links on households that actually
have children, with the members they would join), `confirmHouseholdLink` and
`revokeHouseholdLink`. Without this the gate is unusable: a family with children
would be locked out of their own records with no way for the church to let them
in.

**Verified.** New suite `supabase/tests/rls-household-verification.sql`, 17
checks. The audit's attack was reproduced on the pre-fix tree with a throwaway
probe: an unrelated member typed the family's street address with a different
apartment number and then **read and rewrote the child's medical notes**, every
assertion passing. The same probe fails on the fixed tree at the read. The
committed suite covers the attack, the apartment-line-2 case, self-stamping,
direct `household_id` assignment, a member calling the staff function, staff
confirmation working, a confirmed parent reading and updating their own child,
the stamp dropping on a move, a childless household still working on an address
match, and the gate closing on an unconfirmed adult the moment a child appears.
Full gate green, 101 migrations, 19 RLS suites.

### [x] SEC-02a Admin UI for confirming household links

**Fixed** in `src/routes/admin.household-links.tsx`, wired into the admin nav
under Ministry Operations as "Household Links" with an alert badge.

This was the deployment hazard created by landing SEC-02 before its UI: once
that migration runs, every family with children is unconfirmed, and without this
screen no one can let them back in.

The queue lists only links onto households that have children, which is the same
rule the gate uses, read from the same server function so the two cannot drift.
Each row shows who the person is, the address they matched, the adults already
on the household, and the children at stake, because "confirm" is a decision
about a specific family and staff need to see that family.

There is deliberately no deny button. Leaving a link unconfirmed IS the denial,
and a button that looked like it did something more would be a lie. The screen
says so, and points at correcting the address instead.

The nav badge counts through `listPendingHouseholdLinks` rather than
reimplementing the children rule in the sidebar.

**Verified.** Full gate green: typecheck clean, lint 0 errors, 587 tests,
production build (which regenerates `routeTree.gen.ts`), 101 migrations, 19 RLS
suites.

### [x] SEC-02b Three server paths and one policy went around the SEC-02 gate

Found in the launch sweep on 2026-10-14. SEC-02 put the rule in
`current_household_id()`, and RLS goes through it. Three server functions
use the service-role client, which skips RLS, and read the raw
`profiles.household_id` column instead. That column is still filled in by the
address match, so for these paths an address you typed was still proof of
being family:

- `child-links.functions.ts` `canEditChild`: anyone who typed a family's
  address could add themselves as a parent of that family's child and approve
  it. A confirmed parent link outlives any household check, so this was a
  permanent way around SEC-02.
- `checkin-mobile.functions.ts` `eligibleChildrenFor`: pre-check-in of the
  family's children, with their photos, allergies and birthdays.
- `checkin.functions.ts` `getSignedChildPhoto`: signed URLs for child photos.

All three now call `verifiedHouseholdId()` (`src/utils/household-access.server.ts`),
which asks `current_household_id()` with the caller's own token. The rule
stays in one place. **Rule for new code: never read `profiles.household_id`
for an authorization decision.**

The fourth hole was in the database. The `child_parents` UPDATE policy
("Parent confirms own row") checked only that the row was yours, so a real
parent could set `child_id` on their own link to _any_ child in the church and
mark it confirmed. That is the audit's "row check, no column check" again.
The INSERT policy let a member create a link naming somebody else that
started out confirmed. Migration `20261014000000_sec02b_child_parent_guard.sql`
adds a guard trigger. For non-staff, `child_id`, `parent_id` and
`requested_by` are fixed after insert. Status moves only pending to confirmed,
so a denied link stays denied. A link naming someone else always starts
pending. Staff and the service role are unrestricted.

Also escaped the names interpolated into the child-link invite email, which
were raw HTML.

**Verified.** New suite `supabase/tests/rls-child-parents.sql`, 10 checks.
Proven to fail on the pre-fix tree: the repoint attack ran with _"statement was
allowed"_. The suite also checks that the normal co-parent flow still works and
that staff can still correct a link. 105 migrations, 23 RLS suites, 623 unit
tests, production build clean.

---

## P1: security and integrity

### [x] SEC-05 First-owner access goes to whoever claims first

`claim_owner_access` (`20260619000000_claim_owner_access.sql`) checked that no
superadmin existed but not that the caller was the intended installer, and
any signed-in account could call it. A new site is public from its first
deploy.

**Fixed, in two halves.**

Setup (2026-10-14, first PR): `scripts/setup.mjs` treated "an owner exists" as
success, so a stranger who claimed first was reported as a finished install.
Setup and its final checks now require the owner to be exactly `owner.email`
and print recovery SQL otherwise.

Browser (decision taken by the project owner: claim code). Migration
`20261014010000_sec05_owner_claim_code.sql` revokes `claim_owner_access()` from
`authenticated` and adds `claim_owner_access_for(_user_id)`, service role
only, same lock and single-shot rule. `/onboarding` now asks for a code and
calls `claimOwnerAccess` (`ownership.functions.ts`), which compares it with
the `OWNER_CLAIM_CODE` environment variable in constant time before granting
through the service role. An unset or short (under 12 characters) code
refuses every claim: unset must never fall back to first come. The Deploy
button prompts for the variable. `npm run setup` does not need it: it claims
with the service-role key, which is the stronger proof of being the
installer.

**Verified.** New suite `supabase/tests/rls-owner-claim.sql`, 9 checks, proven
to fail on the pre-fix tree at _"a signed-in stranger cannot call
claim_owner_access() directly (statement was allowed)"_. Covers anon, the
service path working once, a second claim refused, and an unknown account.
Unit tests for the code check in `src/lib/owner-claim.test.ts`: unset, too
short, wrong, whitespace from copy and paste, case.

### [x] SEC-06 Suspension does not revoke backend authorization

**Fixed** at both layers.

SQL, `20261013230000_sec06_suspension_revokes_access.sql`: `has_role()`,
`is_staff()` and `is_superadmin()` now join `profiles` and return false for a
suspended or archived account. `current_household_id()` gets the same treatment,
carrying the SEC-02 verification rule forward unchanged, so a suspended member
cannot keep reaching their household's children through PostgREST. Every
household, giving, check-in and admin policy in the schema goes through one of
these four functions, which is why this is a small diff.

The role row is deliberately kept. Suspension revokes authority; it does not
quietly delete the record of who held it. The INNER JOIN also means a role row
with no profile grants nothing.

Server, `src/integrations/supabase/auth-middleware.ts`: a valid token is not an
active account. The middleware now reads the caller's own profile (readable by
its owner under RLS, so no service-role key) and rejects a suspended or archived
one. A failed read is treated as suspended rather than waved through, because
this check exists for the case where someone has been removed from a position of
trust.

That file carried a "automatically generated, do not edit" header. Nothing in
the repo generates it; the header is left over from scaffolding and has been
corrected.

**Verified.** New suite `supabase/tests/rls-suspension.sql`, 12 checks. Proven
to fail without the migration at _"a suspended admin is no longer staff"_.
Covers a baseline where the roles do work, so a pass cannot be the helper
returning false for everyone; direct queries with a token still in hand;
archiving; family access; and reinstatement, because a suspension you cannot
undo is its own outage.

### [x] SEC-07 Directory address privacy preference bypassed

**Fixed**, and the underlying cause was two code paths disagreeing rather than
one missing check.

`directory.functions.ts` honoured the setting for `address` and returned
`household_address` unconditionally right beside it. A household address IS the
person's address, so a member who turned sharing off still had their street in
the directory. `households.functions.ts` never consulted the setting at all and
returned every household's address to any eligible member.

The rule now lives once, in `src/lib/directory-privacy.ts`, and both views call
it. A household address is shown to non-staff only when EVERY member on it has
opted in: one address, several residents, and a housemate cannot consent on
someone else's behalf. A household with no profiles counts as nobody having
consented. Staff keep the operational view, since a display preference is not an
access boundary against the church office.

Both fixes are in the server functions, so they hold for raw JSON responses and
not only the UI.

**Verified.** 7 new unit tests, including the case the whole fix is about: one
resident opting out hides the address from everyone. 605 tests total.

---

## P1: payments and events

### [x] PAY-01 Paid events can register for free with no ticket

**Fixed.** New `chooseTicket()` in `src/lib/registrations.ts`, called by
`startRegistration`. A paid event with no ticket chosen is refused outright.

The shape of the bug is worth keeping in mind: the posted _price_ was never
trusted (there is a comment in the handler saying so), but the posted _absence
of a ticket_ was, and the price is derived from the ticket. Omitting it priced
the registration at zero and the free branch ran: a confirmed place at a paid
camp with nothing owed and nothing paid.

A free place on a paid event stays possible, because churches really do offer
them. It just has to be declared as a zero-priced ticket rather than inferred
from a missing one. Promo codes still reduce a real ticket to nothing through
`priceRegistration`, untouched.

The same lookup also ignored `is_active` and the availability window, so an
archived ticket type or a lapsed early-bird price still priced a registration.
`chooseTicket` checks both.

**Still open, carried to its own item:** the audit also noted `startRegistration`
reads `context.userId` with no auth middleware populating it. That is a separate
change (optional authentication for a public/member mixed entrypoint) and is
tracked as PAY-01a below.

**Verified.** 8 new unit tests including the exact bug, the archived ticket, the
lapsed early-bird, the not-yet-open ticket, and the declared free ticket still
working. 613 tests.

### [x] PAY-01a `startRegistration` has no middleware to populate `context.userId`

**Fixed.** The handler read `context.userId` and nothing populated it, so every
caller was a guest: a members-only event refused signed-in members, and a
member's registration was never linked to their account.

New `optionalAuthUserId()` in `src/utils/optional-auth.server.ts` reads the
bearer token, which the browser already attaches to every server-function
call (`serverfn-auth.ts`), and verifies it with Supabase. A guest still
registers as a guest. A suspended or archived account counts as a guest,
matching SEC-06. `forms.functions.ts` had its own copy of this helper with no
suspension check. It now uses the shared one.

**Verified.** Typecheck, lint, 623 tests, build. Still worth an end-to-end
browser test before launch: sign in, register for a members-only event, and
confirm the registration appears under the account.

### [x] PAY-02 Capacity, holds and payment confirmation are not atomic

**Fixed.** Four separate problems in one flow.

**The capacity race.** `event_seats_taken()` was called, weighed in application
code, and a row inserted afterwards. Two people clicking at once both read "one
seat left" and both got it. `claim_event_hold()` and
`claim_free_registration_seat()` now take a row lock on the event's settings row
and count inside it. The settings row is the natural lock: one per event, and
every seat for that event is counted through it.

**The order was backwards.** The handler's own comment said the hold is created
before the Stripe session "so the seat is reserved the moment the person
commits". The code did the opposite. A failed hold insert left the person with a
live checkout URL for a seat nobody held; paying it took their money with no
place booked. The hold is now created first, which needed
`stripe_checkout_session_id` to become nullable (it does not exist until Stripe
has been called). A hold whose checkout fails is released at once.

**Expiry was not aligned.** The Stripe session now carries `expires_at` matched
to the hold, clamped to Stripe's 30-minute minimum, so Stripe cannot take money
for a seat that went back on the shelf.

**The sweep deleted the payload.** The hold carries the ONLY copy of the
registration payload (Stripe metadata caps at 500 characters). Deleting an
expired hold meant a late payment had nothing to build a registration from:
money taken, no place booked, no record of what was asked for. Holds are now
_released_ — the seat returns immediately, the payload survives — and
`purge_released_event_holds()` deletes them after a fortnight, past any bank
transfer or dispute. The webhook also falls back to the `hold_id` in Stripe
metadata, so a hold that never got stamped with a session id is still findable.

Seat counting now ignores released holds and treats an expired one as released
immediately, so capacity never depends on a cron job being punctual.

**One real bug found while building this:** `claim_free_registration_seat` has
an OUT parameter named `waitlist_position`, and an unqualified reference to the
column of the same name inside the body is ambiguous. Caught by the new suite.

**Known remaining narrowness, deliberately not closed:** PostgREST runs each RPC
in its own transaction, so the free-registration claim returns its decision and
releases the lock before the application inserts the row. That window is now
microseconds rather than a Stripe round trip. Closing it entirely means moving
the whole registration insert into SQL, attendees and promo bookkeeping
included. Recorded in the migration so nobody rediscovers it.

**Verified.** New suite `supabase/tests/rls-event-capacity.sql`, 17 checks,
which fails without the migration. Covers the third buyer being refused when two
live holds fill the event, a family of four refused outright at a three-seat
event rather than two of them getting in, an expired hold ceasing to count
before the sweep runs, a released hold keeping its payload, purge sparing a
recent release, waitlist positions, and an uncapped event taking everyone.

### [x] PAY-03 Donation webhooks acknowledge failed writes

**Fixed** in two parts, because the audit found two problems in one function.

Code: `record()` destructured only `data` from the insert, so an insert that
failed looked exactly like one that succeeded and the handler returned 200.
Stripe does not retry a 200, so the money was taken and the church had no record
of it. Both the lookup and the insert errors now throw; the existing outer catch
returns 500 and Stripe retries.

SQL, `20261013240000_pay03_donation_idempotency.sql`: deduplication was
read-then-write, which is a race. Two deliveries of the same event could both
read "nothing there" and both insert, putting one gift on a giving statement
twice. A partial unique index on `stripe_payment_intent_id` makes the second
insert fail, and the handler treats `23505` as already-recorded. Partial because
hand-entered gifts (cash, cheques) have no payment intent and are genuinely
distinct rows.

The migration refuses to run if duplicates already exist, naming the count and
the query to find them, rather than silently failing on index creation.
Duplicated gifts in the books are a decision for a person.

A receipt that fails still does not fail the webhook: the gift is already
safely recorded at that point, and retrying would duplicate a write that
succeeded.

**Verified.** New suite `supabase/tests/rls-donation-idempotency.sql`, 5 checks.
Proven to fail without the migration at _"the same payment intent cannot be
recorded twice (statement was allowed)"_.

---

## P1: setup and operations

### [x] SETUP-01 Two migrations share version `20260916000000`

**Fixed.** `event_registrations` renumbered to `20260916000001`.
`drop_site_previews` keeps `20260916000000`, which preserves the order the two
have always applied in (they sorted alphabetically within the shared version).
The files are independent: one drops a removed internal table, the other builds
event registrations.

A repair note is in `docs/UPDATING.md` for anyone who already applied the old
pair: their history recorded the version once, so the renumbered file looks new
and would re-run. The file is not idempotent, so they run
`supabase migration repair --status applied 20260916000001` first.

**Verified.** 101 migrations apply in order, all 19 RLS suites pass.

### [x] SETUP-02 Preferred setup path leaves example-domain links

**Fixed.** `SITE_URL` in `src/lib/seo.ts` now resolves env-first:
`VITE_PUBLIC_SITE_URL`, then `PUBLIC_SITE_URL`, then the config domain as a
fallback for a hand-provisioned install.

The VITE* prefix is the crux. `church.config.ts` is generated and the wizard
never rewrites it, and canonical links, `og:url` and sitemap entries render in
the **client** bundle, which only receives VITE*-prefixed variables. So the
server knew its real address while the browser shipped the template's example
domain. `siteUrlLines()` now emits both names, `scripts/setup.mjs` pushes both
to Vercel, and `.env.example` documents the pair.

`SITE_URL_IS_PLACEHOLDER` is exported so Diagnostics can surface an install
still naming itself `*.example.org`.

**Verified.** New test asserts the two env names never drift apart, which is the
failure that caused this. 588 tests, production build clean.

### [x] OPS-01 Backups can be incomplete, restores can make private buckets public

**Fixed.** Four problems, and the common thread is that every one of them
failed _quietly_.

**Listing stopped at 1,000 per prefix.** A church with a few years of photos
backed up the first thousand of them and the run reported success. Now paged to
the end.

**Failures did not fail the run.** A listing or download error was printed and
forgotten, and the script exited 0, so a nightly job reported success with less
and less in it. Failures are now collected, written into `manifest.json` as
`storage_complete` and `storage_failures`, and the script exits non-zero. The
partial files are kept, because some data beats none as long as nobody is told
it is a complete backup.

**Restore made private buckets public.** A missing bucket was recreated with
`public: true`, including buckets holding photographs of children. Bucket
visibility and limits are now recorded in the manifest and restored as they
were. With no recorded metadata (an older backup) a created bucket is
**private**, and the script says so: being wrong in the private direction is
recoverable, the other way is not.

**Restore exited 0 after failures.** It now prints each failure and exits 1.

**`--no-privileges` left as it is.** Grants and RLS genuinely are not in the
dump, and that is the right call: they belong to the migrations, which are the
source of truth. What was missing was anyone saying so. `docs/BACKUPS.md` now
has a section on it, and both the backup and the restore print a reminder.

**Verified.** `scripts/backup.lib.mjs` holds the paging and bucket-visibility
logic so the shipped code is the tested code; 10 tests cover paging past 1,000,
the off-by-one when the total is an exact multiple of the page size, an empty
bucket, a mid-listing failure being reported rather than swallowed, and
bucket visibility defaulting to private for anything that is not exactly
`true`. 623 tests.

`docs/BACKUPS.md` now specifies a drill worth running: more than 1,000 files in
one bucket, a private child photo that must still be private afterwards, a
deliberately corrupted file that must make the restore exit non-zero,
permissions checked by signing in as an ordinary member, and auth actually
working rather than just rows existing.

---

## Release housekeeping

### [x] SEC-08 Return links trusted the caller's Origin header

Found in the pre-public audit, 2026-12-12. `createGivingCheckout` (public, no
login), receipts, mobile check-in, background-check consent and email
unsubscribe built returned links from the request's `Origin`/`Referer`/`Host`
headers. A caller on any site could get a genuine Stripe checkout for the
church whose success page was on the caller's domain.

**Fixed.** One helper, `trustedOrigin()` in `src/lib/trusted-origin.ts`
(unit-tested), used through `requestOrigin()` in
`src/utils/request-origin.server.ts`. The request origin is used only when it
is `PUBLIC_SITE_URL` (or its www. twin), one of this deployment's Vercel
addresses, or localhost. Otherwise the configured site address wins. While the
site address is still the template placeholder, the old behaviour is kept and
Diagnostics already flags it.

Same pass: the Twilio webhook path secret is compared in constant time
(`webhookSecretMatches`), and production dependency advisories were cleared
(`zod` 4, `seroval`, `sanitize-html`, `dompurify`, `source-map-js`, `vite`).
The one left is `esbuild` 0.27.3, pinned by `wrangler` under `nitro`: a
Windows dev-server issue, not in the deployed function.

### [x] REL-01 AGPL dependency in an MIT project

**Fixed.** Dependency removed; `ua-parser-js` no longer appears in
`package-lock.json` at all. `@types/ua-parser-js` went with it.

The route used exactly two fields, `device.type` and `os.name`, so
`src/lib/user-agent.ts` derives those directly. Scope is deliberate: the QR
report answers "phone, tablet or desktop, roughly which platform", user-agent
strings are self-reported, and nothing more serious than a bar chart rests on
the answer.

Pinning v1 was the alternative and was rejected: it leaves the church on a
frozen major version forever to dodge a licence, which is a trap handed to
whoever maintains this next.

**Verified.** 11 new tests covering the ordering traps that make a hand-rolled
parser wrong: an iPad string contains "Mobile", an Android tablet is marked by
the ABSENCE of "Mobile", an iPhone contains "like Mac OS X", Android contains
"Linux", and a Chromebook is Linux-adjacent. Junk and empty agents return
desktop/null rather than throwing. 598 tests, build clean.

### [x] REL-02 Assurance gap

**Database authorization tests are now in CI**, which was the important half.
`.github/workflows/ci.yml` gained a `db-verify` job running `npm run db:verify`:
all 104 migrations applied in order, then all 22 RLS suites.

This matters more than the advisories. Those suites are the proof that a member
cannot read another family's children, that a suspended admin is no longer
staff, that a registrant cannot set their own price. **None of it ran in CI**,
so every guarantee this audit work added could have been quietly removed by a
later change with the build still green. `ubuntu-latest` ships the PostgreSQL
server binaries `verify-db.mjs` looks for, so there is no service container and
nothing to install.

**Dependency advisories triaged by reachability**, as the audit asked, rather
than by severity label. 14 advisories, and the headline "high" ones are not in
the deployed artifact at all:

| Advisory                                      | In production tree?                  | Reachable?                                                                                                                                                          |
| --------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| brace-expansion, miniflare, sharp, undici, ws | **No** — dev/build only              | Not in the deployed function                                                                                                                                        |
| source-map-js (high)                          | Yes, via `sanitize-html` → `postcss` | No. `postcss` pulls it only when generating source maps, which `sanitize-html` never asks for                                                                       |
| esbuild (low)                                 | Yes, via `vite`                      | No. The advisory is the dev server on Windows; production runs a built artifact                                                                                     |
| dompurify (low)                               | Yes, via `jspdf`                     | No. `jspdf` uses it only in `.html()`, which this codebase never calls — PDFs are built from text primitives in `sermon-notes-pdf.ts` and `giving-statement-pdf.ts` |

`npm audit fix` crashes on this tree (an npm bug, `Cannot read properties of
null (reading 'edgesOut')`) and nothing was changed by it. Nothing was
force-upgraded either: a blind major bump across a build toolchain to clear
advisories that do not reach production is more likely to break a church's
install than to protect it. Re-triage when a dependency moves for its own
reasons.

**Not done, and not mine to do:**

- **Branch protection on `main`.** A GitHub repository setting, not a code
  change. With the `db-verify` job now existing, make both `verify` and
  `db-verify` required status checks.
- **Full git-history secret scan: done 2026-10-14.** Full history (23
  commits, every branch) pattern-scanned for Stripe, Resend, AWS, Google,
  GitHub, Slack, Twilio and SendGrid keys, Supabase JWTs and access tokens,
  and private keys. Nothing found. No `.env`, dumps or data exports were ever
  committed. Email addresses are placeholders only. Running a dedicated
  scanner (gitleaks or trufflehog) once more before going public is still
  cheap insurance.

---

## Work log

Append one line per working session so the next agent can see the shape of what
happened, not just the end state.

- 2026-10-13: Tracker created. Audit findings independently verified against the
  code for SEC-01, SEC-02, SEC-03, SEC-04, SETUP-01 and REL-01. Branch
  `security/launch-readiness` opened off `6f8a793`.
- 2026-10-13: SEC-01 fixed and regression-tested. Vulnerability confirmed
  reproducible against the pre-fix tree before closing it.
- 2026-10-13: SEC-04 fixed and regression-tested, also confirmed reproducible
  before the fix. Next up SEC-03, then SEC-02 (the big one).
- 2026-10-13: SEC-03 fixed, both the SQL guard and the identity source in code.
  Draft PR #1 opened. Next: SEC-02, the household trust rebuild.
- 2026-10-13: SEC-02 blast radius mapped and a fix designed. Stopped before
  implementing: it changes onboarding UX and needs a backfill call, both of
  which are the project owner's to make, not mine.
- 2026-10-13: SEC-02 built to the owner's chosen scope (children-only gate, no
  backfill). Attack reproduced on the pre-fix tree, then closed. Staff server
  functions shipped; the admin screen is tracked as SEC-02a and blocks the gate.
- 2026-10-13: SEC-02a built. The SEC-02 gate is now safe to deploy: staff have
  a screen to confirm families with children.
- 2026-10-13: SETUP-01, SETUP-02 and REL-01 done. Remaining: SEC-05 to SEC-07,
  PAY-01 to PAY-03, OPS-01, REL-02.
- 2026-10-13: SEC-06 and SEC-07 fixed and regression-tested. SEC-05 is the last
  open security finding; it needs a bootstrap-secret design call.
- 2026-10-13: PAY-01 and PAY-03 fixed and regression-tested. PAY-02 (capacity
  atomicity) is next; PAY-01a and SEC-05 need input.
- 2026-10-13: PAY-02 fixed and regression-tested. Remaining: OPS-01, REL-02,
  and PAY-01a and SEC-05, which need the project owner.
- 2026-10-13: OPS-01 fixed and tested. Only REL-02 left of the items that need
  nobody; SEC-05 and PAY-01a still need the project owner.
- 2026-10-13: REL-02 done. db:verify now runs in CI, which is the first time
  the RLS suites have been enforced. Advisories triaged by reachability: none
  of the production ones is reachable. Branch protection and a history secret
  scan are left for the project owner; neither is a code change.
- 2026-10-14: Found that PRs #4 to #8 never reached `main` (stacked PR cascade).
  Merged them onto `claude/kingdom-church-launch-audit-andh4q`. Launch sweep found
  and fixed SEC-02b. Fixed PAY-01a and the setup half of SEC-05. History
  secret scan clean. Remaining: SEC-05 browser path (decision), branch
  protection (repository setting).
- 2026-10-14: PR #9 merged. SEC-05 finished with the owner claim code the
  project owner chose. Every audit finding is now fixed in code.
- 2026-12-12: Pre-public audit. gitleaks over full history (every branch): 3 hits, all placeholders. SEC-08 fixed, constant-time Twilio secret check, dependency advisories cleared.
