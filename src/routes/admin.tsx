import { createFileRoute, Link, useNavigate, Outlet, useLocation } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import {
  Baby,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  ExternalLink,
  FileText,
  HandHelping,
  Heart,
  HeartHandshake,
  Home,
  Import,
  LayoutDashboard,
  LogOut,
  Mail,
  Megaphone,
  MessageSquare,
  Music,
  Music4,
  Puzzle,
  QrCode,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Smartphone,
  Sparkles,
  UserCheck,
  UserSquare2,
  Users,
  Workflow,
} from "lucide-react";
import { AdminAssistantWidget } from "@/components/admin/AdminAssistantWidget";
import { useServerFn } from "@tanstack/react-start";
import { unansweredSmsCount } from "@/utils/sms.functions";
import { churchConfig } from "@/config/church.config";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { useFeatures } from "@/hooks/useFeatures";
import { CampusSwitcher } from "@/components/admin/CampusSwitcher";
import { NOINDEX } from "@/lib/seo";
import { customizations } from "@/custom";
import { listPendingHouseholdLinks } from "@/utils/household-verification.functions";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin" }, NOINDEX] }),
  component: AdminLayout,
});

// `editorOk` marks surfaces a locked-down Church Editor may use. Editors see
// only public-facing content management — never CRM, giving, check-in,
// communications, user roles, or integration secrets.
//
// `websiteOk` marks surfaces a website-only install (CRM product area off) still
// needs for its ADMINS/OWNERS — e.g. User Management, so the owner can invite
// staff and grant access — but which a plain Editor must NOT see. (Editors only
// ever get `editorOk` surfaces; `websiteOk` is strictly broader and admin-gated.)
type Item = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
  badgeKey?: "checkin" | "sms" | "membership" | "householdLinks";
  editorOk?: boolean;
  websiteOk?: boolean;
  /**
   * Runtime feature flag this surface belongs to. When the flag is off the item
   * disappears from the nav AND from `allowedRoutes`, so the route guard and
   * the nav can never disagree about whether the module exists.
   */
  featureKey?: "services";
};
type Group = { id: string; label: string; icon: typeof LayoutDashboard; items: Item[] };

const topLinks: Item[] = [{ to: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true }];

const groups: Group[] = [
  {
    id: "ministry",
    label: "Ministry Operations",
    icon: LayoutDashboard,
    items: [
      { to: "/admin/checkin", label: "Children's Check-In", icon: Baby, badgeKey: "checkin" },
      { to: "/admin/checkin/overrides", label: "Check-In Override Log", icon: ShieldAlert },
      { to: "/admin/contacts", label: "CRM Contacts", icon: Users },
      { to: "/admin/households", label: "Households", icon: Home },
      {
        to: "/admin/household-links",
        label: "Household Links",
        icon: ShieldQuestion,
        badgeKey: "householdLinks",
      },
      { to: "/admin/groups", label: "Groups", icon: Users },
      { to: "/admin/workflows", label: "Workflows", icon: Workflow },
      {
        to: "/admin/membership",
        label: "Membership Requests",
        icon: UserCheck,
        badgeKey: "membership",
      },
      { to: "/admin/requests", label: "Prayer & Assistance", icon: HeartHandshake },
      { to: "/admin/giving", label: "Giving", icon: Heart },
      { to: "/admin/people", label: "Leadership & Staff", icon: UserSquare2, editorOk: true },
      { to: "/admin/volunteer", label: "Volunteer Slots", icon: HandHelping },
      { to: "/admin/services", label: "Services", icon: Music, featureKey: "services" },
      { to: "/admin/songs", label: "Song Library", icon: Music4, featureKey: "services" },
      { to: "/admin/background-checks", label: "Background Checks", icon: ShieldCheck },
      { to: "/admin/qr", label: "QR Codes", icon: QrCode },
      { to: "/admin/import", label: "Import (Planning Center)", icon: Import },
      { to: "/admin/attendance", label: "Attendance", icon: ClipboardList },
      { to: "/admin/reports", label: "Reports", icon: BarChart3 },
    ],
  },
  {
    id: "calendars",
    label: "Calendars",
    icon: CalendarDays,
    items: [
      { to: "/admin/calendar", label: "Master Calendar", icon: CalendarDays, editorOk: true },
      { to: "/admin/events", label: "Events", icon: Calendar, editorOk: true },
      { to: "/admin/facilities", label: "Facility Rentals", icon: Building2 },
      { to: "/admin/sunday-school", label: "Sunday School", icon: BookOpen, editorOk: true },
      { to: "/admin/programs", label: "Missions & Ministries", icon: Sparkles, editorOk: true },
    ],
  },
  {
    id: "comms",
    label: "Communications",
    icon: MessageSquare,
    items: [
      { to: "/admin/announcements", label: "Announcements", icon: Megaphone },
      { to: "/admin/forms", label: "Forms", icon: FileText },
      { to: "/admin/email", label: "Email Center", icon: Mail },
      { to: "/admin/sms", label: "SMS Center", icon: MessageSquare, badgeKey: "sms" },
      { to: "/admin/sermons", label: "Sermons", icon: BookOpen, editorOk: true },
      ...(churchConfig.features.sermonContent
        ? [{ to: "/admin/sermon-content", label: "Sermon Content", icon: Sparkles } as Item]
        : []),
    ],
  },
];

