-- Custom fields for contacts and households.
--
-- Churches put background-check dates, pastoral notes, allergies and
-- membership-class dates in here, so visibility is enforced in RLS, not the
-- UI. Definitions carry a visibility level; values inherit it:
--
--   staff            staff (admin / leader) only. The default.
--   member_visible   the member can read the value on their own record.
--   member_editable  the member can read and write it on their own record.
--
-- "Own record" means: a contact whose email matches the member's profile
-- email, or the member's own household. Anonymous users see nothing.
--
-- `entity` is a text discriminator ('contact' | 'household') rather than two
-- tables so groups and events can adopt the same system later by adding a
-- value to the CHECK constraint and a branch to custom_field_entity_is_mine().
-- Values are polymorphic (no FK on entity_id); AFTER DELETE triggers on the
-- parent tables clean them up.

CREATE TABLE IF NOT EXISTS public.custom_field_definitions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity      text NOT NULL CHECK (entity IN ('contact','household')),
  key         text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{0,63}$'),
  label       text NOT NULL CHECK (length(label) BETWEEN 1 AND 80),
  type        text NOT NULL CHECK (type IN (
                'text','long_text','number','date','single_select','multi_select',
                'checkbox','phone','email','url')),
  options     jsonb NOT NULL DEFAULT '[]'::jsonb,   -- string[] for the select types
  help_text   text,
  required    boolean NOT NULL DEFAULT false,
  sort_order  integer NOT NULL DEFAULT 0,
  visibility  text NOT NULL DEFAULT 'staff'
              CHECK (visibility IN ('staff','member_visible','member_editable')),
  archived_at timestamptz,
  created_by  uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (entity, key)
);
CREATE INDEX IF NOT EXISTS idx_custom_field_definitions_entity
  ON public.custom_field_definitions(entity, sort_order) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS public.custom_field_values (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL REFERENCES public.custom_field_definitions(id) ON DELETE CASCADE,
  entity_id     uuid NOT NULL,
  value         jsonb NOT NULL,
  updated_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (definition_id, entity_id)
);
CREATE INDEX IF NOT EXISTS idx_custom_field_values_entity ON public.custom_field_values(entity_id);

DROP TRIGGER IF EXISTS touch_custom_field_definitions ON public.custom_field_definitions;
CREATE TRIGGER touch_custom_field_definitions BEFORE UPDATE ON public.custom_field_definitions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
DROP TRIGGER IF EXISTS touch_custom_field_values ON public.custom_field_values;
CREATE TRIGGER touch_custom_field_values BEFORE UPDATE ON public.custom_field_values
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Orphan cleanup when the parent row goes away.
CREATE OR REPLACE FUNCTION public.custom_field_values_cleanup()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM public.custom_field_values WHERE entity_id = OLD.id;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS custom_field_values_cleanup_contacts ON public.contacts;
CREATE TRIGGER custom_field_values_cleanup_contacts AFTER DELETE ON public.contacts
  FOR EACH ROW EXECUTE FUNCTION public.custom_field_values_cleanup();
DROP TRIGGER IF EXISTS custom_field_values_cleanup_households ON public.households;
CREATE TRIGGER custom_field_values_cleanup_households AFTER DELETE ON public.households
  FOR EACH ROW EXECUTE FUNCTION public.custom_field_values_cleanup();

-- ---------------------------------------------------------------------------
-- Predicates
-- ---------------------------------------------------------------------------
-- Does this entity row belong to the calling member? SECURITY DEFINER so the
-- policy can look at contacts / profiles without those tables' RLS applying.
CREATE OR REPLACE FUNCTION public.custom_field_entity_is_mine(_entity text, _entity_id uuid, _uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT CASE _entity
    WHEN 'contact' THEN EXISTS (
      SELECT 1 FROM public.contacts c
      JOIN public.profiles p ON p.id = _uid
      WHERE c.id = _entity_id
        AND c.email IS NOT NULL AND p.email IS NOT NULL
        AND lower(c.email) = lower(p.email)
        AND p.archived_at IS NULL
    )
    WHEN 'household' THEN EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = _uid AND p.household_id = _entity_id AND p.archived_at IS NULL
    )
    ELSE false
  END
