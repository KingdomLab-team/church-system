import { ReactNode, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SecretInput } from "./SecretInput";
import { HelpTip } from "./HelpTip";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export type IntegrationField = {
  key: string;
  label: string;
  type?: "text" | "secret" | "email" | "tel" | "url" | "number";
  placeholder?: string;
  required?: boolean;
  /**
   * Shown behind a "?" next to the label. Only set this where the field is
   * genuinely unclear to someone who does not work with these providers daily.
   * Leave it off for self-explanatory fields.
   */
  help?: ReactNode;
};

interface Props {
  title: string;
  description?: string;
  fields: IntegrationField[];
  values: Record<string, string>;
  onSaved: (next: Record<string, string>) => void;
  readOnly?: boolean;
  successLabel: string;
}

function statusColor(filled: number, total: number) {
  if (total === 0) return "bg-muted";
  if (filled === 0) return "bg-muted";
  if (filled < total) return "bg-amber-500";
  return "bg-green-500";
}

export function IntegrationSection({
  title,
  description,
  fields,
  values,
  onSaved,
  readOnly,
  successLabel,
}: Props) {
  const { user } = useAuth();
  const [local, setLocal] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.key, values[f.key] ?? ""])),
  );
  const [saving, setSaving] = useState(false);

  const required = useMemo(() => fields.filter((f) => f.required !== false), [fields]);
  const filled = required.filter((f) => (local[f.key] ?? "").trim().length > 0).length;
  const dot = statusColor(filled, required.length);

  const set = (k: string, v: string) => setLocal((p) => ({ ...p, [k]: v }));

  async function save() {
    if (readOnly || !user) return;
    setSaving(true);
    const rows = fields.map((f) => ({
      key: f.key,
      value: local[f.key] ?? "",
      updated_by: user.id,
    }));
    const { error } = await supabase.from("app_settings").upsert(rows, { onConflict: "key" });
    setSaving(false);
    if (error) {
      toast.error(`Could not save ${successLabel}`, { description: error.message });
      return;
    }
    const next = { ...values };
    for (const f of fields) next[f.key] = local[f.key] ?? "";
    onSaved(next);
    toast.success(`${successLabel} saved`);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 font-display text-xl text-primary">
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${dot}`} aria-hidden />
            {title}
          </CardTitle>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        <div className="text-xs text-muted-foreground">
          {filled}/{required.length} configured
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          {fields.map((f) => {
            const id = `f-${f.key}`;
            return (
              <div key={f.key} className="space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <Label htmlFor={id}>
                    {f.label}
                    {f.required !== false && <span className="ml-1 text-muted-foreground">*</span>}
                  </Label>
                  {f.help && <HelpTip label={`About ${f.label}`}>{f.help}</HelpTip>}
                </div>
                {f.type === "secret" ? (
                  <SecretInput
                    id={id}
                    value={local[f.key] ?? ""}
                    onChange={(v) => set(f.key, v)}
                    placeholder={f.placeholder}
                    disabled={readOnly}
                  />
                ) : (
                  <Input
                    id={id}
                    type={f.type === "number" ? "number" : (f.type ?? "text")}
                    value={local[f.key] ?? ""}
                    onChange={(e) => set(f.key, e.target.value)}
                    placeholder={f.placeholder}
                    disabled={readOnly}
                    autoComplete="off"
                  />
                )}
              </div>
            );
          })}
        </div>
        {!readOnly && (
          <div className="flex justify-end pt-2">
            <Button onClick={save} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
