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
 * The campus switcher in the admin shell.
 *
 * Renders NOTHING unless multi-site is actually in play — the flag is on AND
 * the church has more than one campus. A single-campus church never sees it,
 * which is the whole point of the tier being invisible when it is off.
 */
export function CampusSwitcher() {
  const { live, selectable, selection, setSelection, canSelectAll } = useCampus();

  if (!live || selectable.length === 0) return null;

  return (
    <div className="px-3 py-2">
      <Select
        value={selection.kind === "all" ? "all" : selection.campusId}
        onValueChange={(v) =>
          setSelection(v === "all" ? ALL_CAMPUSES : { kind: "one", campusId: v })
        }
      >
        <SelectTrigger className="w-full" aria-label="Campus">
          <Building2 className="mr-1.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {/* Somebody scoped to one campus is not offered a choice they cannot make. */}
          {canSelectAll && <SelectItem value="all">All campuses</SelectItem>}
          {selectable.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
