import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  STATUS_LABELS,
  defaultExpiry,
  type EffectiveStatus,
  type StoredStatus,
} from "@/lib/background-checks";
import {
  saveBackgroundCheck,
  searchContactsForBackgroundCheck,
  type BackgroundCheckRow,
} from "@/utils/background-checks.functions";

const STATUS_CLASS: Record<EffectiveStatus, string> = {
  cleared: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  expired: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  not_cleared: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300",
  none: "bg-muted text-muted-foreground",
};

export function StatusBadge({ status }: { status: EffectiveStatus }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASS[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Editing an existing record, or a fixed contact for a new one. */
  existing?: BackgroundCheckRow | null;
  contact?: { id: string; name: string } | null;
  onSaved: (row: BackgroundCheckRow) => void;
}

/** Add or edit one person's background check. Admin only (the server enforces it). */
export function BackgroundCheckDialog({ open, onOpenChange, existing, contact, onSaved }: Props) {
  const save = useServerFn(saveBackgroundCheck);
  const search = useServerFn(searchContactsForBackgroundCheck);
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<
    { id: string; name: string; email: string | null; effective: EffectiveStatus }[]
  >([]);
  const [status, setStatus] = useState<StoredStatus>("pending");
  const [provider, setProvider] = useState("");
  const [reference, setReference] = useState("");
  const [checkedOn, setCheckedOn] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (existing) {
      setPicked({ id: existing.contact_id, name: existing.name });
      setStatus(existing.status);
      setProvider(existing.provider ?? "");
      setReference(existing.reference ?? "");
      setCheckedOn(existing.checked_on ?? "");
      setExpiresOn(existing.expires_on ?? "");
      setNotes(existing.notes ?? "");
    } else {
      setPicked(contact ?? null);
      setStatus("pending");
      setProvider("");
      setReference("");
      setCheckedOn("");
      setExpiresOn("");
      setNotes("");
    }
    setQ("");
    setResults([]);
  }, [open, existing, contact]);

  useEffect(() => {
    if (!open || picked || q.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(() => {
      search({ data: { q: q.trim() } })
        .then(setResults)
        .catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, open, picked, search]);

  async function submit() {
    if (!picked) return toast.error("Pick a person first");
    setBusy(true);
    try {
      const row = await save({
        data: {
          contact_id: picked.id,
          status,
          provider: provider || null,
          reference: reference || null,
          checked_on: checkedOn || null,
          expires_on: expiresOn || null,
          notes: notes || null,
        },
      });
      toast.success("Saved");
      onSaved(row);
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {existing ? "Update background check" : "Record a background check"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Person</Label>
            {picked ? (
              <div className="mt-1 flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
                <span>{picked.name}</span>
                {!existing && !contact && (
                  <Button size="sm" variant="ghost" onClick={() => setPicked(null)}>
                    Change
                  </Button>
                )}
              </div>
            ) : (
              <div className="relative mt-1">
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search people by name or email"
                  autoFocus
                />
                {results.length > 0 && (
                  <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-md border border-border bg-popover shadow">
                    {results.map((r) => (
                      <li key={r.id}>
                        <button
                          type="button"
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-accent"
                          onClick={() => setPicked({ id: r.id, name: r.name })}
                        >
                          <span>
                            {r.name}
                            {r.email && (
                              <span className="ml-2 text-xs text-muted-foreground">{r.email}</span>
                            )}
                          </span>
                          {r.effective !== "none" && <StatusBadge status={r.effective} />}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as StoredStatus)}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">In progress</SelectItem>
                  <SelectItem value="cleared">Cleared</SelectItem>
                  <SelectItem value="not_cleared">Not cleared</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Provider</Label>
              <Input
                className="mt-1"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="Who ran it"
              />
            </div>
            <div>
              <Label>Checked on</Label>
              <Input
                className="mt-1"
                type="date"
                value={checkedOn}
                onChange={(e) => {
                  setCheckedOn(e.target.value);
                  if (e.target.value && !expiresOn) setExpiresOn(defaultExpiry(e.target.value));
                }}
              />
            </div>
            <div>
              <Label>Expires on</Label>
              <Input
                className="mt-1"
                type="date"
                value={expiresOn}
                onChange={(e) => setExpiresOn(e.target.value)}
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Defaults to three years after the check date.
              </p>
            </div>
            <div className="col-span-2">
              <Label>Reference number</Label>
              <Input
                className="mt-1"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Report or case number (optional)"
              />
            </div>
            <div className="col-span-2">
              <Label>Notes</Label>
              <Textarea
                className="mt-1"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Kept private to staff."
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !picked}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
