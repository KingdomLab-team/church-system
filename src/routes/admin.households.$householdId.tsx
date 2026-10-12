import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CustomFieldsPanel } from "@/components/admin/CustomFieldsPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  ChevronLeft,
  Home,
  UserPlus,
  GitMerge,
  Trash2,
  Pencil,
  Save,
  X,
  Baby,
  Users,
  Star,
  StarHalf,
  Link2,
  QrCode,
  Move,
} from "lucide-react";
import QRCode from "qrcode";
import { ageLabel } from "@/lib/checkin";
import {
  getHouseholdDetail,
  updateHousehold,
  addMember,
  updateMember,
  removeMember,
  setPrimaryMember,
  setSecondaryMember,
  reassignMember,
  linkMemberToProfile,
  generateMemberCard,
  mergeHouseholds,
  deleteHousehold,
  searchHouseholds,
  searchProfilesToLink,
  type HouseholdMemberRow,
} from "@/utils/households-admin.functions";

export const Route = createFileRoute("/admin/households/$householdId")({
  head: () => ({ meta: [{ title: "Household · Admin" }] }),
  component: HouseholdDetail,
});

function useDebounced<T>(value: T, delay = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

type AffOption = "visitor" | "attendee" | "interested" | "member_pending" | "member" | "declined";
const AFF_LABEL: Record<string, string> = {
  visitor: "Guest",
  attendee: "Attendee",
  interested: "Interested",
  member_pending: "Member (pending)",
  member: "Member",
  declined: "Declined",
};

interface Household {
  id: string;
  name: string | null;
  sort_name: string | null;
  address_display: string | null;
  primary_member_id: string | null;
  secondary_member_id: string | null;
}

function HouseholdDetail() {
  const { householdId } = Route.useParams();
  const navigate = useNavigate();
  const get = useServerFn(getHouseholdDetail);
  const updateHh = useServerFn(updateHousehold);
  const addMem = useServerFn(addMember);
  const updateMem = useServerFn(updateMember);
  const removeMem = useServerFn(removeMember);
  const setPrimary = useServerFn(setPrimaryMember);
  const setSecondary = useServerFn(setSecondaryMember);
  const reassign = useServerFn(reassignMember);
  const linkProfile = useServerFn(linkMemberToProfile);
  const genCard = useServerFn(generateMemberCard);
  const merge = useServerFn(mergeHouseholds);
  const remove = useServerFn(deleteHousehold);
  const searchHh = useServerFn(searchHouseholds);
  const searchProfiles = useServerFn(searchProfilesToLink);

  const [household, setHousehold] = useState<Household | null>(null);
  const [members, setMembers] = useState<HouseholdMemberRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [editingHeader, setEditingHeader] = useState(false);
  const [name, setName] = useState("");
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [stateVal, setStateVal] = useState("");
  const [zip, setZip] = useState("");

  const [memberDialog, setMemberDialog] = useState<{
    mode: "add" | "edit";
    kind: "adult" | "child";
    member?: HouseholdMemberRow;
  } | null>(null);
  const [reassignFor, setReassignFor] = useState<HouseholdMemberRow | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [linkFor, setLinkFor] = useState<HouseholdMemberRow | null>(null);
  const [cardFor, setCardFor] = useState<{ member: HouseholdMemberRow; token: string } | null>(
    null,
  );

  const reload = useMemo(
    () => async () => {
      setLoading(true);
      try {
        const res = await get({ data: { householdId } });
        const hh = res.household as Household;
        setHousehold(hh);
        setMembers(res.members as HouseholdMemberRow[]);
        setName(hh.name ?? "");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Failed to load");
      } finally {
        setLoading(false);
      }
    },
    [get, householdId],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  if (loading || !household) {
    return <div className="p-8 text-center text-muted-foreground">Loading…</div>;
  }

  const adults = members.filter((m) => m.member_kind === "adult");
  const children = members.filter((m) => m.member_kind === "child");
  const label =
    household.name?.trim() ||
    household.sort_name ||
    household.address_display?.split("\n")[0] ||
    "Household";

  async function saveHeader() {
    const addressComplete = line1.trim() && city.trim() && stateVal.trim() && zip.trim();
    try {
      await updateHh({
        data: {
          householdId,
          name: name.trim() || null,
          address: addressComplete
            ? { line1, line2: line2 || null, city, state: stateVal, postal_code: zip }
            : undefined,
        },
      });
      toast.success("Household updated");
      setEditingHeader(false);
      void reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }

  return (
    <div className="mx-auto max-w-5xl p-4 md:p-8">
      <div className="mb-4">
        <Link
          to="/admin/households"
          className="inline-flex items-center text-sm text-muted-foreground hover:text-primary"
        >
          <ChevronLeft className="mr-1 h-4 w-4" /> All households
        </Link>
      </div>

      <div className="mb-6 rounded-lg border border-border bg-card p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <Home className="h-5 w-5 text-gold" />
              <h1 className="font-display text-xl text-primary">{label}</h1>
            </div>
            {!editingHeader ? (
              <div className="mt-2 whitespace-pre-line text-sm text-muted-foreground">
                {household.address_display || "No address on file"}
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                <div>
                  <Label>Household name (optional)</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Defaults to primary contact's last name"
                  />
                </div>
                <div>
                  <Label>Address line 1</Label>
                  <Input value={line1} onChange={(e) => setLine1(e.target.value)} />
                </div>
                <div>
                  <Label>Address line 2</Label>
                  <Input value={line2} onChange={(e) => setLine2(e.target.value)} />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <Label>City</Label>
                    <Input value={city} onChange={(e) => setCity(e.target.value)} />
                  </div>
                  <div>
                    <Label>State</Label>
                    <Input value={stateVal} onChange={(e) => setStateVal(e.target.value)} />
                  </div>
                  <div>
                    <Label>ZIP</Label>
                    <Input value={zip} onChange={(e) => setZip(e.target.value)} />
                  </div>
                </div>
              </div>
            )}
          </div>
          <div className="flex gap-2">
            {!editingHeader ? (
              <Button variant="outline" size="sm" onClick={() => setEditingHeader(true)}>
                <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditingHeader(false);
                    setName(household.name ?? "");
                  }}
                >
                  <X className="mr-1 h-3.5 w-3.5" /> Cancel
                </Button>
                <Button size="sm" onClick={saveHeader}>
                  <Save className="mr-1 h-3.5 w-3.5" /> Save
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      <CustomFieldsPanel
        entity="household"
        entityId={householdId}
        className="mb-6 rounded-lg border border-border bg-card p-5"
      />

      <MemberSection
        title="Adults"
        icon={<Users className="h-4 w-4" />}
        members={adults}
        kind="adult"
        secondaryId={household.secondary_member_id}
        onAdd={() => setMemberDialog({ mode: "add", kind: "adult" })}
        onEdit={(m) => setMemberDialog({ mode: "edit", kind: "adult", member: m })}
        onPrimary={async (m) => {
          await setPrimary({ data: { householdId, memberId: m.id } });
          toast.success("Primary set");
          void reload();
        }}
        onSecondary={async (m, clear) => {
          try {
            await setSecondary({ data: { householdId, memberId: clear ? null : m.id } });
            toast.success(clear ? "Secondary contact cleared" : "Secondary contact set");
            void reload();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Failed");
          }
        }}
        onReassign={(m) => setReassignFor(m)}
        onLink={(m) => setLinkFor(m)}
        onCard={async (m) => {
          try {
            const { token } = await genCard({ data: { memberId: m.id } });
            setCardFor({ member: m, token });
            void reload();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Failed");
          }
        }}
        onRemove={async (m) => {
          if (!confirm(`Remove ${m.first_name ?? "member"} from this household?`)) return;
          await removeMem({ data: { memberId: m.id } });
          toast.success("Removed");
          void reload();
        }}
      />

      <MemberSection
        title="Children"
        icon={<Baby className="h-4 w-4" />}
        members={children}
        kind="child"
        onAdd={() => setMemberDialog({ mode: "add", kind: "child" })}
        onEdit={(m) => setMemberDialog({ mode: "edit", kind: "child", member: m })}
        onPrimary={async (m) => {
          await setPrimary({ data: { householdId, memberId: m.id } });
          toast.success("Primary set");
          void reload();
        }}
        onReassign={(m) => setReassignFor(m)}
        onLink={(m) => setLinkFor(m)}
        onCard={async (m) => {
          try {
            const { token } = await genCard({ data: { memberId: m.id } });
            setCardFor({ member: m, token });
            void reload();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Failed");
          }
        }}
        onRemove={async (m) => {
          if (!confirm(`Remove ${m.first_name ?? "child"} from this household?`)) return;
          await removeMem({ data: { memberId: m.id } });
          toast.success("Removed");
          void reload();
        }}
      />

      {/* Danger zone */}
      <section className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
        <h2 className="font-display text-lg text-destructive">Danger zone</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setMergeOpen(true)}>
            <GitMerge className="mr-1 h-4 w-4" /> Merge into another household
          </Button>
          <Button
            variant="destructive"
            disabled={members.length > 0}
            onClick={async () => {
              if (!confirm("Delete this household? It must be empty.")) return;
              try {
                await remove({ data: { householdId } });
                toast.success("Household deleted");
                navigate({ to: "/admin/households" });
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Failed");
              }
            }}
          >
            <Trash2 className="mr-1 h-4 w-4" /> Delete household
          </Button>
        </div>
        {members.length > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            Remove or reassign all members before deleting.
          </p>
        )}
      </section>

      {memberDialog && (
        <MemberDialog
          mode={memberDialog.mode}
          kind={memberDialog.kind}
          member={memberDialog.member}
          onClose={() => setMemberDialog(null)}
          onSave={async (payload) => {
            try {
              if (memberDialog.mode === "add") {
                await addMem({ data: { householdId, ...payload } });
                toast.success("Member added");
              } else {
                await updateMem({ data: { memberId: memberDialog.member!.id, ...payload } });
                toast.success("Member updated");
              }
              setMemberDialog(null);
              void reload();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Failed");
            }
          }}
        />
      )}

      {reassignFor && (
        <HouseholdPicker
          title={`Reassign ${reassignFor.first_name ?? "member"}`}
          excludeId={householdId}
          onSearch={async (q) => (await searchHh({ data: { query: q, limit: 20 } })).rows}
          onClose={() => setReassignFor(null)}
          onPick={async (targetId) => {
            try {
              await reassign({ data: { memberId: reassignFor.id, targetHouseholdId: targetId } });
              toast.success("Reassigned");
              setReassignFor(null);
              void reload();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Failed");
            }
          }}
        />
      )}

      {mergeOpen && (
        <HouseholdPicker
          title="Merge into household"
          excludeId={householdId}
          onSearch={async (q) => (await searchHh({ data: { query: q, limit: 20 } })).rows}
          onClose={() => setMergeOpen(false)}
          onPick={async (targetId) => {
            try {
              await merge({ data: { sourceId: householdId, targetId } });
              toast.success("Merged");
              navigate({ to: "/admin/households/$householdId", params: { householdId: targetId } });
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Failed");
            }
          }}
        />
      )}

      {linkFor && (
        <LinkProfileDialog
          member={linkFor}
          onClose={() => setLinkFor(null)}
          onSearch={async (q) => (await searchProfiles({ data: { query: q, limit: 20 } })).rows}
          onLink={async (profileId) => {
            try {
              await linkProfile({ data: { memberId: linkFor.id, profileId } });
              toast.success("Portal login linked");
              setLinkFor(null);
              void reload();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Failed");
            }
          }}
        />
      )}

      {cardFor && (
        <CardDialog
          member={cardFor.member}
          token={cardFor.token}
          onClose={() => setCardFor(null)}
        />
      )}
    </div>
  );
}

function MemberSection({
  title,
  icon,
  members,
  kind,
  secondaryId,
  onAdd,
  onEdit,
  onPrimary,
  onSecondary,
  onReassign,
  onLink,
  onCard,
  onRemove,
}: {
  title: string;
  icon: React.ReactNode;
  members: HouseholdMemberRow[];
  kind: "adult" | "child";
  secondaryId?: string | null;
  onAdd: () => void;
  onEdit: (m: HouseholdMemberRow) => void;
  onPrimary: (m: HouseholdMemberRow) => void;
  onSecondary?: (m: HouseholdMemberRow, clear: boolean) => void;
  onReassign: (m: HouseholdMemberRow) => void;
  onLink: (m: HouseholdMemberRow) => void;
  onCard: (m: HouseholdMemberRow) => void;
  onRemove: (m: HouseholdMemberRow) => void;
}) {
  return (
    <section className="mb-6 rounded-lg border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border p-4">
        <h2 className="flex items-center gap-2 font-display text-lg">
          {icon} {title} ({members.length})
        </h2>
        <Button size="sm" variant="outline" onClick={onAdd}>
          <UserPlus className="mr-1 h-3.5 w-3.5" /> Add {kind}
        </Button>
      </div>
      {members.length === 0 ? (
        <div className="p-4 text-sm text-muted-foreground">No {title.toLowerCase()} yet.</div>
      ) : (
        <ul className="divide-y divide-border">
          {members.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
            >
              <div>
                <div className="flex items-center gap-2 font-medium">
                  {m.is_primary && <Star className="h-3.5 w-3.5 fill-gold text-gold" />}
                  {[m.first_name, m.last_name].filter(Boolean).join(" ") || "(unnamed)"}
                  {m.is_primary && (
                    <span className="rounded bg-gold/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-gold">
                      Primary contact
                    </span>
                  )}
                  {secondaryId === m.id && (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider">
                      Secondary contact
                    </span>
                  )}
                  {m.profile_id && (
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-primary">
                      Portal
                    </span>
                  )}
                  {m.card_token && (
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wider">
                      Card
                    </span>
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  {kind === "child"
                    ? `${ageLabel(m.date_of_birth)}${m.allergies ? " · ⚠ allergies" : ""}`
                    : `${m.email ?? "no email"} · ${AFF_LABEL[m.affiliation] ?? m.affiliation}`}
                </div>
              </div>
              <div className="flex flex-wrap gap-1">
                <Button variant="ghost" size="sm" onClick={() => onEdit(m)}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
                {!m.is_primary && (
                  <Button
                    variant="ghost"
                    size="sm"
                    title="Make primary contact"
                    onClick={() => onPrimary(m)}
                  >
                    <Star className="h-3.5 w-3.5" />
                  </Button>
                )}
                {onSecondary && !m.is_primary && (
                  <Button
                    variant="ghost"
                    size="sm"
                    title={
                      secondaryId === m.id ? "Clear secondary contact" : "Make secondary contact"
                    }
                    onClick={() => onSecondary(m, secondaryId === m.id)}
                  >
                    <StarHalf className="h-3.5 w-3.5" />
                  </Button>
                )}
                {kind === "adult" && !m.profile_id && (
                  <Button
                    variant="ghost"
                    size="sm"
                    title="Link portal login"
                    onClick={() => onLink(m)}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                  </Button>
                )}
                <Button variant="ghost" size="sm" title="Card / QR" onClick={() => onCard(m)}>
                  <QrCode className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="sm" title="Reassign" onClick={() => onReassign(m)}>
                  <Move className="h-3.5 w-3.5" />
                </Button>
                <Button variant="ghost" size="sm" title="Remove" onClick={() => onRemove(m)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface MemberPayload {
  first_name: string;
  last_name: string;
  member_kind: "adult" | "child";
  date_of_birth: string | null;
  gender: "male" | "female" | null;
  email: string | null;
  phone: string | null;
  affiliation: AffOption;
  allergies: string | null;
  medical_notes: string | null;
  special_notes: string | null;
}

function MemberDialog({
  mode,
  kind,
  member,
  onClose,
  onSave,
}: {
  mode: "add" | "edit";
  kind: "adult" | "child";
  member?: HouseholdMemberRow;
  onClose: () => void;
  onSave: (p: MemberPayload) => Promise<void>;
}) {
  const [first, setFirst] = useState(member?.first_name ?? "");
  const [last, setLast] = useState(member?.last_name ?? "");
  const [email, setEmail] = useState(member?.email ?? "");
  const [phone, setPhone] = useState(member?.phone ?? "");
  const [dob, setDob] = useState(member?.date_of_birth ?? "");
  const [gender, setGender] = useState<string>(member?.gender ?? "");
  const [aff, setAff] = useState<AffOption>((member?.affiliation as AffOption) ?? "visitor");
  const [allergies, setAllergies] = useState(member?.allergies ?? "");
  const [medical, setMedical] = useState(member?.medical_notes ?? "");
  const [special, setSpecial] = useState(member?.special_notes ?? "");
  const [busy, setBusy] = useState(false);

  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{mode === "add" ? `Add ${kind}` : `Edit ${kind}`}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <Label>First name</Label>
            <Input value={first} onChange={(e) => setFirst(e.target.value)} />
          </div>
          <div>
            <Label>Last name</Label>
            <Input value={last} onChange={(e) => setLast(e.target.value)} />
          </div>
          {kind === "adult" ? (
            <>
              <div>
                <Label>Email</Label>
                <Input value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div>
                <Label>Phone</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="md:col-span-2">
                <Label>Status</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={aff}
                  onChange={(e) => setAff(e.target.value as AffOption)}
                >
                  <option value="visitor">Guest / Visitor</option>
                  <option value="attendee">Regular attendee</option>
                  <option value="interested">Interested in joining</option>
                  <option value="member_pending">Member (pending)</option>
                  <option value="member">Member</option>
                  <option value="declined">Declined</option>
                </select>
              </div>
            </>
          ) : (
            <>
              <div>
                <Label>Date of birth</Label>
                <Input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
              </div>
              <div>
                <Label>Gender</Label>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                >
                  <option value="">—</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <Label>Allergies</Label>
                <Input value={allergies} onChange={(e) => setAllergies(e.target.value)} />
              </div>
              <div className="md:col-span-2">
                <Label>Medical notes</Label>
                <Input value={medical} onChange={(e) => setMedical(e.target.value)} />
              </div>
              <div className="md:col-span-2">
                <Label>Special notes</Label>
                <Input value={special} onChange={(e) => setSpecial(e.target.value)} />
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy || !first.trim()}
            onClick={async () => {
              setBusy(true);
              await onSave({
                first_name: first.trim(),
                last_name: last.trim(),
                member_kind: kind,
                date_of_birth: kind === "child" ? dob || null : null,
                gender: kind === "child" ? ((gender || null) as "male" | "female" | null) : null,
                email: kind === "adult" ? email || null : null,
                phone: kind === "adult" ? phone || null : null,
                affiliation: aff,
                allergies: kind === "child" ? allergies || null : null,
                medical_notes: kind === "child" ? medical || null : null,
                special_notes: kind === "child" ? special || null : null,
              });
              setBusy(false);
            }}
          >
            {mode === "add" ? "Add" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HouseholdPicker({
  title,
  excludeId,
  onSearch,
  onClose,
  onPick,
}: {
  title: string;
  excludeId: string;
  onSearch: (q: string) => Promise<{ id: string; label: string; address_display: string | null }[]>;
  onClose: () => void;
  onPick: (id: string) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [rows, setRows] = useState<{ id: string; label: string; address_display: string | null }[]>(
    [],
  );
  useEffect(() => {
    void (async () => setRows(await onSearch(dq)))();
  }, [dq, onSearch]);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name or address…"
        />
        <div className="max-h-72 overflow-y-auto rounded border border-border">
          {rows
            .filter((r) => r.id !== excludeId)
            .map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onPick(r.id)}
                className="block w-full border-b border-border/40 p-2 text-left text-sm last:border-0 hover:bg-accent"
              >
                {r.label}
                {r.address_display && (
                  <span className="text-xs text-muted-foreground">
                    {" "}
                    · {r.address_display.split("\n")[0]}
                  </span>
                )}
              </button>
            ))}
          {rows.filter((r) => r.id !== excludeId).length === 0 && (
            <div className="p-3 text-xs text-muted-foreground">No matches.</div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LinkProfileDialog({
  member,
  onClose,
  onSearch,
  onLink,
}: {
  member: HouseholdMemberRow;
  onClose: () => void;
  onSearch: (q: string) => Promise<
    {
      id: string;
      first_name: string | null;
      last_name: string | null;
      email: string | null;
      household_id: string | null;
    }[]
  >;
  onLink: (profileId: string) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const [rows, setRows] = useState<
    {
      id: string;
      first_name: string | null;
      last_name: string | null;
      email: string | null;
      household_id: string | null;
    }[]
  >([]);
  useEffect(() => {
    void (async () => setRows(await onSearch(dq)))();
  }, [dq, onSearch]);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Link portal login to {member.first_name}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-muted-foreground">
          Connect this member to an existing portal account so they can log in.
        </p>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by name or email…"
        />
        <div className="max-h-72 overflow-y-auto rounded border border-border">
          {rows.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onLink(r.id)}
              className="block w-full border-b border-border/40 p-2 text-left text-sm last:border-0 hover:bg-accent"
            >
              <div className="font-medium">
                {[r.first_name, r.last_name].filter(Boolean).join(" ") || "(unnamed)"}
              </div>
              <div className="text-xs text-muted-foreground">
                {r.email ?? "no email"}
                {r.household_id ? " · in a household" : ""}
              </div>
            </button>
          ))}
          {rows.length === 0 && (
            <div className="p-3 text-xs text-muted-foreground">No matches.</div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CardDialog({
  member,
  token,
  onClose,
}: {
  member: HouseholdMemberRow;
  token: string;
  onClose: () => void;
}) {
  const url =
    typeof window !== "undefined"
      ? `${window.location.origin}/welcome/${token}`
      : `/welcome/${token}`;
  const [qrSrc, setQrSrc] = useState<string>("");
  useEffect(() => {
    void QRCode.toDataURL(url, { margin: 2, width: 220 })
      .then(setQrSrc)
      .catch(() => setQrSrc(""));
  }, [url]);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect card · {member.first_name}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col items-center gap-3">
          {qrSrc ? (
            <img
              src={qrSrc}
              alt="Member QR code"
              className="rounded border border-border"
              width={220}
              height={220}
            />
          ) : (
            <div className="flex h-[220px] w-[220px] items-center justify-center rounded border border-border text-xs text-muted-foreground">
              Generating…
            </div>
          )}
          <div className="w-full">
            <Label className="text-xs">Card link</Label>
            <div className="flex gap-2">
              <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
              <Button
                variant="outline"
                onClick={() => {
                  void navigator.clipboard.writeText(url);
                  toast.success("Copied");
                }}
              >
                Copy
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Print on a "new here" card or scan at the welcome desk to pull up this household.
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
