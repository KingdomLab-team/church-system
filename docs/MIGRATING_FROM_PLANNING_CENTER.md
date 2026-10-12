# Migrating from Planning Center

For church staff. This walks you through getting years of Planning Center
data into your church platform. There are two ways, and both land in the same
place:

- **Option A: connect your Planning Center account (recommended).** Paste one
  token and press one button. The app reads everything straight from Planning
  Center. Usually done in under an hour, most of it waiting.
- **Option B: CSV exports.** Export each area from Planning Center and upload
  the files one by one. Use this if you cannot create a token, or to bring in
  a one-off spreadsheet.

Both live at **Admin → Import (Planning Center)**. Both are safe to run more
than once: every imported record remembers its Planning Center ID, so a
second run updates records instead of creating duplicates, and the two
options recognise each other's records.

## Option A: connect your Planning Center account

### 1. Create a token in Planning Center (2 minutes)

1. Sign in to Planning Center as a person who can see **People, Groups,
   Giving and Check-Ins**. The token can only read what that person can, so
   an organization administrator is best. For Giving history, the person
   needs Giving access that includes seeing donors' names.
2. Open <https://api.planningcenteronline.com/oauth/applications>.
3. Under **Personal Access Tokens**, choose **New Personal Access Token**,
   give it a description such as "Moving to our new church app", and submit.
4. Copy the **Application ID** and the **Secret**.

### 2. Connect and migrate

1. In the app, open **Admin → Import (Planning Center)**.
2. In **Migrate automatically**, paste the Application ID and Secret and
   press **Connect**. The app checks the token and shows your organization
   name and how many records it can see in each area. An area the token
   cannot reach says so (for example "no access to Giving"); that area is
   skipped and everything else still comes across.
3. Press **Migrate everything**. The app brings over, in order: people and
   households, groups, group memberships, giving, and check-ins, with a
   progress bar for each. Leave the page open until it finishes. If you need
   to stop, press **Stop after this page**; press the button again later and
   it picks everything up again without duplicating anything.

The token is stored with your other integration keys (owner-only, never shown
in a browser again). Nothing is ever written back to Planning Center.

### 3. Re-sync while you run both systems

Most churches keep Planning Center running for a few weeks while people get
used to the new app. Press **Re-sync now** as often as you like during that
time (for example every Monday). New people, gifts and check-ins are added,
and changes to existing records are copied over.

Until your final re-sync, **Planning Center wins**: a re-sync copies each
imported person's name, email, phone, address and membership from Planning
Center over whatever is in the app. Keep making those edits in Planning
Center until you stop re-syncing. (Notes added in the app are kept.)

Re-sync once more after your launch week: group rosters only hold people who
have created an app account, so members who signed up since the last run are
added to their groups then.

### 4. Finish

After your final re-sync, press **Disconnect**, then delete the token in
Planning Center (same page as step 1). What each area brings across, and what
does not, is described under Option B below; the rules are the same.

## Option B: CSV exports

Budget an afternoon for a mid-sized church; most of it is waiting for
exports and checking the results. No developer and no API keys needed.

### Before you start

1. Make sure the people who will use the app have **the same email address
   in Planning Center and in their app account**. Email is how a Planning
   Center person becomes "the same person" as an app login (for giving
   statements, group rosters and custom fields).
2. If you have data that does not fit a standard field (membership class
   date, background-check date, T-shirt size), create those fields first at
   **Admin → Settings → Custom Fields**. The importer can map a CSV column
   onto any of them.
3. Have a second person spot-check after each step. Ten random people is
   enough to catch a wrong column mapping.

## The order matters

Import in this order. Each step links to the ones before it by Planning
Center IDs.

| Step | Export             | Why this order                                                 |
| ---- | ------------------ | -------------------------------------------------------------- |
| 1    | People             | Everything else links to people by their Person ID.            |
| 2    | Households         | Needs people. Builds families and guardian links for check-in. |
| 3    | Groups             | Creates the groups.                                            |
| 4    | Group memberships  | Needs groups and people. Only people with an app account join. |
| 5    | Giving (donations) | Needs people so gifts land on the right giving statement.      |
| 6    | Check-ins          | Needs people and households (children). History only.          |

## How to produce each export

Planning Center changes its screens from time to time; the names below are
the ones in use in 2026. Any CSV works as long as it has a header row. The
importer auto-detects which export it is and lets you correct the guess and
every column mapping before anything is written.

### 1. People

