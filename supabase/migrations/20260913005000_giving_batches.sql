-- Giving: cash and check batch entry, campaigns and pledges.
--
-- Manual gifts already lived in `donations`; what was missing was (1) a
-- batch to reconcile Sunday's plate against, (2) a link from a manual gift
-- to the giver's account so it reaches their giving history and year-end
-- statement (the "Donors view own donations" policy is user_id = auth.uid(),
-- so an unlinked cash gift was invisible to the donor), and (3) pledges.
--
-- Closed batches are immutable: a trigger refuses inserts, updates and
-- deletes on their donations until the batch is explicitly reopened, and
-- every reopen is recorded on the batch.

CREATE TABLE IF NOT EXISTS public.giving_batches (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_date           date NOT NULL DEFAULT current_date,
  name                 text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  expected_total_cents integer CHECK (expected_total_cents IS NULL OR expected_total_cents >= 0),
  status               text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  notes                text,
  created_by           uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  closed_by            uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  closed_at            timestamptz,
  reopened_by          uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reopened_at          timestamptz,
  reopen_count         integer NOT NULL DEFAULT 0,
  history              jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{at, by, type:'closed'|'reopened', reason}]
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_giving_batches_date ON public.giving_batches(batch_date DESC);

CREATE TABLE IF NOT EXISTS public.campaigns (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  description text,
  fund        text NOT NULL,
  goal_cents  integer NOT NULL CHECK (goal_cents > 0),
  starts_on   date,
  ends_on     date,
  is_public   boolean NOT NULL DEFAULT false,   -- progress shown on the public Give page
  active      boolean NOT NULL DEFAULT true,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on)
);

