import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useFeatures } from "@/hooks/useFeatures";
import { churchConfig } from "@/config/church.config";

/**
 * Owner-only "Modules & Plan" panel: live toggles for the two product areas
 * (Website + CRM), written to `app_settings` (`features.*`). Flipping a toggle
 * unlocks/hides a whole area on the next page load — no redeploy. Writes are
 * owner-only (RLS: only super admins can write `features.*`).
 *
 * Current state comes from `useFeatures()` (the runtime-resolved value seeded by
 * the root loader), so it's correct even before any `app_settings` row exists —
 * it falls back to this build's tier preset.
 */
const PAGE_FLAGS: Array<{
  key: keyof ReturnType<typeof useFeatures>["pages"];
  label: string;
  help: string;
}> = [
  { key: "sermons", label: "Sermons", help: "Sermon library + homepage livestream links." },
  { key: "giving", label: "Give", help: "Online giving page and footer link." },
  { key: "missions", label: "Missions", help: "The Missions page under About." },
  { key: "retreats", label: "Retreats", help: "The Retreats page under About." },
  { key: "facilities", label: "Facilities", help: "Facility rentals page under Connect." },
];

export function ModulesCard({ readOnly }: { readOnly?: boolean }) {
  const { user } = useAuth();
  const features = useFeatures();
  // Optimistic local mirror; the context value only refreshes on a full reload.
  const [website, setWebsite] = useState(features.website);
  const [crm, setCrm] = useState(features.crm);
  const [app, setApp] = useState(features.app);
  const [services, setServices] = useState(features.services);
  const [multiSite, setMultiSite] = useState(features.multiSite);
  const [pages, setPages] = useState(features.pages);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  // The build-time tier this clone shipped with (the default before any flip).
  const tier =
    churchConfig.features.crm && churchConfig.features.website
      ? "Full (Website + CRM)"
      : churchConfig.features.website
        ? "Website only"
        : "CRM only";

  async function toggle(key: string, next: boolean, apply: (v: boolean) => void) {
    if (readOnly || !user) return;
    const prev = !next;
    apply(next); // optimistic
    setSavingKey(key);
    const { error } = await supabase
      .from("app_settings")
      .upsert({ key, value: next ? "true" : "false", updated_by: user.id }, { onConflict: "key" });
    setSavingKey(null);
    if (error) {
      apply(prev); // roll back
      toast.error("Could not update modules", { description: error.message });
      return;
    }
    toast.success("Module updated", {
      description: "Reload the app to apply the change across every page.",
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl text-primary">Modules &amp; Plan</CardTitle>
        <p className="mt-1 text-sm text-muted-foreground">
          Turn whole product areas on or off for this site, no redeploy needed. The public website
          and the CRM work independently. This install shipped as:{" "}
          <span className="font-medium text-foreground">{tier}</span>.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start justify-between gap-4 border-t border-border pt-5">
          <div className="flex-1">
            <Label htmlFor="feature-website" className="text-base">
              Public website
            </Label>
            <p className="mt-1 text-sm text-muted-foreground">
              The public marketing site (home, about, sermons, events…). Turn off for a CRM-only
              install where the church keeps an existing site — public pages then redirect to the
              login door.
            </p>
          </div>
          <Switch
            id="feature-website"
            checked={website}
            disabled={readOnly || savingKey !== null}
            onCheckedChange={(c) => toggle("features.website", c, setWebsite)}
          />
        </div>

        <div className="flex items-start justify-between gap-4 border-t border-border pt-5">
          <div className="flex-1">
            <Label htmlFor="feature-crm" className="text-base">
              CRM
            </Label>
            <p className="mt-1 text-sm text-muted-foreground">
              The operational back office: people management, giving, check-in, communications, the
              member portal, and more. Turn off for a website-only install — staff then see only
              branding + site-content tools.
            </p>
          </div>
          <Switch
            id="feature-crm"
            checked={crm}
            disabled={readOnly || savingKey !== null}
            onCheckedChange={(c) => toggle("features.crm", c, setCrm)}
          />
        </div>

        <div className="flex items-start justify-between gap-4 border-t border-border pt-5">
          <div className="flex-1">
            <Label htmlFor="feature-app" className="text-base">
              Church app
            </Label>
            <p className="mt-1 text-sm text-muted-foreground">
              The member-facing app at /app that people add to their phone&apos;s home screen:
              groups, serve, give, check-in, announcements, and push notifications. Included with
              the CRM at no extra cost. Turn off to hide the app and stop serving its install
              manifest.
            </p>
          </div>
          <Switch
            id="feature-app"
            checked={app}
            disabled={readOnly || savingKey !== null || !crm}
            onCheckedChange={(c) => toggle("features.app", c, setApp)}
          />
        </div>

        <div className="flex items-start justify-between gap-4 border-t border-border pt-5">
          <div className="flex-1">
            <Label htmlFor="feature-services" className="text-base">
              Worship service planning
            </Label>
            <p className="mt-1 text-sm text-muted-foreground">
              Song library with keys, arrangements and CCLI numbers; the order of service with
              running times; team scheduling with accept/decline, blockout dates and the
              positions-by-date matrix; rehearsal media; and the CCLI usage report. Turn off to hide
              Admin &rarr; Services and the app&apos;s My Schedule tab.
            </p>
          </div>
          <Switch
            id="feature-services"
            checked={services}
            disabled={readOnly || savingKey !== null || !crm}
            onCheckedChange={(c) => toggle("features.services", c, setServices)}
          />
        </div>

        <div className="flex items-start justify-between gap-4 border-t border-border pt-5">
          <div className="flex-1">
            <Label htmlFor="feature-multisite" className="text-base">
              Multi-site campuses
            </Label>
            <p className="mt-1 text-sm text-muted-foreground">
              For a church with more than one location. Adds a campus switcher and lets events,
              groups, check-in rooms, service plans and giving be attributed to a campus — while
              anything left unmarked stays church-wide. This is a separate tier; with it off,
              nothing about campuses appears anywhere and the product behaves exactly as it does
              now.
            </p>
          </div>
          <Switch
            id="feature-multisite"
            checked={multiSite}
            disabled={readOnly || savingKey !== null || !crm}
            onCheckedChange={(c) => toggle("features.multiSite", c, setMultiSite)}
          />
        </div>

        {!website && !crm && (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
            Both areas are off — only the login + onboarding screens remain reachable. Turn at least
            one back on.
          </div>
        )}

        {website && (
          <div className="border-t border-border pt-5">
            <div className="text-base font-medium">Website pages</div>
            <p className="mt-1 text-sm text-muted-foreground">
              Show or hide individual public pages in the site navigation. Changes apply on the next
              page load.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {PAGE_FLAGS.map((p) => (
                <div
                  key={p.key}
                  className="flex items-start justify-between gap-3 rounded-lg border border-border p-3"
                >
                  <div>
                    <Label htmlFor={`feature-page-${p.key}`}>{p.label}</Label>
                    <p className="mt-0.5 text-xs text-muted-foreground">{p.help}</p>
                  </div>
                  <Switch
                    id={`feature-page-${p.key}`}
                    checked={pages[p.key]}
                    disabled={readOnly || savingKey !== null}
                    onCheckedChange={(c) =>
                      toggle(`features.${p.key}`, c, (v) =>
                        setPages((prev) => ({ ...prev, [p.key]: v })),
                      )
                    }
                  />
                </div>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
