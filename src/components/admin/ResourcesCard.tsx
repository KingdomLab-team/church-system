import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useUnsavedChangesWarning } from "@/hooks/useUnsavedChangesWarning";
import {
  DEFAULT_RESOURCES_TITLE,
  MAX_RESOURCE_LINKS,
  parseResourceLinks,
  RESOURCES_KEYS,
  serializeResourceLinks,
  type ResourceLink,
} from "@/lib/resources";

interface Props {
  values: Record<string, string>;
  onSaved: (next: Record<string, string>) => void;
  readOnly?: boolean;
}

/**
 * Admin → Settings → Training & Resources.
 *
 * Whoever sets a church up fills this in with the help resources that church
 * should see; it ships empty and names no provider. What is entered here shows
 * on the admin dashboard for every staff member.
 */
export function ResourcesCard({ values, onSaved, readOnly }: Props) {
  const { user } = useAuth();
  const [title, setTitle] = useState(values[RESOURCES_KEYS.title] ?? "");
  const [description, setDescription] = useState(values[RESOURCES_KEYS.description] ?? "");
  const [links, setLinks] = useState<ResourceLink[]>(() =>
    parseResourceLinks(values[RESOURCES_KEYS.links]),
  );
  const [saving, setSaving] = useState(false);

  const serialized = useMemo(() => serializeResourceLinks(links), [links]);
  const dirty =
    title !== (values[RESOURCES_KEYS.title] ?? "") ||
    description !== (values[RESOURCES_KEYS.description] ?? "") ||
    serialized !== (values[RESOURCES_KEYS.links] ?? "");
  useUnsavedChangesWarning(dirty);

  const setLink = (i: number, patch: Partial<ResourceLink>) =>
    setLinks((prev) => prev.map((l, n) => (n === i ? { ...l, ...patch } : l)));

  async function save() {
    if (readOnly || !user) return;
    setSaving(true);
    const next: Record<string, string> = {
      [RESOURCES_KEYS.title]: title.trim(),
      [RESOURCES_KEYS.description]: description.trim(),
      [RESOURCES_KEYS.links]: serialized,
    };
    const { error } = await supabase.from("app_settings").upsert(
      Object.entries(next).map(([key, value]) => ({ key, value, updated_by: user.id })),
      { onConflict: "key" },
    );
    setSaving(false);
    if (error) {
      toast.error("Could not save resources", { description: error.message });
      return;
    }
    onSaved({ ...values, ...next });
    const dropped = links.length - parseResourceLinks(serialized).length;
    toast.success(
      dropped > 0
        ? `Saved. ${dropped} link(s) were left out because the address was not a full https:// URL.`
        : "Resources saved",
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <h2 className="font-display text-xl text-primary">Training &amp; Resources</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Links your staff and volunteers should have to hand — training, how-to guides, whoever your
        church calls for help. What you put here appears on the admin dashboard for everyone with
        staff access. Leave it empty and the panel stays hidden.
      </p>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="resources-title">Panel title</Label>
          <Input
            id="resources-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={readOnly}
            placeholder={DEFAULT_RESOURCES_TITLE}
          />
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="resources-description">Intro text (optional)</Label>
          <Textarea
            id="resources-description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={readOnly}
            placeholder="Where to start, or who to call."
          />
        </div>
      </div>

      <div className="mt-6">
        <h3 className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">Links</h3>
        {links.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No links yet.</p>}
        <ul className="mt-2 space-y-3">
          {links.map((link, i) => (
            <li key={i} className="rounded-md border border-border p-3">
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor={`resource-label-${i}`}>Label</Label>
                  <Input
                    id={`resource-label-${i}`}
                    value={link.label}
                    onChange={(e) => setLink(i, { label: e.target.value })}
                    disabled={readOnly}
                    placeholder="Volunteer training"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor={`resource-url-${i}`}>Address</Label>
                  <Input
                    id={`resource-url-${i}`}
                    type="url"
                    value={link.url}
                    onChange={(e) => setLink(i, { url: e.target.value })}
                    disabled={readOnly}
                    placeholder="https://example.org/training"
                  />
                </div>
                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor={`resource-desc-${i}`}>Short description (optional)</Label>
                  <Input
                    id={`resource-desc-${i}`}
                    value={link.description}
                    onChange={(e) => setLink(i, { description: e.target.value })}
                    disabled={readOnly}
                    placeholder="Two-minute videos for new volunteers"
                  />
                </div>
              </div>
              {!readOnly && (
                <div className="mt-2 flex justify-end">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setLinks((prev) => prev.filter((_, n) => n !== i))}
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" /> Remove
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {!readOnly && links.length < MAX_RESOURCE_LINKS && (
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => setLinks((prev) => [...prev, { label: "", url: "", description: "" }])}
          >
            <Plus className="mr-1 h-4 w-4" /> Add a link
          </Button>
        )}
      </div>

      {!readOnly && (
        <div className="mt-6 flex items-center justify-end gap-3">
          {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
          <Button onClick={save} disabled={saving || !dirty}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      )}
    </div>
  );
}
