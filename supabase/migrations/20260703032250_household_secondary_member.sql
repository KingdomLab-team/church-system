alter table public.households
  add column if not exists secondary_member_id uuid null
  references public.household_members(id) on delete set null;

comment on column public.households.secondary_member_id is
  'Optional secondary contact for the household (e.g. spouse). Primary is primary_member_id.';

-- Extend the label recompute (runs on every member insert/update/delete via
-- trg_household_members_after_change) to also drop a secondary contact that
-- no longer belongs to this household, e.g. after a reassign or merge.
CREATE OR REPLACE FUNCTION public.recompute_household_label(p_household uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_primary uuid;
  v_last text;
  v_first text;
BEGIN
  IF p_household IS NULL THEN RETURN; END IF;

  SELECT id, last_name, first_name
    INTO v_primary, v_last, v_first
  FROM public.household_members
  WHERE household_id = p_household
  ORDER BY is_primary DESC, (member_kind = 'adult') DESC, created_at ASC
  LIMIT 1;

  UPDATE public.households h
  SET primary_member_id = v_primary,
      sort_name = CASE
        WHEN v_primary IS NULL THEN NULL
        ELSE lower(trim(coalesce(v_last,'') || ', ' || coalesce(v_first,'')))
      END,
      secondary_member_id = CASE
        WHEN h.secondary_member_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.household_members m
          WHERE m.id = h.secondary_member_id AND m.household_id = p_household
        ) THEN NULL
        ELSE h.secondary_member_id
      END,
      updated_at = now()
  WHERE h.id = p_household;
END;
$$;
