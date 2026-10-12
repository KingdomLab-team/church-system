import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ClipboardList } from "lucide-react";
import { Button } from "@/components/ui/button";
import { draftFromValue, formatCustomFieldValue, type Draft } from "@/lib/custom-fields";
import {
  getMyCustomFields,
  saveMyCustomFields,
  type MyCustomField,
} from "@/utils/custom-fields.functions";
import { CustomFieldInput } from "@/components/admin/CustomFieldInput";

/**
 * Member-visible custom fields on the app's profile screen. Only fields the
 * church marked "visible to the member" or "member can edit" arrive here (RLS
 * filters the rest before this component ever sees them).
 */
export function MyCustomFields() {
  const get = useServerFn(getMyCustomFields);
  const save = useServerFn(saveMyCustomFields);
  const [fields, setFields] = useState<MyCustomField[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await get();
      const all = [...res.contact.fields, ...res.household.fields];
      setFields(all);
      const d: Record<string, Draft> = {};
      for (const f of all)
        if (f.access === "edit") d[f.definition.id] = draftFromValue(f.definition, f.value);
      setDrafts(d);
    } catch {
      // Not fatal for the profile screen.
      setFields([]);
    } finally {
      setLoading(false);
    }
  }, [get]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading || fields.length === 0) return null;

  const editable = fields.filter((f) => f.access === "edit");
  const readOnly = fields.filter((f) => f.access === "read");

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await save({ data: { values: drafts } });
      toast.success("Saved");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6">
      <div className="flex items-center gap-2">
        <ClipboardList className="h-4 w-4 text-gold" />
        <h3 className="font-display text-lg text-primary">More about you</h3>
      </div>
      {readOnly.length > 0 && (
        <dl className="mt-3 space-y-2 text-sm">
          {readOnly.map((f) => (
            <div key={f.definition.id} className="flex items-start justify-between gap-3">
              <dt className="text-muted-foreground">{f.definition.label}</dt>
              <dd className="text-right font-medium">
                {formatCustomFieldValue(f.definition.type, f.value) || "—"}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {editable.length > 0 && (
        <form className="mt-4 grid gap-4" onSubmit={onSave}>
          {editable.map((f) => (
            <CustomFieldInput
              key={f.definition.id}
              def={f.definition}
              draft={drafts[f.definition.id] ?? draftFromValue(f.definition, f.value)}
              onChange={(next) => setDrafts((d) => ({ ...d, [f.definition.id]: next }))}
              idPrefix="my-cf"
            />
          ))}
          <div className="flex justify-end">
            <Button type="submit" variant="hero" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
