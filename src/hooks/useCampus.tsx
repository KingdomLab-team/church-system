import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ALL_CAMPUSES,
  CAMPUS_STORAGE_KEY,
  campusById,
  canSelectAll,
  filterByCampus,
  multiSiteIsLive,
  resolveSelection,
  rowInCampus,
  selectableCampuses,
  type Campus,
  type CampusScoped,
  type CampusSelection,
} from "@/lib/campuses";
import { useFeatures } from "@/hooks/useFeatures";
import { useAuth } from "@/hooks/useAuth";
import { getMyCampusScope, listCampuses } from "@/utils/campuses.functions";

// The campus the admin console is currently looking at.
//
// EVERYTHING here collapses to nothing when multi-site is off: `live` is false,
// `filter` is the identity function, and the switcher renders null. That is the
// flag-off guarantee, and it lives in one place so no screen has to remember it.

interface CampusContextValue {
  /** Is multi-site actually in play (flag on AND more than one campus)? */
  live: boolean;
  campuses: Campus[];
  /** Only the campuses this person may choose between. */
  selectable: Campus[];
  selection: CampusSelection;
  setSelection: (next: CampusSelection) => void;
  /** The chosen campus, or null when viewing all of them. */
  campus: Campus | null;
  /** May this person choose "All campuses"? */
  canSelectAll: boolean;
  /** Filter any list of campus-scoped rows to the current selection. */
  filter: <T extends CampusScoped>(rows: T[]) => T[];
  /** The same rule for a single row. */
  includes: (row: CampusScoped) => boolean;
  /** The campus a newly-created row should get, or null for church-wide. */
  defaultCampusId: string | null;
}

const CampusContext = createContext<CampusContextValue | null>(null);

function readStored(): CampusSelection | null {
  try {
    const raw = localStorage.getItem(CAMPUS_STORAGE_KEY);
    if (!raw || raw === "all") return raw === "all" ? ALL_CAMPUSES : null;
    return { kind: "one", campusId: raw };
  } catch {
    // Private browsing, blocked storage: a forgotten choice is not a failure.
    return null;
  }
}

function writeStored(selection: CampusSelection) {
  try {
    localStorage.setItem(CAMPUS_STORAGE_KEY, selection.kind === "all" ? "all" : selection.campusId);
  } catch {
    // Not remembering the choice is survivable; throwing is not.
  }
}

export function CampusProvider({ children }: { children: React.ReactNode }) {
  const { multiSite } = useFeatures();
  const { user } = useAuth();
  const [raw, setRaw] = useState<CampusSelection | null>(null);

  // Only ask the server about campuses when the tier is actually on. A church
  // without multi-site makes no extra request at all.
  const campusQuery = useQuery({
    queryKey: ["campuses"],
    queryFn: () => listCampuses(),
    enabled: multiSite,
    staleTime: 5 * 60_000,
  });
  const scopeQuery = useQuery({
    queryKey: ["campus-scope", user?.id ?? null],
    queryFn: () => getMyCampusScope(),
    enabled: multiSite && Boolean(user),
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    setRaw(readStored());
  }, []);

  const campuses = useMemo(() => campusQuery.data?.campuses ?? [], [campusQuery.data]);
  const scope = useMemo(() => ({ campusIds: scopeQuery.data?.campusIds ?? [] }), [scopeQuery.data]);
  const live = multiSiteIsLive(multiSite, campuses);

  // Resolves a stale or now-forbidden remembered choice back to something valid.
  const selection = useMemo(
    () => (live ? resolveSelection(raw, campuses, scope) : ALL_CAMPUSES),
    [live, raw, campuses, scope],
  );

  const setSelection = useCallback((next: CampusSelection) => {
    setRaw(next);
    writeStored(next);
  }, []);

  const value = useMemo<CampusContextValue>(() => {
    const filter = <T extends CampusScoped>(rows: T[]) => filterByCampus(rows, selection, live);
    return {
      live,
      campuses,
      selectable: live ? selectableCampuses(campuses, scope) : [],
      selection,
      setSelection,
      campus: selection.kind === "one" ? campusById(campuses, selection.campusId) : null,
      canSelectAll: canSelectAll(scope),
      filter,
      includes: (row: CampusScoped) => rowInCampus(row, selection, live),
      // A new row made while looking at one campus belongs to that campus;
      // made while looking at all of them, it is church-wide.
      defaultCampusId: live && selection.kind === "one" ? selection.campusId : null,
    };
  }, [live, campuses, scope, selection, setSelection]);

  return <CampusContext.Provider value={value}>{children}</CampusContext.Provider>;
}

const OFF: CampusContextValue = {
  live: false,
  campuses: [],
  selectable: [],
  selection: ALL_CAMPUSES,
  setSelection: () => {},
  campus: null,
  canSelectAll: true,
  filter: (rows) => rows,
  includes: () => true,
  defaultCampusId: null,
};

/**
 * The current campus selection. Safe to call anywhere: outside a provider, or
 * with multi-site off, it returns a value that filters nothing — so a screen
 * can call `filter()` unconditionally and behave identically either way.
 */
export function useCampus(): CampusContextValue {
  return useContext(CampusContext) ?? OFF;
}
