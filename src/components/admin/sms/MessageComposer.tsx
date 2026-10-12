import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface Props {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}

export function MessageComposer({ value, onChange, disabled }: Props) {
  const chars = value.length;
  const segments = chars === 0 ? 0 : Math.max(1, Math.ceil(chars / 160));
  return (
    <div className="space-y-2">
      <Label htmlFor="sms-body">Message</Label>
      <Textarea
        id="sms-body"
        rows={6}
        maxLength={1600}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder="Hi {{first_name}}, join us this Sunday at 10:00 AM!"
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {chars} chars · {segments} SMS segment{segments === 1 ? "" : "s"}
        </span>
        <span>
          Use <code className="rounded bg-muted px-1 py-0.5">{"{{first_name}}"}</code> to
          personalize. Replaced with the contact's first name, or "Friend" if blank.
        </span>
      </div>
    </div>
  );
}
