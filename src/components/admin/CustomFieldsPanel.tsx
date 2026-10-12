import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Pencil, Save, X, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  draftFromValue,
  formatCustomFieldValue,
  type CustomFieldDefinition,
  type CustomFieldEntity,
  type Draft,
} from "@/lib/custom-fields";
import {
  getEntityCustomFields,
  saveEntityCustomFields,
  type CustomFieldValues,
} from "@/utils/custom-fields.functions";
import { CustomFieldInput } from "./CustomFieldInput";

/**
 * Staff view of a record's custom fields (contact detail, household detail).
 * Read mode lists values; edit mode renders every active definition.
 */
export function CustomFieldsPanel({
  entity,
  entityId,
  className,
}: {
  entity: CustomFieldEntity;
  entityId: string;
  className?: string;
}) {
  const get = useServerFn(getEntityCustomFields);
  const save = useServerFn(saveEntityCustomFields);
  const [definitions, setDefinitions] = useState<CustomFieldDefinition[]>([]);
  const [values, setValues] = useState<CustomFieldValues>({});
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await get({ data: { entity, entityId } });
      setDefinitions(res.definitions);
      setValues(res.values);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load custom fields");
    } finally {
      setLoading(false);
    }
  }, [get, entity, entityId]);

  useEffect(() => {
    void load();
  }, [load]);

  function startEdit() {
    const d: Record<string, Draft> = {};
    for (const def of definitions)
      if (!def.archived_at) d[def.id] = draftFromValue(def, values[def.id] ?? null);
    setDrafts(d);
    setEditing(true);
  }

  async function onSave() {
    setSaving(true);
    try {
      await save({ data: { entity, entityId, values: drafts } });
      toast.success("Custom fields saved");
      setEditing(false);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  const active = definitions.filter((d) => !d.archived_at);
  if (!loading && definitions.length === 0) {
    // Nothing configured: keep the page uncluttered.
    return null;
  }

  return (
    <div className={className ?? "rounded-xl border border-border bg-card p-5"}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-gold">
          <SlidersHorizontal className="h-3.5 w-3.5" /> Custom fields
        </h2>
        {!editing ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={startEdit}
            disabled={loading || active.length === 0}
          >
            <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
          </Button>
        ) : (
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
              <X className="mr-1 h-3.5 w-3.5" /> Cancel
            </Button>
            <Button size="sm" onClick={onSave} disabled={saving}>
              <Save className="mr-1 h-3.5 w-3.5" /> {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="mt-3 text-sm text-muted-foreground">Loading…</div>
      ) : editing ? (
        <div className="mt-3 space-y-3">
          {active.map((def) => (
            <CustomFieldInput
              key={def.id}
              def={def}
              draft={drafts[def.id] ?? draftFromValue(def, null)}
              onChange={(next) => setDrafts((d) => ({ ...d, [def.id]: next }))}
              idPrefix={`${entity}-cf`}
            />
          ))}
        </div>
      ) : (
        <dl className="mt-3 space-y-2 text-sm">
          {definitions.map((def) => {
            const v = values[def.id];
            const text = formatCustomFieldValue(def.type, v ?? null);
            return (
              <div key={def.id} className="flex items-start justify-between gap-3">
                <dt className="text-muted-foreground">
                  {def.label}
                  {def.archived_at && (
                    <span className="ml-1 text-[10px] uppercase">(archived)</span>
                  )}
                </dt>
                <dd className="max-w-[60%] text-right font-medium text-foreground">
                  {def.type === "url" && text ? (
                    <a href={text} target="_blank" rel="noreferrer" className="underline">
                      {text.replace(/^https?:\/\//, "")}
                    </a>
                  ) : (
                    text || <span className="text-muted-foreground">—</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}
