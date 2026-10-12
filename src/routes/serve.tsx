import { createFileRoute, Link } from "@tanstack/react-router";
import { seoLinks } from "@/lib/seo";
import { useEffect, useState } from "react";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { MapPin, Calendar, Users, ShieldCheck } from "lucide-react";
import { MemberRoster } from "@/components/site/MemberRoster";

export const Route = createFileRoute("/serve")({
  head: () => ({
    meta: [
      { title: "Serve" },
      {
        name: "description",
        content:
          "Volunteer opportunities at our church — sign up to serve our church and community.",
      },
      { property: "og:title", content: "Serve" },
      { property: "og:description", content: "Find a place to serve and sign up online." },
      ...seoLinks("/serve").meta,
    ],
    links: seoLinks("/serve").links,
  }),
  component: ServePage,
});

interface Opportunity {
  id: string;
  title: string;
  description: string | null;
  role: string | null;
  location: string | null;
  starts_at: string;
  ends_at: string | null;
  capacity: number | null;
  requires_background_check: boolean;
}

function ServePage() {
  const { user } = useAuth();
  const [checkStatus, setCheckStatus] = useState<string | null>(null);
  const [items, setItems] = useState<Opportunity[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [mySignups, setMySignups] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [signing, setSigning] = useState<Opportunity | null>(null);
  const [form, setForm] = useState({ name: "", email: "", phone: "", notes: "" });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    const nowIso = new Date().toISOString();
    const { data } = await supabase
      .from("volunteer_opportunities")
      .select(
        "id,title,description,role,location,starts_at,ends_at,capacity,requires_background_check",
      )
      .eq("is_active", true)
      .gte("starts_at", nowIso)
      .order("starts_at");
    const list = (data as Opportunity[]) ?? [];
    setItems(list);
    if (user && list.some((o) => o.requires_background_check)) {
      const { data: st } = await supabase.rpc("my_background_check_status");
      setCheckStatus((st as string | null) ?? "none");
    }
    if (list.length) {
      // volunteer_signups rows are only readable by staff and the signer, so
      // counts come from a count-only RPC that works for anonymous visitors.
      const ids = list.map((o) => o.id);
      const [{ data: countRows }, { data: sigs }] = await Promise.all([
        supabase.rpc("get_volunteer_signup_counts", { _opp_ids: ids }),
        user
          ? supabase
              .from("volunteer_signups")
              .select("opportunity_id,user_id")
              .in("opportunity_id", ids)
          : Promise.resolve({ data: [] as { opportunity_id: string; user_id: string | null }[] }),
      ]);
      const c: Record<string, number> = {};
      for (const r of countRows ?? []) c[r.opportunity_id] = Number(r.signup_count);
      const mine = new Set<string>();
      for (const s of sigs ?? []) {
        if (user && s.user_id === user.id) mine.add(s.opportunity_id);
      }
      setCounts(c);
      setMySignups(mine);
    }
    setLoading(false);
  }
  useEffect(() => {
    void load();
  }, [user]);

  async function startSignup(o: Opportunity) {
    setSigning(o);
    let name = "";
    let phone = "";
    if (user) {
      const { data: p } = await supabase
        .from("profiles")
        .select("first_name,last_name,phone")
        .eq("id", user.id)
        .maybeSingle();
      if (p) {
        name = `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim();
        phone = p.phone ?? "";
      }
    }
    setForm({ name, email: user?.email ?? "", phone, notes: "" });
  }

  async function submitSignup() {
    if (!signing) return;
    if (!form.name.trim()) return toast.error("Name required");
    if (form.email.trim() && !isLikelyEmail(form.email)) return toast.error(EMAIL_ERROR);
    setSaving(true);
    const { error } = await supabase.from("volunteer_signups").insert({
      opportunity_id: signing.id,
      user_id: user?.id ?? null,
      name: form.name,
      email: form.email || null,
      phone: form.phone || null,
      notes: form.notes || null,
    });
    setSaving(false);
    if (error) return toast.error("Could not sign up", { description: error.message });
    toast.success("Thank you for signing up!");
    setSigning(null);
    await load();
  }

  return (
    <PublicLayout>
      <PageHero pageKey="serve" />
      <section className="mx-auto max-w-7xl px-4 py-16 md:px-6">
        {loading ? (
          <div className="py-12 text-center text-sm text-muted-foreground">Loading…</div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-12 text-center text-muted-foreground">
            No volunteer opportunities posted right now. Check back soon — or{" "}
            <Link to="/contact" className="text-gold hover:underline">
              contact us
            </Link>{" "}
            to ask how to help.
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {items.map((o) => {
              const filled = counts[o.id] ?? 0;
              const full = o.capacity != null && filled >= o.capacity;
              const signedUp = mySignups.has(o.id);
              const blocked = o.requires_background_check && !!user && checkStatus !== "cleared";
              return (
                <article
                  key={o.id}
                  className="flex flex-col rounded-xl border border-border bg-card p-6"
                >
                  {o.role && (
                    <div className="text-xs font-semibold uppercase tracking-widest text-gold">
                      {o.role}
                    </div>
                  )}
                  <h3 className="mt-1 font-display text-2xl text-primary">{o.title}</h3>
                  <div className="mt-2 space-y-1 text-sm text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-3 w-3" />{" "}
                      {new Date(o.starts_at).toLocaleString(undefined, {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </div>
                    {o.location && (
                      <div className="flex items-center gap-2">
                        <MapPin className="h-3 w-3" /> {o.location}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <Users className="h-3 w-3" /> {filled}
                      {o.capacity != null ? ` of ${o.capacity}` : ""} signed up
                    </div>
                  </div>
                  {o.description && <p className="mt-3 flex-1 text-sm">{o.description}</p>}
                  {o.requires_background_check && (
                    <p className="mt-3 flex items-start gap-2 rounded-md bg-primary/5 p-2 text-xs text-muted-foreground">
                      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>
                        This role works with children and needs a cleared background check.
                        {blocked &&
                          " Yours is not on file as cleared yet; contact the church office and we will get you started."}
                      </span>
                    </p>
                  )}
                  <div className="mt-4">
                    {signedUp ? (
                      <Button variant="outline" disabled className="w-full">
                        You're signed up ✓
                      </Button>
                    ) : (
                      <Button
                        variant="hero"
                        disabled={full || blocked}
                        onClick={() => startSignup(o)}
                        className="w-full"
                      >
                        {full ? "Filled" : blocked ? "Background check needed" : "Sign up"}
                      </Button>
                    )}
                  </div>
                  <MemberRoster source="volunteer" id={o.id} label="Who's signed up" />
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Dialog open={!!signing} onOpenChange={(v) => !v && setSigning(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Sign up: {signing?.title}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Name *</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <Label>Phone</Label>
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSigning(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={submitSignup} disabled={saving}>
              {saving ? "Submitting…" : "Sign up"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PublicLayout>
  );
}
