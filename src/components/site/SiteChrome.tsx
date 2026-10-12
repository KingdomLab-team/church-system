import { Link, useLocation } from "@tanstack/react-router";
import { useState } from "react";
import { Menu, X, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/useAuth";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { useFeatures } from "@/hooks/useFeatures";
import type { ResolvedFeatures } from "@/lib/features";

type NavItem = { to: string; label: string; enabled?: boolean };

// Nav visibility follows the RUNTIME page flags (Admin → Settings → Modules),
// which default to this build's tier preset — so a church can trim its nav
// without a redeploy. Routes stay reachable by URL either way.
function buildNav(pages: ResolvedFeatures["pages"]) {
  const primaryNav: NavItem[] = [
    { to: "/sermons", label: "Sermons", enabled: pages.sermons },
    { to: "/events", label: "Events" },
    { to: "/give", label: "Give", enabled: pages.giving },
    { to: "/visit", label: "Visit" },
  ].filter((n) => n.enabled !== false);

  const moreNav = [
    {
      label: "About",
      items: [
        { to: "/about", label: "About Us" },
        { to: "/ministries", label: "Ministries" },
        { to: "/sunday-school", label: "Sunday School" },
        { to: "/missions", label: "Missions", enabled: pages.missions },
        { to: "/retreats", label: "Retreats", enabled: pages.retreats },
      ].filter((n) => n.enabled !== false),
    },
    {
      label: "Connect",
      items: [
        { to: "/facilities", label: "Facilities", enabled: pages.facilities },
        { to: "/contact", label: "Contact" },
      ].filter((n) => n.enabled !== false),
    },
  ].filter((g) => g.items.length > 0);

  return { primaryNav, moreNav, allMorePaths: moreNav.flatMap((g) => g.items.map((i) => i.to)) };
}

/** Logo image, honoring the church's chosen shape (circle/square/original). */
function LogoImage({ church }: { church: ReturnType<typeof useChurchSettings> }) {
  if (church.logoShape === "original") {
    return (
      <img src={church.logoUrl} alt={church.name} className="h-10 w-auto max-w-32 object-contain" />
    );
  }
  return (
    <img
      src={church.logoUrl}
      alt={church.name}
      className={`h-10 w-10 object-cover ${church.logoShape === "square" ? "rounded-lg" : "rounded-full"}`}
    />
  );
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const { user, isStaff } = useAuth();
  const church = useChurchSettings();
  const { pages } = useFeatures();
  const { primaryNav, moreNav, allMorePaths } = buildNav(pages);
  const location = useLocation();

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 md:px-6">
        <Link to="/" className="flex items-center gap-3">
          {church.logoUrl ? (
            <LogoImage church={church} />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <span className="font-display text-lg">{church.initials}</span>
            </div>
          )}
          <div className="leading-tight">
            <div className="font-display text-base font-semibold text-primary md:text-lg">
              {church.shortName}
            </div>
            <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              {church.location}
            </div>
          </div>
        </Link>

        <nav className="hidden items-center gap-7 lg:flex">
          {primaryNav.map((n) => {
            const active = location.pathname.startsWith(n.to);
            return (
              <Link
                key={n.to}
                to={n.to}
                className={`text-sm transition-colors ${
                  active ? "text-primary font-semibold" : "text-foreground/70 hover:text-primary"
                }`}
              >
                {n.label}
              </Link>
            );
          })}
          <DropdownMenu>
            <DropdownMenuTrigger
              className={`flex items-center gap-1 text-sm outline-none transition-colors ${
                allMorePaths.some((p) => location.pathname.startsWith(p))
                  ? "text-primary font-semibold"
                  : "text-foreground/70 hover:text-primary"
              }`}
            >
              More <ChevronDown className="h-4 w-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {moreNav.map((group, gi) => (
                <div key={group.label}>
                  {gi > 0 && <DropdownMenuSeparator />}
                  <DropdownMenuLabel className="text-xs uppercase tracking-wider text-muted-foreground">
                    {group.label}
                  </DropdownMenuLabel>
                  {group.items.map((item) => (
                    <DropdownMenuItem key={item.to} asChild>
                      <Link to={item.to}>{item.label}</Link>
                    </DropdownMenuItem>
                  ))}
                </div>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          {user ? (
            <>
              {isStaff && (
                <Button asChild variant="ghost" size="sm">
                  <Link to="/admin">Admin</Link>
                </Button>
              )}
              <Button asChild size="sm">
                <Link to="/app">{church.app.name}</Link>
              </Button>
            </>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link to="/login">Sign In</Link>
              </Button>
              <Button asChild variant="hero" size="sm">
                <Link to="/visit">Plan Your Visit</Link>
              </Button>
            </>
          )}
        </div>

        <button className="lg:hidden" onClick={() => setOpen(!open)} aria-label="Toggle menu">
          {open ? <X /> : <Menu />}
        </button>
      </div>

      {open && (
        <div className="border-t border-border/60 bg-background lg:hidden">
          <nav className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-4">
            {primaryNav.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                onClick={() => setOpen(false)}
                className="rounded-md px-3 py-2 text-sm hover:bg-accent"
              >
                {n.label}
              </Link>
            ))}
            {moreNav.map((group) => (
              <div key={group.label} className="mt-2 border-t border-border/60 pt-2">
                <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                  {group.label}
                </div>
                {group.items.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setOpen(false)}
                    className="block rounded-md px-3 py-2 text-sm hover:bg-accent"
                  >
                    {item.label}
                  </Link>
                ))}
              </div>
            ))}
            <div className="mt-2 flex gap-2 border-t border-border/60 pt-3">
              {user ? (
                <div className="flex flex-1 flex-col gap-2">
                  {isStaff && (
                    <Button asChild variant="outline" onClick={() => setOpen(false)}>
                      <Link to="/admin">Admin</Link>
                    </Button>
                  )}
                  <Button asChild onClick={() => setOpen(false)}>
                    <Link to="/app">{church.app.name}</Link>
                  </Button>
                </div>
              ) : (
                <>
                  <Button
                    asChild
                    variant="outline"
                    className="flex-1"
                    onClick={() => setOpen(false)}
                  >
                    <Link to="/login">Sign In</Link>
                  </Button>
                  <Button asChild variant="hero" className="flex-1" onClick={() => setOpen(false)}>
                    <Link to="/visit">Visit</Link>
                  </Button>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}

export function SiteFooter() {
  const church = useChurchSettings();
  const { pages } = useFeatures();
  return (
    <footer className="mt-24 bg-primary text-primary-foreground">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:px-6 md:grid-cols-4">
        <div>
          <h3 className="font-display text-xl">{church.name}</h3>
          <p className="mt-3 text-sm text-primary-foreground/70">{church.tagline}</p>
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-widest text-gold">Visit</h4>
          <address className="mt-3 not-italic text-sm text-primary-foreground/80">
            {church.address}
            <br />
            {church.phone}
          </address>
          {church.mailingAddress && (
            <>
              <h4 className="mt-5 text-xs font-semibold uppercase tracking-widest text-gold">
                Mailing
              </h4>
              <address className="mt-3 not-italic text-sm text-primary-foreground/80">
                {church.mailingAddress}
              </address>
            </>
          )}
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-widest text-gold">Sundays</h4>
          <ul className="mt-3 space-y-1 text-sm text-primary-foreground/80">
            {church.serviceTimes.map((time) => (
              <li key={time}>{time}</li>
            ))}
          </ul>
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-widest text-gold">Connect</h4>
          <ul className="mt-3 space-y-1 text-sm">
            <li>
              <a
                href={`mailto:${church.email}`}
                className="text-primary-foreground/80 hover:text-gold"
              >
                Email Us
              </a>
            </li>
            {church.social.facebook && (
              <li>
                <a
                  href={church.social.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary-foreground/80 hover:text-gold"
                >
                  Facebook
                </a>
              </li>
            )}
            {church.social.instagram && (
              <li>
                <a
                  href={church.social.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary-foreground/80 hover:text-gold"
                >
                  Instagram
                </a>
              </li>
            )}
            <li>
              <Link to="/visit" className="text-primary-foreground/80 hover:text-gold">
                Plan a Visit
              </Link>
            </li>
            {pages.giving && (
              <li>
                <Link to="/give" className="text-primary-foreground/80 hover:text-gold">
                  Give Online
                </Link>
              </li>
            )}
            <li>
              <Link to="/contact" className="text-primary-foreground/80 hover:text-gold">
                Contact Us
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-primary-foreground/10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-primary-foreground/60 md:flex-row md:px-6">
          <div>
            © {new Date().getFullYear()} {church.name} · Built with grace
          </div>
          <div className="flex gap-4">
            <Link to="/privacy" className="hover:text-gold">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-gold">
              SMS Terms
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
