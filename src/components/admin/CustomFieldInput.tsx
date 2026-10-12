import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { type CustomFieldDefinition, type Draft } from "@/lib/custom-fields";

/** The subset of a definition the input needs; form fields satisfy it too. */
export type InputFieldDef = Pick<
  CustomFieldDefinition,
  "id" | "label" | "type" | "options" | "help_text" | "required"
> & { placeholder?: string | null };

/**
 * One editable custom field. `draft` is the raw form state (string, string[]
 * or boolean); coercion and validation happen server-side on save. Shared by
 * the admin panels and the member's profile screen.
 */

export function CustomFieldInput({
  def,
  draft,
  onChange,
  disabled,
  idPrefix = "cf",
}: {
  def: InputFieldDef;
  draft: Draft;
  onChange: (next: Draft) => void;
  disabled?: boolean;
  idPrefix?: string;
}) {
  const id = `${idPrefix}-${def.id}`;
  const base = "mt-1";
  if (def.type === "checkbox") {
    return (
      <label className="flex items-center gap-2 text-sm" htmlFor={id}>
        <Checkbox
          id={id}
          checked={draft === true}
          onCheckedChange={(v) => onChange(v === true)}
          disabled={disabled}
        />
        <span>
          {def.label}
          {def.required && <span className="text-destructive"> *</span>}
        </span>
      </label>
    );
  }
  const labelEl = (
    <Label htmlFor={id}>
      {def.label}
      {def.required && <span className="text-destructive"> *</span>}
    </Label>
  );
  const help = def.help_text ? (
    <p className="mt-1 text-xs text-muted-foreground">{def.help_text}</p>
  ) : null;
  switch (def.type) {
    case "long_text":
      return (
        <div>
          {labelEl}
          <Textarea
            id={id}
            rows={3}
            className={base}
            value={typeof draft === "string" ? draft : ""}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            placeholder={def.placeholder ?? undefined}
          />
          {help}
        </div>
      );
    case "single_select":
      return (
        <div>
          {labelEl}
          <select
            id={id}
            className={`${base} w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-60`}
            value={typeof draft === "string" ? draft : ""}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
          >
            <option value="">—</option>
            {def.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          {help}
        </div>
      );
    case "multi_select": {
      const selected = Array.isArray(draft) ? draft : [];
      return (
        <div>
          {labelEl}
          <div className={`${base} flex flex-wrap gap-x-4 gap-y-1`}>
            {def.options.map((o) => (
              <label key={o} className="flex items-center gap-1.5 text-sm">
                <Checkbox
                  checked={selected.includes(o)}
                  disabled={disabled}
                  onCheckedChange={(v) =>
                    onChange(v === true ? [...selected, o] : selected.filter((s) => s !== o))
                  }
                />
                {o}
              </label>
            ))}
          </div>
          {help}
        </div>
      );
    }
    default: {
      const inputType =
        def.type === "number"
          ? "number"
          : def.type === "date"
            ? "date"
            : def.type === "email"
              ? "email"
              : def.type === "phone"
                ? "tel"
                : def.type === "url"
                  ? "url"
                  : "text";
      return (
        <div>
          {labelEl}
          <Input
            id={id}
            type={inputType}
            className={base}
            value={typeof draft === "string" ? draft : ""}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            placeholder={def.placeholder ?? undefined}
            step={def.type === "number" ? "any" : undefined}
          />
          {help}
        </div>
      );
    }
  }
}
