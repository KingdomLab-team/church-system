import { Link, useRouter } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Screen header for secondary app screens: a large back target, the title,
 * and an optional action slot. Tabs' root screens use `AppPageTitle` only.
 */
export function AppPage({
  title,
  back,
  action,
  children,
}: {
  title: string;
  /** Where the back chevron goes; defaults to browser history. */
  back?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <div>
      <div className="-mx-1 mb-3 flex items-center gap-1">
        {back ? (
          <Link
            to={back}
            aria-label="Back"
            className="flex h-11 w-11 items-center justify-center rounded-full text-foreground/80 hover:bg-accent"
          >
            <ChevronLeft className="h-6 w-6" />
          </Link>
        ) : (
          <button
            type="button"
            aria-label="Back"
            onClick={() => router.history.back()}
            className="flex h-11 w-11 items-center justify-center rounded-full text-foreground/80 hover:bg-accent"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}
        <h1 className="min-w-0 flex-1 truncate font-display text-2xl text-primary">{title}</h1>
        {action}
      </div>
      {children}
    </div>
  );
}

export function AppPageTitle({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-3xl text-primary">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function SectionTitle({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between gap-2">
      <h2 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">{children}</h2>
      {action}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card/60 p-8 text-center">
      <Icon className="mx-auto h-8 w-8 text-gold" />
      <div className="mt-3 font-display text-lg text-primary">{title}</div>
      {body && <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Skeleton for a list of cards. Never a spinner. */
export function ListSkeleton({ rows = 3, height = "h-20" }: { rows?: number; height?: string }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className={`${height} w-full rounded-2xl`} />
      ))}
    </div>
  );
}
