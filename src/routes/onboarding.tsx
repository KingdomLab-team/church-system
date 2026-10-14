import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { BrandingCard } from "@/components/admin/BrandingCard";
import { toast } from "sonner";
import { ShieldCheck, CheckCircle2, ArrowRight } from "lucide-react";
import { NOINDEX } from "@/lib/seo";
import { CHURCH_INFO_SECTIONS, SEO_OG_IMAGE_KEY, SEO_SECTION } from "@/lib/church-fields";
import { ChurchFieldControl } from "@/components/admin/ChurchFieldControl";
import { installEmailWorker } from "@/utils/diagnostics.functions";
import { claimOwnerAccess } from "@/utils/ownership.functions";

export const Route = createFileRoute("/onboarding")({
  head: () => ({ meta: [{ title: "Set up your church" }, NOINDEX] }),
  component: OnboardingPage,
});

// Field definitions are shared with Admin → Settings (Church Info + SEO), so
// everything collected here stays editable later. The share image keeps a
// plain URL field here for speed; Settings offers a proper upload.
const SECTIONS = [
  ...CHURCH_INFO_SECTIONS,
  {
    ...SEO_SECTION,
    fields: [
      ...SEO_SECTION.fields,
      {
        key: SEO_OG_IMAGE_KEY,
        label: "Social share image URL (1200×630)",
        type: "url" as const,
        placeholder: "https://yourchurch.org/og.png",
        help: "You can upload an image instead later in Admin → Settings → Church Info.",
      },
    ],
  },
];

const ALL_KEYS = SECTIONS.flatMap((s) => s.fields.map((f) => f.key));

