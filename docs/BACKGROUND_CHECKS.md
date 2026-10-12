# Background checks

For whoever looks after safeguarding. Written for church staff, not for
developers.

This site **tracks and enforces** background checks. It does not run them — no
screening company is built in, deliberately, because your insurer or
denomination probably tells you which one to use and that answer differs for
every church.

What it does do:

- keeps a record of who is cleared and until when;
- **blocks sign-ups** to any volunteer slot marked "requires a background
  check" from anyone not currently cleared;
- warns you before a clearance lapses;
- and now walks you through **ordering** one: asking, getting written consent,
  sending it off, and recording what came back.

---

## The two halves of the page

**Admin → Background Checks** has two parts.

| Part                | What it is                                                          |
| ------------------- | ------------------------------------------------------------------- |
| The list at the top | Who is cleared **right now**. This is what the sign-up block reads. |
| Checks in progress  | Ones you have ordered and are chasing. This grants nobody anything. |

That separation is the single most important thing on the page.

> **Asking for a check never lets anybody serve.** A request can sit at every
> stage, all the way to "with the provider", and the person is still blocked.
> Only recording a **cleared result** changes that. It also works the other way:
> ordering a renewal for somebody who is already cleared does not take their
> clearance away while it is in flight.

---

## Ordering a check

Press **Request a check** and pick the person.

### 1. Consent

You need their written permission before running a check on them. Most churches
do this on a paper form that then lives in a drawer, which is exactly the thing
that goes missing when it matters.

Instead, build a consent-and-authorisation form once in **Admin → Forms** — your
own wording, the wording your provider requires, whatever your attorney tells
you — and set it to **Open**. It then appears in the consent dropdown when you
request a check.

Each person gets a **personal link**. When they submit it, their request moves
to "Consent signed" by itself and the submission is filed against the request
forever.

Two ways to get them the link:

- **Email consent** — sends it for you, if this site has email set up.
- **Copy link** — always works. Text it, WhatsApp it, read it out. A church with
  no email service configured can still run this whole workflow.

If somebody goes quiet, **Nudge** emails them again and records that you did.

### 2. Send it to your provider

However you normally do that — a portal, an email, an envelope. Then press
**Sent to provider** so the record matches reality.

### 3. Record the result

Press **Record result**, choose **Cleared** or **Not cleared**, and fill in the
date, the renewal date, who ran it and their reference number.

**This is the step that decides whether the person may serve.** Recording
cleared lets them sign up for roles that need a check, until the renewal date.
Recording not cleared blocks them.

Keying the result in by hand is the normal way to use this. It is not a fallback.

---

## Chasing what has stalled

A check nobody chases is a volunteer who quietly never gets cleared and a rota
that quietly goes unfilled. The panel flags anything that has not moved:

| Stage             | Flagged after |
| ----------------- | ------------- |
| Requested         | 7 days        |
| Consent sent      | 7 days        |
| Consent signed    | 3 days        |
| With the provider | 10 days       |

"Sitting too long" counts from when the request last actually moved, not from
when it was opened.

---

## Who can see any of this

| Role           | Can do                                               |
| -------------- | ---------------------------------------------------- |
| Admin          | Everything: request, chase, record results, delete.  |
| Leader (staff) | See requests and their history. Cannot change them.  |
| Member         | Nothing. They cannot see that a check exists at all. |
| Not signed in  | Nothing.                                             |

The history of a request — who did what, and when — **cannot be edited or
deleted by anybody**, including an admin. If your church is ever asked why a
particular person was allowed to work with children, that record is the answer,
and a record somebody could tidy up is not one.

---

## Optional: letting a provider post results automatically

Most churches will never need this. Skip it unless somebody asks.

If your screening company can send a web request when a check finishes — or you
use a connector like Zapier or Make that can — it can post the result straight
into this site.

### Setting it up

