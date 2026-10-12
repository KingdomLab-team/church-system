import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { FamilySearch, type FoundFamily } from "@/components/checkin/FamilySearch";
import { HouseholdWizard } from "@/components/households/HouseholdWizard";
import { createHouseholdWithMembers } from "@/utils/households-admin.functions";
import { ChildSelector } from "@/components/checkin/ChildSelector";
import { SecurityCodeEntry } from "@/components/checkin/SecurityCodeEntry";
import { ActiveBoard } from "@/components/checkin/ActiveBoard";
import { usePrintLabels } from "@/components/checkin/CheckinLabel";
import { useServerFn } from "@tanstack/react-start";
import {
  checkInChildren,
  lookupByCode,
  checkOutSessions,
  sendCheckinAlert,
} from "@/utils/checkin.functions";
import { supabase } from "@/integrations/supabase/client";
import { fuzzyNameMatch, todayISO } from "@/lib/checkin";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, Printer, UserPlus } from "lucide-react";
import { CheckoutPinCard } from "@/components/admin/CheckoutPinCard";
import { PendingCheckinTab } from "@/components/checkin/PendingCheckinTab";

export const Route = createFileRoute("/admin/checkin/")({
  head: () => ({ meta: [{ title: "Check-In · Admin" }] }),
  // `?pending=<token>` arrives when a staff phone scans a parent's QR code.
  validateSearch: (s: Record<string, unknown>): { pending?: string } => ({
    ...(typeof s.pending === "string" ? { pending: s.pending } : {}),
  }),
  component: CheckinPage,
});

function CheckinPage() {
  const { pending } = Route.useSearch();
  return (
    <div className="p-6 md:p-10">
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
            Children's Ministry
          </div>
          <h1 className="mt-2 font-display text-4xl text-primary">Check-In</h1>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link to="/admin/checkin/rooms">Manage Rooms</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/admin/checkin/children">Children</Link>
          </Button>
        </div>
      </div>

      <Tabs defaultValue={pending ? "mobile" : "checkin"} className="mt-8">
        <TabsList className="h-12">
          <TabsTrigger value="checkin" className="text-base">
            Check In
          </TabsTrigger>
          <TabsTrigger value="mobile" className="text-base">
            From the App
          </TabsTrigger>
          <TabsTrigger value="checkout" className="text-base">
            Check Out
          </TabsTrigger>
          <TabsTrigger value="board" className="text-base">
            Currently Checked In
          </TabsTrigger>
        </TabsList>

        <TabsContent value="checkin" className="mt-6">
          <CheckInTab />
        </TabsContent>
        <TabsContent value="mobile" className="mt-6">
          <PendingCheckinTab initialToken={pending} />
        </TabsContent>
        <TabsContent value="checkout" className="mt-6">
          <CheckOutTab />
        </TabsContent>
        <TabsContent value="board" className="mt-6">
          <ActiveBoard />
        </TabsContent>
      </Tabs>

      <div className="mt-8 max-w-2xl">
        <CheckoutPinCard />
      </div>
    </div>
  );
}

// ---- Check-In Tab ----

