# Launch readiness tracker

Working tracker for the pre-release audit fixes. **This file is the handoff
document.** If this session dies, another agent should be able to read this
file, run `git log` on the working branch, and continue without re-deriving
anything.

- **Source audit:** Codex pre-release technical audit, October 13 2026, against
  commit `6f8a79326a07d7b7fc672ab4e2bb20aa9cc62b3a` on `main`.
- **Working branch:** `security/launch-readiness` (single branch, one commit per
  finding, one PR). A single branch was chosen deliberately: the fixes are
  small, they all gate the same launch decision, and separate branches would
  make this tracker conflict on every merge.
- **PR:** https://github.com/KingdomLab-team/church-system/pull/1 (draft)
- **Last updated:** 2026-10-13. SEC-01, SEC-03 and SEC-04 landed. SEC-02
  designed and blocked on a product decision.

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

- **Row-level checks with no column-level checks.** A policy proves *which row*
  you may touch and then lets you write *any column* in it.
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
service_role`, which is an *explicit* grant to those roles, and revoking from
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
to fail without the migration: with it removed the run stops at *"a member
cannot read the auth email queue (statement was allowed)"*, which is the
account-takeover path in the audit reproduced locally. With the migration,
member, admin and anon are all denied read, enqueue, delete and DLQ-move, and
the worker still reads its batch. Full gate green: typecheck clean, lint 0
errors, 587 tests, 98 migrations, all 16 RLS suites.

### [~] SEC-02 A self-edited address grants access to another family's children

**Problem.** `profiles_assign_household()`
(`20260509030928_973e8649-...sql`) assigns `home_household_id` by matching a
user-entered address normalized from line1/city/state/postal. Apartment line 2
is dropped. The `household_members` policy
(`20260628051038_household_members.sql`) is `FOR ALL` keyed on
`current_household_id()`. So typing a neighbour's street address joins you to
their household with read *and write* on their members, including children's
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

**Proposed fix: make household membership verified, not inferred.**

Add `profiles.household_verified_at`. `current_household_id()` returns the
household only when that stamp is set. The address trigger keeps writing
`household_id`, because staff genuinely want address grouping, but it clears
the verification stamp whenever the address changes. An address match becomes a
suggestion, which is all it ever should have been.

Verification is granted when one of these holds:

- the matched household is empty: no other members, no children. Nothing to
  steal, so self-service still works for the common case of a family joining a
  church for the first time;
- staff confirm the person into the household;
- an existing `child_link_requests` approval comes through. That table and its
  approval flow already exist in `20260508151229_5b74db26-...sql`, so this
  reuses machinery rather than inventing it.

**Open decision, needs Andrew.** This changes onboarding: a member who moves in
with an existing church family no longer joins their household by typing the
address, they wait for staff to confirm. That is the correct security posture
and it is a real UX cost. The alternative is to verify only households that
contain children, leaving childless households on address matching. Narrower
blast radius, more surface left open, and a rule that is harder to explain.

**Backfill decision, also needs Andrew.** Existing rows: stamp them all
verified, or leave them unverified and make staff confirm each one? Stamping
them verified preserves any wrongly-joined account that already exists.
Pre-launch with no production churches, stamping verified is the low-friction
answer; for an install with real families it is not.

**Acceptance when built.** Changing address, apartment, email or `household_id`
cannot join another family, read its children, or alter authorized pickups.
Test includes two unrelated residents at an identical street address, and
apartment line 2 differing while line 1 matches.

### [x] SEC-03 User-editable fields determine Stripe billing-portal ownership

**Problem.** `profiles.stripe_customer_id`
(`20260912000400_profiles_stripe_customer.sql`) is a plain column, absent from
the profile field guard in `20260510114500_1a641651-...sql`, so a member can
set it to anything. `createBillingPortalSession` in
`src/utils/giving.functions.ts` trusts it, and when it is empty falls back to
looking up a Stripe customer by the equally editable profile email.

**Fix.** Server-owned, immutable mapping from auth user ID to Stripe customer
ID, enforced in SQL as well as in the server function. Drop the email fallback
or gate it behind verified identity.

**Fixed** in two halves, because the finding has two halves.

SQL, `20261013210200_sec03_stripe_customer_immutable.sql`: `stripe_customer_id`
is added to `profiles_prevent_privileged_self_update()`, above the staff
bail-out so it is server-owned for **everyone**, staff included. Staff have no
reason to repoint a giver at a different Stripe customer from a profile form,
and the portal trusts the column absolutely. The guard restores the old value
silently, matching the other privileged columns.

Code, `src/utils/giving.functions.ts`: a new `verifiedEmail()` helper reads
`auth.users` through the admin API and returns the address only if
`email_confirmed_at` is set. Both the checkout path and the billing-portal path
now use it instead of `profiles.email`. The portal's lookup fallback is kept,
because givers who gave before the app existed genuinely need it, but it now
rests on an address Supabase confirmed rather than one the giver typed.

**Verified.** New suite `supabase/tests/rls-stripe-customer.sql`, 5 checks.
Proven to fail without the migration at *"a member cannot claim another giver's
Stripe customer"*. Covers claiming another giver's customer ID, clearing your
own to reach the lookup fallback, staff repointing someone, that ordinary
profile editing still works, and that the service role can still record a
mapping. Full gate green.

Left deliberately alone: `profiles.email` stays user-editable. It is a contact
field and people legitimately change it. The fix is that identity no longer
rests on it.

### [x] SEC-04 "Self-cancel" policy permits financial and seat tampering

**Problem.** `20260916000000_event_registrations.sql` comments that self-cancel
is the only change a registrant may make, but the UPDATE policy only checks
`person_id = auth.uid()` with no column restriction. A registrant can set
`amount_paid_cents`, promote themselves from waitlisted to confirmed, and raise
quantity.

**Fix.** Remove the broad UPDATE grant and expose a narrow cancellation path.
Note: revoking individual column grants does not override an existing
table-wide UPDATE grant, so the table grant has to go.

**Fixed** in `20261013210100_sec04_registration_self_cancel.sql`. The member
UPDATE policy is dropped outright. A column-scoped policy does not exist in
PostgreSQL, and column grants would not help because a table-wide UPDATE grant
overrides them, so the direct write had to go.

Members lose nothing: `cancelMyRegistration` in
`src/utils/registrations.functions.ts` was already the real cancel path. It runs
as the service role, honours `allow_self_cancel`, records who cancelled and why,
and deliberately does not auto-refund. The dropped policy was a second,
unguarded door onto the same table. No browser code updates this table directly,
so nothing else changes. The staff policy is untouched.

A table comment now records why the policy must not come back.

**Verified.** `supabase/tests/rls-event-registrations.sql` extended, 32 to 34
checks. Proven to fail without the migration: the run stops at *"a member cannot
cancel their own registration directly"*. New assertions also cover marking
yourself paid and taking fifty seats. Full gate green.

---

## P1: security and integrity

### [ ] SEC-05 First-owner access goes to whoever claims first

`claim_owner_access` (`20260619000000_claim_owner_access.sql`) checks that no
superadmin exists but not that the caller is the intended installer.
`scripts/setup.mjs` deploys before the owner step and treats an already-claimed
install as success. Needs a single-use installation secret or a privileged
bootstrap before public access, plus verification of the expected owner.

### [ ] SEC-06 Suspension does not revoke backend authorization

`src/hooks/useAuth.tsx` signs suspended users out in the UI, but
`src/integrations/supabase/auth-middleware.ts` validates JWT claims without
checking suspension, and `is_staff` stays true. Needs an active-account check
in backend authorization and in the RLS helpers, plus session revocation.

### [ ] SEC-07 Directory address privacy preference bypassed

`src/utils/directory.functions.ts` honours `share_address_in_directory` for one
field while always returning `household_address`. `households.functions.ts`
needs matching enforcement. Must hold for raw JSON responses, not just the UI.

---

## P1: payments and events

### [ ] PAY-01 Paid events can register for free with no ticket

`startRegistration` in `src/utils/registrations.functions.ts`: `ticket_type_id`
is nullable, price falls to zero, and the handler takes the free branch even
when `requires_payment` is true. The same entrypoint reads `context.userId`
with no auth middleware populating it.

### [ ] PAY-02 Capacity, holds and payment confirmation are not atomic

Capacity checked separately from insert, so two buyers can take the last seat.
Checkout created before the local hold. Hold expiry not aligned with Stripe
Checkout expiry. Cleanup can delete a hold before a late payment lands.

### [ ] PAY-03 Donation webhooks acknowledge failed writes

`src/routes/api/public/stripe-webhook.ts` ignores Supabase insert errors and
can return 200 without storing the gift. Needs an idempotent provider-event
ledger and retryable errors on durable-write failure.

---

## P1: setup and operations

### [ ] SETUP-01 Two migrations share version `20260916000000`

`20260916000000_drop_site_previews.sql` and
`20260916000000_event_registrations.sql`. Supabase tracks applied migrations by
version, so `supabase db push` on a fresh install may conflict or skip work.
Renaming needs a repair note for anyone who has already applied them.

### [ ] SETUP-02 Preferred setup path leaves example-domain links

`src/config/church.config.ts` still carries `gracecommunity.example.org`;
`SITE_URL` in `src/lib/seo.ts` derives from it. `scripts/setup.mjs` sets
`PUBLIC_SITE_URL` and database settings but never updates the static config, so
invitation, child-link, receipt and SEO paths can emit the example domain.

### [ ] OPS-01 Backups can be incomplete, restores can make private buckets public

`scripts/backup.mjs`: storage listing stops at 1,000 items per prefix with no
pagination; listing and download failures do not fail the run; restore logs
upload failures and exits 0; a missing bucket is recreated with `public: true`.
The dump uses `--no-privileges`, so grants are not preserved and must be
reconstructed.

---

## Release housekeeping

### [ ] REL-01 AGPL dependency in an MIT project

`ua-parser-js` resolves to 2.0.10, licensed AGPL-3.0-or-later, used by the QR
redirect route `src/routes/r.$slug.tsx`. Upstream licenses v1 as MIT and v2 as
AGPL/commercial. Replace it or resolve the obligation deliberately. The repo's
own MIT LICENSE does not override a dependency's terms.

### [ ] REL-02 Assurance gap

Dependency advisories (brace-expansion, miniflare, sharp, source-map-js,
undici, ws) need reachability triage rather than blanket treatment. Add
database authorization tests to required CI. `main` was unprotected at audit
time. Scan full git history for credentials and real donor or family data
before public release, and rotate anything found.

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
  which are Andrew's to make, not mine.