function OnboardingPage() {
  const { user, loading: authLoading, isSuperadmin, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [values, setValues] = useState<Record<string, string>>({});
  const [unclaimed, setUnclaimed] = useState<boolean | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimedNow, setClaimedNow] = useState(false);
  const [claimCode, setClaimCode] = useState("");
  const [saving, setSaving] = useState(false);

  // Is this instance still unclaimed (no superadmin yet)?
  useEffect(() => {
    void (async () => {
      const { data } = await supabase.rpc("owner_unclaimed");
      setUnclaimed(Boolean(data));
    })();
  }, []);

  // Pull any values already saved (works once the user is admin/superadmin).
  useEffect(() => {
    if (authLoading || !user) return;
    void (async () => {
      const { data } = await supabase.from("app_settings").select("key, value").in("key", ALL_KEYS);
      if (data) {
        const map: Record<string, string> = {};
        for (const row of data) map[row.key] = row.value ?? "";
        setValues((prev) => ({ ...map, ...prev }));
      }
    })();
  }, [authLoading, user, isSuperadmin]);

  // Owner means THIS person holds the owner role. It used to also be true for
  // anyone once the site had an owner, so every signed-in member was told
  // "You have owner access" and shown the settings form.
  const owner = isSuperadmin || claimedNow;
  // Admins may edit church details here as they can in Admin → Settings.
  const canEdit = owner || isAdmin;
  const set = (k: string, v: string) => setValues((p) => ({ ...p, [k]: v }));

  async function claimOwner() {
    if (!user) return;
    setClaiming(true);
    let result: Awaited<ReturnType<typeof claimOwnerAccess>>;
    try {
      result = await claimOwnerAccess({ data: { code: claimCode } });
    } catch (e) {
      result = { ok: false, message: e instanceof Error ? e.message : "Please try again." };
    } finally {
      setClaiming(false);
    }
    if (!result.ok) {
      toast.error("Could not claim owner access", { description: result.message });
      return;
    }
    setClaimCode("");
    setUnclaimed(false);
    setClaimedNow(true);
    // Refresh the session so the new admin/superadmin roles load app-wide.
    await supabase.auth.refreshSession();
    toast.success("You're now the owner of this instance.");
    // Best effort: schedule the email-queue worker now that an admin exists,
    // so the church never has to paste the SQL from ONBOARDING step 5c.
    // Diagnostics reports (and can retry) it if this does not take.
    try {
      await installEmailWorker();
    } catch {
      /* Diagnostics has the retry button */
    }
  }

  async function finish() {
    if (!user) return;
    setSaving(true);
    const rows = ALL_KEYS.map((k) => ({ key: k, value: values[k] ?? "", updated_by: user.id }));
    rows.push({ key: "onboarding.completed", value: "true", updated_by: user.id });
    const { error } = await supabase.from("app_settings").upsert(rows, { onConflict: "key" });
    setSaving(false);
    if (error) {
      toast.error("Could not save", { description: error.message });
      return;
    }
    toast.success("Church details saved");
    void navigate({ to: "/admin" });
  }

  if (!authLoading && !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle className="font-display text-2xl text-primary">Set up your church</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>
              Create an account or sign in to begin. Then claim owner access with the owner claim
              code you set when you deployed the site.
            </p>
            <Button asChild>
              <Link to="/login">Sign in / Create account</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background px-4 py-10">
      <div className="mx-auto max-w-2xl space-y-6">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Welcome</div>
          <h1 className="mt-2 font-display text-4xl text-primary">Set up your church</h1>
          <p className="mt-2 text-muted-foreground">
            Fill this in once and it flows across your public site, member portal, emails, and texts
            — no code changes required. You can edit any of it later in Admin → Settings.
          </p>
        </div>

        {/* Step 1 — owner claim */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-display text-xl text-primary">
              {owner ? (
                <CheckCircle2 className="h-5 w-5 text-green-600" />
              ) : (
                <ShieldCheck className="h-5 w-5 text-gold" />
              )}
              Owner access
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            {owner ? (
              <p>
                You have owner access. You can transfer or grant it to others later in Admin →
                Settings → Roles.
              </p>
            ) : unclaimed ? (
              <>
                <p>
                  This instance has no owner yet. Claim owner access to become the super
                  administrator. You'll be able to manage everything and hand ownership to the
                  church when you're ready.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="owner-claim-code">Owner claim code</Label>
                  <Input
                    id="owner-claim-code"
                    type="password"
                    autoComplete="off"
                    value={claimCode}
                    onChange={(e) => setClaimCode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && claimCode.trim()) void claimOwner();
                    }}
                  />
                  <p className="text-xs">
                    The <code>OWNER_CLAIM_CODE</code> you set when you deployed the site. It proves
                    you are the person who installed it. Find it in Vercel → your project → Settings
                    → Environment Variables.
                  </p>
                </div>
                <Button onClick={claimOwner} disabled={claiming || !claimCode.trim()}>
                  {claiming ? "Claiming…" : "Claim owner access"}
                </Button>
              </>
            ) : (
              <p>
                This site already has an owner.{" "}
                {isAdmin
                  ? "As an admin you can still update the church details below."
                  : "Ask them to grant you an admin role if you need to change the church details."}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Steps 2+ — church details (enabled once you have owner/admin access) */}
        <fieldset disabled={!canEdit} className={canEdit ? "" : "opacity-50"}>
          <div className="space-y-6">
            {SECTIONS.map((section) => (
              <Card key={section.id}>
                <CardHeader>
                  <CardTitle className="font-display text-xl text-primary">
                    {section.title}
                  </CardTitle>
                  <p className="text-sm text-muted-foreground">{section.description}</p>
                </CardHeader>
                <CardContent className="grid gap-4">
                  {section.fields.map((f) => (
                    <div key={f.key} className="space-y-1.5">
                      <Label htmlFor={f.key}>{f.label}</Label>
                      <ChurchFieldControl
                        field={f}
                        value={values[f.key] ?? ""}
                        onChange={(v) => set(f.key, v)}
                      />
                      {f.help && <p className="text-xs text-muted-foreground">{f.help}</p>}
                    </div>
                  ))}
                </CardContent>
              </Card>
            ))}

            <BrandingCard readOnly={!canEdit} />

            <div className="flex items-center justify-between">
              <Button asChild variant="ghost">
                <Link to="/admin">Skip for now</Link>
              </Button>
              <Button onClick={finish} disabled={saving || !canEdit} size="lg">
                {saving ? "Saving…" : "Save & go to dashboard"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </fieldset>
      </div>
    </div>
  );
}
