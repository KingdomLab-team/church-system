-- SEC-04: a registrant may cancel, not rewrite what they owe.
--
-- 20260916000001_event_registrations.sql carried this policy:
--
--   CREATE POLICY "People cancel their own registration"
--     ON public.event_registrations FOR UPDATE TO authenticated
--     USING (person_id = auth.uid()) WITH CHECK (person_id = auth.uid());
--
-- with a comment above it reading "Self-cancel is the ONLY column a registrant
-- may change". The comment describes an intent the SQL never expressed. The
-- policy proves WHICH ROW you may update and says nothing about WHICH COLUMNS,
-- so a registrant could set amount_paid_cents to whatever they liked, promote
-- themselves off the waitlist into a sold-out event, and raise quantity to take
-- fifty seats.
--
-- A column-scoped policy is not available in PostgreSQL, and revoking column
-- privileges would not help: an existing table-wide UPDATE grant overrides
-- column grants. So the direct write goes away entirely.
--
-- Members lose nothing. Cancellation already runs through cancelMyRegistration
-- in src/utils/registrations.functions.ts, which uses the service role, honours
-- the event's allow_self_cancel setting, records who cancelled and why, and
-- deliberately does not refund money. That was always the real cancel path; the
-- policy was a second, unguarded door onto the same table.
--
-- The staff policy is untouched, so staff keep their UPDATE through the
-- table-level grant that authenticated still holds.

DROP POLICY IF EXISTS "People cancel their own registration" ON public.event_registrations;

COMMENT ON TABLE public.event_registrations IS
  'Registrations carry names, emails and payment status. Staff write these '
  'directly; a registrant has SELECT on their own row and no UPDATE at all. '
  'Self-cancellation goes through the cancelMyRegistration server function, '
  'which enforces the event''s allow_self_cancel setting. Do not re-add a '
  'member UPDATE policy: PostgreSQL policies cannot restrict columns, so any '
  'such policy also hands over amount_paid_cents, status and quantity.';
