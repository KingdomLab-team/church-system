import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useFeatures } from "@/hooks/useFeatures";
import { toast } from "sonner";
import { IntegrationSection, IntegrationField } from "@/components/admin/IntegrationSection";
import { ChurchInfoForm } from "@/components/admin/ChurchInfoForm";
import { SeoCard } from "@/components/admin/SeoCard";
import { BrandingCard } from "@/components/admin/BrandingCard";
import { RoleManager } from "@/components/admin/RoleManager";
import { TwilioWebhookUrls } from "@/components/admin/TwilioWebhookUrls";
import { CheckoutPinCard } from "@/components/admin/CheckoutPinCard";
import { NotificationRecipientsCard } from "@/components/admin/NotificationRecipientsCard";
import { AboutSectionsCard } from "@/components/admin/AboutSectionsCard";
import { AboutContentCard } from "@/components/admin/AboutContentCard";
import { HeroImageCard } from "@/components/admin/HeroImageCard";
import { HomepageContentCard } from "@/components/admin/HomepageContentCard";
import { VisitContentCard } from "@/components/admin/VisitContentCard";
import { PageHeadingsCard } from "@/components/admin/PageHeadingsCard";
import { LegalPagesCard } from "@/components/admin/LegalPagesCard";
import { ModulesCard } from "@/components/admin/ModulesCard";
import { CustomFieldsCard } from "@/components/admin/CustomFieldsCard";
import { SchedulerCard } from "@/components/admin/SchedulerCard";
import { DiagnosticsCard } from "@/components/admin/DiagnosticsCard";
import { ResourcesCard } from "@/components/admin/ResourcesCard";
import { CampusesCard } from "@/components/admin/CampusesCard";
import { OwnershipCard } from "@/components/admin/OwnershipCard";
import { customizations } from "@/custom";
import { MobileCheckinSettings } from "@/components/admin/MobileCheckinSettings";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { ExternalLink } from "lucide-react";

export const Route = createFileRoute("/admin/settings")({
  head: () => ({ meta: [{ title: "Settings · Admin" }] }),
  component: SettingsPage,
});

const TWILIO: IntegrationField[] = [
  {
    key: "twilio.account_sid",
    label: "Account SID",
    placeholder: "ACxxxxxxxxxxxxxxxxxx",
    help: "Twilio's ID for your account. Find it on the main page of your Twilio Console, under Account Info. It always starts with AC. This one is not secret.",
  },
  {
    key: "twilio.auth_token",
    label: "Auth Token",
    type: "secret",
    help: "The password that goes with your Account SID, on the same Twilio Console page. Treat it like a password: anyone with it can send texts and charge your Twilio account.",
  },
  {
    key: "twilio.from_number",
    label: "Sending Phone Number",
    type: "tel",
    placeholder: "+15555550123",
    help: "The Twilio number your texts are sent from. It must be a number you bought inside Twilio, not the church's existing landline or a staff mobile. Include the country code, like +1 for the US.",
  },
  {
    key: "twilio.voice_forward_to",
    label: "Voice Forwarding Number (church office)",
    type: "tel",
    placeholder: "+15555550199",
    required: false,
    help: "If someone calls your Twilio texting number instead of texting it, the call rings here instead of going nowhere. Usually the church office line. Leave blank to let those calls drop.",
  },
];

const RESEND: IntegrationField[] = [
  {
    key: "resend.api_key",
    label: "API Key",
    type: "secret",
    placeholder: "re_...",
    help: "From resend.com under API Keys. Resend sends every email this site produces: sign-ups, password resets, receipts and newsletters. Without a working key, none of those go out.",
  },
  {
    key: "resend.from_address",
    label: "From Address",
    placeholder: "Your Church <onboarding@resend.dev>",
    help: "What people see in the From line. To send from your own domain you must first verify that domain inside Resend, otherwise sending fails. Until then use the onboarding@resend.dev address Resend gives you.",
  },
];

const STRIPE: IntegrationField[] = [
  {
    key: "stripe.publishable_key",
    label: "Publishable Key",
    placeholder: "pk_live_...",
    help: "Safe to be public: it is visible in every giver's browser by design. Starts with pk_live_ for real gifts, or pk_test_ while you are testing. Test keys will not move real money.",
  },
  {
    key: "stripe.secret_key",
    label: "Secret Key",
    type: "secret",
    placeholder: "sk_live_...",
    help: "The private half of the pair, starting sk_live_. Anyone holding it can move money in your Stripe account, so never paste it anywhere else. Make sure it matches the mode of the publishable key above: both live, or both test.",
  },
  {
    key: "stripe.webhook_secret",
    label: "Webhook Signing Secret",
    type: "secret",
    placeholder: "whsec_…",
    required: false,
    help: "Proves that messages claiming to come from Stripe really did. Stripe shows it once when you add the webhook endpoint in your dashboard. Without it, recurring gifts and bank transfers will not record themselves after the first payment.",
  },
];

