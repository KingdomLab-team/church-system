import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HandHelping, Calendar, MapPin, Users, Heart, Check, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useChurchSettings } from "@/hooks/useChurchSettings";
import {
  appKeys,
  fetchMissions,
  fetchServe,
  fmtDay,
  fmtTime,
  type AppMission,
  type ServeData,
  type ServeOpportunity,
} from "@/lib/app-data";
import { AppPageTitle, EmptyState, ListSkeleton, SectionTitle } from "@/components/app/AppPage";
import { PullToRefresh } from "@/components/app/PullToRefresh";
import { SignInGate, useSignInHref } from "@/components/app/SignInGate";
import { ProgramRegistrationButton } from "@/components/app/ProgramRegistrationButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Link } from "@tanstack/react-router";

// Serve tab: volunteer opportunities (public browse, sign in to sign up) and
// mission trips with "get updates" registration.
export const Route = createFileRoute("/app/serve")({
  head: () => ({ meta: [{ title: "Serve" }] }),
  component: ServePage,
});

function ServePage() {
  const { user } = useAuth();
  const church = useChurchSettings();
  const queryClient = useQueryClient();
  const signInHref = useSignInHref();
  const userId = user?.id ?? null;
  const [signing, setSigning] = useState<ServeOpportunity | null>(null);
  const [form, setForm] = useState({ name: "", email: "", phone: "", notes: "" });

  const serve = useQuery({
    queryKey: appKeys.serve(userId),
    queryFn: () => fetchServe(userId),
    staleTime: 60_000,
  });
  const missions = useQuery({
    queryKey: appKeys.missions,
    queryFn: fetchMissions,
    staleTime: 60_000,
    enabled: church.content !== undefined,
  });

  async function openSignup(o: ServeOpportunity) {
    if (!user) return;
    const { data: p } = await supabase
      .from("profiles")
      .select("first_name,last_name,phone")
      .eq("id", user.id)
      .maybeSingle();
    setForm({
      name: `${p?.first_name ?? ""} ${p?.last_name ?? ""}`.trim(),
      email: user.email ?? "",
      phone: p?.phone ?? "",
      notes: "",
    });
    setSigning(o);
  }

  const signUp = useMutation({
    mutationFn: async (o: ServeOpportunity) => {
      if (!user) throw new Error("Sign in first");
      if (!form.name.trim()) throw new Error("Please enter your name.");
      const { data, error } = await supabase
        .from("volunteer_signups")
        .insert({
          opportunity_id: o.id,
          user_id: user.id,
          name: form.name.trim(),
          email: form.email || null,
          phone: form.phone || null,
          notes: form.notes || null,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      return data.id as string;
    },
    onMutate: async (o) => {
      // Optimistic: mark as signed up immediately.
      const key = appKeys.serve(userId);
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<ServeData>(key);
      if (prev) {
        queryClient.setQueryData<ServeData>(key, {
          ...prev,
          counts: { ...prev.counts, [o.id]: (prev.counts[o.id] ?? 0) + 1 },
          mine: { ...prev.mine, [o.id]: "pending" },
        });
      }
      setSigning(null);
      return { prev };
    },
    onError: (e, _o, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(appKeys.serve(userId), ctx.prev);
      toast.error(e instanceof Error ? e.message : "Could not sign up");
    },
    onSuccess: () => toast.success("You're signed up. Thank you!"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: appKeys.serve(userId) }),
  });

  const cancel = useMutation({
    mutationFn: async (o: ServeOpportunity) => {
      const id = serve.data?.mine[o.id];
      if (!id || id === "pending") throw new Error("Please wait a moment and try again.");
      const { error } = await supabase.from("volunteer_signups").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onMutate: async (o) => {
      const key = appKeys.serve(userId);
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<ServeData>(key);
      if (prev) {
        const mine = { ...prev.mine };
        delete mine[o.id];
        queryClient.setQueryData<ServeData>(key, {
          ...prev,
          counts: { ...prev.counts, [o.id]: Math.max(0, (prev.counts[o.id] ?? 1) - 1) },
          mine,
        });
      }
      return { prev };
    },
    onError: (e, _o, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(appKeys.serve(userId), ctx.prev);
      toast.error(e instanceof Error ? e.message : "Could not cancel");
    },
    onSuccess: () => toast.success("Sign-up cancelled"),
    onSettled: () => queryClient.invalidateQueries({ queryKey: appKeys.serve(userId) }),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["app", "serve"] });
  const items = serve.data?.items ?? [];
  const mineList = items.filter((o) => serve.data?.mine[o.id]);

  return (
    <PullToRefresh onRefresh={refresh}>
      <AppPageTitle title="Serve" subtitle="Find a place to help and sign up in a tap." />

      {mineList.length > 0 && (
        <>
          <SectionTitle>My upcoming</SectionTitle>
          <ul className="mb-2 space-y-2">
            {mineList.map((o) => (
              <li
                key={o.id}
                className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm"
              >
                <Check className="h-5 w-5 shrink-0 text-emerald-600" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{o.title}</div>
                  <div className="text-xs text-muted-foreground">
                    {fmtDay(new Date(o.starts_at))} · {fmtTime(new Date(o.starts_at))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <SectionTitle>Open opportunities</SectionTitle>
      {serve.isPending ? (
        <ListSkeleton rows={4} height="h-28" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={HandHelping}
          title="No open slots right now"
          body="Check back soon. New opportunities show up here as the church posts them."
        />
      ) : (
        <ul className="space-y-3">
          {items.map((o) => {
            const filled = serve.data?.counts[o.id] ?? 0;
            const full = o.capacity != null && filled >= o.capacity;
            const signedUp = Boolean(serve.data?.mine[o.id]);
            const start = new Date(o.starts_at);
            const blocked =
              o.requires_background_check && !!user && serve.data?.checkStatus !== "cleared";
            return (
              <li key={o.id} className="rounded-2xl border border-border bg-card p-4">
                {o.role && (
                  <div className="text-[10px] font-semibold uppercase tracking-widest text-gold">
                    {o.role}
                  </div>
                )}
                <div className="font-display text-lg text-primary">{o.title}</div>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" /> {fmtDay(start)} · {fmtTime(start)}
                  </span>
                  {o.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" /> {o.location}
                    </span>
                  )}
                  {user && (
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" /> {filled}
                      {o.capacity != null ? ` of ${o.capacity}` : ""}
                    </span>
                  )}
                </div>
                {o.description && (
                  <p className="mt-2 text-sm text-muted-foreground">{o.description}</p>
                )}
                {o.requires_background_check && (
                  <p className="mt-2 flex items-start gap-2 rounded-lg bg-primary/5 p-2 text-xs text-muted-foreground">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                    <span>
                      Works with children; a cleared background check is required.
                      {blocked &&
                        " Yours is not on file as cleared yet. Contact the office to get started."}
                    </span>
                  </p>
                )}
                <div className="mt-3">
                  {!user ? (
                    <Button asChild variant="outline" className="h-11 w-full">
                      <Link to="/login" search={{ redirect: signInHref }}>
                        Sign in to sign up
                      </Link>
                    </Button>
                  ) : signedUp ? (
                    <Button
                      variant="outline"
                      className="h-11 w-full"
                      disabled={cancel.isPending}
                      onClick={() => cancel.mutate(o)}
                    >
                      <Check className="mr-2 h-4 w-4 text-emerald-600" /> Signed up · tap to cancel
                    </Button>
                  ) : (
                    <Button
                      variant="hero"
                      className="h-11 w-full"
                      disabled={full || blocked}
                      onClick={() => void openSignup(o)}
                    >
                      {full ? "Filled" : blocked ? "Background check needed" : "Sign up"}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <SectionTitle>Missions</SectionTitle>
      {missions.isPending ? (
        <ListSkeleton rows={2} height="h-40" />
      ) : (missions.data ?? []).length === 0 ? (
        <EmptyState
          icon={Heart}
          title="No mission trips posted"
          body="Upcoming trips will appear here."
        />
      ) : (
        <ul className="space-y-3">
          {(missions.data ?? []).map((m) => (
            <MissionCard key={m.id} m={m} />
          ))}
        </ul>
      )}

      <Drawer open={!!signing} onOpenChange={(v) => !v && setSigning(null)}>
        <DrawerContent>
          {signing && (
            <div className="pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <DrawerHeader className="text-left">
                <DrawerTitle className="font-display text-xl text-primary">
                  Sign up: {signing.title}
                </DrawerTitle>
                <DrawerDescription>
                  {fmtDay(new Date(signing.starts_at))} · {fmtTime(new Date(signing.starts_at))}
                </DrawerDescription>
              </DrawerHeader>
              <SignInGate compact>
                <div className="space-y-3 px-4">
                  <div>
                    <Label htmlFor="serve-name">Name</Label>
                    <Input
                      id="serve-name"
                      className="h-12 text-base"
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="serve-phone">Phone</Label>
                    <Input
                      id="serve-phone"
                      type="tel"
                      className="h-12 text-base"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    />
                  </div>
                  <div>
                    <Label htmlFor="serve-notes">Notes (optional)</Label>
                    <Textarea
                      id="serve-notes"
                      rows={2}
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    />
                  </div>
                  <Button
                    className="h-12 w-full text-base"
                    variant="hero"
                    disabled={signUp.isPending}
                    onClick={() => signUp.mutate(signing)}
                  >
                    Confirm sign-up
                  </Button>
                </div>
              </SignInGate>
            </div>
          )}
        </DrawerContent>
      </Drawer>
    </PullToRefresh>
  );
}

function whenLabel(m: AppMission): string {
  if (m.is_ongoing) return "Ongoing";
  if (m.schedule_note) return m.schedule_note;
  if (m.starts_on) {
    const s = new Date(m.starts_on + "T00:00:00").toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    if (m.ends_on) {
      const e = new Date(m.ends_on + "T00:00:00").toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
      return `${s} – ${e}`;
    }
    return s;
  }
  return "";
}

function MissionCard({ m }: { m: AppMission }) {
  return (
    <li className="overflow-hidden rounded-2xl border border-border bg-card">
      {m.photo_url ? (
        <img src={m.photo_url} alt="" className="h-36 w-full object-cover" loading="lazy" />
      ) : (
        <div className="h-20 w-full bg-[image:var(--gradient-gold)]" />
      )}
      <div className="p-4">
        <div className="font-display text-lg text-primary">{m.title}</div>
        {whenLabel(m) && (
          <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest text-gold">
            {whenLabel(m)}
          </div>
        )}
        {m.description && (
          <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{m.description}</p>
        )}
        <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
          {m.location && <div>📍 {m.location}</div>}
          {m.leader_name && <div>👤 {m.leader_name}</div>}
          {m.cost_cents != null && m.cost_cents > 0 && (
            <div>💲 ${(m.cost_cents / 100).toFixed(2)}</div>
          )}
        </div>
        <div className="mt-3">
          <ProgramRegistrationButton programId={m.id} />
        </div>
      </div>
    </li>
  );
}