function CheckInTab() {
  const [family, setFamily] = useState<FoundFamily | null>(null);
  const [selection, setSelection] = useState<{ childId: string; roomId: string }[]>([]);
  const [serviceDate] = useState(todayISO());
  const [newFamilyOpen, setNewFamilyOpen] = useState(false);
  const checkIn = useServerFn(checkInChildren);
  const createHousehold = useServerFn(createHouseholdWithMembers);
  const { print, rendered } = usePrintLabels();

  // After creating a family at the desk, load it back and go straight to child selection.
  async function openCreatedFamily(householdId: string) {
    const { data: members } = await supabase
      .from("household_members")
      .select(
        "id, first_name, last_name, phone, date_of_birth, photo_url, allergies, household_id, member_kind",
      )
      .eq("household_id", householdId)
      .eq("active", true);
    const adults = (members ?? []).filter((m: any) => m.member_kind === "adult");
    const kids = (members ?? []).filter((m: any) => m.member_kind === "child");
    const last = adults[0]?.last_name || kids[0]?.last_name || "New";
    setFamily({
      household_id: householdId,
      household_label: `${last} household`,
      parents: adults,
      children: kids,
    });
  }

  async function doCheckIn(withPrint: boolean) {
    if (selection.length === 0) {
      toast.error("Select at least one child and a room.");
      return;
    }
    const room_assignments: Record<string, string> = {};
    for (const s of selection) room_assignments[s.childId] = s.roomId;
    const res = await checkIn({
      data: {
        child_ids: selection.map((s) => s.childId),
        room_assignments,
        service_date: serviceDate,
      },
    });
    if (!res.ok) {
      toast.error("Check-in failed", {
        description: ("reason" in res ? res.reason : undefined) as string,
      });
      return;
    }
    toast.success(`Checked in ${res.sessions.length} child(ren)`);

    if (withPrint && family) {
      const { data: rooms } = await supabase.from("checkin_rooms").select("id, name");
      const labels = res.sessions.map((s: any) => {
        const child = family.children.find((c) => c.id === s.child_id);
        const room = (rooms ?? []).find((r) => r.id === s.room_id);
        return {
          childName: child ? `${child.first_name}` : "Child",
          roomName: room?.name ?? "—",
          securityCode: s.security_code,
          allergies: child?.allergies ?? null,
          serviceDate: s.service_date,
          checkinTime: new Date(s.checked_in_at).toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          }),
          copies: 1,
        };
      });
      print(labels);
    }

    setFamily(null);
    setSelection([]);
  }

  return (
    <div>
      {rendered}
      {!family ? (
        <div>
          <FamilySearch onPick={setFamily} />
          <div className="mt-4 rounded-lg border border-dashed border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-muted-foreground">
                First time here? Create the family once — parent contact info and children — then
                check the kids straight in.
              </div>
              <Button variant="outline" onClick={() => setNewFamilyOpen(true)}>
                <UserPlus className="mr-2 h-4 w-4" /> New family
              </Button>
            </div>
          </div>
          <HouseholdWizard
            open={newFamilyOpen}
            onOpenChange={setNewFamilyOpen}
            onCreate={async (payload) => {
              try {
                const res = await createHousehold({ data: payload });
                toast.success("Family created");
                setNewFamilyOpen(false);
                await openCreatedFamily(res.id);
                return res.id;
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Failed to create family");
                return null;
              }
            }}
          />
        </div>
      ) : (
        <div>
          <button
            onClick={() => {
              setFamily(null);
              setSelection([]);
            }}
            className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" /> Back to search
          </button>
          <div className="font-display text-2xl text-primary">{family.household_label}</div>
          <p className="text-sm text-muted-foreground">Service date: {serviceDate}</p>
          <div className="mt-4">
            <ChildSelector children={family.children} onChange={setSelection} />
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button onClick={() => doCheckIn(true)} size="lg" className="h-12">
              <Printer className="mr-2 h-4 w-4" /> Print Labels &amp; Check In
            </Button>
            <Button onClick={() => doCheckIn(false)} variant="outline" size="lg" className="h-12">
              Check in without printing
            </Button>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Set your label printer (Dymo 30252 / Brother DK-1201) as default with “Actual size”
            print settings.
          </p>
        </div>
      )}
    </div>
  );
}

// ---- Check-Out Tab ----

