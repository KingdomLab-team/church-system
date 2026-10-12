# Event registration and ticketing

For whoever runs events and whoever handles the money. Written for church staff,
not for developers.

This replaces Eventbrite and the Google Form. People register on your own site,
pay into your own Stripe account, and get a QR code you check them in with.

---

## Turning it on for an event

**Admin → Events**, find the event, press the **ticket** button.

Registration is opt-in per event. An event you never touch behaves exactly as it
always did, including the old "external registration URL" link if you use one.

Then set:

| Setting                          | What it does                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------- |
| **Open for registration**        | Turn off to stop new sign-ups without losing anybody who already registered.  |
| **Capacity**                     | Leave it **empty** for no limit. An empty box means unlimited, never zero.    |
| **Waitlist when full**           | People join a queue and are promoted automatically when a place frees up.     |
| **Who may register**             | Anyone, anyone with an account, or one particular group.                      |
| **Most people per registration** | A family registering together counts as one registration with several places. |
| **Charge for this event**        | Uses your own Stripe account. Add ticket types below.                         |
| **People may cancel themselves** | Cancelling never refunds automatically — see below.                           |

---

## Money: the four things worth knowing

**1. Nobody is registered until they have paid.** For a paid event, clicking
Register does not create a registration. It reserves the place for 30 minutes
and sends them to Stripe. The registration appears only once the payment
actually succeeds. If they abandon the checkout, the place goes back on its own.

That is why the counts can briefly say something like _"12 of 20 places taken ·
2 checking out now"_. Those two are holds, not registrations. They will either
become registrations or expire.

**2. Nobody is ever double-charged.** Stripe re-sends payment notifications more
often than you would expect — after a timeout, a retry, or a network blip. The
system refuses to create a second registration for the same payment, three
separate ways. The same is true of refunds: pressing **Refund** twice refunds
once.

**3. A deposit is per person.** If camp is $300 with a $50 deposit and a family
registers four children, the deposit is **$200**, not $50. The remaining $400
shows as _still owed_ on the roster until you record it.

**4. Cancelling never refunds by itself.** When somebody cancels — themselves or
through you — the place is released and the registration is marked cancelled,
but no money moves. You decide, using your own cancellation policy, and press
**Refund** if you want to. Money silently going back is as wrong as money
silently being kept.

---

## Ticket types

One line per price. Adult, Child, Early bird.

- **No ticket types at all** means registration is free.
- **Early-bird pricing** is a ticket type with an end date. It disappears on its
  own — nobody has to remember to switch it off.
- **A deposit** lets people pay in two parts. Leave it blank unless you want
  that.

## Promo and scholarship codes

- **Percentage off** — 10% off the whole registration.
- **Amount off** — $5 off.
- **Scholarship** — free. Use this instead of telling a family to register and
  then refunding them.

Codes are never listed publicly and are not readable from anybody's browser: the
only way to have one is to be given it. A code that would discount more than the
registration costs simply makes it free, never a negative charge.

A scholarship code on a deposit event means they pay **nothing now and nothing
later** — not a deposit now and a credit afterwards.

---

## The waitlist

When the event is full and a waitlist is switched on, people join a queue
instead. They are **not charged anything** to sit on a waitlist.

Once a place frees up — somebody cancels, or an abandoned checkout expires —
whoever is at the front of the queue is promoted automatically and notified. The
promotion runs daily through the scheduler (**Settings → Scheduler**).

**Families are never split, and never overtaken.** If three places free up and
the family at the front of the queue needs four, they are not skipped in favour
of a smaller party behind them. They keep their spot and wait for a fourth
place. Being pushed down the queue because your family is bigger is exactly the
unfairness a waitlist exists to prevent.

---

## Registering somebody who telephoned

**Add by hand** on the registration panel. Enter their details, how many places,
and what they have paid — including nothing. It appears in the roster alongside
everybody else, and counts against capacity the same way.

This is a first-class path, not an afterthought: a good number of your
registrations will arrive over the phone.

## Recording a payment later

Anybody with a balance shows **still owed** on the roster with a **Record
payment** button. Use it for the cheque, the cash, or the camp balance. It does
not touch Stripe — it records what you have received.

---

## Checking people in at the door

Every confirmed registration gets a QR code, in their confirmation email and in
the church app under **More → My registrations**.

Scanning it opens the check-in page with that registration ready. If somebody
does not have their phone, the app also shows a short code you can type, and you
can always check them in from the roster by hand.

Checking the same person in twice is harmless — it says they are already in
rather than counting them twice.

---

## Exporting

**CSV** on the registration panel exports whatever the search is currently
showing: names, contact details, how many places, status, what is owed, what is
paid, what was refunded, and whether they have been checked in.

---

## If something looks wrong

- **Somebody paid but is not on the list.** Check **Settings → Diagnostics**:
  the Stripe webhook signing secret has to be set, or payments succeed in Stripe
  and never reach the site. This is the single most common cause.
- **The count looks too high.** Some of those are holds from people checking out
  right now. They expire within half an hour.
- **A refund did not go through.** The registration may have been taken by hand
  rather than by card, in which case there is nothing for Stripe to refund — you
  need to return it the way you received it. The cancellation is still recorded.
- **Nobody is being promoted off the waitlist.** Check **Settings → Scheduler**.
  If the automatic run has not called in, promotions are not running — see
  `docs/ONBOARDING.md`, step 5d.
- **Confirmation emails are not arriving.** Check the email section of
  **Diagnostics**. The usual cause is an unverified sending domain in Resend.
