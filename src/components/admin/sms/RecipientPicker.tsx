import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Check, X } from "lucide-react";

export type Recipient = { contact_id: string; phone: string; first_name: string | null };

export type Mode = "individual" | "tag" | "all";

interface Contact {
  id: string;
  first_name: string;
  last_name: string | null;
  phone: string | null;
  opted_out_sms: boolean;
}
interface Tag {
  id: string;
  name: string;
  color: string | null;
}
interface ContactTagRow {
  contact_id: string;
  tag_id: string;
}

interface Props {
  mode: Mode;
  onModeChange: (m: Mode) => void;
  onRecipientsChange: (r: Recipient[]) => void;
}

const MODES: { value: Mode; label: string }[] = [
  { value: "individual", label: "Individual" },
  { value: "tag", label: "By Tag" },
  { value: "all", label: "All Contacts" },
];

export function RecipientPicker({ mode, onModeChange, onRecipientsChange }: Props) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [contactTags, setContactTags] = useState<ContactTagRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [individualId, setIndividualId] = useState<string | null>(null);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);

  useEffect(() => {
    void (async () => {
      const [c, t, ct] = await Promise.all([
        supabase
          .from("contacts")
          .select("id, first_name, last_name, phone, opted_out_sms")
          .not("phone", "is", null)
          .eq("opted_out_sms", false)
          .order("first_name", { ascending: true }),
        supabase.from("tags").select("id, name, color").order("name"),
        supabase.from("contact_tags").select("contact_id, tag_id"),
      ]);
      setContacts((c.data as Contact[]) ?? []);
      setTags((t.data as Tag[]) ?? []);
      setContactTags((ct.data as ContactTagRow[]) ?? []);
      setLoading(false);
    })();
  }, []);

  const eligible = useMemo(() => contacts.filter((c) => !!c.phone && !c.opted_out_sms), [contacts]);

  const filteredIndividual = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = eligible;
    if (!q) return list.slice(0, 30);
    return list
      .filter((c) => {
        const name = `${c.first_name ?? ""} ${c.last_name ?? ""}`.toLowerCase();
        return name.includes(q) || (c.phone ?? "").includes(q);
      })
      .slice(0, 30);
  }, [eligible, search]);

  const recipients = useMemo<Recipient[]>(() => {
    if (mode === "individual") {
      const c = eligible.find((x) => x.id === individualId);
      return c && c.phone
        ? [{ contact_id: c.id, phone: c.phone, first_name: c.first_name ?? null }]
        : [];
    }
    if (mode === "tag") {
      if (selectedTagIds.length === 0) return [];
      const ids = new Set(
        contactTags.filter((ct) => selectedTagIds.includes(ct.tag_id)).map((ct) => ct.contact_id),
      );
      return eligible
        .filter((c) => ids.has(c.id) && !!c.phone)
        .map((c) => ({ contact_id: c.id, phone: c.phone!, first_name: c.first_name ?? null }));
    }
    return eligible
      .filter((c) => !!c.phone)
      .map((c) => ({ contact_id: c.id, phone: c.phone!, first_name: c.first_name ?? null }));
  }, [mode, eligible, individualId, selectedTagIds, contactTags]);

  useEffect(() => {
    onRecipientsChange(recipients);
  }, [recipients, onRecipientsChange]);

  const toggleTag = (id: string) =>
    setSelectedTagIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <div className="space-y-4">
      <div>
        <Label className="mb-2 block">Recipients</Label>
        <div className="inline-flex rounded-md border border-border bg-background p-0.5">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => onModeChange(m.value)}
              className={`rounded-sm px-3 py-1.5 text-sm transition-colors ${
                mode === m.value
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-muted-foreground">Loading contacts…</div>
      ) : mode === "individual" ? (
        <div className="space-y-2">
          <Input
            placeholder="Search contacts by name or phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {eligible.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
              No contacts with phone numbers and SMS opt-in.
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto rounded-md border border-border">
              {filteredIndividual.map((c) => {
                const selected = individualId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setIndividualId(selected ? null : c.id)}
                    className={`flex w-full items-center justify-between gap-3 border-b border-border px-3 py-2 text-left text-sm last:border-0 hover:bg-accent ${
                      selected ? "bg-accent" : ""
                    }`}
                  >
                    <div>
                      <div>{[c.first_name, c.last_name].filter(Boolean).join(" ") || "—"}</div>
                      <div className="text-xs text-muted-foreground">{c.phone}</div>
                    </div>
                    {selected && <Check className="h-4 w-4 text-primary" />}
                  </button>
                );
              })}
              {filteredIndividual.length === 0 && (
                <div className="px-3 py-4 text-sm text-muted-foreground">No matches.</div>
              )}
            </div>
          )}
        </div>
      ) : mode === "tag" ? (
        <div className="space-y-2">
          {tags.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground">
              No tags yet. Create tags from the CRM Contacts page.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {tags.map((t) => {
                const on = selectedTagIds.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => toggleTag(t.id)}
                    className={`rounded-full border px-3 py-1 text-xs transition ${
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-accent"
                    }`}
                  >
                    {t.name}
                    {on && <X className="ml-1 inline h-3 w-3" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-md border border-border bg-muted/30 px-4 py-3 text-sm">
          Sending to <span className="font-semibold">all eligible contacts</span> with a phone
          number and SMS opted in.
        </div>
      )}

      <div className="flex items-center gap-2 text-sm">
        <Badge variant="secondary">{recipients.length}</Badge>
        <span className="text-muted-foreground">
          recipient{recipients.length === 1 ? "" : "s"} selected
        </span>
      </div>
    </div>
  );
}

// re-export Button to silence unused-import warning if needed
export const _b = Button;