1. **Admin → Background Checks → "Let a provider post results automatically"**.
2. Press **Generate a secret**. Copy it immediately; it is never shown again.
3. Give your provider (or your connector) the URL shown there and the secret.

Until you generate a secret, that address refuses everything. Nothing can post a
result to your site by accident.

### What to send

`POST` to `https://your-site/api/hooks/background-check` with a JSON body.

Authenticate in **either** of these ways:

- **Standard Webhooks signature** (preferred): headers `webhook-id`,
  `webhook-timestamp` and `webhook-signature`, signed with the secret. This is
  the same scheme Supabase and many providers use.
- **`Authorization: Bearer <secret>`** — for a connector that cannot compute a
  signature. Still a shared secret, still over HTTPS.

The body:

```json
{
  "reference": "ABC-12345",
  "status": "clear",
  "provider": "Name of whoever ran it",
  "completed_on": "2026-09-12",
  "expires_on": "2029-09-12",
  "notes": "Optional free text",
  "event_id": "your-own-delivery-id"
}
```

| Field          | Required                           | Notes                                                        |
| -------------- | ---------------------------------- | ------------------------------------------------------------ |
| `reference`    | one of `reference` or `request_id` | Matched against the reference you recorded on the request.   |
| `request_id`   | one of `reference` or `request_id` | This site's own request id, if your provider was given it.   |
| `status`       | yes                                | See below.                                                   |
| `provider`     | no                                 | Stored against the record.                                   |
| `completed_on` | no                                 | `YYYY-MM-DD`. Defaults to today.                             |
| `expires_on`   | no                                 | `YYYY-MM-DD`. Defaults to three years after the check date.  |
| `notes`        | no                                 | Up to 4000 characters.                                       |
| `event_id`     | no, but send one                   | Your id for this delivery, so a retry is not recorded twice. |

Anything else you send is ignored rather than rejected.

**`status`** is read loosely, because every provider spells it differently:

| Meaning       | Words accepted                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| Cleared       | `cleared`, `clear`, `pass`, `passed`, `eligible`, `approved`, `complete`                              |
| Not cleared   | `not_cleared`, `consider`, `fail`, `failed`, `flagged`, `ineligible`, `rejected`, `denied`, `adverse` |
| Still running | `pending`, `processing`, `in_progress`, `submitted`                                                   |
| Called off    | `cancelled`, `withdrawn`, `suspended`                                                                 |

Case and hyphens do not matter.

> **A word not on that list is rejected with a `400`, never guessed at.** If a
> provider invents new wording, you get a clear error naming the words that are
> accepted, and a human decides what it meant. Reading an unfamiliar word
> optimistically would mean somebody working with children who should not be,
> and that is not a risk worth the convenience.

### Responses

| Code  | Meaning                                                                 |
| ----- | ----------------------------------------------------------------------- |
| `200` | Recorded. A repeat delivery also gets `200`, so retries stop.           |
| `400` | The body or the status word was not understood. The message says which. |
| `401` | The signature or secret was wrong.                                      |
| `404` | No request matches that reference.                                      |
| `503` | No secret has been generated on this site yet.                          |

### One thing a webhook cannot do

If a staff member has marked somebody **not cleared**, a provider result saying
"cleared" **will not overturn it**. The result is recorded against the request
and shown to you, and an administrator has to clear the person by hand after
looking at it.

A machine silently undoing a human safeguarding decision is the worst thing this
feature could do, so it simply cannot.

---

## Renewals

Staff are emailed 30, 14 and 7 days before a clearance expires, and the day
after it lapses. Turn it on or off at **Settings → Notifications → "Background
check expiring or expired"**.

When a clearance expires the person is blocked again automatically. Nobody has
to remember.

---

## What this platform does not do

- It does not run checks, and names no screening company anywhere.
- It does not store the contents of a report. Record the outcome, the date, who
  ran it and their reference; keep the report itself wherever your policy says.
- It does not advise you on what checks to run or how often. Ask your insurer or
  your denomination.