CREATE TABLE IF NOT EXISTS public.pledges (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id  uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  contact_id   uuid REFERENCES public.contacts(id) ON DELETE SET NULL,
  user_id      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,   -- resolved from the contact's email
  pledger_name text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  frequency    text NOT NULL DEFAULT 'one_time' CHECK (frequency IN ('one_time','weekly','monthly','yearly')),
  start_on     date,
  end_on       date,
  notes        text,
  created_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pledges_campaign ON public.pledges(campaign_id);
CREATE INDEX IF NOT EXISTS idx_pledges_user ON public.pledges(user_id) WHERE user_id IS NOT NULL;

ALTER TABLE public.donations ADD COLUMN IF NOT EXISTS batch_id uuid REFERENCES public.giving_batches(id) ON DELETE RESTRICT;
ALTER TABLE public.donations ADD COLUMN IF NOT EXISTS check_number text;
ALTER TABLE public.donations ADD COLUMN IF NOT EXISTS contact_id uuid REFERENCES public.contacts(id) ON DELETE SET NULL;
ALTER TABLE public.donations ADD COLUMN IF NOT EXISTS campaign_id uuid REFERENCES public.campaigns(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_donations_batch ON public.donations(batch_id) WHERE batch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_donations_campaign ON public.donations(campaign_id) WHERE campaign_id IS NOT NULL;

DROP TRIGGER IF EXISTS touch_giving_batches ON public.giving_batches;
CREATE TRIGGER touch_giving_batches BEFORE UPDATE ON public.giving_batches FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS touch_campaigns ON public.campaigns;
CREATE TRIGGER touch_campaigns BEFORE UPDATE ON public.campaigns FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS touch_pledges ON public.pledges;
CREATE TRIGGER touch_pledges BEFORE UPDATE ON public.pledges FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Closed batches are immutable
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.donations_guard_closed_batch()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b_status text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.batch_id IS NOT NULL THEN
      SELECT status INTO b_status FROM public.giving_batches WHERE id = OLD.batch_id;
      IF b_status = 'closed' THEN RAISE EXCEPTION 'This gift belongs to a closed batch. Reopen the batch first.' USING ERRCODE = 'check_violation'; END IF;
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.batch_id IS NOT NULL THEN
    SELECT status INTO b_status FROM public.giving_batches WHERE id = NEW.batch_id;
    IF b_status = 'closed' AND (TG_OP = 'INSERT' OR NEW.batch_id IS DISTINCT FROM OLD.batch_id OR NEW.amount_cents IS DISTINCT FROM OLD.amount_cents
        OR NEW.fund IS DISTINCT FROM OLD.fund OR NEW.donor_name IS DISTINCT FROM OLD.donor_name OR NEW.donated_at IS DISTINCT FROM OLD.donated_at
        OR NEW.payment_method IS DISTINCT FROM OLD.payment_method OR NEW.check_number IS DISTINCT FROM OLD.check_number) THEN
      RAISE EXCEPTION 'This gift belongs to a closed batch. Reopen the batch first.' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.batch_id IS NOT NULL AND NEW.batch_id IS DISTINCT FROM OLD.batch_id THEN
    SELECT status INTO b_status FROM public.giving_batches WHERE id = OLD.batch_id;
    IF b_status = 'closed' THEN RAISE EXCEPTION 'This gift belongs to a closed batch. Reopen the batch first.' USING ERRCODE = 'check_violation'; END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS donations_guard_closed_batch ON public.donations;
CREATE TRIGGER donations_guard_closed_batch BEFORE INSERT OR UPDATE OR DELETE ON public.donations
  FOR EACH ROW EXECUTE FUNCTION public.donations_guard_closed_batch();

-- Closing requires reconciliation; reopening is recorded.
CREATE OR REPLACE FUNCTION public.giving_batches_guard_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE entered integer;
BEGIN
  IF NEW.status = 'closed' AND OLD.status = 'open' THEN
    IF NEW.expected_total_cents IS NULL THEN
      RAISE EXCEPTION 'Enter the expected total before closing the batch.' USING ERRCODE = 'check_violation';
    END IF;
    SELECT coalesce(sum(amount_cents), 0) INTO entered FROM public.donations WHERE batch_id = NEW.id;
    IF entered <> NEW.expected_total_cents THEN
      RAISE EXCEPTION 'Batch does not reconcile: entered % cents, expected % cents.', entered, NEW.expected_total_cents USING ERRCODE = 'check_violation';
    END IF;
    NEW.closed_at := now();
    NEW.closed_by := coalesce(NEW.closed_by, auth.uid());
    NEW.history := NEW.history || jsonb_build_array(jsonb_build_object('at', now(), 'by', NEW.closed_by, 'type', 'closed'));
  ELSIF NEW.status = 'open' AND OLD.status = 'closed' THEN
    NEW.reopened_at := now();
    NEW.reopened_by := coalesce(NEW.reopened_by, auth.uid());
    NEW.reopen_count := OLD.reopen_count + 1;
    NEW.history := NEW.history || jsonb_build_array(jsonb_build_object('at', now(), 'by', NEW.reopened_by, 'type', 'reopened', 'reason', NEW.notes));
  ELSIF OLD.status = 'closed' AND NEW.status = 'closed' AND (NEW.expected_total_cents IS DISTINCT FROM OLD.expected_total_cents OR NEW.batch_date IS DISTINCT FROM OLD.batch_date) THEN
    RAISE EXCEPTION 'This batch is closed. Reopen it to change it.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS giving_batches_guard_status ON public.giving_batches;
CREATE TRIGGER giving_batches_guard_status BEFORE UPDATE ON public.giving_batches
  FOR EACH ROW EXECUTE FUNCTION public.giving_batches_guard_status();

-- ---------------------------------------------------------------------------
-- Campaign progress (public-safe: totals only, never donor rows)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.campaign_progress(_campaign_ids uuid[])
RETURNS TABLE(campaign_id uuid, raised_cents bigint, gift_count bigint, pledged_cents bigint, pledge_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT c.id,
    coalesce((SELECT sum(d.amount_cents) FROM public.donations d
              WHERE d.campaign_id = c.id
                 OR (d.campaign_id IS NULL AND d.fund = c.fund
                     AND (c.starts_on IS NULL OR d.donated_at >= c.starts_on)
                     AND (c.ends_on IS NULL OR d.donated_at < c.ends_on + 1))), 0)::bigint,
    coalesce((SELECT count(*) FROM public.donations d
              WHERE d.campaign_id = c.id
                 OR (d.campaign_id IS NULL AND d.fund = c.fund
                     AND (c.starts_on IS NULL OR d.donated_at >= c.starts_on)
                     AND (c.ends_on IS NULL OR d.donated_at < c.ends_on + 1))), 0)::bigint,
    coalesce((SELECT sum(p.amount_cents) FROM public.pledges p WHERE p.campaign_id = c.id), 0)::bigint,
    coalesce((SELECT count(*) FROM public.pledges p WHERE p.campaign_id = c.id), 0)::bigint
  FROM public.campaigns c
  WHERE c.id = ANY(_campaign_ids)
    AND (c.is_public OR public.is_staff(auth.uid()) OR auth.role() = 'authenticated');
$$;
REVOKE EXECUTE ON FUNCTION public.campaign_progress(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.campaign_progress(uuid[]) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.giving_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pledges        ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff manage giving batches" ON public.giving_batches
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Public campaigns are readable" ON public.campaigns
  FOR SELECT USING (is_public AND active);
CREATE POLICY "Members read active campaigns" ON public.campaigns
  FOR SELECT TO authenticated USING (active);
CREATE POLICY "Staff manage campaigns" ON public.campaigns
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "Staff manage pledges" ON public.pledges
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Members read own pledges" ON public.pledges
  FOR SELECT TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.giving_batches, public.pledges FROM anon;
REVOKE ALL ON public.campaigns FROM anon;
GRANT SELECT (id, name, description, fund, goal_cents, starts_on, ends_on, is_public, active) ON public.campaigns TO anon;
