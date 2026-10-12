import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ChurchField } from "@/lib/church-fields";

interface Props {
  field: ChurchField;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  /** Rows for a textarea field; the two surfaces use different heights. */
  rows?: number;
}

/**
 * Renders one field from the settings registry (`CHURCH_INFO_SECTIONS`). Shared
 * by Admin → Settings → Church Info and the onboarding wizard so a new field
 * type only ever has to be taught to one component.
 */
export function ChurchFieldControl({ field, value, onChange, disabled, rows = 3 }: Props) {
  if (field.type === "textarea") {
    return (
      <Textarea
        id={field.key}
        rows={rows}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder={field.placeholder}
      />
    );
  }
  if (field.type === "select") {
    const options = field.options ?? [];
    return (
      <Select value={value || undefined} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={field.key}>
          <SelectValue placeholder={field.placeholder ?? "Choose…"} />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  return (
    <Input
      id={field.key}
      type={field.type ?? "text"}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      placeholder={field.placeholder}
      autoComplete="off"
    />
  );
}
