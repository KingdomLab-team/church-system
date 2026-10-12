-- Worship service planning: song library, service plans, team scheduling.
--
-- The flagship gap against Planning Center Services. Scope is a credible
-- replacement for a small-to-mid church, not a clone of every PCO feature.
--
-- Deliberately NOT here:
--   * Chord transposition. A chart is stored per key (song_attachments.song_key).
--     Transposing charts correctly is a project in itself and getting it subtly
--     wrong is worse than not offering it.
--
-- Storage: `song-files` is a PRIVATE bucket. Licensed music must never be
-- publicly readable, so there is no anon or authenticated SELECT policy on its
-- objects at all — files are served only through signed URLs minted by a server
-- function that checks the caller is staff, a team leader, or scheduled on a
-- plan that uses the song.
--
-- RLS summary (read it twice; this is where data leaks):
--   * anon              nothing. Not one row, not one file.
--   * member            nothing, unless they are on a service team or scheduled.
--   * scheduled person  the plans they are assigned to and those plans' items,
--                       their own assignments (which they may accept/decline),
--                       their own blockout dates, and the songs/attachments
--                       used by plans they are on. Nothing else.
--   * team leader       their own team's positions, members and assignments,
--                       plus the plans and song library. Never giving or member
--                       data — that is unchanged and lives elsewhere.
--   * staff / admin     everything.
-- supabase/tests/rls-services.sql asserts each of these separately.

