import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Plus, Users, Baby, X } from "lucide-react";
import { ageLabel } from "@/lib/checkin";

export type AffOption =
  | "visitor"
  | "attendee"
  | "interested"
  | "member_pending"
  | "member"
  | "declined";

const AFFILIATIONS: { value: AffOption; label: string }[] = [
  { value: "visitor", label: "Guest / Visitor" },
  { value: "attendee", label: "Regular attendee" },
  { value: "interested", label: "Interested in joining" },
  { value: "member", label: "Member" },
];

export interface HouseholdWizardPayload {
  name: string | null;
  address: {
    line1: string;
    line2: string | null;
    city: string;
    state: string;
    postal_code: string;
  } | null;
  members: {
    first_name: string;
    last_name: string;
    member_kind: "adult" | "child";
    is_primary: boolean;
    date_of_birth: string | null;
    gender: "male" | "female" | null;
    email: string | null;
    phone: string | null;
    affiliation: AffOption;
  }[];
}

interface DraftMember {
  key: string;
  member_kind: "adult" | "child";
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  date_of_birth: string;
  gender: "" | "male" | "female";
  affiliation: AffOption;
}

let keySeq = 0;
const newDraft = (kind: "adult" | "child", lastName = ""): DraftMember => ({
  key: `m${keySeq++}`,
  member_kind: kind,
  first_name: "",
  last_name: lastName,
  email: "",
  phone: "",
  date_of_birth: "",
  gender: "",
  affiliation: "visitor",
});

export function HouseholdWizard({
  open,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreate: (payload: HouseholdWizardPayload) => Promise<string | null>;
}) {
  const [line1, setLine1] = useState("");
  const [line2, setLine2] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [zip, setZip] = useState("");
  const [members, setMembers] = useState<DraftMember[]>([newDraft("adult")]);
  const [primaryKey, setPrimaryKey] = useState<string>("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setLine1("");
      setLine2("");
      setCity("");
      setState("");
      setZip("");
      const first = newDraft("adult");
      setMembers([first]);
      setPrimaryKey(first.key);
    } else if (!primaryKey && members[0]) {
      setPrimaryKey(members[0].key);
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const adults = members.filter((m) => m.member_kind === "adult");
  const children = members.filter((m) => m.member_kind === "child");
  const lastName =
    members.find((m) => m.key === primaryKey)?.last_name || adults[0]?.last_name || "";

  function patch(key: string, p: Partial<DraftMember>) {
    setMembers((ms) => ms.map((m) => (m.key === key ? { ...m, ...p } : m)));
  }
  function addRow(kind: "adult" | "child") {
    const d = newDraft(kind, lastName);
    setMembers((ms) => [...ms, d]);
    if (kind === "adult" && !adults.length) setPrimaryKey(d.key);
  }
  function removeRow(key: string) {
    setMembers((ms) => ms.filter((m) => m.key !== key));
    if (primaryKey === key) {
      const next =
        members.find((m) => m.key !== key && m.member_kind === "adult") ??
        members.find((m) => m.key !== key);
      setPrimaryKey(next?.key ?? "");
    }
  }

  const named = members.filter((m) => m.first_name.trim());
  const canSubmit = named.length > 0 && !busy;

  async function submit() {
    setBusy(true);
    const addressComplete = line1.trim() && city.trim() && state.trim() && zip.trim();
    await onCreate({
      name: null,
      address: addressComplete
        ? { line1, line2: line2 || null, city, state, postal_code: zip }
        : null,
      members: named.map((m) => ({
        first_name: m.first_name.trim(),
        last_name: m.last_name.trim(),
        member_kind: m.member_kind,
        is_primary: m.key === primaryKey,
        date_of_birth: m.date_of_birth || null,
        gender: m.gender || null,
        email: m.email || null,
        phone: m.phone || null,
        affiliation: m.affiliation,
      })),
    });
    setBusy(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New household</DialogTitle>
        </DialogHeader>

        {/* Adults */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Users className="h-4 w-4" /> Adults
          </div>
          <p className="text-xs text-muted-foreground">
            Pick the primary contact; the next adult becomes the secondary contact (both can check
            children out).
          </p>
          {adults.map((m) => (
            <div key={m.key} className="rounded-md border border-border p-3">
              <div className="grid gap-2 md:grid-cols-2">
                <Input
                  placeholder="First name"
                  value={m.first_name}
                  onChange={(e) => patch(m.key, { first_name: e.target.value })}
                />
                <Input
                  placeholder="Last name"
                  value={m.last_name}
                  onChange={(e) => patch(m.key, { last_name: e.target.value })}
                />
                <Input
                  placeholder="Email (optional)"
                  value={m.email}
                  onChange={(e) => patch(m.key, { email: e.target.value })}
                />
                <Input
                  placeholder="Phone (optional)"
                  value={m.phone}
                  onChange={(e) => patch(m.key, { phone: e.target.value })}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <select
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                  value={m.affiliation}
                  onChange={(e) => patch(m.key, { affiliation: e.target.value as AffOption })}
                >
                  {AFFILIATIONS.map((a) => (
                    <option key={a.value} value={a.value}>
                      {a.label}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <input
                    type="radio"
                    name="primary"
                    checked={primaryKey === m.key}
                    onChange={() => setPrimaryKey(m.key)}
                  />
                  Primary contact
                </label>
                {members.length > 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="ml-auto"
                    onClick={() => removeRow(m.key)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => addRow("adult")}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Add adult
          </Button>
        </section>

        {/* Children */}
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Baby className="h-4 w-4" /> Children
          </div>
          {children.map((m) => (
            <div key={m.key} className="rounded-md border border-border p-3">
              <div className="grid gap-2 md:grid-cols-2">
                <Input
                  placeholder="First name"
                  value={m.first_name}
                  onChange={(e) => patch(m.key, { first_name: e.target.value })}
                />
                <Input
                  placeholder="Last name"
                  value={m.last_name}
                  onChange={(e) => patch(m.key, { last_name: e.target.value })}
                />
                <div className="flex items-center gap-2">
                  <Input
                    type="date"
                    value={m.date_of_birth}
                    onChange={(e) => patch(m.key, { date_of_birth: e.target.value })}
                  />
                  <span className="whitespace-nowrap text-xs text-muted-foreground">
                    {ageLabel(m.date_of_birth || null)}
                  </span>
                </div>
                <select
                  className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                  value={m.gender}
                  onChange={(e) =>
                    patch(m.key, { gender: e.target.value as DraftMember["gender"] })
                  }
                >
                  <option value="">Gender —</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </div>
              <div className="mt-2 flex">
                <Button
                  variant="ghost"
                  size="sm"
                  className="ml-auto"
                  onClick={() => removeRow(m.key)}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => addRow("child")}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Add child
          </Button>
        </section>

        {/* Address (optional) */}
        <section className="space-y-2">
          <div className="text-sm font-medium">
            Address <span className="text-xs font-normal text-muted-foreground">(optional)</span>
          </div>
          <div>
            <Label className="text-xs">Line 1</Label>
            <Input value={line1} onChange={(e) => setLine1(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Line 2</Label>
            <Input value={line2} onChange={(e) => setLine2(e.target.value)} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label className="text-xs">City</Label>
              <Input value={city} onChange={(e) => setCity(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">State</Label>
              <Input value={state} onChange={(e) => setState(e.target.value)} />
            </div>
            <div>
              <Label className="text-xs">ZIP</Label>
              <Input value={zip} onChange={(e) => setZip(e.target.value)} />
            </div>
          </div>
        </section>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!canSubmit} onClick={submit}>
            Create household
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
