# Security & Auth Model

This documents the intended authentication/authorization model and the security
posture verified during the pre-launch QA audit. It is descriptive of how the
system already works — not a list of changes to make.

## Deployment model = the first isolation boundary

Each church runs its **own clone**: its own repo, its own Supabase project, its
own Vercel deploy, its own domain. There is **no shared multi-tenant database and
no `church_id`/`org_id` column** — cross-church data access is impossible because
the data lives in physically separate Supabase projects. "Tenant isolation" here
means _project isolation_, which is the strongest form.

Within a single church instance, access is controlled by roles + Row-Level
Security (below).

## Roles

Roles live in the `user_roles` table (`app_role` enum), one row per granted role.
Affiliation (a member's relationship to the church) is a separate field on
`profiles`.

| Role          | Who                                                                              | Can do                                                                                                                |
| ------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `superadmin`  | The instance owner (the church, or whoever runs the install for them)            | Everything, including roles, integrations, and impersonation                                                          |
| `admin`       | Church staff with full back-office access                                        | CRM, giving, check-in, communications, settings, integrations, roles                                                  |
| `leader`      | Staff with limited admin features                                                | Grouped with admin as "staff" for most CRM reads/writes                                                               |
| `editor`      | Locked-down content editor                                                       | Only public content (`church.*` / `site.*` settings, events, sermons) — **never** secrets, users, giving, or check-in |
| `member`      | Authenticated congregant                                                         | Own profile + household, portal, published content                                                                    |
| (affiliation) | `visitor` / `attendee` / `interested` / `member_pending` / `member` / `declined` | Drives portal experience + membership workflow                                                                        |

### Helper functions (used inside RLS)

- `has_role(uid, role)` — exact role match
- `is_staff(uid)` — `admin` OR `leader`
- `is_superadmin(uid)` — `superadmin`
- `can_edit_content(uid)` — `admin` OR `editor`
- `is_editable_setting_key(key)` — true only for `church.%` / `site.%` keys
- `current_household_id()` — the caller's household, for parent/child isolation

## First-run owner claim (no hardcoded superadmin)

There is **no backdoor/hardcoded admin** (no special-cased account of any kind). The
first authenticated user calls `claim_owner_access()`, which:

- grants `superadmin` **only if no superadmin exists yet**;
- is serialized with `pg_advisory_xact_lock()` so two simultaneous sign-ups can't
  both win;
- raises an exception once an owner exists, so a later stray sign-up can never
  grab ownership.

After claim, the owner promotes staff from **Admin → Settings → Roles**.

## Row-Level Security (RLS)

RLS is enabled on all application tables and storage buckets. Highlights:

- **Profiles:** users see/update their own; staff see all; a trigger
  (`profiles_prevent_privileged_self_update`) blocks users from elevating their
  own `affiliation`, suspension, archive, or staff PIN.
- **CRM (`contacts`, activity, tags):** staff-only, except a narrow public insert
  for the connect-card (`source = 'connect_card'`, `contact_type = 'visitor'`).
- **Giving (`donations`):** staff manage all; donors can read their own.
- **`app_settings`:** admins manage everything; editors may write only
  content keys (`church.*` / `site.*`); **integration secrets are admin/owner-only**.
- **Check-in / children:** staff manage; parents are limited to their own
  household via `current_household_id()`.
- **Column-level grants:** anonymous reads of facility reservations / program
  contacts are restricted to non-PII columns; sensitive tables are excluded from
  the Supabase Realtime publication.

## Secrets & environment variables

- **Env-level config is only the Supabase URL + keys** (`.env.example`). The
  `SUPABASE_SERVICE_ROLE_KEY` is used **server-side only** (server functions,
  webhook/route handlers) and is never imported into client code.
- **All other integration secrets** (Stripe, Twilio, Resend, YouTube, LLM) live
  in `app_settings`, entered in-app. This keeps them per-tenant and makes handoff
  a data copy rather than a reconfiguration.
- Public church settings exposed to the browser are limited to the
  `PUBLIC_SETTING_KEYS` allowlist (read with the service role server-side, then
  handed to the client) — so the rest of `app_settings`, including secrets, never
  reaches the browser.

## Route & API protection

- Private route trees (`/admin`, `/portal`) guard in their layout: unauthenticated
  → redirect to `/login`; non-staff/non-editor → permission-denied UI.
- All authenticated **server functions** (`createServerFn`) run the
  `requireSupabaseAuth` middleware; sensitive ones add explicit role checks (e.g.
  `assertSuperadmin`).
- **API/webhook routes** validate provider signatures and/or a shared secret:
  Stripe (signature), Twilio (URL secret + `X-Twilio-Signature`), email hooks
  (`SUPABASE_AUTH_HOOK_SECRET` / service-role bearer).
- All private routes also carry a `noindex, nofollow` meta tag (`NOINDEX` in
  `src/lib/seo.ts`) and are disallowed in the robots route — defense-in-depth so
  they never appear in search or AI indexes.

## Impersonation

Superadmins can impersonate a user for support. It is audit-logged
(`impersonation_log`), cannot target another superadmin, cannot self-impersonate,
and surfaces an `ImpersonationBanner` while active.

## Audit verdict

The QA audit rated overall risk **LOW** with **no critical or high findings** —
the combination of project-level isolation, RLS, role checks, server-function
middleware, and secret handling is solid defense-in-depth.

### Recommended (non-blocking) follow-ups

- Confirm Supabase Auth's built-in rate limiting is sufficient for
  `/login` and `/forgot-password`, or add app-level throttling if abuse appears.
- Periodically run Supabase **Advisors** (security + performance lints) per
  project after migrations.
- Keep migrations additive so they apply cleanly to every existing clone.