In **People → Lists**, make a list of everyone (or use the default "All
People" list), open it, and choose **Export → CSV**. Include at least:
Person ID, First Name, Last Name, Email, Mobile Phone, Address (street,
city, state, zip), Birthdate, Gender, Membership, and the Household columns
(Household ID, Household Name, Household Primary Contact). Include "Child"
if your list offers it. Add any custom Planning Center field you want to
keep; you will map it onto a custom field.

What happens on import:

- Adults become CRM contacts (Admin → CRM Contacts). Membership text that
  contains "member" (and not "non" or "former") marks them as members.
- People under 18 by birthdate, or flagged Child, become **children** on
  their household and do not appear in the CRM list unless they have their
  own email.
- If the file has Household columns, households and household members are
  created in the same pass (you can skip step 2).
- **No follow-up workflow cards are opened for imported people.** Imports
  are history, not new visitors.

### 2. Households

Only needed if your People export did not include household columns.
In **People → Households**, export a CSV with Household ID, Household Name,
and one row per member with the member's Person ID and whether they are the
primary contact. Address columns are optional.

The primary contact becomes the household's primary adult; the household's
adults are the guardians shown at children's check-in.

### 3. Groups

In **Groups**, export the groups list as CSV: Group ID, Name, Group Type,
Description, Schedule, Location, and whether the group is public. Groups
that are not public in Planning Center are created as private (members
only) here.

### 4. Group memberships

Export the membership list (Group ID, Person ID, Role). Roles containing
"leader" become leaders, "co" becomes co-leader, anything else is a member.

**What does not come across:** a person can only be on a roster once they
have an app account (rosters are keyed to logins so leaders can message and
take attendance). Anyone without an account is listed in the error report
as "no app account yet". Keep that report: re-run the same file after your
launch week and those people will be added.

### 5. Giving

In **Giving → Donations**, filter to the date range you want (all time is
fine) and export CSV. Include Donation ID, Person ID, Amount, Fund,
Received At (date), Payment Method, Check Number and Batch.

What happens on import:

- Each donation becomes a gift on the donor's record with the same fund and
  date, so year-end statements are complete back to the first year you
  import. Funds that do not exist yet are added to **Admin → Giving →
  Manage funds** automatically.
- Gifts link to the donor's app account by email, so members see them in
  the app under **My giving** and on their statement PDF.
- Refunds (negative amounts) are not imported; they appear in the error
  report so you can handle them by hand.
- Planning Center batch names are kept in the gift's notes; imported gifts
  are not put into a cash/check batch here (those are for plates you count
  from now on).

If your export lists amounts in cents (some API exports do), tick **Amounts
are in cents** on the mapping step.

### 6. Check-ins

In **Check-Ins**, export the check-in history (Check-in ID, Person ID,
Created At, Event, Location, Security Code). Imported check-ins are stored
as history on the child in an inactive room called "Imported (Planning
Center)"; they feed attendance reports and mean a returning child is not
treated as a first-time visitor.

## Running an import

1. **Upload** the CSV. The importer says what it thinks the file is; change
   it if it guessed wrong.
2. **Map columns.** Every column is matched to a field or marked "skip".
   Required fields are starred. Unrecognised People columns can be mapped
   onto a custom field.
3. **Preview (dry run).** Nothing is written. You see how many rows would be
   created, updated, skipped (usually "person not imported yet") and how
   many have errors, with the first errors listed.
4. **Import.** Then download the **error report** (row number and reason)
   if there were any, fix those rows in the CSV, and re-run just that file.
   Fixed rows update; everything else is untouched.

Every run is recorded under **Previous imports** on the same page with its
counts and error report.

## What does not come across

- **Group rosters for people without an app account** (see step 4).
- **Recurring giving schedules.** Stripe recurring gifts are set up fresh
  in the app; the history is what you import.
- **Pledges.** Enter campaign pledges under Admin → Giving → Campaigns.
- **Services (worship planning), song library, teams and schedules.** Not
  part of this platform yet.
- **Notes and workflows** from Planning Center People. Put anything you
  need to keep into a custom field column before exporting.
- **Photos.**
- **With Option A only:** archived groups, refunded or failed gifts, and
  guest check-ins with no Planning Center person are left out and listed in
  that run's error report. Custom Planning Center fields are not read by
  Option A yet; bring those across with a People CSV export (Option B), which
  can map any column onto a custom field.

## How to verify the result

After each step, check the numbers the importer reports against Planning
Center's own counts, then spot-check:

- **People:** open five people in Admin → CRM Contacts and compare name,
  email, phone, address and membership. Check one custom field.
- **Households:** open two households in Admin → Households; adults and
  children should be in the right families with the right primary contact.
- **Groups:** Admin → Groups shows every group; open one roster.
- **Giving:** Admin → Giving totals for last year should match Planning
  Center's for the same range. Sign in as a test member (or ask one) and
  open **My giving** in the app; download the statement PDF for last year.
- **Check-ins:** Admin → Children's Check-In history for one child shows
  the imported dates.

If something is wrong, fix the mapping and re-run the same file. Because of
the Planning Center IDs, re-running never creates a second copy.
