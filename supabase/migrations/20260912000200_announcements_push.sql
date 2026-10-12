-- Announcements (in-app inbox) + Web Push subscriptions + push preferences.
--
-- Announcements are what give people a reason to open the app weekly:
-- staff compose rich-text posts, schedule them, and target everyone, specific
-- groups, or specific roles. Read state is per person. Web Push delivers them
-- to installed apps; each person controls push per category alongside their
-- existing email/SMS preferences.

-- ---------------------------------------------------------------------------
-- 1. Announcements
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.announcements (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title              text NOT NULL,
  body_html          text NOT NULL DEFAULT '',
  publish_at         timestamptz NOT NULL DEFAULT now(),
  expires_at         timestamptz,
  audience_type      text NOT NULL DEFAULT 'everyone' CHECK (audience_type IN ('everyone','groups','roles')),
  audience_group_ids uuid[] NOT NULL DEFAULT '{}',
  audience_roles     text[] NOT NULL DEFAULT '{}',
  created_by         uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  push_sent_at       timestamptz,
  push_sent_count    integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_announcements_publish ON public.announcements(publish_at DESC);

CREATE TRIGGER touch_announcements BEFORE UPDATE ON public.announcements
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.announcement_reads (
  announcement_id uuid NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
  user_id         uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  read_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_announcement_reads_user ON public.announcement_reads(user_id);

ALTER TABLE public.announcements      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcement_reads ENABLE ROW LEVEL SECURITY;

-- Who can see an announcement: live (published, not expired) AND in audience.
--   everyone → anyone, including logged-out app visitors (public browse).
--   groups   → active members of one of the listed groups.
--   roles    → holders of one of the listed app roles.
CREATE OR REPLACE FUNCTION public.can_view_announcement(_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.announcements a
    WHERE a.id = _id
      AND a.publish_at <= now()
      AND (a.expires_at IS NULL OR a.expires_at > now())
      AND (
        a.audience_type = 'everyone'
        OR (a.audience_type = 'groups' AND _uid IS NOT NULL AND EXISTS (
              SELECT 1 FROM public.group_members gm
              WHERE gm.person_id = _uid AND gm.status = 'active'
                AND gm.group_id = ANY (a.audience_group_ids)))
        OR (a.audience_type = 'roles' AND _uid IS NOT NULL AND EXISTS (
              SELECT 1 FROM public.user_roles ur
              WHERE ur.user_id = _uid AND ur.role::text = ANY (a.audience_roles)))
      )
  )
$$;

CREATE POLICY "Audience reads live announcements" ON public.announcements
  FOR SELECT USING (public.can_view_announcement(id, auth.uid()));
CREATE POLICY "Staff manage announcements" ON public.announcements
  FOR ALL USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));

CREATE POLICY "People manage their own read state" ON public.announcement_reads
  FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "Staff read read-state" ON public.announcement_reads
  FOR SELECT USING (public.is_staff(auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. Web Push subscriptions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint      text NOT NULL UNIQUE,
  p256dh        text NOT NULL,
  auth          text NOT NULL,
  user_agent    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_person ON public.push_subscriptions(person_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

-- A person manages only their own rows; the server (service role, bypasses
-- RLS) reads all of them to fan out sends and prune dead endpoints.
CREATE POLICY "People manage their own push subscriptions" ON public.push_subscriptions
  FOR ALL TO authenticated
  USING (person_id = auth.uid()) WITH CHECK (person_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 3. Per-person push preferences by category (next to email/SMS ones)
-- ---------------------------------------------------------------------------
ALTER TABLE public.communication_preferences
  ADD COLUMN IF NOT EXISTS push_all           boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_announcements boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_group_updates boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_serve         boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_checkin       boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS push_staff         boolean NOT NULL DEFAULT true;