const LLM: IntegrationField[] = [
  {
    key: "llm.api_key",
    label: "API Key",
    type: "secret",
    placeholder: "sk-or-... (OpenRouter) or your provider key",
    help: "Powers the Admin AI Assistant and sermon note drafting. You pay the AI provider directly for what you use, so this is billed to you, not bundled. Leave the whole section blank to turn those features off.",
  },
  {
    key: "llm.base_url",
    label: "Base URL (OpenAI-compatible)",
    placeholder: "https://openrouter.ai/api/v1",
    required: false,
    help: "Which AI service to call. You are not locked to one vendor: anything speaking the common OpenAI format works, so you can switch providers by changing this line. Leave blank for the default.",
  },
  {
    key: "llm.model",
    label: "Model",
    placeholder: "anthropic/claude-3.5-haiku",
    required: false,
    help: "Which model to use, written exactly as your provider spells it. Smaller models cost less and answer faster; larger ones write better. Leave blank for a sensible default.",
  },
];

const YOUTUBE: IntegrationField[] = [
  {
    key: "youtube.channel_id",
    label: "Channel ID or @handle",
    placeholder: "UCxxxxxxxxxxxxxxxxxx or @yourchannel",
    help: "Your church's YouTube channel, so sermons appear on the site automatically. The @handle from your channel's web address is easiest, for example @gracechurch. The longer UC... ID also works.",
  },
  {
    key: "youtube.featured_video_id",
    label: "Featured Video ID (optional)",
    placeholder: "dQw4w9WgXcQ — leave blank to use latest from channel",
    required: false,
    help: "Pins one specific video to the top of the sermons page instead of whatever is newest. Useful for a special service. The ID is the part after v= in a YouTube link. Leave blank to always show the latest.",
  },
];

/** "See it on the site" link shown at the top of each content tab. */
function ViewPageLink({ to, label }: { to: string; label: string }) {
  return (
    <a
      href={to}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
    >
      <ExternalLink className="h-3.5 w-3.5" />
      {label}
    </a>
  );
}

