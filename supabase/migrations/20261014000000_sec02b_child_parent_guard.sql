-- SEC-02b: a parent link is a key to a child. Guard its columns, not just its row.
--
-- child_parents had the two mistakes this audit kept finding:
--
--   "Parent confirms own row" (UPDATE) proves the row is yours and then lets
--   you write ANY column. A real parent holding a link to their own child could
--   set child_id to somebody else's child and status to 'confirmed'. A confirmed
--   link is what mobile check-in and the child-photo endpoint trust, so that
--   reached any child in the church: pre-check-in, photo, allergies, birthday.
--
--   "Household creates parent links" (INSERT) checks the child is in your
--   verified household and says nothing about status, so a link naming
--   SOMEBODY ELSE could be created already confirmed, with no say from them.
--
-- The rule now, for anyone who is not staff:
--   - child_id, parent_id and requested_by never change after insert.
--   - status moves only pending -> confirmed, and only by the parent the row
--     names. A denied link stays denied.
--   - a new link naming somebody else always starts pending.
-- Staff and server-side (service role) writes are unrestricted: correcting a
-- wrong link is the office's job, and the server functions already check.
--
-- Raises rather than silently reverting (unlike the profiles guard). A profile
-- form posts every field, so reverting is kinder there; nothing in the app
-- edits these columns through PostgREST, so a write that reaches here is
-- either a bug or an attack, and both should be loud.

CREATE OR REPLACE FUNCTION public.child_parents_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Service role / no auth context: server-side flows, which do their own checks.
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF public.is_staff(auth.uid()) OR public.is_superadmin(auth.uid()) THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    -- Naming yourself is fine: the insert policy already proved the child is in
    -- your confirmed household. Naming somebody else needs their confirmation.
    IF NEW.parent_id IS DISTINCT FROM auth.uid() THEN
      NEW.status := 'pending';
      NEW.confirmed_by := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.child_id IS DISTINCT FROM OLD.child_id
     OR NEW.parent_id IS DISTINCT FROM OLD.parent_id
     OR NEW.requested_by IS DISTINCT FROM OLD.requested_by THEN
    RAISE EXCEPTION 'child_parents: only staff can change who a link is for'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (OLD.status = 'pending' AND NEW.status = 'confirmed') THEN
      RAISE EXCEPTION 'child_parents: a link can only be confirmed from pending'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    NEW.confirmed_by := auth.uid();
  ELSIF NEW.confirmed_by IS DISTINCT FROM OLD.confirmed_by THEN
    NEW.confirmed_by := OLD.confirmed_by;
  END IF;

  RETURN NEW;
END;
$$;

-- Trigger functions are not API surface (SEC-01 swept these by return type;
-- repeated here so this file stands on its own).
REVOKE EXECUTE ON FUNCTION public.child_parents_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_child_parents_guard ON public.child_parents;
CREATE TRIGGER trg_child_parents_guard
  BEFORE INSERT OR UPDATE ON public.child_parents
  FOR EACH ROW EXECUTE FUNCTION public.child_parents_guard();

COMMENT ON FUNCTION public.child_parents_guard() IS
  'SEC-02b. Non-staff cannot repoint a parent link at another child or person, '
  'cannot revive a denied link, and cannot create a confirmed link naming '
  'somebody else. A confirmed link grants check-in and photo access to a child.';
