import { DemoLogin } from "@/components/DemoLogin";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { Eye, EyeOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useAuth } from "@/hooks/useAuth";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { toast } from "sonner";
import { notifyMembershipRequest } from "@/utils/membership.functions";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { seoLinks, NOINDEX } from "@/lib/seo";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [{ title: "Sign In" }, NOINDEX, ...seoLinks("/login").meta],
    links: seoLinks("/login").links,
  }),
  // `redirect` returns people to exactly where they were (an app screen, a
  // gated action) after signing in; `mode=signup` opens the create-account form.
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
    mode: search.mode === "signup" ? "signup" : undefined,
  }),
  component: LoginPage,
});

interface LoginSearch {
  redirect?: string;
  mode?: "signup";
}

/** Only same-origin absolute paths are honored as a post-login destination. */
export function safeRedirectPath(value: string | undefined, fallback = "/app"): string {
  if (!value) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}

type Affiliation = "visitor" | "attendee" | "interested" | "member";

const AFFILIATION_OPTIONS: { value: Affiliation; label: string; help: string }[] = [
  { value: "visitor", label: "Visitor", help: "I'm exploring the church or visiting." },
  {
    value: "attendee",
    label: "Regular attendee (non-member)",
    help: "I attend regularly but am not a member.",
  },
  {
    value: "interested",
    label: "Interested in becoming a member",
    help: "I'd like someone to follow up.",
  },
  { value: "member", label: "Member", help: "I'm a member — staff will verify." },
];

function LoginPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const church = useChurchSettings();
  const search = Route.useSearch();
  const [mode, setMode] = useState<"signin" | "signup">(
    search.mode === "signup" ? "signup" : "signin",
  );
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [affiliation, setAffiliation] = useState<Affiliation>("visitor");
  // First run = this instance has no owner yet. The first account created becomes
  // the site owner, so send them to /onboarding (to claim ownership) rather than
  // the app, and skip the member/affiliation prompts that don't apply to the owner.
  const [firstRun, setFirstRun] = useState<boolean | null>(null);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.rpc("owner_unclaimed");
      setFirstRun(!error && Boolean(data));
    })();
  }, []);

  // A brand-new instance has no accounts to sign into — default to signup.
  useEffect(() => {
    if (firstRun) setMode("signup");
  }, [firstRun]);

  const postAuthPath = firstRun ? "/onboarding" : safeRedirectPath(search.redirect);

  useEffect(() => {
    // Wait until we know whether this is a first run before redirecting, so the
    // first owner isn't bounced to the app and past the "Claim owner access" step.
    if (user && firstRun !== null) navigate({ href: postAuthPath });
  }, [user, firstRun, navigate, postAuthPath]);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const email = String(fd.get("email")).trim();
    const password = String(fd.get("password"));
    if (!isLikelyEmail(email)) return toast.error(EMAIL_ERROR);
    setBusy(true);
    if (mode === "signup") {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}${postAuthPath}`,
          data: {
            first_name: String(fd.get("first_name") || ""),
            last_name: String(fd.get("last_name") || ""),
            affiliation,
            home_address_line1: String(fd.get("home_address_line1") || ""),
            home_address_line2: String(fd.get("home_address_line2") || ""),
            home_city: String(fd.get("home_city") || ""),
            home_state: String(fd.get("home_state") || ""),
            home_postal_code: String(fd.get("home_postal_code") || ""),
          },
        },
      });
      setBusy(false);
      if (error) return toast.error(error.message);
      // Try to notify staff if a certification queue entry was created.
      if (affiliation === "member" || affiliation === "interested") {
        try {
          // Look up the freshly-created request for this user
          const { data: sessionData } = await supabase.auth.getSession();
          const uid = sessionData.session?.user.id;
          if (uid) {
            const { data: reqs } = await supabase
              .from("membership_requests")
              .select("id")
              .eq("user_id", uid)
              .eq("status", "open")
              .order("created_at", { ascending: false })
              .limit(1);
            const requestId = reqs?.[0]?.id;
            if (requestId) {
              await notifyMembershipRequest({ data: { request_id: requestId } });
            }
          }
        } catch {
          /* non-blocking */
        }
      }
      toast.success("Welcome! Check your email to confirm your account.");
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return toast.error(error.message);
      navigate({ href: postAuthPath });
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-accent/30 via-background to-accent/30 px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-8 flex items-center justify-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <span className="font-display text-xl">{church.initials}</span>
          </div>
          <div>
            <div className="font-display text-lg text-primary">{church.shortName}</div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              {church.app.name}
            </div>
          </div>
        </Link>

        <div className="rounded-2xl border border-border bg-card p-8 shadow-[var(--shadow-warm)]">
          <h1 className="font-display text-2xl text-primary">
            {mode === "signin"
              ? "Welcome back"
              : firstRun
                ? "Create the owner account"
                : "Join the church family"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {mode === "signin"
              ? `Sign in to ${church.app.name}.`
              : firstRun
                ? "This is the first account on this site — it becomes the owner."
                : `Create your ${church.app.name} account.`}
          </p>

          {firstRun && (
            <div className="mt-4 rounded-lg border border-gold/40 bg-gold/10 p-3 text-sm text-primary">
              <strong className="font-medium">First-time setup.</strong> The account you create here
              becomes the site owner (super admin). You'll claim ownership on the next screen.
            </div>
          )}

          {mode === "signin" && <DemoLogin />}

          <form className="mt-6 space-y-4" onSubmit={onSubmit}>
            {mode === "signup" && (
              <>
                <div className="grid gap-3 md:grid-cols-2">
                  <Input
                    name="first_name"
                    required
                    placeholder="First name"
                    aria-label="First name"
                    autoComplete="given-name"
                  />
                  <Input
                    name="last_name"
                    required
                    placeholder="Last name"
                    aria-label="Last name"
                    autoComplete="family-name"
                  />
                </div>
              </>
            )}
            <Input
              name="email"
              type="email"
              required
              placeholder="Email"
              aria-label="Email"
              autoComplete="email"
            />
            <div className="space-y-1">
              <div className="relative">
                <Input
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  placeholder="Password"
                  aria-label="Password"
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-primary"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {mode === "signin" && (
                <div className="text-right">
                  <Link
                    to="/forgot-password"
                    className="text-xs text-muted-foreground hover:text-primary"
                  >
                    Forgot password?
                  </Link>
                </div>
              )}
            </div>

            {mode === "signup" && !firstRun && (
              <div className="space-y-2 rounded-lg border border-border bg-accent/30 p-3">
                <Label className="text-sm font-medium text-primary">I am a…</Label>
                <RadioGroup
                  value={affiliation}
                  onValueChange={(v) => setAffiliation(v as Affiliation)}
                  className="gap-2"
                >
                  {AFFILIATION_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      htmlFor={`aff-${opt.value}`}
                      className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-card p-2.5 hover:border-gold"
                    >
                      <RadioGroupItem
                        id={`aff-${opt.value}`}
                        value={opt.value}
                        className="mt-0.5"
                      />
                      <div className="text-sm">
                        <div className="font-medium text-foreground">{opt.label}</div>
                        <div className="text-xs text-muted-foreground">{opt.help}</div>
                      </div>
                    </label>
                  ))}
                </RadioGroup>
                {(affiliation === "member" || affiliation === "interested") && (
                  <p className="text-xs text-muted-foreground">
                    The church office will be notified to follow up.
                  </p>
                )}
              </div>
            )}

            {mode === "signup" && !firstRun && (
              <div className="space-y-2 rounded-lg border border-border bg-accent/20 p-3">
                <Label className="text-sm font-medium text-primary">
                  Home address{" "}
                  <span className="font-normal text-muted-foreground">(recommended)</span>
                </Label>
                <p className="text-xs text-muted-foreground">
                  Helps us link you with other household members. You can add or update this anytime
                  in your profile.
                </p>
                <Input name="home_address_line1" placeholder="Street address" />
                <Input name="home_address_line2" placeholder="Apt / Suite / Unit (optional)" />
                <div className="grid gap-2 md:grid-cols-3">
                  <Input name="home_city" placeholder="City" />
                  <Input name="home_state" placeholder="State" maxLength={20} />
                  <Input name="home_postal_code" placeholder="ZIP" maxLength={10} />
                </div>
              </div>
            )}

            <Button type="submit" disabled={busy} variant="hero" className="w-full">
              {busy ? "…" : mode === "signin" ? "Sign In" : "Create Account"}
            </Button>
          </form>

          {/* Always offer the toggle: a first-run instance may already have an
              account (e.g. someone signed up before the owner claimed), and that
              user must be able to switch to "Sign in" to log in and claim. */}
          <button
            onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
            className="mt-5 w-full text-center text-sm text-muted-foreground hover:text-primary"
          >
            {mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}
          </button>
        </div>

        <div className="mt-6 text-center">
          <Link to="/" className="text-sm text-muted-foreground hover:text-primary">
            ← Back to website
          </Link>
        </div>
      </div>
    </div>
  );
}
