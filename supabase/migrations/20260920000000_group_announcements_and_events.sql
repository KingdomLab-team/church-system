-- Groups get a voice of their own: announcements to their own members, and
-- events their own members can RSVP to.
--
-- Both reuse what already exists rather than growing a parallel system. A group
-- announcement is an ordinary announcement whose audience is that one group, so
-- it lands in the same inbox, the same unread count and the same push category
-- a church-wide one does. A group event is an ordinary event with an owner.
--
-- WHAT IS DELIBERATELY NOT HERE: member-to-member messaging. A leader can
-- broadcast to their group; members cannot post. Threads bring moderation and
-- minor-safety obligations that are a product decision, not a feature to slip
-- in through the back of a group page.

-- ---------------------------------------------------------------------------
-- 1. Announcements a group leader writes
-- ---------------------------------------------------------------------------
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS group_id uuid REFERENCES public.groups(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_announcements_group
  ON public.announcements (group_id) WHERE group_id IS NOT NULL;

-- The shape a leader-written announcement must have. Written once here and
-- used by all three policies below, so INSERT and UPDATE cannot drift apart —
-- which is exactly how a leader would end up able to edit their way to a
-- church-wide broadcast.
CREATE OR REPLACE FUNCTION public.group_announcement_is_well_formed(
  _group_id uuid,
  _audience_type text,
  _audience_group_ids uuid[],
  _audience_roles text[]
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT _group_id IS NOT NULL
     AND _audience_type = 'groups'
     AND _audience_group_ids = ARRAY[_group_id]
     AND coalesce(array_length(_audience_roles, 1), 0) = 0
$$;

-- Leaders write announcements for their own group and nobody else's. Staff
-- policies are untouched: an admin can still do anything to any announcement.
DROP POLICY IF EXISTS "Group leaders write their group's announcements" ON public.announcements;
CREATE POLICY "Group leaders write their group's announcements" ON public.announcements
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_group_leader(group_id, auth.uid())
    AND public.group_announcement_is_well_formed(group_id, audience_type, audience_group_ids, audience_roles)
  );

DROP POLICY IF EXISTS "Group leaders edit their group's announcements" ON public.announcements;
CREATE POLICY "Group leaders edit their group's announcements" ON public.announcements
  FOR UPDATE TO authenticated
  USING (public.is_group_leader(group_id, auth.uid()))
  WITH CHECK (
    public.is_group_leader(group_id, auth.uid())
    AND public.group_announcement_is_well_formed(group_id, audience_type, audience_group_ids, audience_roles)
  );

DROP POLICY IF EXISTS "Group leaders delete their group's announcements" ON public.announcements;
CREATE POLICY "Group leaders delete their group's announcements" ON public.announcements
  FOR DELETE TO authenticated
  USING (public.is_group_leader(group_id, auth.uid()));

-- A leader also has to be able to READ what they posted before it goes live, or
-- they cannot schedule one. The existing audience policy only shows live ones.
DROP POLICY IF EXISTS "Group leaders read their group's announcements" ON public.announcements;
CREATE POLICY "Group leaders read their group's announcements" ON public.announcements
  FOR SELECT TO authenticated
  USING (public.is_group_leader(group_id, auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. Events a group owns
-- ---------------------------------------------------------------------------
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS group_id uuid REFERENCES public.groups(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_events_group
  ON public.events (group_id) WHERE group_id IS NOT NULL;

-- A group's own event is not church news. It stays off the public calendar
-- unless staff publish it, and the group's members can see it regardless —
-- that is the whole point of it belonging to the group.
DROP POLICY IF EXISTS "Group members read their group's events" ON public.events;
CREATE POLICY "Group members read their group's events" ON public.events
  FOR SELECT TO authenticated
  USING (group_id IS NOT NULL AND public.is_group_member(group_id, auth.uid()));

DROP POLICY IF EXISTS "Group leaders insert their group's events" ON public.events;
CREATE POLICY "Group leaders insert their group's events" ON public.events
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_group_leader(group_id, auth.uid())
    -- A group leader cannot put something on the public church calendar, and
    -- cannot dress a group meeting up as a Sunday service.
    AND published = false
    AND coalesce(is_service, false) = false
  );

DROP POLICY IF EXISTS "Group leaders update their group's events" ON public.events;
CREATE POLICY "Group leaders update their group's events" ON public.events
  FOR UPDATE TO authenticated
  USING (public.is_group_leader(group_id, auth.uid()))
  WITH CHECK (
    public.is_group_leader(group_id, auth.uid())
    AND published = false
    AND coalesce(is_service, false) = false
  );

DROP POLICY IF EXISTS "Group leaders delete their group's events" ON public.events;
CREATE POLICY "Group leaders delete their group's events" ON public.events
  FOR DELETE TO authenticated
  USING (public.is_group_leader(group_id, auth.uid()));

-- ---------------------------------------------------------------------------
-- 3. RSVPs
-- ---------------------------------------------------------------------------
-- Deliberately NOT the event_registrations machinery from the ticketing work.
-- That exists for capacity, waitlists, tickets and money. This is "am I coming
-- to small group on Tuesday", and it should cost one tap.
CREATE TABLE IF NOT EXISTS public.event_rsvps (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id   uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  -- Which occurrence, for a repeating event. NULL means the event as a whole.
  occurrence_date date,
  person_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  response   text NOT NULL DEFAULT 'yes' CHECK (response IN ('yes', 'no', 'maybe')),
  -- "I'm bringing two other people." Counted in the headcount, not named.
  guests     integer NOT NULL DEFAULT 0 CHECK (guests >= 0 AND guests <= 20),
  note       text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- One answer per person per occurrence. Changing your mind updates it rather
-- than adding a second answer, which is what doubles a leader's headcount.
CREATE UNIQUE INDEX IF NOT EXISTS idx_event_rsvps_one_per_occurrence
  ON public.event_rsvps (event_id, person_id, occurrence_date)
  WHERE occurrence_date IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_event_rsvps_one_per_event
  ON public.event_rsvps (event_id, person_id)
  WHERE occurrence_date IS NULL;
CREATE INDEX IF NOT EXISTS idx_event_rsvps_event ON public.event_rsvps (event_id);

DROP TRIGGER IF EXISTS touch_event_rsvps ON public.event_rsvps;
CREATE TRIGGER touch_event_rsvps BEFORE UPDATE ON public.event_rsvps
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.event_rsvps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_rsvps FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_rsvps TO authenticated;

-- Your own answer is yours to write, and only for an event you can actually
-- see: no answering an event you were never invited to.
DROP POLICY IF EXISTS "People manage their own RSVP" ON public.event_rsvps;
CREATE POLICY "People manage their own RSVP" ON public.event_rsvps
  FOR ALL TO authenticated
  USING (person_id = auth.uid())
  WITH CHECK (
    person_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = event_id
        AND (e.published = true OR public.is_group_member(e.group_id, auth.uid()))
    )
  );

-- The group sees who is coming. That is the point of an RSVP — it is a list
-- for the person bringing the chairs, not private correspondence.
DROP POLICY IF EXISTS "Group members read their event's RSVPs" ON public.event_rsvps;
CREATE POLICY "Group members read their event's RSVPs" ON public.event_rsvps
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.events e
    WHERE e.id = event_id AND public.is_group_member(e.group_id, auth.uid())
  ));

DROP POLICY IF EXISTS "Staff manage RSVPs" ON public.event_rsvps;
CREATE POLICY "Staff manage RSVPs" ON public.event_rsvps
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid()))
  WITH CHECK (public.is_staff(auth.uid()));

-- A group leader can strike a stale RSVP off their own event's list.
DROP POLICY IF EXISTS "Group leaders clear their event's RSVPs" ON public.event_rsvps;
CREATE POLICY "Group leaders clear their event's RSVPs" ON public.event_rsvps
  FOR DELETE TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.events e
    WHERE e.id = event_id AND public.is_group_leader(e.group_id, auth.uid())
  ));

-- No campus scoping here on purpose: an RSVP is reachable only through an event,
-- and `events` already carries the restrictive campus policy. Scoping the child
-- as well would add a second place for that rule to drift out of step.

COMMENT ON TABLE public.event_rsvps IS
  'Lightweight "am I coming" for group events. Paid and capacity-limited '
  'registration is event_registrations, which is a different thing entirely.';
