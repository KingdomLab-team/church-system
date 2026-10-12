import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Building2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFeatures } from "@/hooks/useFeatures";
import { TIMEZONE_OPTIONS } from "@/lib/timezone";
import {
  deleteCampus,
  getCampusAdmin,
  saveCampus,
  setStaffCampuses,
} from "@/utils/campuses.functions";

/** "North Campus" → "north-campus". */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/**
 * Admin → Settings → Campuses. Manage the campuses themselves, and which
 * campuses each staff member is limited to.
 *
 * Hidden entirely when the multi-site tier is off.
 */
export function CampusesCard({ readOnly }: { readOnly?: boolean }) {
  const { multiSite } = useFeatures();
  const queryClient = useQueryClient();
  const save = useServerFn(saveCampus);
  const remove = useServerFn(deleteCampus);
  const setScope = useServerFn(setStaffCampuses);

  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["admin", "campuses"],
    queryFn: () => getCampusAdmin(),
    enabled: multiSite,
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "campuses"] });

  if (!multiSite) {
    return (
      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="flex items-center gap-2 font-display text-xl text-primary">
          <Building2 className="h-5 w-5" /> Campuses
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Multi-site is a separate tier and is switched off for this church. With it off, nothing
          about campuses appears anywhere in the product and everything behaves exactly as it does
          now. An owner can turn it on under <strong>Settings → Modules &amp; Plan</strong>.
        </p>
      </div>
    );
  }

  const campuses = q.data?.campuses ?? [];
  const scopes = q.data?.scopes ?? [];
  const staff = q.data?.staff ?? [];

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="flex items-center gap-2 font-display text-xl text-primary">
          <Building2 className="h-5 w-5" /> Campuses
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Your church&apos;s locations. Everything else — events, groups, check-in rooms, service
          plans — can be marked as belonging to one campus, or left as church-wide so it belongs to
          everybody.
        </p>

        {q.isPending ? (
          <p className="mt-4 text-sm text-muted-foreground">Loading…</p>
        ) : campuses.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No campuses yet. Add your first one below — until there are at least two, nothing about
            campuses shows up anywhere else.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {campuses.map((c) => (
              <li key={c.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-medium">{c.name}</span>
                    <span className="ml-2 font-mono text-xs text-muted-foreground">{c.slug}</span>
                    {!c.is_active && <span className="ml-2 text-xs text-amber-600">inactive</span>}
                  </div>
                  {!readOnly && (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditing(editing === c.id ? null : c.id)}
                      >
                        {editing === c.id ? "Done" : "Edit"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          if (
                            !window.confirm(
                              `Delete ${c.name}? Nothing is lost: everything that belonged to this campus becomes church-wide instead.`,
                            )
                          ) {
                            return;
                          }
                          try {
                            await remove({ data: { id: c.id } });
                            toast.success(
                              `${c.name} deleted. Its events, groups and rooms are now church-wide.`,
                            );
                            refresh();
                          } catch (e) {
                            toast.error(e instanceof Error ? e.message : "Could not delete");
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
                {editing === c.id && <CampusFields campus={c} onSaved={refresh} />}
              </li>
            ))}
          </ul>
        )}

        {!readOnly && (
          <div className="mt-4 flex flex-wrap items-end gap-2 rounded-md border border-dashed border-border p-3">
            <div className="space-y-1.5">
              <Label>New campus</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="North Campus"
                className="w-[220px]"
              />
            </div>
            <Button
              variant="outline"
              disabled={!name.trim()}
              onClick={async () => {
                try {
                  await save({
                    data: {
                      id: null,
                      name: name.trim(),
                      slug: slugify(name),
                      address: null,
                      service_times: null,
                      timezone: null,
                      phone: null,
                      email: null,
                      contact_name: null,
                      is_active: true,
                      sort_order: campuses.length,
                    },
                  });
                  setName("");
                  refresh();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not add the campus");
                }
              }}
            >
              <Plus className="mr-1 h-4 w-4" /> Add
            </Button>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="font-display text-xl text-primary">Who works at which campus</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          A staff member either sees <strong>every campus</strong>, or is limited to the ones ticked
          here — there is nothing in between, on purpose. Somebody limited to one campus still sees
          everything marked church-wide.
        </p>

        {staff.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">No staff accounts yet.</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {staff.map((person) => {
              const theirs = scopes.filter((s) => s.user_id === person.id).map((s) => s.campus_id);
              const restricted = theirs.length > 0;
              return (
                <li key={person.id} className="rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-medium">
                        {[person.first_name, person.last_name].filter(Boolean).join(" ") ||
                          person.email}
                      </span>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {restricted ? `${theirs.length} campus(es)` : "every campus"}
                      </span>
                    </div>
                  </div>
                  {!readOnly && campuses.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-3">
                      {campuses.map((c) => (
                        <label key={c.id} className="flex items-center gap-1.5 text-sm">
                          <input
                            type="checkbox"
                            checked={theirs.includes(c.id)}
                            onChange={async (e) => {
                              const next = e.target.checked
                                ? [...theirs, c.id]
                                : theirs.filter((id) => id !== c.id);
                              try {
                                const r = await setScope({
                                  data: { user_id: person.id, campus_ids: next },
                                });
                                toast.success(
                                  r.restricted
                                    ? "Campus access updated"
                                    : "They now see every campus",
                                );
                                refresh();
                              } catch (err) {
                                toast.error(
                                  err instanceof Error ? err.message : "Could not update",
                                );
                              }
                            }}
                          />
                          {c.name}
                        </label>
                      ))}
                      <span className="text-xs text-muted-foreground">
                        {restricted ? "" : "Untick everything for all-campus access."}
                      </span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

type CampusRow = Awaited<ReturnType<typeof getCampusAdmin>>["campuses"][number];

function CampusFields({ campus, onSaved }: { campus: CampusRow; onSaved: () => void }) {
  const save = useServerFn(saveCampus);
  const [form, setForm] = useState({
    name: campus.name,
    slug: campus.slug,
    address: campus.address ?? "",
    service_times: campus.service_times ?? "",
    timezone: campus.timezone ?? "",
    phone: campus.phone ?? "",
    email: campus.email ?? "",
    contact_name: campus.contact_name ?? "",
    is_active: campus.is_active,
    sort_order: campus.sort_order,
  });
  const [saving, setSaving] = useState(false);

  return (
    <div className="mt-3 space-y-3 border-t border-border pt-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Name</Label>
          <Input
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Short name in URLs</Label>
          <Input
            value={form.slug}
            onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Address</Label>
          <Input
            value={form.address}
            onChange={(e) => setForm((p) => ({ ...p, address: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Service times (one per line)</Label>
          <Textarea
            rows={2}
            value={form.service_times}
            onChange={(e) => setForm((p) => ({ ...p, service_times: e.target.value }))}
            placeholder={"Sunday · 9:00 AM\nSunday · 11:00 AM"}
          />
          <p className="text-xs text-muted-foreground">
            Leave blank to use the church&apos;s own service times.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label>Time zone</Label>
          <Select
            value={form.timezone || "inherit"}
            onValueChange={(v) => setForm((p) => ({ ...p, timezone: v === "inherit" ? "" : v }))}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="inherit">Same as the church</SelectItem>
              {TIMEZONE_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Campus contact</Label>
          <Input
            value={form.contact_name}
            onChange={(e) => setForm((p) => ({ ...p, contact_name: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Phone</Label>
          <Input
            value={form.phone}
            onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Email</Label>
          <Input
            type="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
          />
        </div>
        <div className="flex items-center justify-between gap-3 sm:col-span-2">
          <div>
            <Label htmlFor={`campus-active-${campus.id}`}>Active</Label>
            <p className="text-xs text-muted-foreground">
              An inactive campus is hidden from pickers but keeps all its history.
            </p>
          </div>
          <Switch
            id={`campus-active-${campus.id}`}
            checked={form.is_active}
            onCheckedChange={(v) => setForm((p) => ({ ...p, is_active: v }))}
          />
        </div>
      </div>
      <div className="flex justify-end">
        <Button
          size="sm"
          disabled={saving || !form.name.trim() || !form.slug.trim()}
          onClick={async () => {
            setSaving(true);
            try {
              await save({
                data: {
                  id: campus.id,
                  name: form.name.trim(),
                  slug: form.slug.trim(),
                  address: form.address.trim() || null,
                  service_times: form.service_times.trim() || null,
                  timezone: form.timezone.trim() || null,
                  phone: form.phone.trim() || null,
                  email: form.email.trim() || null,
                  contact_name: form.contact_name.trim() || null,
                  is_active: form.is_active,
                  sort_order: form.sort_order,
                },
              });
              toast.success("Campus saved");
              onSaved();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Could not save the campus");
            } finally {
              setSaving(false);
            }
          }}
        >
          {saving ? "Saving…" : "Save campus"}
        </Button>
      </div>
    </div>
  );
}
