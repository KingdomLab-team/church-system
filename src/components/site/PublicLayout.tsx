import { ReactNode, useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { SiteHeader, SiteFooter } from "./SiteChrome";
import { useFeatures } from "@/hooks/useFeatures";
import { useChurchSettings, useTemplate } from "@/hooks/useChurchSettings";
import { PAGE_HERO_DEFAULTS } from "@/lib/site-content";

export function PublicLayout({ children }: { children: ReactNode }) {
  const { website } = useFeatures();
  const navigate = useNavigate();

  // CRM-only install (public website off): every public page redirects to the
  // login door. /login and /onboarding don't render PublicLayout, so they stay
  // reachable. This is the single chokepoint — all public routes wrap in here.
  useEffect(() => {
    if (!website) navigate({ to: "/login" });
  }, [website, navigate]);

  if (!website) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Redirecting…
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}

/**
 * The banner at the top of every public page.
 *
 * Pass `pageKey` (e.g. "visit") to make the copy church-editable: defaults
 * come from `PAGE_HERO_DEFAULTS`, admin overrides from the `site.page_heroes`
 * setting (Admin → Settings → Page Headings), and `{{church.*}}` tokens are
 * resolved. Explicit props win over both, for dynamic/legal pages.
 */
export function PageHero({
  pageKey,
  eyebrow,
  title,
  subtitle,
}: {
  pageKey?: string;
  eyebrow?: string;
  title?: string;
  subtitle?: string;
}) {
  const church = useChurchSettings();
  const t = useTemplate();
  const defaults = pageKey ? PAGE_HERO_DEFAULTS[pageKey] : undefined;
  const override = pageKey ? church.content.pageHeroes[pageKey] : undefined;
  const resolve = (v: string | undefined) => (v && v.trim() ? t(v) : undefined);
  eyebrow = resolve(eyebrow ?? override?.eyebrow ?? defaults?.eyebrow);
  title = resolve(title ?? override?.title ?? defaults?.title) ?? "";
  subtitle = resolve(subtitle ?? override?.subtitle ?? defaults?.subtitle);
  return (
    <section className="border-b border-border/60 bg-gradient-to-b from-accent/40 to-background">
      <div className="mx-auto max-w-5xl px-4 py-20 text-center md:py-28 md:px-6">
        {eyebrow && (
          <div className="mb-4 text-xs font-semibold uppercase tracking-[0.25em] text-gold">
            {eyebrow}
          </div>
        )}
        <h1 className="font-display text-4xl text-primary md:text-6xl">{title}</h1>
        {subtitle && (
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">{subtitle}</p>
        )}
      </div>
    </section>
  );
}
