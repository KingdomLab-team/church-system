import { useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ChurchFieldControl } from "@/components/admin/ChurchFieldControl";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { ALL_CHURCH_INFO_KEYS, CHURCH_INFO_SECTIONS } from "@/lib/church-fields";
import { useUnsavedChangesWarning } from "@/hooks/useUnsavedChangesWarning";

interface Props {
  values: Record<string, string>;
  onSaved: (next: Record<string, string>) => void;
  readOnly?: boolean;
}

/**
 * Admin → Settings → Church Info. Renders the SAME field sections as the
 * onboarding wizard (`CHURCH_INFO_SECTIONS`), so every identity/contact/social
 * value collected at setup stays editable here later.
 */
export function ChurchInfoForm({ values, onSaved, readOnly }: Props) {
  const { user } = useAuth();
  const [local, setLocal] = useState<Record<string, string>>(() =>
    Object.fromEntries(ALL_CHURCH_INFO_KEYS.map((k) => [k, values[k] ?? ""])),
  );
  const [saving, setSaving] = useState(false);

  const dirty = useMemo(
    () => ALL_CHURCH_INFO_KEYS.some((k) => (local[k] ?? "") !== (values[k] ?? "")),
    [local, values],
  );
  useUnsavedChangesWarning(dirty);

  const filled = ALL_CHURCH_INFO_KEYS.filter((k) => (local[k] ?? "").trim().length > 0).length;
  const total = ALL_CHURCH_INFO_KEYS.length;
  const dot = filled === 0 ? "bg-muted" : filled < total ? "bg-amber-500" : "bg-green-500";

  const set = (k: string, v: string) => setLocal((p) => ({ ...p, [k]: v }));

  async function save() {
    if (readOnly || !user) return;
    setSaving(true);
    const rows = ALL_CHURCH_INFO_KEYS.map((k) => ({
      key: k,
      value: local[k] ?? "",
      updated_by: user.id,
    }));
    const { error } = await supabase.from("app_settings").upsert(rows, { onConflict: "key" });
    setSaving(false);
    if (error) {
      toast.error("Could not save church info", { description: error.message });
      return;
    }
    const next = { ...values };
    for (const k of ALL_CHURCH_INFO_KEYS) next[k] = local[k] ?? "";
    onSaved(next);
    toast.success("Church info saved");
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 font-display text-xl text-primary">
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${dot}`} aria-hidden />
            Church Information
          </CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            Your church's identity, contact details, service times, and social links — used across
            the public site, footer, contact page, vCard QR codes, and email/SMS signatures.
          </p>
        </div>
        <div className="text-xs text-muted-foreground">
          {filled}/{total} configured
        </div>
      </CardHeader>
      <CardContent className="space-y-8">
        {CHURCH_INFO_SECTIONS.map((section) => (
          <div key={section.id}>
            <h3 className="font-display text-lg text-primary">{section.title}</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">{section.description}</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {section.fields.map((f) => (
                <div
                  key={f.key}
                  className={`space-y-1.5 ${f.type === "textarea" ? "md:col-span-2" : ""}`}
                >
                  <Label htmlFor={f.key}>{f.label}</Label>
                  <ChurchFieldControl
                    field={f}
                    value={local[f.key] ?? ""}
                    onChange={(v) => set(f.key, v)}
                    disabled={readOnly}
                    rows={4}
                  />
                  {f.help && <p className="text-xs text-muted-foreground">{f.help}</p>}
                </div>
              ))}
            </div>
          </div>
        ))}
        {!readOnly && (
          <div className="flex items-center justify-end gap-3 pt-2">
            {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
            <Button onClick={save} disabled={saving || !dirty}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
