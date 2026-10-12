import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Users, Search } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { listPublicGroups, myGroups } from "@/utils/groups.functions";
import { AppPageTitle, EmptyState, ListSkeleton, SectionTitle } from "@/components/app/AppPage";
import { PullToRefresh } from "@/components/app/PullToRefresh";
import { GroupCard } from "@/components/app/GroupCard";
import { Input } from "@/components/ui/input";

// Groups tab: my groups first, then browse every public group with search and
// a type filter. Public browse; join requests need a sign-in.
export const Route = createFileRoute("/app/groups/")({
  head: () => ({ meta: [{ title: "Groups" }] }),
  component: GroupsPage,
});

function GroupsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [type, setType] = useState<string>("all");

  const all = useQuery({
    queryKey: ["app", "groups", "public"],
    queryFn: () => listPublicGroups(),
    staleTime: 60_000,
  });
  const mine = useQuery({
    queryKey: ["app", "groups", "mine", user?.id ?? "anon"],
    queryFn: () => myGroups(),
    enabled: !!user,
    staleTime: 30_000,
  });

  const types = useMemo(() => {
    const set = new Set<string>();
    for (const g of all.data?.groups ?? []) if (g.group_type) set.add(g.group_type);
    return Array.from(set).sort();
  }, [all.data]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (all.data?.groups ?? []).filter((g) => {
      if (type !== "all" && g.group_type !== type) return false;
      if (!term) return true;
      return [g.name, g.description ?? "", g.location ?? "", g.group_type ?? ""].some((v) =>
        v.toLowerCase().includes(term),
      );
    });
  }, [all.data, q, type]);

  return (
    <PullToRefresh onRefresh={() => queryClient.invalidateQueries({ queryKey: ["app", "groups"] })}>
      <AppPageTitle title="Groups" subtitle="Find your people. Small groups, classes, and teams." />

      {user && mine.data && mine.data.groups.length > 0 && (
        <>
          <SectionTitle>My groups</SectionTitle>
          <div className="mb-2 space-y-3">
            {mine.data.groups.map((g) => (
              <GroupCard key={g.id} g={g} />
            ))}
          </div>
        </>
      )}

      <SectionTitle>Browse</SectionTitle>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Search groups"
          placeholder="Search groups"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-12 rounded-xl pl-10 text-base"
        />
      </div>
      {types.length > 0 && (
        <div className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {["all", ...types].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={`h-9 shrink-0 rounded-full border px-4 text-sm ${
                type === t
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground"
              }`}
            >
              {t === "all" ? "All" : t}
            </button>
          ))}
        </div>
      )}

      {all.isPending ? (
        <ListSkeleton rows={4} height="h-28" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={q || type !== "all" ? "No matching groups" : "No groups yet"}
          body={
            q || type !== "all"
              ? "Try a different search or filter."
              : "When the church adds groups, they'll show up here."
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((g) => (
            <GroupCard
              key={g.id}
              g={{
                ...g,
                my_role: mine.data?.groups.find((m) => m.id === g.id)?.my_role ?? null,
                pending: mine.data?.groups.find((m) => m.id === g.id)?.pending ?? false,
              }}
            />
          ))}
        </div>
      )}
    </PullToRefresh>
  );
}