$$;
REVOKE EXECUTE ON FUNCTION public.custom_field_entity_is_mine(text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.custom_field_entity_is_mine(text, uuid, uuid) TO authenticated;

-- Definition lookups used inside the values policies (SECURITY DEFINER so a
-- member's row visibility on definitions cannot recurse into this check).
CREATE OR REPLACE FUNCTION public.custom_field_visibility(_definition_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT visibility FROM public.custom_field_definitions
  WHERE id = _definition_id AND archived_at IS NULL
$$;
CREATE OR REPLACE FUNCTION public.custom_field_entity(_definition_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT entity FROM public.custom_field_definitions WHERE id = _definition_id
$$;
REVOKE EXECUTE ON FUNCTION public.custom_field_visibility(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.custom_field_entity(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.custom_field_visibility(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.custom_field_entity(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.custom_field_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_field_values      ENABLE ROW LEVEL SECURITY;

-- definitions: staff read everything; members read only the definitions of
-- fields they are allowed to see (so the app can label them); admins manage.
CREATE POLICY "Staff read field definitions" ON public.custom_field_definitions
  FOR SELECT USING (public.is_staff(auth.uid()));
CREATE POLICY "Members read member-visible definitions" ON public.custom_field_definitions
  FOR SELECT TO authenticated
  USING (visibility IN ('member_visible','member_editable') AND archived_at IS NULL);
CREATE POLICY "Admins manage field definitions" ON public.custom_field_definitions
  FOR ALL USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- values: staff everything; members see member-visible values on their own
-- record and write member-editable ones. Nothing for anon.
CREATE POLICY "Staff manage field values" ON public.custom_field_values
  FOR ALL USING (public.is_staff(auth.uid()))
  WITH CHECK (public.is_staff(auth.uid()));
CREATE POLICY "Members read own visible values" ON public.custom_field_values
  FOR SELECT TO authenticated
  USING (
    public.custom_field_visibility(definition_id) IN ('member_visible','member_editable')
    AND public.custom_field_entity_is_mine(public.custom_field_entity(definition_id), entity_id, auth.uid())
  );
CREATE POLICY "Members insert own editable values" ON public.custom_field_values
  FOR INSERT TO authenticated
  WITH CHECK (
    public.custom_field_visibility(definition_id) = 'member_editable'
    AND public.custom_field_entity_is_mine(public.custom_field_entity(definition_id), entity_id, auth.uid())
  );
CREATE POLICY "Members update own editable values" ON public.custom_field_values
  FOR UPDATE TO authenticated
  USING (
    public.custom_field_visibility(definition_id) = 'member_editable'
    AND public.custom_field_entity_is_mine(public.custom_field_entity(definition_id), entity_id, auth.uid())
  )
  WITH CHECK (
    public.custom_field_visibility(definition_id) = 'member_editable'
    AND public.custom_field_entity_is_mine(public.custom_field_entity(definition_id), entity_id, auth.uid())
  );
CREATE POLICY "Members clear own editable values" ON public.custom_field_values
  FOR DELETE TO authenticated
  USING (
    public.custom_field_visibility(definition_id) = 'member_editable'
    AND public.custom_field_entity_is_mine(public.custom_field_entity(definition_id), entity_id, auth.uid())
  );

-- Members must not be able to enumerate contacts/households by probing
-- values: the policies above only ever match rows for their own entity.
REVOKE ALL ON public.custom_field_definitions FROM anon;
REVOKE ALL ON public.custom_field_values FROM anon;

-- Keep the realtime publication free of these tables (sensitive data).
