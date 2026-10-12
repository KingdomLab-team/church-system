import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Plus, Search, Download, Mail, Phone } from "lucide-react";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { ImportContactsButton } from "@/components/admin/ContactsImportDialog";
import {
  formatCustomFieldValue,
  needsOptions,
  valueMatchesFilter,
  toDefinition,
  type CustomFieldDefinition,
  type CustomFieldValue,
} from "@/lib/custom-fields";

export const Route = createFileRoute("/admin/contacts/")({
  component: ContactsPage,
});

type ContactType = "member" | "visitor" | "guest";
interface Contact {
  id: string;
  first_name: string;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  contact_type: ContactType;
  notes: string | null;
  source: string | null;
  created_at: string;
}

function ContactsPage() {
  const navigate = useNavigate();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | ContactType>("all");
  const [open, setOpen] = useState(false);
  // Custom fields: definitions for filtering/export, values keyed by contact id.
  const [fieldDefs, setFieldDefs] = useState<CustomFieldDefinition[]>([]);
  const [fieldValues, setFieldValues] = useState<
    Record<string, Record<string, CustomFieldValue | null>>
  >({});
  const [fieldFilterId, setFieldFilterId] = useState("");
  const [fieldFilterValue, setFieldFilterValue] = useState("");

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("contacts")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) toast.error(error.message);
    setContacts((data as Contact[]) || []);
    setLoading(false);
    // Custom fields load after the list so a slow values query never delays it.
    const { data: defs } = await supabase
      .from("custom_field_definitions")
      .select(
        "id, entity, key, label, type, options, help_text, required, sort_order, visibility, archived_at",
      )
      .eq("entity", "contact")
      .is("archived_at", null)
      .order("sort_order");
    const definitions = (defs ?? []).map(toDefinition);
    setFieldDefs(definitions);
    if (definitions.length) {
      const { data: vals } = await supabase
        .from("custom_field_values")
        .select("definition_id, entity_id, value")
        .in(
          "definition_id",
          definitions.map((d) => d.id),
        );
      const byContact: Record<string, Record<string, CustomFieldValue | null>> = {};
      for (const v of vals ?? []) {
        (byContact[v.entity_id] ??= {})[v.definition_id] = v.value as CustomFieldValue;
      }
      setFieldValues(byContact);
    } else {
      setFieldValues({});
    }
  };

  useEffect(() => {
    load();
  }, []);

  const fieldFilterDef = fieldDefs.find((d) => d.id === fieldFilterId) ?? null;

  const filtered = contacts.filter((c) => {
    if (filter !== "all" && c.contact_type !== filter) return false;
    if (fieldFilterDef) {
      const v = fieldValues[c.id]?.[fieldFilterDef.id];
      if (!valueMatchesFilter(fieldFilterDef.type, v, fieldFilterValue)) return false;
    }
    if (!q) return true;
    const hay =
      `${c.first_name} ${c.last_name ?? ""} ${c.email ?? ""} ${c.phone ?? ""}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  const onCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const emailVal = String(fd.get("email") || "").trim();
    if (emailVal && !isLikelyEmail(emailVal)) return toast.error(EMAIL_ERROR);
    const { error } = await supabase.from("contacts").insert({
      first_name: String(fd.get("first_name") || ""),
      last_name: String(fd.get("last_name") || "") || null,
      email: String(fd.get("email") || "") || null,
      phone: String(fd.get("phone") || "") || null,
      address: String(fd.get("address") || "") || null,
      contact_type: String(fd.get("contact_type") || "visitor") as ContactType,
      notes: String(fd.get("notes") || "") || null,
      source: "manual",
    });
    if (error) return toast.error(error.message);
    toast.success("Contact added");
    setOpen(false);
    load();
  };

  const exportCsv = () => {
    const rows = [
      [
        "First",
        "Last",
        "Email",
        "Phone",
        "Type",
        "Source",
        "Created",
        ...fieldDefs.map((d) => d.label),
      ],
      ...filtered.map((c) => [
        c.first_name,
        c.last_name ?? "",
        c.email ?? "",
        c.phone ?? "",
        c.contact_type,
        c.source ?? "",
        c.created_at,
        ...fieldDefs.map((d) => formatCustomFieldValue(d.type, fieldValues[c.id]?.[d.id] ?? null)),
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `contacts-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const typeBadge = (t: ContactType) =>
    t === "member"
      ? "bg-primary/10 text-primary"
      : t === "visitor"
        ? "bg-gold/15 text-gold"
        : "bg-muted text-muted-foreground";

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">CRM</div>
          <h1 className="mt-2 font-display text-4xl text-primary">Contacts</h1>
          <p className="mt-1 text-muted-foreground">Members, visitors, and guests.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportCsv}>
            <Download className="mr-1 h-4 w-4" /> Export CSV
          </Button>
          <ImportContactsButton onComplete={load} />
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button variant="hero">
                <Plus className="mr-1 h-4 w-4" /> Add Contact
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New Contact</DialogTitle>
              </DialogHeader>
              <form onSubmit={onCreate} className="space-y-3">
                <div className="grid gap-3 md:grid-cols-2">
                  <Input name="first_name" required placeholder="First name" />
                  <Input name="last_name" placeholder="Last name" />
                </div>
                <Input name="email" type="email" placeholder="Email" />
                <Input name="phone" placeholder="Phone" />
                <Input name="address" placeholder="Address" />
                <select
                  name="contact_type"
                  defaultValue="visitor"
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="visitor">Visitor</option>
                  <option value="member">Member</option>
                  <option value="guest">Guest</option>
                </select>
                <Textarea name="notes" placeholder="Notes (optional)" rows={3} />
                <Button type="submit" variant="hero" className="w-full">
                  Save Contact
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-10"
            placeholder="Search contacts…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <div className="flex gap-1 rounded-md border border-border bg-card p-1">
          {(["all", "member", "visitor", "guest"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setFilter(t)}
              className={`rounded px-3 py-1 text-xs capitalize transition-colors ${
                filter === t
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        {fieldDefs.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by custom field"
              value={fieldFilterId}
              onChange={(e) => {
                setFieldFilterId(e.target.value);
                setFieldFilterValue("");
              }}
              className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
            >
              <option value="">Any custom field…</option>
              {fieldDefs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            {fieldFilterDef &&
              (needsOptions(fieldFilterDef.type) ? (
                <select
                  aria-label={`${fieldFilterDef.label} value`}
                  value={fieldFilterValue}
                  onChange={(e) => setFieldFilterValue(e.target.value)}
                  className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                >
                  <option value="">has any value</option>
                  {fieldFilterDef.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : fieldFilterDef.type === "checkbox" ? (
                <select
                  aria-label={`${fieldFilterDef.label} value`}
                  value={fieldFilterValue}
                  onChange={(e) => setFieldFilterValue(e.target.value)}
                  className="rounded-md border border-input bg-background px-2 py-1.5 text-sm"
                >
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              ) : (
                <Input
                  aria-label={`${fieldFilterDef.label} contains`}
                  className="h-8 w-44"
                  placeholder="contains… (blank = any)"
                  value={fieldFilterValue}
                  onChange={(e) => setFieldFilterValue(e.target.value)}
                />
              ))}
          </div>
        )}
      </div>

      <div className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
        {loading ? (
          <div className="p-12 text-center text-muted-foreground">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground">
            No contacts yet. Add one manually, or wait for connect cards from the public site.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Contact</th>
                <th className="px-5 py-3">Type</th>
                <th className="px-5 py-3">Source</th>
                <th className="px-5 py-3">Added</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => navigate({ to: "/admin/contacts/$id", params: { id: c.id } })}
                  className="cursor-pointer border-t border-border hover:bg-accent/30"
                >
                  <td className="px-5 py-3 font-medium text-foreground">
                    {c.first_name} {c.last_name}
                  </td>
                  <td className="px-5 py-3 text-muted-foreground">
                    <div className="space-y-0.5">
                      {c.email && (
                        <div className="flex items-center gap-1.5">
                          <Mail className="h-3 w-3" />
                          {c.email}
                        </div>
                      )}
                      {c.phone && (
                        <div className="flex items-center gap-1.5">
                          <Phone className="h-3 w-3" />
                          {c.phone}
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${typeBadge(c.contact_type)}`}
                    >
                      {c.contact_type}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-xs text-muted-foreground">{c.source ?? "—"}</td>
                  <td className="px-5 py-3 text-xs text-muted-foreground">
                    {new Date(c.created_at).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        Showing {filtered.length} of {contacts.length} contacts.
      </p>
    </div>
  );
}
