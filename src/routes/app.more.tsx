import { createFileRoute, Link } from "@tanstack/react-router";
import { User, Smartphone, LogOut, LogIn, Shield, Globe, ChevronRight } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import { AppPageTitle } from "@/components/app/AppPage";
import { useSignInHref } from "@/components/app/SignInGate";
import { MORE_MENU, type MoreItem } from "@/components/app/moreMenu";
import { useFeatures } from "@/hooks/useFeatures";
import { customizations } from "@/custom";

// More tab: everything that is not a top-level tab. Sign in / sign out lives
// here too, so the tab bar never changes shape based on auth.
export const Route = createFileRoute("/app/more")({
  head: () => ({ meta: [{ title: "More" }] }),
  component: MorePage,
});

function Row({ item }: { item: MoreItem }) {
  const Icon = item.icon;
  return (
    <li className="border-b border-border last:border-0">
      <Link to={item.to} className="flex min-h-14 items-center gap-3 px-4 py-3 active:bg-accent/60">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Icon className="h-4.5 w-4.5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-foreground">{item.label}</span>
          {item.help && <span className="block text-xs text-muted-foreground">{item.help}</span>}
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

function MorePage() {
  const { user, loading, isStaff, canEditContent, signOut } = useAuth();
  const church = useChurchSettings();
  const features = useFeatures();
  const signInHref = useSignInHref();
  const hidden = church.app.hiddenSections;

  const visible = (items: MoreItem[]) =>
    items.filter(
      (i) =>
        (!i.section || !hidden.includes(i.section)) &&
        (i.feature !== "services" || features.services),
    );
  const account = visible(MORE_MENU.account);
  const browse = visible(MORE_MENU.browse);

  return (
    <div>
      <AppPageTitle title="More" />

      {!loading && (
        <div className="mb-4 rounded-2xl border border-border bg-card p-4">
          {user ? (
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <User className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{user.email}</div>
                <Link to="/app/profile" className="text-sm text-primary">
                  Edit profile
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                <LogIn className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">You&apos;re browsing as a guest</div>
                <Link
                  to="/login"
                  search={{ redirect: signInHref }}
                  className="text-sm text-primary"
                >
                  Sign in or create an account
                </Link>
              </div>
            </div>
          )}
        </div>
      )}

      {user && account.length > 0 && (
        <section className="mb-4">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold">
            My account
          </h2>
          <ul className="overflow-hidden rounded-2xl border border-border bg-card">
            {account.map((i) => (
              <Row key={i.to} item={i} />
            ))}
          </ul>
        </section>
      )}

      <section className="mb-4">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold">Explore</h2>
        <ul className="overflow-hidden rounded-2xl border border-border bg-card">
          {browse.map((i) => (
            <Row key={i.to} item={i} />
          ))}
          <Row
            item={{
              to: "/app/install",
              label: "Add to your phone",
              help: "Install the app on your home screen",
              icon: Smartphone,
            }}
          />
          {(customizations.appMoreItems ?? []).map((i) => (
            <li key={i.to} className="border-b border-border last:border-0">
              <a
                href={i.to}
                className="flex min-h-14 items-center gap-3 px-4 py-3 active:bg-accent/60"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <i.icon className="h-4.5 w-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-foreground">{i.label}</span>
                  {i.help && <span className="block text-xs text-muted-foreground">{i.help}</span>}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-4">
        <ul className="overflow-hidden rounded-2xl border border-border bg-card">
          {(isStaff || canEditContent) && (
            <li className="border-b border-border">
              <a
                href="/admin"
                className="flex min-h-14 items-center gap-3 px-4 py-3 active:bg-accent/60"
              >
                <Shield className="h-5 w-5 text-primary" />
                <span className="flex-1 font-medium">Admin</span>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </a>
            </li>
          )}
          <li className="border-b border-border">
            <a href="/" className="flex min-h-14 items-center gap-3 px-4 py-3 active:bg-accent/60">
              <Globe className="h-5 w-5 text-primary" />
              <span className="flex-1 font-medium">Church website</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </a>
          </li>
          {user && (
            <li>
              <button
                type="button"
                onClick={() => void signOut()}
                className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left active:bg-accent/60"
              >
                <LogOut className="h-5 w-5 text-destructive" />
                <span className="flex-1 font-medium">Sign out</span>
              </button>
            </li>
          )}
        </ul>
      </section>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        {church.name} ·{" "}
        <a href="/privacy" className="underline">
          Privacy
        </a>{" "}
        ·{" "}
        <a href="/terms" className="underline">
          Terms
        </a>
      </p>
    </div>
  );
}
