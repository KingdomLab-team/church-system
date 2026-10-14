-- PAY-03: a gift is recorded once, or the webhook fails loudly.
--
-- The donation webhook deduplicated by reading donations for the payment intent
-- and inserting when nothing came back. Two problems with money in them:
--
--   1. read-then-write is a race. Stripe retries and can deliver the same event
--      twice; both deliveries read "nothing there" and both insert, and the
--      church sees one gift twice on a giving statement.
--   2. nothing enforced it at the database. The only thing standing between a
--      duplicated gift and the church's books was application code being lucky
--      with timing.
--
-- A unique index makes the second insert fail instead of succeed, which turns
-- the race into something the handler can catch and treat as "already
-- recorded". That is what idempotency means here.
--
-- Partial, because stripe_payment_intent_id is NULL for gifts entered by hand
-- (cash in the plate, a cheque), and those are genuinely distinct rows.

DO $$
DECLARE
  v_dupes int;
BEGIN
  SELECT count(*) INTO v_dupes FROM (
    SELECT stripe_payment_intent_id
    FROM public.donations
    WHERE stripe_payment_intent_id IS NOT NULL
    GROUP BY stripe_payment_intent_id
    HAVING count(*) > 1
  ) d;

  IF v_dupes > 0 THEN
    RAISE EXCEPTION
      'Cannot add the donation idempotency index: % Stripe payment intent(s) are already recorded more than once. These are duplicated gifts in the books and a person has to decide which row is real. Find them with: SELECT stripe_payment_intent_id, count(*) FROM public.donations WHERE stripe_payment_intent_id IS NOT NULL GROUP BY 1 HAVING count(*) > 1;',
      v_dupes;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS donations_stripe_payment_intent_unique
  ON public.donations (stripe_payment_intent_id)
  WHERE stripe_payment_intent_id IS NOT NULL;

COMMENT ON INDEX public.donations_stripe_payment_intent_unique IS
  'One gift per Stripe payment intent (PAY-03). The webhook relies on this: a '
  'duplicate delivery hits a unique violation and is treated as already '
  'recorded, rather than racing a SELECT that can miss.';
