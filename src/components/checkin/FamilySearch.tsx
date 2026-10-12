import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Search } from "lucide-react";

export interface FoundFamily {
  household_id: string | null;
  household_label: string;
  parents: Array<{
    id: string;
    first_name: string | null;
    last_name: string | null;
    phone: string | null;
  }>;
  children: Array<{
    id: string;
    first_name: string | null;
    last_name: string | null;
    date_of_birth: string | null;
    photo_url: string | null;
    allergies: string | null;
    household_id: string | null;
  }>;
}

interface Props {
  onPick: (family: FoundFamily) => void;
}

export function FamilySearch({ onPick }: Props) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<FoundFamily[]>([]);
  const [loading, setLoading] = useState(false);
  const debRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (debRef.current) window.clearTimeout(debRef.current);
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    debRef.current = window.setTimeout(() => void runSearch(q.trim()), 250);
    return () => {
      if (debRef.current) window.clearTimeout(debRef.current);
    };
  }, [q]);

  async function runSearch(query: string) {
    setLoading(true);
    try {
      const phoneDigits = query.replace(/\D+/g, "");
      const isPhone = phoneDigits.length >= 4;

      // Search adult household members (covers guest families with no portal login)
      let adultQuery = supabase
        .from("household_members")
        .select("id, first_name, last_name, phone, household_id")
        .eq("member_kind", "adult")
        .eq("active", true)
        .limit(50);
      if (isPhone) {
        // Stored phones may be formatted ("205-555-0102"), so match the raw
        // query too, not just the stripped digits.
        adultQuery = adultQuery.or(`phone.ilike.%${phoneDigits}%,phone.ilike.%${query.trim()}%`);
      } else {
        adultQuery = adultQuery.ilike("last_name", `%${query}%`);
      }
      const { data: adults } = await adultQuery;

      // Also search child members directly
      const { data: childrenDirect } = await supabase
        .from("household_members")
        .select("id, first_name, last_name, date_of_birth, photo_url, allergies, household_id")
        .eq("member_kind", "child")
        .ilike("last_name", `%${query}%`)
        .eq("active", true)
        .limit(50);

      const householdIds = new Set<string>();
      for (const p of adults ?? []) if (p.household_id) householdIds.add(p.household_id);
      for (const c of childrenDirect ?? []) if (c.household_id) householdIds.add(c.household_id);

      // Get all adults + children for those households
      const hhIds = Array.from(householdIds);
      const [hhAdults, hhChildren] = await Promise.all([
        hhIds.length
          ? supabase
              .from("household_members")
              .select("id, first_name, last_name, phone, household_id")
              .eq("member_kind", "adult")
              .eq("active", true)
              .in("household_id", hhIds)
          : Promise.resolve({ data: [] as any[] }),
        hhIds.length
          ? supabase
              .from("household_members")
              .select(
                "id, first_name, last_name, date_of_birth, photo_url, allergies, household_id",
              )
              .eq("member_kind", "child")
              .in("household_id", hhIds)
              .eq("active", true)
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const families: FoundFamily[] = [];
      for (const hh of hhIds) {
        const parents = (hhAdults.data ?? []).filter((p: any) => p.household_id === hh);
        const kids = (hhChildren.data ?? []).filter((k: any) => k.household_id === hh);
        if (kids.length === 0) continue;
        const last = parents[0]?.last_name || kids[0]?.last_name || "Family";
        families.push({
          household_id: hh,
          household_label: `${last} household`,
          parents,
          children: kids,
        });
      }

      // Children without households
      const orphanChildren = (childrenDirect ?? []).filter((c: any) => !c.household_id);
      if (orphanChildren.length > 0) {
        families.push({
          household_id: null,
          household_label: "(No household linked)",
          parents: [],
          children: orphanChildren,
        });
      }

      setResults(families);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by last name or phone…"
          className="h-14 pl-10 text-lg"
        />
      </div>
      <div className="mt-4 space-y-2">
        {loading && <div className="text-sm text-muted-foreground">Searching…</div>}
        {!loading && q.trim().length >= 2 && results.length === 0 && (
          <div className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
            No families found. You can add a new child profile from the Children page.
          </div>
        )}
        {results.map((f) => (
          <button
            key={f.household_id ?? "orphan"}
            onClick={() => onPick(f)}
            className="block w-full rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-gold hover:bg-accent/30"
          >
            <div className="font-medium text-foreground">{f.household_label}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              {f.parents.length > 0 && (
                <span>
                  Parents:{" "}
                  {f.parents
                    .map((p) => `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim())
                    .join(", ")}
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {f.children.map((c) => (
                <span key={c.id} className="rounded bg-muted px-2 py-0.5 text-xs">
                  {c.first_name} {c.last_name}
                </span>
              ))}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
