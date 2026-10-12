# App backlog

Everything deliberately deferred from the church-app build, with the reason.
Nothing here blocks selling or launching the app.

## Out of scope for the first app release (by decision)

| Item                             | Why deferred                                 | Notes                                                                                                                                                                        |
| -------------------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Event registration and ticketing | Explicitly out of scope for this run.        | Events in the app show a Register/RSVP link when the event has an external registration URL. Native registration, capacity, and payments would build on the giving checkout. |
| Group messaging                  | Out of scope by decision.                    | Leaders can call or email members from the roster. A group thread would need moderation and notification rules.                                                              |
| Group-owned events               | Out of scope by decision.                    | Groups carry a structured day/time plus free-text schedule; a group event would map onto the existing events + facility booking model.                                       |
| iOS splash-screen image set      | Large static image matrix for marginal gain. | The manifest `background_color` gives a plain branded launch background on iPhone.                                                                                           |
| Native wrappers / app stores     | PWA only, indefinitely.                      | Do not add Capacitor scaffolding or store metadata.                                                                                                                          |

## Deferred during the build (judgment calls)

| Item                                                         | Why deferred                                                         | Notes                                                                                                                                                                 |
| ------------------------------------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~Serve reminders (push the day before a volunteer slot)~~   | **Shipped.** The scheduler landed in the platform-hardening build.   | `serve.reminder` runs daily through `src/lib/scheduler.ts`; health is on Admin → Settings → Scheduler. The hour is church-local (Settings → Church Info → Time zone). |
| ~~Push for announcements on `publish_at` (scheduled sends)~~ | **Shipped.** Same scheduler.                                         | `announcement.push` is enqueued by a database trigger at `publish_at` and sent by the worker; no one has to press Send push.                                          |
| Manifest `screenshots` for richer install dialogs            | Needs real screenshots per church.                                   | Purely cosmetic in Chrome's install sheet.                                                                                                                            |
| Camera QR scanning on iOS/Safari at the kiosk                | `BarcodeDetector` is not available in Safari.                        | The kiosk accepts the 6-character code, and scanning the parent's QR with any phone camera opens the kiosk page with the token filled in.                             |
| Group member search by phone                                 | Kept to name/email to limit what a leader can enumerate.             | Staff can add anyone from Admin → Groups.                                                                                                                             |
| Guests without an account as group members                   | Membership keys on `profiles.id` so RLS can use `auth.uid()`.        | Leaders add people once they have an account; the invite-a-friend flow covers the rest.                                                                               |
| Household-level giving statements                            | Statements are per account.                                          | Spouses with separate logins get separate statements; the admin Giving page has the combined view.                                                                    |
| Offline caching of authenticated data                        | Never cache authenticated JSON, by design.                           | The app shell and public assets work offline; personal screens need a connection.                                                                                     |
| Dark mode toggle in the app                                  | Follows the church's brand theme (a church may pick a dark palette). | A per-user light/dark switch would need theme tokens for both modes.                                                                                                  |
| ~~Locale/timezone handling for service days~~                | **Shipped.** `church.timezone` is a setting.                         | Service-day checks, the `service_date` column and every daily job resolve against the church's IANA zone (`src/lib/timezone.ts`), tested across both DST transitions. |

## Carried from the ship-readiness audit (Should-fix)

Rows 5 through 9 were fixed in section 1 of the hardening run.
See `docs/SHIP_READINESS.md` for evidence and file references; nothing from
this group remains open.

## Carried from the ship-readiness audit (Backlog, accepted)

| #   | Item                                                                            |
| --- | ------------------------------------------------------------------------------- |
| 11  | Unsubscribe footer uses the build-time church name instead of the runtime name. |
| 12  | Admin trigger emails use `/admin/settings` as the List-Unsubscribe URL.         |
| 13  | Thin automated test coverage on pre-existing code.                              |
| 14  | About 79 legacy `any` warnings (lint is warn-level).                            |
| 15  | No automated database backups beyond Supabase's built-in ones.                  |
| 16  | Login and password reset rely on Supabase Auth rate limiting.                   |
| 17  | iOS splash screens (see above).                                                 |