function CheckOutTab() {
  const [matched, setMatched] = useState<Awaited<ReturnType<typeof lookupByCode>> | null>(null);
  const [pickupName, setPickupName] = useState("");
  const [restrictedEnabled, setRestrictedEnabled] = useState(false);
  const lookup = useServerFn(lookupByCode);
  const checkOut = useServerFn(checkOutSessions);
  const sendAlert = useServerFn(sendCheckinAlert);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("value")
        .eq("key", "checkin.restricted_pickup_enabled")
        .maybeSingle();
      setRestrictedEnabled(data?.value === "true");
    })();
  }, []);

  async function onSubmit(code: string) {
    const res = await lookup({ data: { code } });
    if (!res.ok) {
      toast.error("Lookup failed");
      return;
    }
    if (!res.sessions || res.sessions.length === 0) {
      toast.error("No active check-in for that code");
      return;
    }
    setMatched(res);
    setPickupName("");
  }

  async function confirmCheckout(unlisted: boolean) {
    if (!matched || !matched.ok) return;
    if (!pickupName.trim()) {
      toast.error("Enter a pickup name");
      return;
    }
    const res = await checkOut({
      data: {
        session_ids: matched.sessions.map((s: any) => s.id),
        picked_up_by: pickupName.trim(),
        was_unlisted: unlisted,
      },
    });
    if (!res.ok) {
      toast.error("Checkout failed");
      return;
    }
    if (unlisted) {
      // SMS first authorized pickup of first child
      for (const sess of matched.sessions as any[]) {
        const child = (matched.children as any[]).find((c) => c.id === sess.child_id);
        const pu =
          (matched.pickups as any[]).find((p) => p.child_id === sess.child_id && p.phone) ??
          ((matched as any).contacts as any[]).find(
            (ct) => ct.household_id === child?.household_id && ct.phone,
          );
        if (pu && child) {
          await sendAlert({
            data: {
              child_id: child.id,
              child_name: `${child.first_name} ${child.last_name}`,
              to_phone: pu.phone,
              reason: "unlisted_pickup",
              pickup_name: pickupName.trim(),
            },
          });
          break;
        }
      }
    }
    toast.success("Checked out");
    setMatched(null);
  }

  if (!matched || !matched.ok) {
    return <SecurityCodeEntry onSubmit={onSubmit} />;
  }

  const allPickups = matched.pickups as any[];
  const allRestricted = matched.restricted as any[];
  const restrictedHit =
    restrictedEnabled &&
    pickupName.trim().length > 1 &&
    allRestricted.some((r) => fuzzyNameMatch(pickupName, r.name));

  return (
    <div className="mx-auto max-w-3xl">
      <button
        onClick={() => setMatched(null)}
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> New code
      </button>

      <div className="space-y-3">
        {(matched.children as any[]).map((c) => {
          const sess = (matched.sessions as any[]).find((s) => s.child_id === c.id);
          const room = (matched.rooms as any[]).find((r) => r.id === sess?.room_id);
          const pickups = allPickups.filter((p) => p.child_id === c.id);
          const contacts = ((matched as any).contacts as any[]).filter(
            (ct) => ct.household_id === c.household_id,
          );
          return (
            <div key={c.id} className="rounded-lg border border-border bg-card p-4">
              <div className="flex items-center gap-3">
                {c.photo_url ? (
                  <img src={c.photo_url} alt="" className="h-14 w-14 rounded-full object-cover" />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted">
                    {c.first_name[0]}
                  </div>
                )}
                <div className="flex-1">
                  <div className="font-medium">
                    {c.first_name} {c.last_name}
                  </div>
                  <div className="text-sm text-muted-foreground">{room?.name ?? "—"}</div>
                </div>
              </div>
              {contacts.length > 0 && (
                <div className="mt-3">
                  <div className="text-xs uppercase tracking-wider text-muted-foreground">
                    Household contacts
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {contacts.map((ct) => (
                      <button
                        key={ct.member_id}
                        onClick={() => setPickupName(ct.name)}
                        className="rounded bg-gold/15 px-2 py-1 text-sm font-medium hover:bg-accent"
                      >
                        {ct.name} ({ct.role === "primary" ? "primary" : "secondary"})
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {pickups.length > 0 && (
                <div className="mt-3">
                  <div className="text-xs uppercase tracking-wider text-muted-foreground">
                    Authorized pickups
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {pickups.map((p) => (
                      <button
                        key={p.id}
                        onClick={() => setPickupName(p.name)}
                        className="rounded bg-muted px-2 py-1 text-sm hover:bg-accent"
                      >
                        {p.name}
                        {p.relationship ? ` (${p.relationship})` : ""}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-6">
        <label className="text-sm font-medium">Picking up:</label>
        <input
          value={pickupName}
          onChange={(e) => setPickupName(e.target.value)}
          placeholder="Tap an authorized name above or type one in"
          className="mt-1 h-12 w-full rounded-md border border-input bg-background px-3 text-base"
        />
        {restrictedHit && (
          <div className="mt-2 flex items-center gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="h-5 w-5" />
            This name matches a restricted pickup entry. Verify before releasing the child.
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => confirmCheckout(false)} size="lg" className="h-12">
          Complete Checkout (authorized)
        </Button>
        <Button onClick={() => confirmCheckout(true)} size="lg" variant="outline" className="h-12">
          Checkout — unlisted pickup (SMS family)
        </Button>
      </div>
    </div>
  );
}
