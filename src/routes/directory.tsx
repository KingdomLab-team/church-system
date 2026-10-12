import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ArrowLeft,
  Search,
  Mail,
  Phone,
  MapPin,
  Home,
  BookOpen,
  Heart,
  HandHelping,
  Users,
} from "lucide-react";
import { getMemberDirectory, type DirectoryEntry } from "@/utils/directory.functions";
import { toast } from "sonner";
import { seoLinks } from "@/lib/seo";

export const Route = createFileRoute("/directory")({
  head: () => ({
    meta: [{ title: "Member Directory" }, ...seoLinks("/directory").meta],
    links: seoLinks("/directory").links,
  }),
  component: DirectoryPage,
});

const AFFILIATION_LABELS: Record<string, string> = {
  visitor: "Visitor",
  attendee: "Attendee",
  interested: "Interested",
  member_pending: "Member (pending)",
  member: "Member",
  declined: "Declined",
};

function initials(first: string | null, last: string | null) {
  return `${(first?.[0] ?? "").toUpperCase()}${(last?.[0] ?? "").toUpperCase()}` || "·";
}

function DirectoryPage() {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [entries, setEntries] = useState<DirectoryEntry[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "members" | "staff">("all");

  useEffect(() => {
    if (!authLoading && !user) navigate({ to: "/login" });
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (!user) return;
    void (async () => {
      try {
        const res = await getMemberDirectory();
        setEntries(res.entries);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Could not load directory";
        setError(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    })();
  }, [user]);

  const filtered = useMemo(() => {
    if (!entries) return [];
    const needle = q.trim().toLowerCase();
    return entries.filter((e) => {
      if (filter === "members" && e.is_staff) return false;
      if (filter === "staff" && !e.is_staff) return false;
      if (!needle) return true;
      const hay = [
        e.first_name,
        e.last_name,
        e.household_address,
        e.sunday_school_class,
        ...e.programs.map((p) => p.title),
        ...e.volunteer.map((v) => v.title),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [entries, q, filter]);

  if (authLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        Loading…
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-accent/20 via-background to-accent/20">
      <header className="border-b border-border/60 bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 md:px-6">
          <Link
            to="/app/households"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="h-4 w-4" /> Back to the app
          </Link>
          <div className="font-display text-base text-primary">Member Directory</div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-10 md:px-6">
        <div className="flex items-center gap-2">
          <Users className="h-6 w-6 text-gold" />
          <h1 className="font-display text-3xl text-primary">Directory</h1>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Visible to members and staff. Contact details only show when a member chooses to share
          them.{" "}
          <Link to="/app/profile" className="text-gold hover:underline">
            Update your sharing preferences →
          </Link>
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <div className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search directory"
              placeholder="Search by name, household, class, or program"
              className="pl-10"
            />
          </div>
          <div className="flex gap-1 rounded-md border border-border bg-card p-1 text-xs">
            {(["all", "members", "staff"] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`rounded px-3 py-1 capitalize ${filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"}`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <div className="mt-10 rounded-xl border border-dashed border-border p-12 text-center text-muted-foreground">
            {error}
          </div>
        ) : loading ? (
          <div className="mt-10 text-center text-muted-foreground">Loading directory…</div>
        ) : filtered.length === 0 ? (
          <div className="mt-10 rounded-xl border border-dashed border-border p-12 text-center text-muted-foreground">
            No matches.
          </div>
        ) : (
          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filtered.map((e) => {
              const name = [e.first_name, e.last_name].filter(Boolean).join(" ") || "(unnamed)";
              return (
                <article key={e.id} className="rounded-xl border border-border bg-card p-5">
                  <div className="flex items-start gap-3">
                    {e.photo_url ? (
                      <img
                        src={e.photo_url}
                        alt={name}
                        className="h-14 w-14 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gold/15 text-sm font-semibold text-gold">
                        {initials(e.first_name, e.last_name)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-display text-lg text-primary">{name}</div>
                      <div className="mt-0.5 flex flex-wrap gap-1.5">
                        <span className="rounded bg-accent px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                          {AFFILIATION_LABELS[e.affiliation] ?? e.affiliation}
                        </span>
                        {e.is_staff && (
                          <span className="rounded bg-primary px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-primary-foreground">
                            Staff
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
                    {e.household_address && (
                      <div className="flex items-start gap-2">
                        <Home className="mt-0.5 h-3 w-3 flex-shrink-0" />
                        <span>{e.household_address}</span>
                      </div>
                    )}
                    {e.sunday_school_class && (
                      <div className="flex items-start gap-2">
                        <BookOpen className="mt-0.5 h-3 w-3 flex-shrink-0" />
                        <span>Sunday School: {e.sunday_school_class}</span>
                      </div>
                    )}
                    {e.email && (
                      <div className="flex items-start gap-2">
                        <Mail className="mt-0.5 h-3 w-3 flex-shrink-0" />
                        <a
                          href={`mailto:${e.email}`}
                          className="break-all text-foreground hover:text-gold"
                        >
                          {e.email}
                        </a>
                      </div>
                    )}
                    {e.phone && (
                      <div className="flex items-start gap-2">
                        <Phone className="mt-0.5 h-3 w-3 flex-shrink-0" />
                        <a href={`tel:${e.phone}`} className="text-foreground hover:text-gold">
                          {e.phone}
                        </a>
                      </div>
                    )}
                    {e.address && (
                      <div className="flex items-start gap-2">
                        <MapPin className="mt-0.5 h-3 w-3 flex-shrink-0" />
                        <span>{e.address}</span>
                      </div>
                    )}
                  </div>

                  {(e.programs.length > 0 || e.volunteer.length > 0) && (
                    <div className="mt-3 border-t border-border pt-3 space-y-2">
                      {e.programs.length > 0 && (
                        <div>
                          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-gold">
                            <Heart className="h-3 w-3" /> Involved in
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {e.programs.map((p) => (
                              <span
                                key={p.id}
                                className="rounded bg-gold/15 px-1.5 py-0.5 text-[11px] text-gold"
                              >
                                {p.title}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {e.volunteer.length > 0 && (
                        <div>
                          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-primary">
                            <HandHelping className="h-3 w-3" /> Volunteering
                          </div>
                          <ul className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                            {e.volunteer.slice(0, 3).map((v) => (
                              <li key={v.id}>
                                {v.title}{" "}
                                <span className="opacity-70">
                                  — {new Date(v.starts_at).toLocaleDateString()}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}

        <div className="mt-10 text-center">
          <Button asChild variant="outline">
            <Link to="/app/households">Back to the app</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
