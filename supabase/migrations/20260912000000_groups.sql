-- Groups module (church app): small groups, classes, teams.
--
-- Core: browse public groups, request to join, roster, leader tools
-- (roster management, meetings + attendance, member contact info). Group
-- messaging and group-owned events are deliberately out of scope for now.
--
-- People are keyed on `profiles.id` (the auth user id) so RLS can reason
-- about auth.uid() directly. Guests without a login are not group members;
-- leaders add them once they have an account.
--
-- RLS summary (the part most likely to leak data, so read it twice):
--   * anon: SELECT groups WHERE is_public, non-sensitive columns only
--           (enforced with a column-level GRANT, not just a policy).
--   * member: reads the roster of groups they belong to. Nobody else's.
--   * leader / co-leader: manages their own group's roster, meetings, and
--     attendance. Contact info comes through a server function that checks
--     the same predicate (is_group_leader) — leaders never get a raw
--     profiles read.
--   * staff (admin / leader role): everything.
-- A companion script, supabase/tests/rls-groups.sql, asserts each of these
-- against a local Supabase.

-- ---------------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.groups (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text NOT NULL,
  slug             text NOT NULL UNIQUE,
  description      text,
  group_type       text,                       -- free text: "Small group", "Class", "Team"
  meeting_schedule text,                       -- free text: "Tuesdays at 7pm, every other week"
  meeting_day      smallint CHECK (meeting_day IS NULL OR meeting_day BETWEEN 0 AND 6),
  meeting_time     text,                       -- "HH:MM" 24h, optional structured time
  location         text,
  is_public        boolean NOT NULL DEFAULT true,   -- listed in the app for everyone
  is_open          boolean NOT NULL DEFAULT true,   -- accepting join requests
  capacity         integer CHECK (capacity IS NULL OR capacity > 0),
  image_url        text,
  created_by       uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_groups_public ON public.groups(is_public) WHERE is_public;

CREATE TABLE IF NOT EXISTS public.group_members (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id   uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  person_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role       text NOT NULL DEFAULT 'member' CHECK (role IN ('leader','co_leader','member')),
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  joined_at  timestamptz NOT NULL DEFAULT now(),
  added_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  UNIQUE (group_id, person_id)
);
CREATE INDEX IF NOT EXISTS idx_group_members_person ON public.group_members(person_id);
CREATE INDEX IF NOT EXISTS idx_group_members_group ON public.group_members(group_id);

CREATE TABLE IF NOT EXISTS public.group_join_requests (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id    uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  person_id   uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message     text,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined')),
  decided_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  decided_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
-- one open request per person per group
CREATE UNIQUE INDEX IF NOT EXISTS uq_group_join_requests_pending
  ON public.group_join_requests(group_id, person_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_group_join_requests_group ON public.group_join_requests(group_id, status);

CREATE TABLE IF NOT EXISTS public.group_meetings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id    uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  meets_at    timestamptz NOT NULL,
  title       text,
  notes       text,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_group_meetings_group ON public.group_meetings(group_id, meets_at DESC);

CREATE TABLE IF NOT EXISTS public.group_attendance (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id   uuid NOT NULL REFERENCES public.group_meetings(id) ON DELETE CASCADE,
  person_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  present      boolean NOT NULL DEFAULT true,
  recorded_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  recorded_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (meeting_id, person_id)
);

CREATE TRIGGER touch_groups BEFORE UPDATE ON public.groups
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Helper predicates (SECURITY DEFINER so policies on group_members can
--    consult group_members without recursing into their own RLS)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_group_member(_group_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = _group_id AND person_id = _uid AND status = 'active'
  )
$$;

CREATE OR REPLACE FUNCTION public.is_group_leader(_group_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_members
    WHERE group_id = _group_id AND person_id = _uid AND status = 'active'
      AND role IN ('leader','co_leader')
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_group_member(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_group_leader(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_group_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_group_leader(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.groups              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_meetings      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_attendance    ENABLE ROW LEVEL SECURITY;

-- groups ------------------------------------------------------------------
CREATE POLICY "Public groups are readable" ON public.groups
  FOR SELECT USING (is_public = true);
CREATE POLICY "Members read their private groups" ON public.groups
  FOR SELECT TO authenticated USING (public.is_group_member(id, auth.uid()));
CREATE POLICY "Leaders update their groups" ON public.groups
  FOR UPDATE TO authenticated
  USING (public.is_group_leader(id, auth.uid()))
  WITH CHECK (public.is_group_leader(id, auth.uid()));
CREATE POLICY "Staff manage groups" ON public.groups
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- Anonymous visitors get the public listing only, and only the columns the
-- listing needs. (Row policy + column grant: a `select *` as anon is denied.)
REVOKE SELECT ON public.groups FROM anon;
GRANT SELECT (id, name, slug, description, group_type, meeting_schedule, meeting_day,
              meeting_time, location, is_public, is_open, capacity, image_url, created_at)
  ON public.groups TO anon;

-- group_members -------------------------------------------------------------
-- Rosters are never public. A person sees their own rows plus the roster of
-- groups they actively belong to.
CREATE POLICY "Members read rosters of their groups" ON public.group_members
  FOR SELECT TO authenticated
  USING (person_id = auth.uid() OR public.is_group_member(group_id, auth.uid()));
CREATE POLICY "Members leave a group" ON public.group_members
  FOR DELETE TO authenticated USING (person_id = auth.uid());
CREATE POLICY "Leaders manage their roster" ON public.group_members
  FOR ALL TO authenticated
  USING (public.is_group_leader(group_id, auth.uid()))
  WITH CHECK (public.is_group_leader(group_id, auth.uid()));
CREATE POLICY "Staff manage rosters" ON public.group_members
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- group_join_requests -------------------------------------------------------
CREATE POLICY "People request to join open public groups" ON public.group_join_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    person_id = auth.uid()
    AND EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_id AND g.is_public AND g.is_open)
  );
CREATE POLICY "People see their own requests" ON public.group_join_requests
  FOR SELECT TO authenticated USING (person_id = auth.uid());
CREATE POLICY "People withdraw their own pending requests" ON public.group_join_requests
  FOR DELETE TO authenticated USING (person_id = auth.uid() AND status = 'pending');
CREATE POLICY "Leaders review requests for their groups" ON public.group_join_requests
  FOR ALL TO authenticated
  USING (public.is_group_leader(group_id, auth.uid()))
  WITH CHECK (public.is_group_leader(group_id, auth.uid()));
CREATE POLICY "Staff manage join requests" ON public.group_join_requests
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- group_meetings ------------------------------------------------------------
CREATE POLICY "Members see their group's meetings" ON public.group_meetings
  FOR SELECT TO authenticated USING (public.is_group_member(group_id, auth.uid()));
CREATE POLICY "Leaders manage meetings" ON public.group_meetings
  FOR ALL TO authenticated
  USING (public.is_group_leader(group_id, auth.uid()))
  WITH CHECK (public.is_group_leader(group_id, auth.uid()));
CREATE POLICY "Staff manage meetings" ON public.group_meetings
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- group_attendance ----------------------------------------------------------
CREATE POLICY "People see their own attendance" ON public.group_attendance
  FOR SELECT TO authenticated USING (person_id = auth.uid());
CREATE POLICY "Leaders manage attendance" ON public.group_attendance
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.group_meetings m
    WHERE m.id = meeting_id AND public.is_group_leader(m.group_id, auth.uid())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.group_meetings m
    WHERE m.id = meeting_id AND public.is_group_leader(m.group_id, auth.uid())
  ));
CREATE POLICY "Staff manage attendance" ON public.group_attendance
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

-- Sensitive tables stay out of the Realtime publication (rosters are private).
-- (groups itself is public data and is not added either; the app polls.)
