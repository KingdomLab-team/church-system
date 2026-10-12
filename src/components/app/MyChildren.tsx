import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ageLabel } from "@/lib/checkin";
import { isAddressComplete, formatAddressDisplay, type AddressParts } from "@/lib/address";
import { upsertHouseholdFromAddress } from "@/lib/household";
import { toast } from "sonner";
import { Plus, Trash, Baby } from "lucide-react";
import { ChildParentsPanel } from "./ChildParentsPanel";

interface Child {
  id: string;
  first_name: string;
  last_name: string;
  date_of_birth: string | null;
  gender: string | null;
  allergies: string | null;
  special_notes: string | null;
  household_id: string | null;
}
interface Pickup {
  id: string;
  child_id: string;
  name: string;
  relationship: string | null;
  phone: string | null;
}

export function MyChildren({ userId }: { userId: string }) {
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [mailingAddr, setMailingAddr] = useState<AddressParts>({});
  const [children, setChildren] = useState<Child[]>([]);
  const [pickups, setPickups] = useState<Pickup[]>([]);
  const [showCustom, setShowCustom] = useState(false);
  const [custom, setCustom] = useState<AddressParts>({
    line1: "",
    line2: "",
    city: "",
    state: "",
    postal_code: "",
  });
  const [linking, setLinking] = useState(false);

  async function load() {
    const { data: profile } = await supabase
      .from("profiles")
      .select("household_id, address_line1, address_line2, city, state, postal_code")
      .eq("id", userId)
      .maybeSingle();
    setHouseholdId(profile?.household_id ?? null);
    setMailingAddr({
      line1: profile?.address_line1,
      line2: profile?.address_line2,
      city: profile?.city,
      state: profile?.state,
      postal_code: profile?.postal_code,
    });
    if (!profile?.household_id) {
      setChildren([]);
      setPickups([]);
      return;
    }
    const { data: kids } = await supabase
      .from("children")
      .select("*")
      .eq("household_id", profile.household_id)
      .order("first_name");
    setChildren((kids as Child[]) ?? []);
    if (kids && kids.length) {
      const { data: pus } = await supabase
        .from("authorized_pickups")
        .select("*")
        .in(
          "child_id",
          kids.map((k) => k.id).filter((id): id is string => !!id),
        );
      setPickups((pus as Pickup[]) ?? []);
    }
  }

  useEffect(() => {
    void load();
  }, [userId]);

  async function linkHousehold(parts: AddressParts) {
    if (!isAddressComplete(parts)) {
      toast.error("Please fill in street, city, state, and ZIP.");
      return;
    }
    setLinking(true);
    const { householdId: hh, error } = await upsertHouseholdFromAddress(parts);
    if (error || !hh) {
      toast.error(error ?? "Couldn't link household.");
      setLinking(false);
      return;
    }
    const { error: upErr } = await supabase
      .from("profiles")
      .update({ household_id: hh })
      .eq("id", userId);
    setLinking(false);
    if (upErr) {
      toast.error(upErr.message);
      return;
    }
    toast.success("Household linked");
    setShowCustom(false);
    void load();
  }

  async function addChild() {
    if (!householdId) return;
    // `created_by` lets the seed trigger confirm this parent's own link instead
    // of asking them to confirm a child they just added.
    const { error } = await supabase.from("children").insert({
      household_id: householdId,
      first_name: "New",
      last_name: "Child",
      created_by: userId,
    });
    if (error) toast.error(error.message);
    else void load();
  }

  async function updateChild(c: Child) {
    const { error } = await supabase
      .from("children")
      .update({
        first_name: c.first_name,
        last_name: c.last_name,
        date_of_birth: c.date_of_birth || null,
        gender: c.gender || null,
        allergies: c.allergies,
        special_notes: c.special_notes,
      })
      .eq("id", c.id);
    if (error) toast.error(error.message);
  }

  async function removeChild(c: Child) {
    if (
      !confirm(
        `Remove ${c.first_name} ${c.last_name}? This will also remove their authorized pickups.`,
      )
    )
      return;
    await supabase.from("authorized_pickups").delete().eq("child_id", c.id);
    const { error } = await supabase.from("children").delete().eq("id", c.id);
    if (error) toast.error(error.message);
    else {
      toast.success("Child removed");
      void load();
    }
  }

  async function addPickup(childId: string) {
    const { error } = await supabase
      .from("authorized_pickups")
      .insert({ child_id: childId, name: "New pickup" });
    if (error) toast.error(error.message);
    else void load();
  }
  async function savePickup(p: Pickup) {
    await supabase
      .from("authorized_pickups")
      .update({
        name: p.name,
        relationship: p.relationship,
        phone: p.phone,
      })
      .eq("id", p.id);
  }
  async function delPickup(id: string) {
    if (!confirm("Remove this pickup?")) return;
    await supabase.from("authorized_pickups").delete().eq("id", id);
    void load();
  }

  const mailingComplete = isAddressComplete(mailingAddr);

  return (
    <section id="children" className="mt-14 scroll-mt-24">
      <div className="flex items-center gap-2">
        <Baby className="h-5 w-5 text-gold" />
        <h2 className="font-display text-2xl text-primary">My Children</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Add your children's profiles and authorized pickups so check-in goes smoothly on Sunday.
      </p>

      {!householdId && (
        <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          <div className="font-medium">Link a household to get started</div>
          <p className="mt-1 text-muted-foreground">
            Children check in by household. Use your mailing address on file or enter a different
            home address.
          </p>

          {mailingComplete && !showCustom && (
            <div className="mt-3 space-y-2">
              <div className="rounded border border-border bg-background/60 p-3 text-xs whitespace-pre-line">
                {formatAddressDisplay(mailingAddr)}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={linking} onClick={() => linkHousehold(mailingAddr)}>
                  Use mailing address on file
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowCustom(true)}>
                  My home address is different
                </Button>
              </div>
            </div>
          )}

          {(!mailingComplete || showCustom) && (
            <div className="mt-3 space-y-2">
              {!mailingComplete && (
                <p className="text-xs text-muted-foreground">
                  No complete mailing address on your profile yet — enter your home address below.
                </p>
              )}
              <Input
                placeholder="Street address"
                value={custom.line1 ?? ""}
                onChange={(e) => setCustom((c) => ({ ...c, line1: e.target.value }))}
              />
              <Input
                placeholder="Apt / Suite (optional)"
                value={custom.line2 ?? ""}
                onChange={(e) => setCustom((c) => ({ ...c, line2: e.target.value }))}
              />
              <div className="grid gap-2 sm:grid-cols-3">
                <Input
                  placeholder="City"
                  value={custom.city ?? ""}
                  onChange={(e) => setCustom((c) => ({ ...c, city: e.target.value }))}
                />
                <Input
                  placeholder="State"
                  value={custom.state ?? ""}
                  onChange={(e) => setCustom((c) => ({ ...c, state: e.target.value }))}
                />
                <Input
                  placeholder="ZIP"
                  value={custom.postal_code ?? ""}
                  onChange={(e) => setCustom((c) => ({ ...c, postal_code: e.target.value }))}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={linking} onClick={() => linkHousehold(custom)}>
                  Link household
                </Button>
                {mailingComplete && (
                  <Button size="sm" variant="ghost" onClick={() => setShowCustom(false)}>
                    Cancel
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="mt-4 space-y-3">
        {children.map((c) => {
          const myPickups = pickups.filter((p) => p.child_id === c.id);
          return (
            <div key={c.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 grid gap-2 md:grid-cols-3">
                  <Input
                    value={c.first_name}
                    onChange={(e) =>
                      setChildren((cs) =>
                        cs.map((x) => (x.id === c.id ? { ...x, first_name: e.target.value } : x)),
                      )
                    }
                    onBlur={() => updateChild(c)}
                  />
                  <Input
                    value={c.last_name}
                    onChange={(e) =>
                      setChildren((cs) =>
                        cs.map((x) => (x.id === c.id ? { ...x, last_name: e.target.value } : x)),
                      )
                    }
                    onBlur={() => updateChild(c)}
                  />
                  <Input
                    type="date"
                    value={c.date_of_birth ?? ""}
                    onChange={(e) =>
                      setChildren((cs) =>
                        cs.map((x) =>
                          x.id === c.id ? { ...x, date_of_birth: e.target.value } : x,
                        ),
                      )
                    }
                    onBlur={() => updateChild(c)}
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => removeChild(c)}
                  title="Remove child"
                >
                  <Trash className="h-4 w-4" />
                </Button>
              </div>
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                <select
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                  value={c.gender ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setChildren((cs) => cs.map((x) => (x.id === c.id ? { ...x, gender: val } : x)));
                    void updateChild({ ...c, gender: val });
                  }}
                >
                  <option value="">Gender…</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
                <Input
                  placeholder="Allergies"
                  value={c.allergies ?? ""}
                  onChange={(e) =>
                    setChildren((cs) =>
                      cs.map((x) => (x.id === c.id ? { ...x, allergies: e.target.value } : x)),
                    )
                  }
                  onBlur={() => updateChild(c)}
                />
                <Textarea
                  className="md:col-span-2"
                  placeholder="Special notes"
                  value={c.special_notes ?? ""}
                  onChange={(e) =>
                    setChildren((cs) =>
                      cs.map((x) => (x.id === c.id ? { ...x, special_notes: e.target.value } : x)),
                    )
                  }
                  onBlur={() => updateChild(c)}
                />
              </div>
              <div className="mt-1 text-xs text-muted-foreground">{ageLabel(c.date_of_birth)}</div>

              <div className="mt-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Authorized pickups
                </div>
                <div className="mt-2 space-y-2">
                  {myPickups.map((p) => (
                    <div key={p.id} className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto]">
                      <Input
                        value={p.name}
                        onChange={(e) =>
                          setPickups((ps) =>
                            ps.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)),
                          )
                        }
                        onBlur={() => savePickup(p)}
                        placeholder="Name"
                      />
                      <Input
                        value={p.relationship ?? ""}
                        onChange={(e) =>
                          setPickups((ps) =>
                            ps.map((x) =>
                              x.id === p.id ? { ...x, relationship: e.target.value } : x,
                            ),
                          )
                        }
                        onBlur={() => savePickup(p)}
                        placeholder="Relationship"
                      />
                      <Input
                        value={p.phone ?? ""}
                        onChange={(e) =>
                          setPickups((ps) =>
                            ps.map((x) => (x.id === p.id ? { ...x, phone: e.target.value } : x)),
                          )
                        }
                        onBlur={() => savePickup(p)}
                        placeholder="Phone"
                      />
                      <Button variant="ghost" size="icon" onClick={() => delPickup(p.id)}>
                        <Trash className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => addPickup(c.id)}
                  className="mt-2"
                >
                  <Plus className="mr-1 h-3 w-3" /> Add pickup
                </Button>
              </div>
            </div>
          );
        })}
        {children.length === 0 && householdId && (
          <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            No children added yet.
          </div>
        )}
      </div>

      <Button onClick={addChild} disabled={!householdId} className="mt-3">
        <Plus className="mr-2 h-4 w-4" /> Add Child
      </Button>
    </section>
  );
}
