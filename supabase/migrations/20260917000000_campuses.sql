-- Multi-site campuses.
--
-- READ THIS FIRST. Campuses live INSIDE one church's database. This is NOT
-- multi-tenancy and it does not conflict with the no-`church_id` rule. One
-- church with three campuses is still one Supabase project, one deploy, one
-- domain, one people database. What is added here is an OPTIONAL DIMENSION on
-- that church's own data — not a tenant boundary. There is no tenant column,
-- no tenant middleware and no per-tenant routing, and there must never be.
--
-- NULLABLE MEANS CHURCH-WIDE. A row with no campus belongs to everyone. That is
-- what makes this migration a no-op for the hundreds of existing rows in a
-- single-campus install: every one of them keeps campus_id NULL and behaves
-- exactly as it did yesterday.
--
-- HOW THE SCOPING IS ENFORCED, and why it is done this way:
--
-- Every existing permissive policy on the scoped tables is left ALONE. Instead
-- each table gains ONE `AS RESTRICTIVE` policy, which Postgres ANDs with
-- whatever else already applies. The predicate is always the same:
--
--     public.can_see_campus(auth.uid(), campus_id)
--
-- which is true when the row is church-wide (campus_id IS NULL), or the viewer
-- is not campus-restricted, or the viewer is explicitly assigned that campus.
--
-- Two consequences worth stating plainly:
--   * With the feature off, every campus_id is NULL, so the predicate is
--     trivially true and NOTHING changes. A single-campus church cannot tell
--     this migration shipped.
--   * Rewriting a dozen tables' existing policies would have risked changing
--     who can see what in ways no test asserts. Adding one restrictive policy
--     per table cannot widen access, only narrow it.
--
-- Campus-scoped staff are exactly two cases, as specified: all-campus access
-- (no rows in staff_campuses) or an explicit list (one row per campus). There
-- is deliberately no permission matrix.

-- ---------------------------------------------------------------------------
-- 1. Campuses
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campuses (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  slug          text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  address       text,
  -- One per line, same convention as church.service_times.
  service_times text,
  -- IANA zone. NULL means "same as the church" (church.timezone).
  timezone      text,
  phone         text,
  email         text,
  contact_name  text,
  is_active     boolean NOT NULL DEFAULT true,
  sort_order    integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_campuses_active ON public.campuses (is_active, sort_order);

DROP TRIGGER IF EXISTS campuses_touch_updated_at ON public.campuses;
CREATE TRIGGER campuses_touch_updated_at
  BEFORE UPDATE ON public.campuses
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Which campuses a staff member is limited to. NO ROWS = every campus.
CREATE TABLE IF NOT EXISTS public.staff_campuses (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campus_id  uuid NOT NULL REFERENCES public.campuses(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, campus_id)
);
CREATE INDEX IF NOT EXISTS idx_staff_campuses_user ON public.staff_campuses (user_id);

-- ---------------------------------------------------------------------------
-- 2. The one predicate everything hangs off
-- ---------------------------------------------------------------------------
-- True when the row is church-wide, the viewer has no campus restriction, or
-- the viewer is assigned that campus. SECURITY DEFINER so a policy can consult
-- staff_campuses without recursing into its own RLS.
CREATE OR REPLACE FUNCTION public.can_see_campus(_uid uuid, _campus_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _campus_id IS NULL
      OR NOT EXISTS (SELECT 1 FROM public.staff_campuses WHERE user_id = _uid)
      OR EXISTS (
           SELECT 1 FROM public.staff_campuses
           WHERE user_id = _uid AND campus_id = _campus_id
         )
$$;

-- Is this person limited at all? Used by the UI to decide whether to show the
-- campus switcher's "All campuses" option.
CREATE OR REPLACE FUNCTION public.is_campus_restricted(_uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.staff_campuses WHERE user_id = _uid)
$$;

REVOKE EXECUTE ON FUNCTION public.can_see_campus(uuid, uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.is_campus_restricted(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_see_campus(uuid, uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_campus_restricted(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. The optional dimension, added everywhere it genuinely differs
-- ---------------------------------------------------------------------------
-- All-or-nothing: a campus_id on events but not on check-in rooms produces a
-- product that lies to its user, so every one of these is added together.
ALTER TABLE public.events                  ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;
ALTER TABLE public.volunteer_opportunities ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;
ALTER TABLE public.checkin_rooms           ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;
ALTER TABLE public.groups                  ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;
ALTER TABLE public.announcements           ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;
ALTER TABLE public.forms                   ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;
ALTER TABLE public.service_plans           ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;
ALTER TABLE public.service_teams           ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;
ALTER TABLE public.event_registrations     ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;
ALTER TABLE public.checkin_sessions        ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;

-- A person's home campus. Named primary_campus_id, not campus_id: somebody who
-- attends the north campus may still serve at the south one, and the column is
-- an attribution, not a fence.
ALTER TABLE public.contacts ADD COLUMN IF NOT EXISTS primary_campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS primary_campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;

-- Giving stays CHURCH-WIDE. These two columns are attribution for reporting —
-- churches report giving by campus — and are deliberately NOT used to fence who
-- may see a gift. A campus-scoped staff member's access to giving is unchanged.
ALTER TABLE public.donations ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;
ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS campus_id uuid REFERENCES public.campuses(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_events_campus ON public.events (campus_id) WHERE campus_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_groups_campus ON public.groups (campus_id) WHERE campus_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_checkin_rooms_campus ON public.checkin_rooms (campus_id) WHERE campus_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_announcements_campus ON public.announcements (campus_id) WHERE campus_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_donations_campus ON public.donations (campus_id) WHERE campus_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_contacts_campus ON public.contacts (primary_campus_id) WHERE primary_campus_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 4. RLS on the new tables
-- ---------------------------------------------------------------------------
ALTER TABLE public.campuses       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_campuses ENABLE ROW LEVEL SECURITY;

-- The campus list is public: the site has to show service times per campus and
-- the app has to let a member pick theirs before they sign in.
CREATE POLICY "Anyone can read active campuses" ON public.campuses
  FOR SELECT USING (true);
CREATE POLICY "Staff manage campuses" ON public.campuses
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- Who is scoped to what is an admin matter, not a public one.
REVOKE ALL ON public.staff_campuses FROM anon;
CREATE POLICY "Admins manage staff campus access" ON public.staff_campuses
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY "People see their own campus scoping" ON public.staff_campuses
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 5. The restrictive campus boundary
-- ---------------------------------------------------------------------------
-- One per scoped table. AND-ed with every existing policy; cannot widen access.
-- With the feature off (all campus_id NULL) each of these is trivially true.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'events', 'volunteer_opportunities', 'checkin_rooms', 'groups',
    'announcements', 'forms', 'service_plans', 'service_teams',
    'event_registrations', 'checkin_sessions'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Campus scope" ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY "Campus scope" ON public.%I AS RESTRICTIVE
         USING (public.can_see_campus(auth.uid(), campus_id))', t);
  END LOOP;
END $$;

-- Contacts use a differently-named column, so it gets its own.
DROP POLICY IF EXISTS "Campus scope" ON public.contacts;
CREATE POLICY "Campus scope" ON public.contacts AS RESTRICTIVE
  USING (public.can_see_campus(auth.uid(), primary_campus_id));