function SettingsPage() {
  const { user, isAdmin, isStaff, isSuperadmin, canEditContent, loading: authLoading } = useAuth();
  const { multiSite } = useFeatures();
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

  // Editors-only see a content-focused view (Church Info, Homepage, About);
  // admins and leaders keep the full settings surface.
  const editorOnly = canEditContent && !isStaff;

  useEffect(() => {
    if (authLoading) return;
    if (!isAdmin && !canEditContent) {
      setLoading(false);
      return;
    }
    void (async () => {
      // RLS scopes the returned rows: admins get everything, editors get only
      // the church/site content keys they're permitted to read.
      const { data, error } = await supabase.from("app_settings").select("key, value");
      if (error) {
        toast.error("Could not load settings", { description: error.message });
      } else {
        const map: Record<string, string> = {};
        for (const row of data ?? []) map[row.key] = row.value ?? "";
        setValues(map);
      }
      setLoading(false);
    })();
  }, [authLoading, isAdmin, canEditContent]);

  const readOnly = !canEditContent;

  return (
    <div className="p-6 md:p-10">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
        Configuration
      </div>
      <h1 className="mt-2 font-display text-4xl text-primary">
        {editorOnly ? "Site Content" : "Settings"}
      </h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        {editorOnly
          ? "Edit your church's public information, homepage, and About page content."
          : "Configure third-party integrations, your church's public information, and staff roles."}
      </p>

      {!isStaff ? null : !isAdmin ? (
        <div className="mt-6 rounded-md border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          You have staff access but only administrators can change these settings.
        </div>
      ) : null}

      {loading || authLoading ? (
        <div className="mt-10 text-sm text-muted-foreground">Loading settings…</div>
      ) : (
        <Tabs
          defaultValue={editorOnly ? "church" : isSuperadmin ? "integrations" : "church"}
          className="mt-8"
        >
          <TabsList>
            {isSuperadmin && <TabsTrigger value="integrations">Integrations</TabsTrigger>}
            {isSuperadmin && <TabsTrigger value="modules">Modules &amp; Plan</TabsTrigger>}
            <TabsTrigger value="church">Church Info</TabsTrigger>
            {isAdmin && <TabsTrigger value="branding">Branding</TabsTrigger>}
            <TabsTrigger value="homepage">Homepage</TabsTrigger>
            <TabsTrigger value="about">About Page</TabsTrigger>
            <TabsTrigger value="pages">Pages</TabsTrigger>
            {!editorOnly && <TabsTrigger value="fields">Custom Fields</TabsTrigger>}
            {!editorOnly && <TabsTrigger value="checkin">Check-In</TabsTrigger>}
            {!editorOnly && <TabsTrigger value="notifications">Notifications</TabsTrigger>}
            {isAdmin && <TabsTrigger value="scheduler">Scheduler</TabsTrigger>}
            {isAdmin && multiSite && <TabsTrigger value="campuses">Campuses</TabsTrigger>}
            {isAdmin && <TabsTrigger value="diagnostics">Diagnostics</TabsTrigger>}
            {!editorOnly && <TabsTrigger value="resources">Training</TabsTrigger>}
            {isAdmin && <TabsTrigger value="ownership">Ownership</TabsTrigger>}
            {!editorOnly &&
              (customizations.settingsSections ?? [])
                .filter((s) => !s.adminOnly || isAdmin)
                .map((s) => (
                  <TabsTrigger key={s.id} value={`custom-${s.id}`}>
                    {s.label}
                  </TabsTrigger>
                ))}
            {!editorOnly && <TabsTrigger value="roles">Roles</TabsTrigger>}
          </TabsList>

          {isAdmin && (
            <TabsContent value="branding" className="mt-6">
              <BrandingCard readOnly={readOnly} />
            </TabsContent>
          )}

          <TabsContent value="homepage" className="mt-6 space-y-6">
            <ViewPageLink to="/" label="View homepage" />
            <HeroImageCard readOnly={readOnly} />
            <HomepageContentCard readOnly={readOnly} />
          </TabsContent>

          <TabsContent value="about" className="mt-6 space-y-6">
            <ViewPageLink to="/about" label="View About page" />
            <AboutContentCard readOnly={readOnly} />
            <AboutSectionsCard readOnly={readOnly} />
          </TabsContent>

          <TabsContent value="pages" className="mt-6 space-y-6">
            <div className="flex flex-wrap gap-4">
              <ViewPageLink to="/visit" label="View Visit page" />
            </div>
            <VisitContentCard readOnly={readOnly} />
            <PageHeadingsCard readOnly={readOnly} />
            <LegalPagesCard readOnly={readOnly} />
          </TabsContent>

          {!editorOnly && (
            <TabsContent value="fields" className="mt-6">
              <CustomFieldsCard readOnly={!isAdmin} />
            </TabsContent>
          )}

          {!editorOnly && (
            <TabsContent value="notifications" className="mt-6">
              <NotificationRecipientsCard readOnly={readOnly} />
            </TabsContent>
          )}

          {isAdmin && (
            <TabsContent value="scheduler" className="mt-6">
              <SchedulerCard />
            </TabsContent>
          )}

          {isAdmin && multiSite && (
            <TabsContent value="campuses" className="mt-6">
              <CampusesCard readOnly={readOnly} />
            </TabsContent>
          )}

          {isAdmin && (
            <TabsContent value="diagnostics" className="mt-6">
              <DiagnosticsCard />
            </TabsContent>
          )}

          {!editorOnly && (
            <TabsContent value="resources" className="mt-6">
              <ResourcesCard values={values} onSaved={setValues} readOnly={readOnly} />
            </TabsContent>
          )}

          {isAdmin && (
            <TabsContent value="ownership" className="mt-6">
              <OwnershipCard isOwner={isSuperadmin} />
            </TabsContent>
          )}

          {!editorOnly &&
            (customizations.settingsSections ?? [])
              .filter((s) => !s.adminOnly || isAdmin)
              .map((s) => (
                <TabsContent key={s.id} value={`custom-${s.id}`} className="mt-6">
                  <s.component readOnly={readOnly} />
                </TabsContent>
              ))}

          {!editorOnly && (
            <TabsContent value="checkin" className="mt-6">
              <div className="rounded-xl border border-border bg-card p-6">
                <h2 className="font-display text-xl text-primary">Children's Check-In</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Configure check-in system options.
                </p>
                <div className="mt-6 flex items-start justify-between gap-4 border-t border-border pt-6">
                  <div className="flex-1">
                    <Label htmlFor="restricted-pickup" className="text-base">
                      Restricted pickup list
                    </Label>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Show the restricted pickup list (e.g., custody concerns) on child profiles and
                      during check-out. When enabled, staff will see warnings if a pickup name
                      matches a restricted entry.
                    </p>
                  </div>
                  <Switch
                    id="restricted-pickup"
                    checked={values["checkin.restricted_pickup_enabled"] === "true"}
                    disabled={readOnly}
                    onCheckedChange={async (checked) => {
                      const newVal = checked ? "true" : "false";
                      const { error } = await supabase.from("app_settings").upsert({
                        key: "checkin.restricted_pickup_enabled",
                        value: newVal,
                        updated_by: user?.id,
                      });
                      if (error) {
                        toast.error("Could not update setting", { description: error.message });
                      } else {
                        setValues({ ...values, "checkin.restricted_pickup_enabled": newVal });
                        toast.success("Setting updated");
                      }
                    }}
                  />
                </div>
                <MobileCheckinSettings
                  values={values}
                  readOnly={readOnly}
                  onSaved={(patch) => setValues({ ...values, ...patch })}
                />
              </div>
              <CheckoutPinCard />
            </TabsContent>
          )}

          {isSuperadmin && (
            <TabsContent value="integrations" className="mt-6 space-y-6">
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
                <span className="font-semibold">Owner-only.</span> These third-party credentials
                (Twilio, Resend, Stripe, AI, YouTube) are visible and editable to super admins only
                — not to regular admins. Grant owner access from the Roles tab.
              </div>
              <IntegrationSection
                title="Twilio"
                description="Send SMS broadcasts, receive replies, and forward calls to your office line."
                fields={TWILIO}
                values={values}
                onSaved={setValues}
                readOnly={readOnly}
                successLabel="Twilio settings"
              />
              <TwilioWebhookUrls secret={values["twilio.public_webhook_secret"] ?? ""} />
              <IntegrationSection
                title="Resend (Email)"
                description="Send rich-text emails via Resend's HTTP API. Requires a free Resend account at resend.com and a verified sending domain. Use onboarding@resend.dev for testing."
                fields={RESEND}
                values={values}
                onSaved={setValues}
                readOnly={readOnly}
                successLabel="Resend settings"
              />
              <IntegrationSection
                title="Stripe"
                description="Online giving through your own Stripe account. Add your keys, then in Stripe create a webhook to https://YOUR-DOMAIN/api/public/stripe-webhook for events checkout.session.completed, invoice.paid, payment_intent.succeeded and payment_intent.payment_failed, and paste its signing secret below. The last two are what tell this site whether a bank transfer actually cleared."
                fields={STRIPE}
                values={values}
                onSaved={setValues}
                readOnly={readOnly}
                successLabel="Stripe settings"
              />
              <IntegrationSection
                title="AI Assistant (LLM)"
                description="Powers the Admin AI Assistant. Use any OpenAI-compatible provider — OpenRouter (recommended), the Anthropic OpenAI-compatible endpoint, or your own gateway. Leave Base URL/Model blank to use the defaults (OpenRouter + a lightweight Claude model)."
                fields={LLM}
                values={values}
                onSaved={setValues}
                readOnly={readOnly}
                successLabel="AI Assistant settings"
              />
              <IntegrationSection
                title="YouTube"
                description="Auto-sync sermons from your church's channel."
                fields={YOUTUBE}
                values={values}
                onSaved={setValues}
                readOnly={readOnly}
                successLabel="YouTube settings"
              />
            </TabsContent>
          )}

          {isSuperadmin && (
            <TabsContent value="modules" className="mt-6">
              <ModulesCard readOnly={readOnly} />
            </TabsContent>
          )}

          <TabsContent value="church" className="mt-6 space-y-6">
            <ChurchInfoForm values={values} onSaved={setValues} readOnly={readOnly} />
            <SeoCard values={values} onSaved={setValues} readOnly={readOnly} />
          </TabsContent>

          {!editorOnly && (
            <TabsContent value="roles" className="mt-6">
              <RoleManager />
            </TabsContent>
          )}
        </Tabs>
      )}

      {!user && !authLoading && (
        <div className="mt-10 text-sm text-muted-foreground">Please sign in to view settings.</div>
      )}
    </div>
  );
}
