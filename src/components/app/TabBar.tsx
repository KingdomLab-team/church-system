import { Link, useLocation } from "@tanstack/react-router";
import { Home, Users, HandHelping, Heart, Menu } from "lucide-react";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import type { AppSection } from "@/lib/app-settings";
import { customizations } from "@/custom";

export type BuiltInTabId = "home" | "groups" | "serve" | "give" | "more";

export interface AppTab {
  /** Built-in ids, or a custom tab id from src/custom/index.ts. */
  id: BuiltInTabId | (string & {});
  label: string;
  to: string;
  icon: typeof Home;
  /** Hideable section this tab belongs to (Home and More are always shown). */
  section?: AppSection;
}

export const APP_TABS: AppTab[] = [
  { id: "home", label: "Home", to: "/app", icon: Home },
  { id: "groups", label: "Groups", to: "/app/groups", icon: Users, section: "groups" },
  { id: "serve", label: "Serve", to: "/app/serve", icon: HandHelping, section: "serve" },
  { id: "give", label: "Give", to: "/app/give", icon: Heart, section: "give" },
  { id: "more", label: "More", to: "/app/more", icon: Menu },
];

/** Extra tabs this church registered, slotted in before "More". */
const CUSTOM_TABS: AppTab[] = (customizations.appTabs ?? []).map((t) => ({
  id: t.id,
  label: t.label,
  to: t.to,
  icon: t.icon,
}));

/** The routes that "belong" to a tab for highlighting purposes. */
const TAB_PREFIXES: Record<BuiltInTabId, string[]> = {
  home: ["/app", "/app/events", "/app/sermons", "/app/inbox", "/app/checkin", "/app/install"],
  groups: ["/app/groups"],
  serve: ["/app/serve"],
  give: ["/app/give"],
  more: ["/app/more"],
};

export function visibleTabs(hidden: readonly string[]): AppTab[] {
  const builtIn = APP_TABS.filter((t) => !t.section || !hidden.includes(t.section));
  if (CUSTOM_TABS.length === 0) return builtIn;
  const more = builtIn.findIndex((t) => t.id === "more");
  return more < 0
    ? [...builtIn, ...CUSTOM_TABS]
    : [...builtIn.slice(0, more), ...CUSTOM_TABS, ...builtIn.slice(more)];
}

function tabForPath(pathname: string): AppTab["id"] {
  const clean = pathname.replace(/\/$/, "") || "/app";
  for (const t of CUSTOM_TABS) {
    const p = t.to.replace(/\/$/, "");
    if (clean === p || clean.startsWith(p + "/")) return t.id;
  }
  for (const id of ["groups", "serve", "give", "more"] as const) {
    if (TAB_PREFIXES[id].some((p) => clean === p || clean.startsWith(p + "/"))) return id;
  }
  if (TAB_PREFIXES.home.some((p) => clean === p || clean.startsWith(p + "/"))) return "home";
  // Profile, children, giving history, etc. live under More.
  return "more";
}

/**
 * The fixed bottom tab bar: the spine of the app. 44px+ tap targets, safe-area
 * inset padding, and an optional badge (unread announcements) on Home.
 */
export function TabBar({ badges }: { badges?: Partial<Record<BuiltInTabId, number>> }) {
  const church = useChurchSettings();
  const location = useLocation();
  const tabs = visibleTabs(church.app.hiddenSections);
  const active = tabForPath(location.pathname);

  return (
    <nav
      aria-label="App navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto flex max-w-2xl items-stretch">
        {tabs.map((t) => {
          const isActive = active === t.id;
          const count = badges?.[t.id as BuiltInTabId] ?? 0;
          return (
            <li key={t.id} className="min-w-0 flex-1">
              <Link
                to={t.to}
                preload="intent"
                aria-current={isActive ? "page" : undefined}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[11px] font-medium transition-colors ${
                  isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span className="relative">
                  <t.icon className="h-6 w-6" strokeWidth={isActive ? 2.4 : 1.8} />
                  {count > 0 && (
                    <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
                      {count > 99 ? "99+" : count}
                    </span>
                  )}
                </span>
                <span className="truncate">{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
