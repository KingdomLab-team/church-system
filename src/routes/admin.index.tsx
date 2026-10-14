import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { getGivingStatus } from "@/utils/giving.functions";
import { getIntegrationStatus, type IntegrationStatus } from "@/utils/integration-status.functions";
import { getBackgroundCheckAlerts } from "@/utils/background-checks.functions";
import { Users, UserPlus, Calendar, Heart, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TEMPLATE_VERSION, BUILD_COMMIT, shortCommit } from "@/lib/version";
import { ALL_RESOURCES_KEYS } from "@/lib/resources";
import { ResourcesPanel } from "@/components/admin/ResourcesPanel";
import { CommunityCard } from "@/components/admin/CommunityCard";
import { COMMUNITY_CARD_HIDDEN_KEY } from "@/config/community";

export const Route = createFileRoute("/admin/")({
  component: Dashboard,
});

function Dashboard() {
  const fetchGivingStatus = useServerFn(getGivingStatus);
  const fetchIntegrationStatus = useServerFn(getIntegrationStatus);
  const [stats, setStats] = useState({ total: 0, members: 0, visitors: 0, recent: 0 });
  const [integ, setInteg] = useState<IntegrationStatus | null>(null);
  const [givingEnabled, setGivingEnabled] = useState(false);
  const [pendingMembership, setPendingMembership] = useState<number>(0);
  const [checkAlerts, setCheckAlerts] = useState<{ expired: number; expiring_30: number } | null>(
    null,
  );
  const [setupNeeded, setSetupNeeded] = useState(false);
  // Whatever the church put in Settings → Training & Resources. Empty by
  // default, in which case the panel renders nothing.
  const [settings, setSettings] = useState<Record<string, string>>({});

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("key, value")
        .in("key", [
          "onboarding.completed",
          "church.name",
          COMMUNITY_CARD_HIDDEN_KEY,
          ...ALL_RESOURCES_KEYS,
        ]);
      const map = Object.fromEntries((data ?? []).map((r) => [r.key, r.value ?? ""]));
      setSetupNeeded(map["onboarding.completed"] !== "true" && !map["church.name"]);
      setSettings(map);
    })();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      const { count } = await supabase
        .from("membership_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "open");
      if (!cancelled) setPendingMembership(count ?? 0);
    };
    void refresh();
    const channel = supabase
      .channel("dashboard-membership-alert")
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
      void supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    // Staff only; editors get a Forbidden error and simply see no banner.
    getBackgroundCheckAlerts()
      .then(setCheckAlerts)
      .catch(() => setCheckAlerts(null));
  }, []);

  useEffect(() => {
    void (async () => {
      const [contactsRes, integRes, givingRes] = await Promise.all([
        supabase.from("contacts").select("contact_type, created_at"),
        fetchIntegrationStatus().catch(() => null),
        fetchGivingStatus().catch(() => ({ enabled: false })),
      ]);
      const data = contactsRes.data;
      if (data) {
        const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
        setStats({
          total: data.length,
          members: data.filter((c) => c.contact_type === "member").length,
          visitors: data.filter((c) => c.contact_type === "visitor").length,
          recent: data.filter((c) => new Date(c.created_at).getTime() > since).length,
        });
      }
      setInteg(integRes);
      setGivingEnabled(Boolean(givingRes?.enabled));
    })();
  }, [fetchGivingStatus, fetchIntegrationStatus]);

  const checklist: { label: string; done: boolean }[] = [
    { label: "Database & auth are live", done: true },
    { label: "Connect Card on the public Visit page creates contacts automatically", done: true },
    { label: "Add Twilio credentials in Settings to enable SMS", done: !!integ?.twilio },
    {
      label: "Add your Resend API key in Settings to turn on email",
      done: !!integ?.resend,
    },
    { label: "Add Stripe keys to enable online giving", done: givingEnabled },
    { label: "Add YouTube channel ID to auto-sync sermons", done: !!integ?.youtube },
  ];

  const cards = [
    { icon: Users, label: "Total Contacts", value: stats.total, accent: "text-primary" },
    { icon: UserPlus, label: "New This Week", value: stats.recent, accent: "text-gold" },
    { icon: Heart, label: "Members", value: stats.members, accent: "text-primary" },
    { icon: Calendar, label: "Visitors", value: stats.visitors, accent: "text-gold" },
  ];

  return (
    <div className="p-6 md:p-10">
      <div>
        <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Admin</div>
        <h1 className="mt-2 font-display text-4xl text-primary">Dashboard</h1>
        <p className="mt-2 text-muted-foreground">Overview of church engagement and activity.</p>
      </div>

      {setupNeeded && (
        <div className="mt-6 flex flex-col gap-3 rounded-xl border border-gold/40 bg-gold/10 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="font-display text-lg text-primary">Finish setting up your church</div>
            <p className="text-sm text-muted-foreground">
              Add your church name, contact details, service times, and online presence — it flows
              across your whole site automatically.
            </p>
          </div>
          <Button asChild variant="hero" className="shrink-0">
            <Link to="/onboarding">Start setup</Link>
          </Button>
        </div>
      )}

      {checkAlerts && checkAlerts.expired + checkAlerts.expiring_30 > 0 && (
        <div className="mt-6 flex flex-col gap-3 rounded-xl border border-gold/40 bg-gold/10 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="font-display text-lg text-primary">
              {checkAlerts.expired > 0 &&
                `${checkAlerts.expired} background check${checkAlerts.expired === 1 ? "" : "s"} expired`}
              {checkAlerts.expired > 0 && checkAlerts.expiring_30 > 0 && ", "}
              {checkAlerts.expiring_30 > 0 && `${checkAlerts.expiring_30} expiring within 30 days`}
            </div>
            <p className="text-sm text-muted-foreground">
              People with a lapsed clearance cannot sign up for roles with children until it is
              renewed.
            </p>
          </div>
          <Button asChild variant="outline" className="shrink-0">
            <Link to="/admin/background-checks">Review</Link>
          </Button>
        </div>
      )}

      {pendingMembership > 0 && (
        <div className="mt-6 flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-destructive text-destructive-foreground animate-pulse">
              <UserCheck className="h-5 w-5" />
            </span>
            <div>
              <div className="font-display text-lg text-primary">
                {pendingMembership} new membership request{pendingMembership === 1 ? "" : "s"}{" "}
                awaiting review
              </div>
              <p className="text-sm text-muted-foreground">
                Someone signed up through the portal and needs to be certified or marked interested.
              </p>
            </div>
          </div>
          <Button asChild variant="destructive" className="shrink-0">
            <Link to="/admin/membership">Review now</Link>
          </Button>
        </div>
      )}

      <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-border bg-card p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <c.icon className={`h-5 w-5 ${c.accent}`} />
              <span className="text-xs text-muted-foreground">{c.label}</span>
            </div>
            <div className="mt-4 font-display text-4xl text-primary">{c.value}</div>
          </div>
        ))}
      </div>

      <div className="mt-12 grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6">
          <h2 className="font-display text-xl text-primary">Getting Started</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {checklist.map((item) => (
              <li
                key={item.label}
                className={item.done ? "text-muted-foreground/60" : "text-muted-foreground"}
              >
                <span className={item.done ? "text-primary" : "text-gold"}>
                  {item.done ? "✓" : "→"}
                </span>{" "}
                {item.done ? (
                  item.label
                ) : (
                  <Link to="/admin/settings" className="hover:text-primary hover:underline">
                    {item.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-border bg-card p-6">
          <h2 className="font-display text-xl text-primary">About this build</h2>
          <p className="mt-3 text-sm text-muted-foreground">
            Public website, authentication with role-based access, CRM with public connect-card
            intake, SMS &amp; email campaigns, YouTube sermon sync, the church app, forms,
            workflows, and the admin shell are live. Configure remaining integrations in Settings.
          </p>
          <p className="mt-3 font-mono text-xs text-muted-foreground">
            Template {TEMPLATE_VERSION} · build {shortCommit(BUILD_COMMIT)} ·{" "}
            <Link to="/admin/settings" className="underline">
              Ownership &amp; updates
            </Link>{" "}
            ·{" "}
            <Link to="/admin/reports" className="underline">
              Reports
            </Link>
          </p>
        </div>
      </div>

      <div className="mt-6 space-y-6">
        <ResourcesPanel settings={settings} />
        <CommunityCard
          settings={settings}
          onHidden={() => setSettings((s) => ({ ...s, [COMMUNITY_CARD_HIDDEN_KEY]: "true" }))}
        />
      </div>
    </div>
  );
}
