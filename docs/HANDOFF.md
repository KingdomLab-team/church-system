# Handing an installation to the church

Use this when ownership of a running installation changes: from the person
who set it up to the church, or from one church administrator to the next.
Everything here is in **Admin → Settings → Ownership** too, in short form.

## Why secrets must be rotated

Integration credentials (Twilio, Resend, Stripe, the AI key, push keys) are
stored in the database. Every database backup taken before the handoff
contains them, and so does every developer's local copy of that database.
Rotating them after the handoff means the old copies stop working. Skipping
this step leaves the old owner able to send texts and emails as the church
and charge cards through the church's Stripe account. It is the one step in
this list that is not optional.

## Checklist

1. **Roles.** The new owner signs in once. The current owner opens
   **Settings → Roles** and clicks **Make owner** on their account, then
   removes their own owner role (and admin role, if they are leaving).
2. **Rotate integration secrets.** The new owner opens
   **Settings → Ownership → Rotate integration secrets**, clicks
   **Select everything that is set**, then **Clear selected and re-prompt**.
   Then, under **Settings → Integrations**, enter fresh keys generated in the
   new owner's own Twilio, Resend, Stripe and AI provider accounts. (If
   those accounts themselves stay with the church, generate new keys there
   and revoke the old ones.) Push keys are regenerated automatically; people
   re-enable notifications the next time they open the app.
3. **Rotate the Supabase service-role key** in the Supabase dashboard
   (Project Settings → API → Reset). Update it wherever it is used: the
   hosting environment variables (Vercel), and the `pg_cron` job that calls
   `/api/email/queue/process` (see ONBOARDING step 5c). On Vercel the
   scheduler at `/api/jobs/run` authenticates with `CRON_SECRET` instead;
   rotate that too.
   Also reset the database password if the old owner ever had it.
4. **Transfer the accounts.** Supabase project (Organization → Members, or
   transfer the project), the hosting project (Vercel), the domain
   registrar, and the DNS provider. Remove the old owner from each once the
   new owner has confirmed access.
5. **Rotate the remaining shared secrets** in the hosting environment:
   `SUPABASE_AUTH_HOOK_SECRET` (generate a new `v1,whsec_...` value, put it
   in `.env` and the host, then `npx supabase config push` so the Send Email
   Hook matches), `CRON_SECRET`, and the `BACKUP_PASSPHRASE` used for
   scheduled backups.
6. **Take a fresh backup** with `npm run backup` and store the passphrase
   with the new owner, not with the old one.
7. **Mark the handoff** with **Mark as handed over today** on the Ownership
   tab so the date is on record.

## What the old owner keeps

Nothing that grants access. The template repository and any generic
improvements they make remain theirs to distribute; the church's copy of the
code, its data, its accounts and its keys belong to the church.