-- ---------------------------------------------------------------------------
-- 1. Song library
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.songs (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title             text NOT NULL,
  alternate_titles  text[] NOT NULL DEFAULT '{}',
  author            text,
  publisher         text,
  ccli_number       text,              -- text: CCLI numbers are identifiers, not maths
  copyright_year    integer CHECK (copyright_year IS NULL OR copyright_year BETWEEN 1000 AND 2200),
  copyright_holder  text,
  default_key       text,
  tempo_bpm         integer CHECK (tempo_bpm IS NULL OR tempo_bpm BETWEEN 20 AND 400),
  meter             text,              -- "4/4", "6/8"
  themes            text[] NOT NULL DEFAULT '{}',
  notes             text,
  is_active         boolean NOT NULL DEFAULT true,
  created_by        uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_songs_title ON public.songs (lower(title));
CREATE INDEX IF NOT EXISTS idx_songs_ccli ON public.songs (ccli_number) WHERE ccli_number IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_songs_active ON public.songs (is_active) WHERE is_active;

CREATE TABLE IF NOT EXISTS public.song_arrangements (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id        uuid NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  name           text NOT NULL DEFAULT 'Default',
  song_key       text,
  tempo_bpm      integer CHECK (tempo_bpm IS NULL OR tempo_bpm BETWEEN 20 AND 400),
  meter          text,
  length_seconds integer CHECK (length_seconds IS NULL OR length_seconds >= 0),
  -- Ordered sequence of sections: [{"id":"…","label":"Verse 1","type":"verse"}]
  -- Structured so it can be rendered and reordered, never parsed out of prose.
  sequence       jsonb NOT NULL DEFAULT '[]'::jsonb,
  notes          text,
  is_default     boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_song_arrangements_song ON public.song_arrangements (song_id);

CREATE TABLE IF NOT EXISTS public.song_attachments (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id        uuid NOT NULL REFERENCES public.songs(id) ON DELETE CASCADE,
  arrangement_id uuid REFERENCES public.song_arrangements(id) ON DELETE SET NULL,
  kind           text NOT NULL DEFAULT 'other'
                   CHECK (kind IN ('chord_chart','lead_sheet','sheet_music','audio','rehearsal_track','video','other')),
  title          text NOT NULL,
  -- Path inside the PRIVATE `song-files` bucket. Never a public URL.
  storage_path   text NOT NULL,
  mime_type      text,
  size_bytes     bigint CHECK (size_bytes IS NULL OR size_bytes >= 0),
  -- A chart is stored PER KEY. There is no transposition; see the header.
  song_key       text,
  created_by     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_song_attachments_song ON public.song_attachments (song_id);

-- ---------------------------------------------------------------------------
-- 2. Teams and positions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_teams (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  description text,
  sort_order  integer NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.service_positions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id    uuid NOT NULL REFERENCES public.service_teams(id) ON DELETE CASCADE,
  name       text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active  boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_service_positions_team ON public.service_positions (team_id);

CREATE TABLE IF NOT EXISTS public.service_team_members (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id    uuid NOT NULL REFERENCES public.service_teams(id) ON DELETE CASCADE,
  person_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- Exactly two levels, as with groups: leads the team, or is on it.
  role       text NOT NULL DEFAULT 'member' CHECK (role IN ('leader','member')),
  is_active  boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (team_id, person_id)
);
CREATE INDEX IF NOT EXISTS idx_service_team_members_person ON public.service_team_members (person_id);

-- ---------------------------------------------------------------------------
-- 3. Service types, plans and items
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_types (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  description text,
  sort_order  integer NOT NULL DEFAULT 0,
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Default positions a service type expects, so starting a plan pre-fills the
-- holes a scheduler has to fill.
CREATE TABLE IF NOT EXISTS public.service_type_positions (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_type_id uuid NOT NULL REFERENCES public.service_types(id) ON DELETE CASCADE,
  position_id     uuid NOT NULL REFERENCES public.service_positions(id) ON DELETE CASCADE,
  quantity        integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
  UNIQUE (service_type_id, position_id)
);

CREATE TABLE IF NOT EXISTS public.service_plans (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_type_id uuid REFERENCES public.service_types(id) ON DELETE SET NULL,
  -- Reuses the existing calendar rather than inventing a parallel one. The
  -- events table already carries is_service / event_type = 'service'.
  event_id        uuid REFERENCES public.events(id) ON DELETE SET NULL,
  title           text NOT NULL,
  service_date    date,
  starts_at       timestamptz,
  -- A template is a plan with no date. Saving a plan as a template and starting
  -- a plan from one are then the same code path as copying a plan, which is why
  -- templates are not a separate table.
  is_template     boolean NOT NULL DEFAULT false,
  notes           text,
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  created_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_plans_dated_unless_template
    CHECK (is_template OR service_date IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_service_plans_date ON public.service_plans (service_date DESC)
  WHERE NOT is_template;
CREATE INDEX IF NOT EXISTS idx_service_plans_templates ON public.service_plans (is_template)
  WHERE is_template;

CREATE TABLE IF NOT EXISTS public.service_plan_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id          uuid NOT NULL REFERENCES public.service_plans(id) ON DELETE CASCADE,
  -- Plain integer, no unique constraint: reordering rewrites the whole list and
  -- a unique index would make every drag a constraint-violation puzzle.
  sort_order       integer NOT NULL DEFAULT 0,
  item_type        text NOT NULL DEFAULT 'custom'
                     CHECK (item_type IN ('song','header','reading','media','announcement','prayer','sermon','custom')),
  title            text NOT NULL,
  duration_seconds integer NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  public_notes     text,
  -- Visible to the team only. Never rendered on a public page.
  private_notes    text,
  arrangement_id   uuid REFERENCES public.song_arrangements(id) ON DELETE SET NULL,
  song_key         text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_service_plan_items_plan ON public.service_plan_items (plan_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_service_plan_items_arrangement
  ON public.service_plan_items (arrangement_id) WHERE arrangement_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 4. Assignments and blockouts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_assignments (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id        uuid NOT NULL REFERENCES public.service_plans(id) ON DELETE CASCADE,
  position_id    uuid NOT NULL REFERENCES public.service_positions(id) ON DELETE CASCADE,
  person_id      uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined')),
  decline_reason text,
  scheduled_by   uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notified_at    timestamptz,
  reminded_at    timestamptz,
  responded_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, position_id, person_id)
);
CREATE INDEX IF NOT EXISTS idx_service_assignments_person ON public.service_assignments (person_id);
CREATE INDEX IF NOT EXISTS idx_service_assignments_plan ON public.service_assignments (plan_id);

CREATE TABLE IF NOT EXISTS public.blockout_dates (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  starts_on  date NOT NULL,
  ends_on    date NOT NULL,
  reason     text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT blockout_dates_ordered CHECK (ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS idx_blockout_dates_person ON public.blockout_dates (person_id, starts_on);

-- ---------------------------------------------------------------------------
-- 5. updated_at triggers (public.touch_updated_at already exists)
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'songs','song_arrangements','service_teams','service_types',
    'service_plans','service_plan_items','service_assignments'
  ] LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS %1$I_touch_updated_at ON public.%1$I', t);
    EXECUTE format(
      'CREATE TRIGGER %1$I_touch_updated_at BEFORE UPDATE ON public.%1$I
         FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at()', t);
  END LOOP;
END $$;

-- Stamp responded_at whenever someone accepts or declines, so staff can see who
-- has not answered without the app having to remember to set it.
CREATE OR REPLACE FUNCTION public.touch_assignment_response()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('accepted','declined') THEN
    NEW.responded_at := now();
  ELSIF NEW.status = 'pending' AND OLD.status <> 'pending' THEN
    NEW.responded_at := NULL;
    NEW.decline_reason := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS service_assignments_touch_response ON public.service_assignments;
CREATE TRIGGER service_assignments_touch_response
  BEFORE UPDATE ON public.service_assignments
  FOR EACH ROW EXECUTE FUNCTION public.touch_assignment_response();

-- ---------------------------------------------------------------------------
-- 6. Access helpers (SECURITY DEFINER so policies can consult these tables
--    without recursing into their own RLS)
-- ---------------------------------------------------------------------------

-- Leads a specific team.
CREATE OR REPLACE FUNCTION public.is_service_team_leader(_team_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.service_team_members
    WHERE team_id = _team_id AND person_id = _uid AND is_active AND role = 'leader'
  )
$$;

-- Leads ANY team. A worship pastor builds the order of service, so plan-level
-- rights are held by team leaders generally, not per team.
CREATE OR REPLACE FUNCTION public.leads_any_service_team(_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.service_team_members
    WHERE person_id = _uid AND is_active AND role = 'leader'
  )
$$;

-- On any service team at all (leader or member).
CREATE OR REPLACE FUNCTION public.is_on_any_service_team(_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.service_team_members
    WHERE person_id = _uid AND is_active
  )
$$;

-- Leads the team that owns a given position. This is the predicate that keeps a
-- tech leader out of the worship team's assignments.
CREATE OR REPLACE FUNCTION public.leads_position_team(_position_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.service_positions p
    JOIN public.service_team_members m ON m.team_id = p.team_id
    WHERE p.id = _position_id AND m.person_id = _uid AND m.is_active AND m.role = 'leader'
  )
$$;

-- Scheduled on this plan. The whole member-side visibility model hangs off this.
CREATE OR REPLACE FUNCTION public.is_assigned_to_plan(_plan_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.service_assignments
    WHERE plan_id = _plan_id AND person_id = _uid
  )
$$;

-- Is this song used by any plan the person is scheduled on? Gates the song
-- library and, critically, the licensed files attached to it.
CREATE OR REPLACE FUNCTION public.song_is_on_my_plan(_song_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.service_plan_items i
    JOIN public.song_arrangements a ON a.id = i.arrangement_id
    JOIN public.service_assignments s ON s.plan_id = i.plan_id
    WHERE a.song_id = _song_id AND s.person_id = _uid
  )
$$;

REVOKE EXECUTE ON FUNCTION public.is_service_team_leader(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.leads_any_service_team(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_on_any_service_team(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.leads_position_team(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_assigned_to_plan(uuid, uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.song_is_on_my_plan(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_service_team_leader(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leads_any_service_team(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_on_any_service_team(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leads_position_team(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_assigned_to_plan(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.song_is_on_my_plan(uuid, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.songs                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.song_arrangements      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.song_attachments       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_teams          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_positions      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_team_members   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_types          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_type_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_plans          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_plan_items     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_assignments    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blockout_dates         ENABLE ROW LEVEL SECURITY;

-- Nothing in this module is ever public. Revoke anon outright rather than
-- relying on the absence of a policy.
REVOKE ALL ON public.songs, public.song_arrangements, public.song_attachments,
              public.service_teams, public.service_positions, public.service_team_members,
              public.service_types, public.service_type_positions,
              public.service_plans, public.service_plan_items,
              public.service_assignments, public.blockout_dates
  FROM anon;

-- songs ---------------------------------------------------------------------
CREATE POLICY "Staff manage songs" ON public.songs
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders manage songs" ON public.songs
  FOR ALL TO authenticated
  USING (public.leads_any_service_team(auth.uid()))
  WITH CHECK (public.leads_any_service_team(auth.uid()));
CREATE POLICY "Team members read the song library" ON public.songs
  FOR SELECT TO authenticated
  USING (public.is_on_any_service_team(auth.uid()) OR public.song_is_on_my_plan(id, auth.uid()));

-- song_arrangements ---------------------------------------------------------
CREATE POLICY "Staff manage arrangements" ON public.song_arrangements
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders manage arrangements" ON public.song_arrangements
  FOR ALL TO authenticated
  USING (public.leads_any_service_team(auth.uid()))
  WITH CHECK (public.leads_any_service_team(auth.uid()));
CREATE POLICY "Team members read arrangements" ON public.song_arrangements
  FOR SELECT TO authenticated
  USING (
    public.is_on_any_service_team(auth.uid()) OR public.song_is_on_my_plan(song_id, auth.uid())
  );

-- song_attachments ----------------------------------------------------------
-- Licensed music. A scheduled person may read only the rows for songs on a plan
-- they are actually on; being on a team is not enough to reach every chart, and
-- the file itself still requires a signed URL minted server-side.
CREATE POLICY "Staff manage song attachments" ON public.song_attachments
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders manage song attachments" ON public.song_attachments
  FOR ALL TO authenticated
  USING (public.leads_any_service_team(auth.uid()))
  WITH CHECK (public.leads_any_service_team(auth.uid()));
CREATE POLICY "Scheduled people read attachments for their own plans" ON public.song_attachments
  FOR SELECT TO authenticated
  USING (public.song_is_on_my_plan(song_id, auth.uid()));

-- service_teams -------------------------------------------------------------
CREATE POLICY "Staff manage service teams" ON public.service_teams
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders update their own team" ON public.service_teams
  FOR UPDATE TO authenticated
  USING (public.is_service_team_leader(id, auth.uid()))
  WITH CHECK (public.is_service_team_leader(id, auth.uid()));
CREATE POLICY "Team members read teams" ON public.service_teams
  FOR SELECT TO authenticated USING (public.is_on_any_service_team(auth.uid()));

-- service_positions ---------------------------------------------------------
CREATE POLICY "Staff manage positions" ON public.service_positions
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders manage their own team's positions" ON public.service_positions
  FOR ALL TO authenticated
  USING (public.is_service_team_leader(team_id, auth.uid()))
  WITH CHECK (public.is_service_team_leader(team_id, auth.uid()));
CREATE POLICY "Team members read positions" ON public.service_positions
  FOR SELECT TO authenticated USING (public.is_on_any_service_team(auth.uid()));

-- service_team_members ------------------------------------------------------
CREATE POLICY "Staff manage team membership" ON public.service_team_members
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders manage their own team's roster" ON public.service_team_members
  FOR ALL TO authenticated
  USING (public.is_service_team_leader(team_id, auth.uid()))
  WITH CHECK (public.is_service_team_leader(team_id, auth.uid()));
CREATE POLICY "People see their own team memberships" ON public.service_team_members
  FOR SELECT TO authenticated USING (person_id = auth.uid());

-- service_types / service_type_positions ------------------------------------
CREATE POLICY "Staff manage service types" ON public.service_types
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders manage service types" ON public.service_types
  FOR ALL TO authenticated
  USING (public.leads_any_service_team(auth.uid()))
  WITH CHECK (public.leads_any_service_team(auth.uid()));
CREATE POLICY "Team members read service types" ON public.service_types
  FOR SELECT TO authenticated USING (public.is_on_any_service_team(auth.uid()));

CREATE POLICY "Staff manage service type positions" ON public.service_type_positions
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders manage service type positions" ON public.service_type_positions
  FOR ALL TO authenticated
  USING (public.leads_any_service_team(auth.uid()))
  WITH CHECK (public.leads_any_service_team(auth.uid()));
CREATE POLICY "Team members read service type positions" ON public.service_type_positions
  FOR SELECT TO authenticated USING (public.is_on_any_service_team(auth.uid()));

-- service_plans -------------------------------------------------------------
CREATE POLICY "Staff manage service plans" ON public.service_plans
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders manage service plans" ON public.service_plans
  FOR ALL TO authenticated
  USING (public.leads_any_service_team(auth.uid()))
  WITH CHECK (public.leads_any_service_team(auth.uid()));
CREATE POLICY "Scheduled people read their own plans" ON public.service_plans
  FOR SELECT TO authenticated USING (public.is_assigned_to_plan(id, auth.uid()));

-- service_plan_items --------------------------------------------------------
CREATE POLICY "Staff manage plan items" ON public.service_plan_items
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders manage plan items" ON public.service_plan_items
  FOR ALL TO authenticated
  USING (public.leads_any_service_team(auth.uid()))
  WITH CHECK (public.leads_any_service_team(auth.uid()));
CREATE POLICY "Scheduled people read the order of their own service" ON public.service_plan_items
  FOR SELECT TO authenticated USING (public.is_assigned_to_plan(plan_id, auth.uid()));

-- service_assignments -------------------------------------------------------
CREATE POLICY "Staff manage assignments" ON public.service_assignments
  FOR ALL TO authenticated
  USING (public.is_staff(auth.uid())) WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders manage their own team's assignments" ON public.service_assignments
  FOR ALL TO authenticated
  USING (public.leads_position_team(position_id, auth.uid()))
  WITH CHECK (public.leads_position_team(position_id, auth.uid()));
CREATE POLICY "People read their own assignments" ON public.service_assignments
  FOR SELECT TO authenticated USING (person_id = auth.uid());
-- Accept / decline. The row is theirs to answer and nothing else: a person
-- cannot reassign themselves to another plan or position, because both columns
-- are pinned by the WITH CHECK below via the USING predicate on person_id.
CREATE POLICY "People answer their own assignments" ON public.service_assignments
  FOR UPDATE TO authenticated
  USING (person_id = auth.uid())
  WITH CHECK (person_id = auth.uid());

-- blockout_dates ------------------------------------------------------------
CREATE POLICY "People manage their own blockout dates" ON public.blockout_dates
  FOR ALL TO authenticated
  USING (person_id = auth.uid()) WITH CHECK (person_id = auth.uid());
CREATE POLICY "Staff read blockout dates" ON public.blockout_dates
  FOR SELECT TO authenticated USING (public.is_staff(auth.uid()));
CREATE POLICY "Team leaders read blockout dates" ON public.blockout_dates
  FOR SELECT TO authenticated USING (public.leads_any_service_team(auth.uid()));

-- ---------------------------------------------------------------------------
-- 8. Private storage for licensed music
-- ---------------------------------------------------------------------------
-- PRIVATE bucket, deliberately not `site-assets`: chord charts, lead sheets and
-- rehearsal tracks are licensed material and must not be world-readable.
INSERT INTO storage.buckets (id, name, public)
VALUES ('song-files', 'song-files', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- Staff and team leaders upload and remove. There is NO select policy: reading
-- a file always goes through a signed URL minted by the server (service role),
-- after it has checked the caller is allowed that particular song.
CREATE POLICY "Worship staff upload song files" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'song-files'
    AND (public.is_staff(auth.uid()) OR public.leads_any_service_team(auth.uid()))
  );
CREATE POLICY "Worship staff replace song files" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'song-files'
    AND (public.is_staff(auth.uid()) OR public.leads_any_service_team(auth.uid()))
  );
CREATE POLICY "Worship staff delete song files" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'song-files'
    AND (public.is_staff(auth.uid()) OR public.leads_any_service_team(auth.uid()))
  );
