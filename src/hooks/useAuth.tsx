import { useEffect, useRef, useState, createContext, useContext, ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { installServerFnAuthFetch } from "@/integrations/supabase/serverfn-auth";
import { toast } from "sonner";

if (typeof window !== "undefined") {
  installServerFnAuthFetch();
}

type Role = "admin" | "leader" | "member" | "superadmin" | "editor";

interface AuthCtx {
  session: Session | null;
  user: User | null;
  roles: Role[];
  loading: boolean;
  isStaff: boolean;
  isAdmin: boolean;
  isSuperadmin: boolean;
  isMember: boolean;
  /** Church Editor: locked-down content access (no admin/secret surfaces). */
  isEditor: boolean;
  /** Mirrors the DB `can_edit_content` helper: admins and editors. */
  canEditContent: boolean;
  affiliation: string | null;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [affiliation, setAffiliation] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Roles load after the session. Until they arrive a staff member looks like
  // a plain member, so every role-gated screen flashed "Staff access only"
  // for a few seconds on a direct page load. `loading` covers both now.
  const [profileLoading, setProfileLoading] = useState(false);
  const loadedUserId = useRef<string | null>(null);

  useEffect(() => {
    // Never let an auth/Supabase failure take down the whole app — the public
    // site must render even if the client can't reach Supabase (or is
    // misconfigured). On failure we simply continue as signed-out.
    let subscription: { unsubscribe: () => void } | undefined;
    try {
      const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
        setSession(sess);
        if (sess?.user) {
          if (loadedUserId.current !== sess.user.id) setProfileLoading(true);
          setTimeout(() => loadProfile(sess.user.id), 0);
        } else {
          loadedUserId.current = null;
          setRoles([]);
          setAffiliation(null);
        }
      });
      subscription = sub.subscription;
      supabase.auth
        .getSession()
        .then(({ data }) => {
          setSession(data.session);
          if (data.session?.user && loadedUserId.current !== data.session.user.id)
            setProfileLoading(true);
          setLoading(false);
          if (data.session?.user) void loadProfile(data.session.user.id);
        })
        .catch((e) => {
          console.error("[auth] Could not load session; continuing signed-out", e);
          setLoading(false);
        });
    } catch (e) {
      console.error("[auth] Supabase unavailable; continuing signed-out", e);
      setLoading(false);
    }
    return () => subscription?.unsubscribe();
  }, []);

  async function loadProfile(userId: string) {
    try {
      await loadProfileInner(userId);
    } finally {
      // Roles for this user are known from here on. Later reloads (the hourly
      // token refresh) happen silently, so an open form is never unmounted.
      loadedUserId.current = userId;
      setProfileLoading(false);
    }
  }

  async function loadProfileInner(userId: string) {
    const [{ data: rolesData }, { data: profileData }] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", userId),
      supabase
        .from("profiles")
        .select("is_suspended, archived_at, affiliation")
        .eq("id", userId)
        .maybeSingle(),
    ]);
    if (profileData?.archived_at || profileData?.is_suspended) {
      toast.error(
        profileData?.archived_at
          ? "This account has been removed. Please contact the church office."
          : "Your account has been suspended. Please contact the church office.",
        // Stays until dismissed: a toast that fades in seconds was the only
        // explanation a suspended person got for being signed out.
        { duration: Infinity },
      );
      await supabase.auth.signOut();
      setRoles([]);
      setAffiliation(null);
      return;
    }
    setRoles((rolesData || []).map((r) => r.role as Role));
    setAffiliation(profileData?.affiliation ?? null);
  }

  const value: AuthCtx = {
    session,
    user: session?.user ?? null,
    roles,
    loading: loading || profileLoading,
    isStaff: roles.includes("admin") || roles.includes("leader"),
    isAdmin: roles.includes("admin"),
    isSuperadmin: roles.includes("superadmin"),
    isEditor: roles.includes("editor"),
    canEditContent: roles.includes("admin") || roles.includes("editor"),
    isMember: affiliation === "member",
    affiliation,
    signOut: async () => {
      await supabase.auth.signOut();
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
