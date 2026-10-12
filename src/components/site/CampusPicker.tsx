import { Building2 } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ALL_CAMPUSES } from "@/lib/campuses";
import { useCampus } from "@/hooks/useCampus";

/**
 * "Which campus?" for members and visitors, on the public site and in the app.
 *
 * A member picks once and it is remembered. Unlike the admin switcher, the
 * "All campuses" option is ALWAYS offered here: somebody who attends the north
 * campus may still want to see what is happening at the south one, and hiding
 * half the church's life behind a choice they made months ago would be wrong.
 *
 * Renders nothing at all unless multi-site is live.
 */
export function CampusPicker({ className }: { className?: string }) {
  const { live, campuses, selection, setSelection } = useCampus();

  if (!live) return null;

  return (
    <div className={className}>
      <Select
        value={selection.kind === "all" ? "all" : selection.campusId}
        onValueChange={(v) =>
          setSelection(v === "all" ? ALL_CAMPUSES : { kind: "one", campusId: v })
        }
      >
        <SelectTrigger aria-label="Choose your campus">
          <Building2 className="mr-1.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All campuses</SelectItem>
          {campuses.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * The chosen campus's service times and address, for the public site. Falls
 * back to the church's own whenever a campus has not set its own, so a campus
 * that only differs by address still shows the right service times.
 */
export function CampusDetails({
  churchServiceTimes,
  churchAddress,
}: {
  churchServiceTimes: string[];
  churchAddress: string;
}) {
  const { live, campus } = useCampus();
  if (!live || !campus) return null;

  const times = campus.service_times?.trim()
    ? campus.service_times
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
    : churchServiceTimes;
  const address = campus.address?.trim() || churchAddress;

  return (
    <div className="rounded-lg border border-border p-4 text-sm">
      <div className="font-medium">{campus.name}</div>
      {address && <div className="mt-1 text-muted-foreground">{address}</div>}
      {times.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-muted-foreground">
          {times.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {(campus.phone || campus.email) && (
        <div className="mt-2 text-xs text-muted-foreground">
          {campus.contact_name && <span>{campus.contact_name} · </span>}
          {campus.phone}
          {campus.phone && campus.email && " · "}
          {campus.email}
        </div>
      )}
    </div>
  );
}
