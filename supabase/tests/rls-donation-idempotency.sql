-- PAY-03. One Stripe payment intent, one gift.
--
-- The webhook deduplicated by reading donations for the payment intent and
-- inserting when nothing came back. Stripe retries, so two deliveries of the
-- same event could both read "nothing there" and both insert, and the church
-- would see one gift twice on a giving statement. Nothing at the database
-- stopped it.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.check(_label text, _ok boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF NOT coalesce(_ok, false) THEN RAISE EXCEPTION 'RLS CHECK FAILED: %', _label; END IF;
  RAISE NOTICE 'ok: %', _label;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.denied(_label text, _sql text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE _sql;
    RAISE EXCEPTION 'RLS CHECK FAILED: % (statement was allowed)', _label;
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'ok: %', _label;
  END;
END $$;

SET LOCAL role = postgres;

INSERT INTO public.donations (donor_name, amount_cents, fund, status, stripe_payment_intent_id)
VALUES ('Online donor', 5000, 'General Fund', 'succeeded', 'pi_pay03_first');
SELECT pg_temp.check('a gift is recorded',
  (SELECT count(*) FROM public.donations WHERE stripe_payment_intent_id = 'pi_pay03_first') = 1);

-- The retry. This is the one that used to succeed.
SELECT pg_temp.denied('the same payment intent cannot be recorded twice',
  'INSERT INTO public.donations (donor_name, amount_cents, fund, status, stripe_payment_intent_id)
     VALUES (''Online donor'', 5000, ''General Fund'', ''succeeded'', ''pi_pay03_first'')');

SELECT pg_temp.check('...and the books still show exactly one gift',
  (SELECT count(*) FROM public.donations WHERE stripe_payment_intent_id = 'pi_pay03_first') = 1);

-- A different gift is unaffected.
INSERT INTO public.donations (donor_name, amount_cents, fund, status, stripe_payment_intent_id)
VALUES ('Another donor', 2500, 'Missions', 'succeeded', 'pi_pay03_second');
SELECT pg_temp.check('a different payment intent records normally',
  (SELECT count(*) FROM public.donations WHERE stripe_payment_intent_id = 'pi_pay03_second') = 1);

-- Gifts entered by hand have no payment intent. The index is partial precisely
-- so a church can record as many cash gifts as it likes.
INSERT INTO public.donations (donor_name, amount_cents, fund, status, stripe_payment_intent_id)
VALUES ('Cash in the plate', 2000, 'General Fund', 'succeeded', NULL);
INSERT INTO public.donations (donor_name, amount_cents, fund, status, stripe_payment_intent_id)
VALUES ('Cash in the plate', 1000, 'General Fund', 'succeeded', NULL);
SELECT pg_temp.check('hand-entered gifts with no payment intent are not deduplicated against each other',
  (SELECT count(*) FROM public.donations
    WHERE stripe_payment_intent_id IS NULL AND donor_name = 'Cash in the plate') = 2);

ROLLBACK;
