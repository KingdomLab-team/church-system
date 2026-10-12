# Bank transfer giving, and counting who came on Sunday

Two separate things that landed together. Written for church staff, not for
developers.

---

# Part one: bank transfer (ACH) giving

## Why you would want it

Card fees are a percentage. On a $50 gift the fee is small change. On a $5,000
gift it is usually well over $100 — money a donor meant for the ministry that
goes to a payment processor instead.

A bank transfer ("ACH") costs a flat fee, usually a few dollars however large the
gift. Larger donors often ask for it by name.

## Turning it on

**It is off until you turn it on, and you must do two things in Stripe first.**

### 1. Enable ACH Direct Debit in Stripe

In your Stripe dashboard: **Settings → Payment methods → ACH Direct Debit**.
Stripe may ask you some questions about your organisation and take a day or two
to approve it.

> **Do not skip this.** If you switch bank transfer on here before Stripe has
> approved it, Stripe rejects the entire checkout and **online giving stops
> working altogether** — not just bank transfers. It is the one setting on this
> platform where getting the order wrong breaks something that was working.

### 2. Add two webhook events

In Stripe: **Developers → Webhooks**, open the webhook you already set up for
this site, and add these two events if they are not already ticked:

- `payment_intent.succeeded`
- `payment_intent.payment_failed`

These are what tell the site whether a transfer actually cleared. Without them a
bank transfer sits as "Processing" forever and the giver never gets a receipt.

Admin → Settings → Stripe lists all four events this site uses.

### 3. Then turn it on here

**Admin → Giving → Bank transfer (ACH)**, flip the switch.

## What changes once it is on

**For the giver.** On the Give page they are told, before they leave for Stripe,
that they can pay by card or from their bank account, and that a bank transfer
costs the church less but takes a few days. On Stripe's page both options appear.

**One-off gifts only.** Recurring monthly giving stays card-only. A recurring
bank transfer needs an authorisation step this platform does not have, and
half-supporting it would produce monthly gifts that silently stop.

**A gift can now be in three states:**

| State      | What it means                                                       |
| ---------- | ------------------------------------------------------------------- |
| Processing | The transfer has been started. Usually clears in 3-5 business days. |
| Received   | The money arrived. This is the only state that counts.              |
| Failed     | It did not go through — usually insufficient funds.                 |

**Your totals only count money that arrived.** "Total received", "This month",
the funds breakdown, and year-end statements all ignore anything Processing or
Failed. The Giving page tells you separately how much is in flight, so the
figures never look mysteriously wrong.

**Receipts wait for the money.** No receipt goes out for a gift that has not
cleared, and the button to send one by hand is not offered either. The receipt
sends itself the moment the transfer settles.

> This is the part that matters most. A receipt is a tax document. A statement
> that counts a transfer which later bounced is not an inconvenience for the
> giver — it is a wrong number on their tax return.

## What to do when a gift fails

Admin → Giving shows failed gifts greyed out with the reason Stripe gave.
Nothing was taken from the giver's account and nothing needs reversing. The
giver sees the same thing in their giving history in the app.

Usually the right move is a quiet phone call: most people have no idea it
failed.

## What is not automatic

- Nobody is emailed when a transfer fails. Check the Giving page.
- A failed gift does not retry itself. The giver has to give again.

---

# Part two: Sunday attendance

## Why

Attendance on the Reports page used to be children's check-ins and nothing else.
That counted the nursery, not the church. A congregation could look like it was
shrinking because fewer toddlers came.

Now somebody counts the room, and the report shows the whole church — with the
children's check-in figure kept as its own line, so children's ministry is still
legible.

## Counting on Sunday

**Admin → Attendance.** Built for a phone held in one hand at the back of a
room.

Fill in what you counted and press **Save the count**. Leave anything you did
not count blank.

| Field    | Notes                                                     |
| -------- | --------------------------------------------------------- |
| Date     | Defaults to today, in your church's own timezone.         |
| Service  | "9am", "11am", "Traditional", "Youth" — whatever you say. |
| Adults   |                                                           |
| Youth    |                                                           |
| Children | Or take it from check-in, see below.                      |
| Online   | Live stream viewers, if you track them.                   |
| Notes    | "Snow", "guest speaker", "baptism Sunday".                |

**Two services means two counts**, one per service. They add up. A church adding
a second service must not appear to have halved.

**Counting the same service twice is impossible.** Saving the same date and
service name again replaces the earlier count rather than adding to it. If you
realise you were wrong, just enter it again.

### "Use the children's check-in count"

If you already check children in, tick this and the children's number is taken
from check-in rather than typed. You then cannot end up with two numbers for the
same children that disagree with each other on a report.

## Reading it

**Admin → Attendance** shows averages and every date you have entered.
**Admin → Reports → Attendance trend** plots in-person, online, and children
checked in as three lines.

**A Sunday nobody counted is left out of the averages, not counted as zero.** A
forgotten count is missing data. Treating it as an empty church drags the trend
down and makes the number untrustworthy — which is how a report loses a church's
confidence for good.

## Who can do this

Staff — admins and leaders. Members cannot see the figures or enter them.

## Getting it out

The **CSV** button on Admin → Attendance exports every date, for a board report
or a denominational return.