// This church's own links (src/custom/index.ts) get their own group.
const customGroup: Group | null = customizations.adminNavItems?.length
  ? {
      id: "custom",
      label: customizations.adminNavLabel ?? "Custom",
      icon: Puzzle,
      items: customizations.adminNavItems.map((i) => ({
        to: i.to,
        label: i.label,
        icon: i.icon,
        editorOk: i.editorOk,
        websiteOk: i.websiteOk,
      })),
    }
  : null;
const allGroups: Group[] = customGroup ? [...groups, customGroup] : groups;

const bottomLinks: Item[] = [
  { to: "/admin/app", label: "Church App", icon: Smartphone },
  { to: "/admin/users", label: "User Management", icon: ShieldCheck, websiteOk: true },
  { to: "/admin/settings", label: "Settings", icon: Settings, editorOk: true },
];

function AdminLayout() {
  const { user, loading, isStaff, canEditContent, signOut } = useAuth();
  const church = useChurchSettings();
  const { crm, services } = useFeatures();
  const navigate = useNavigate();
  const location = useLocation();
  // Editors-only (no admin/leader): show a content-only console.
  const editorOnly = canEditContent && !isStaff;
  // Offer "claim owner access" on the no-access screen only while the site
  // genuinely has no owner. The claim itself is locked server-side (SEC-05);
  // this just stops pointing members at a door that is already shut.
  const [ownerUnclaimed, setOwnerUnclaimed] = useState(false);
  useEffect(() => {
    if (loading || !user || isStaff || canEditContent) return;
    void supabase.rpc("owner_unclaimed").then(({ data }) => setOwnerUnclaimed(data === true));
  }, [loading, user, isStaff, canEditContent]);
  // When the CRM product area is off (website-only install), even staff/owners
  // are scoped to the website-content surfaces. Settings stays available so
  // branding + site content remain editable.
  const contentOnly = editorOnly || !crm;
  // Single source of truth for which surfaces a given user+plan may see:
  //  - Editors: `editorOk` only (strict content).
  //  - Website-only staff/owners (CRM off): `editorOk` + `websiteOk` (content
  //    plus the admin essentials a website-only owner still needs).
  //  - Full CRM: everything.
  const itemVisible = useCallback(
    (i: Item) => {
      if (i.featureKey === "services" && !services) return false;
      if (editorOnly) return !!i.editorOk;
      if (!crm) return !!i.editorOk || !!i.websiteOk;
      return true;
    },
    [editorOnly, crm, services],
  );
  const visibleTopLinks = topLinks.filter(itemVisible);
  const visibleGroups = allGroups
    .map((g) => ({ ...g, items: g.items.filter(itemVisible) }))
    .filter((g) => g.items.length > 0);
  const visibleBottomLinks = bottomLinks.filter(itemVisible);
  // Routes the current console may reach — derived from the same visibility
  // predicate so the nav and the route guard never drift. Any /admin route not
  // in here is redirected away when the console is content-only.
  const allowedRoutes = useMemo(() => {
    const tos: string[] = [];
    const add = (i: Item) => {
      if (itemVisible(i)) tos.push(i.to);
    };
    topLinks.forEach(add);
    allGroups.forEach((g) => g.items.forEach(add));
    bottomLinks.forEach(add);
    return tos;
  }, [itemVisible]);
  const [checkinCount, setCheckinCount] = useState<number>(0);
  const [smsCount, setSmsCount] = useState<number>(0);
  const [membershipCount, setMembershipCount] = useState<number>(0);
  const [householdLinkCount, setHouseholdLinkCount] = useState<number>(0);
  const fetchUnansweredSms = useServerFn(unansweredSmsCount);
  const fetchPendingHouseholdLinks = useServerFn(listPendingHouseholdLinks);

  const initialOpen = useMemo(() => {
    const o: Record<string, boolean> = {};
    for (const g of allGroups) {
      o[g.id] = g.items.some(
        (i) => location.pathname === i.to || location.pathname.startsWith(i.to + "/"),
      );
    }
    return o;
  }, []); // initial only
  const [open, setOpen] = useState<Record<string, boolean>>(initialOpen);

  useEffect(() => {
    setOpen((prev) => {
      const next = { ...prev };
      for (const g of allGroups) {
        if (
          g.items.some(
            (i) => location.pathname === i.to || location.pathname.startsWith(i.to + "/"),
          )
        ) {
          next[g.id] = true;
        }
      }
      return next;
    });
  }, [location.pathname]);

  useEffect(() => {
    if (loading) return;
    if (!user) navigate({ to: "/login" });
  }, [user, loading, navigate]);

  // Content-only console (editor, or CRM product area off): keep navigation
  // scoped to website-content surfaces. Any CRM route — including the dashboard,
  // which reads CRM/membership data — redirects to Settings (always available).
  // This is the route-guard half of the defense-in-depth gate (UI hide above).
  useEffect(() => {
    if (loading || !user) return;
    if (!contentOnly) return;
    const path = location.pathname;
    const isAllowed = allowedRoutes.some((to) => path === to || path.startsWith(to + "/"));
    if (!isAllowed) navigate({ to: "/admin/settings" });
  }, [contentOnly, allowedRoutes, location.pathname, loading, user, navigate]);

  useEffect(() => {
    if (!isStaff) return;
    const fetchCount = async () => {
      const { count } = await supabase
        .from("checkin_sessions")
        .select("id", { count: "exact", head: true })
        .eq("status", "checked_in");
      setCheckinCount(count ?? 0);
    };
    void fetchCount();
    const t = setInterval(fetchCount, 60000);
    return () => clearInterval(t);
  }, [isStaff]);

  useEffect(() => {
    if (!isStaff) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const res = await fetchUnansweredSms();
        if (!cancelled) setSmsCount(res?.count ?? 0);
      } catch {
        /* ignore */
      }
    };
    void refresh();
    const channel = supabase
      .channel("admin-sms-badge")
      .on("postgres_changes", { event: "*", schema: "public", table: "sms_messages" }, () => {
        void refresh();
      })
      .subscribe();
    return () => {
      cancelled = true;
      void supabase.removeChannel(channel);
    };
  }, [isStaff, fetchUnansweredSms]);

  useEffect(() => {
    if (!isStaff) return;
    let cancelled = false;
    const refresh = async () => {
      const { count } = await supabase
        .from("membership_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "open");
      if (!cancelled) setMembershipCount(count ?? 0);
    };
    void refresh();
    const t = setInterval(refresh, 60000);
    const channel = supabase
      .channel("admin-membership-badge")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "membership_requests" },
        () => {
          void refresh();
        },
      )
      .subscribe();
    return () => {
      cancelled = true;
      clearInterval(t);
      void supabase.removeChannel(channel);
    };
  }, [isStaff]);

  // Household links waiting on a person (SEC-02). Counted through the same
  // server function the review screen uses, so the "only households with
  // children" rule is not reimplemented here and cannot drift from it.
  useEffect(() => {
    if (!isStaff) return;
    let cancelled = false;
    const refresh = async () => {
      try {
        const res = await fetchPendingHouseholdLinks();
        if (!cancelled) setHouseholdLinkCount(res.pending.length);
      } catch {
        // A badge is not worth a toast; the screen itself reports failures.
      }
    };
    void refresh();
    const t = setInterval(refresh, 60000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [isStaff, fetchPendingHouseholdLinks]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    const total = smsCount + membershipCount + householdLinkCount;
    document.title = total > 0 ? `(${total}) ${base}` : base;
  }, [smsCount, membershipCount, householdLinkCount, location.pathname]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Loading…
      </div>
    );
  }

  if (!isStaff && !canEditContent) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-md rounded-xl border border-border bg-card p-8 text-center">
          <h1 className="font-display text-2xl text-primary">Staff access only</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            Your account doesn't have admin, leader, or editor access. If you should have access,
            ask another administrator to assign you a role.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <Button asChild variant="outline">
              <Link to="/app">{church.app.name}</Link>
            </Button>
            <Button asChild>
              <Link to="/">Home</Link>
            </Button>
          </div>
          {ownerUnclaimed && (
            <p className="mt-4 text-xs text-muted-foreground">
              Setting up this site for the first time?{" "}
              <Link to="/onboarding" className="text-gold hover:underline">
                Claim owner access →
              </Link>
            </p>
          )}
        </div>
      </div>
    );
  }

  const renderItem = (s: Item, indent = false) => {
    const active = s.exact
      ? location.pathname === s.to
      : location.pathname === s.to || location.pathname.startsWith(s.to + "/");
    const badgeCount =
      s.badgeKey === "checkin"
        ? checkinCount
        : s.badgeKey === "sms"
          ? smsCount
          : s.badgeKey === "membership"
            ? membershipCount
            : s.badgeKey === "householdLinks"
              ? householdLinkCount
              : 0;
    const showBadge = !!s.badgeKey && badgeCount > 0;
    const isAlertBadge =
      s.badgeKey === "sms" || s.badgeKey === "membership" || s.badgeKey === "householdLinks";
    return (
      <Link
        key={s.to}
        to={s.to}
        className={`mb-1 flex items-center gap-3 rounded-md py-2 text-sm transition-colors ${
          indent ? "pl-9 pr-3" : "px-3"
        } ${
          active
            ? "bg-sidebar-accent text-gold"
            : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground"
        }`}
      >
        <s.icon className="h-4 w-4" />
        <span className="flex-1">{s.label}</span>
        {showBadge && (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              isAlertBadge
                ? "bg-destructive text-destructive-foreground animate-pulse"
                : "bg-gold text-gold-foreground"
            }`}
          >
            {badgeCount}
          </span>
        )}
      </Link>
    );
  };

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="hidden w-64 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex">
        <Link to="/" className="flex items-center gap-3 border-b border-sidebar-border px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gold text-gold-foreground font-display">
            {church.initials}
          </div>
          <div>
            <div className="font-display text-base text-sidebar-foreground">{church.shortName}</div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-sidebar-foreground/60">
              {editorOnly ? "Content Console" : "Admin Console"}
            </div>
          </div>
        </Link>
        {/* Renders nothing unless multi-site is live. */}
        <CampusSwitcher />
        <nav className="flex-1 overflow-y-auto p-3">
          {visibleTopLinks.map((s) => renderItem(s))}

          {visibleGroups.map((g) => {
            const isOpen = open[g.id];
            const hasActive = g.items.some(
              (i) => location.pathname === i.to || location.pathname.startsWith(i.to + "/"),
            );
            const groupAlertCount =
              (g.items.some((i) => i.badgeKey === "sms") ? smsCount : 0) +
              (g.items.some((i) => i.badgeKey === "membership") ? membershipCount : 0) +
              (g.items.some((i) => i.badgeKey === "householdLinks") ? householdLinkCount : 0);
            const groupBadge = !isOpen && groupAlertCount > 0;
            return (
              <div key={g.id} className="mb-1">
                <button
                  type="button"
                  onClick={() => setOpen((p) => ({ ...p, [g.id]: !p[g.id] }))}
                  className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors ${
                    hasActive
                      ? "text-gold"
                      : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground"
                  }`}
                >
                  <g.icon className="h-4 w-4" />
                  <span className="flex-1 text-left">{g.label}</span>
                  {groupBadge && (
                    <span className="rounded-full bg-destructive px-2 py-0.5 text-[10px] font-semibold text-destructive-foreground animate-pulse">
                      {groupAlertCount}
                    </span>
                  )}
                  <ChevronDown
                    className={`h-4 w-4 transition-transform ${isOpen ? "" : "-rotate-90"}`}
                  />
                </button>
                {isOpen && <div className="mt-1">{g.items.map((i) => renderItem(i, true))}</div>}
              </div>
            );
          })}

          {visibleBottomLinks.map((s) => renderItem(s))}

          {crm && (
            <Link
              to="/app"
              className="mt-2 flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/80 transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
            >
              <ExternalLink className="h-4 w-4" />
              <span className="flex-1">{church.app.name}</span>
            </Link>
          )}
        </nav>
        <div className="border-t border-sidebar-border p-3">
          <button
            onClick={() => signOut()}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </aside>

      <div className="flex-1 overflow-x-hidden">
        {/* Mobile bar */}
        <div className="border-b border-border bg-background px-4 py-3 md:hidden">
          <div className="overflow-x-auto">
            <div className="flex gap-1">
              {visibleTopLinks.map((s) => (
                <Link
                  key={s.to}
                  to={s.to}
                  className="whitespace-nowrap rounded-md px-3 py-1.5 text-xs hover:bg-accent"
                >
                  {s.label}
                </Link>
              ))}
              {visibleGroups
                .flatMap((g) => g.items)
                .map((s) => (
                  <Link
                    key={s.to}
                    to={s.to}
                    className="whitespace-nowrap rounded-md px-3 py-1.5 text-xs hover:bg-accent"
                  >
                    {s.label}
                  </Link>
                ))}
              {visibleBottomLinks.map((s) => (
                <Link
                  key={s.to}
                  to={s.to}
                  className="whitespace-nowrap rounded-md px-3 py-1.5 text-xs hover:bg-accent"
                >
                  {s.label}
                </Link>
              ))}
              {crm && (
                <Link
                  to="/app"
                  className="whitespace-nowrap rounded-md px-3 py-1.5 text-xs hover:bg-accent"
                >
                  {church.app.name}
                </Link>
              )}
            </div>
          </div>
        </div>
        <Outlet />
      </div>
      <AdminAssistantWidget />
    </div>
  );
}
