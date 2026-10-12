import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Upload, X } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { importContacts } from "@/utils/contact-import.functions";
import { listCustomFieldDefinitions } from "@/utils/custom-fields.functions";
import { keyFromLabel, type CustomFieldDefinition } from "@/lib/custom-fields";
import { parseCsv } from "@/lib/pco-import";

const FIELD_OPTIONS = [
  { value: "first_name", label: "First name" },
  { value: "last_name", label: "Last name" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone" },
  { value: "address", label: "Address" },
  { value: "notes", label: "Notes" },
  { value: "source", label: "Source" },
  { value: "member_flag", label: "Member? (value MEMBER triggers invite)" },
  { value: "newsletter_flag", label: "Newsletter opt-in (TRUE = subscribed)" },
] as const;

type Target =
  | { kind: "field"; field: string }
  | { kind: "custom"; label: string }
  | { kind: "custom_field"; definition_id: string }
  | { kind: "skip" };

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete?: () => void;
}

function autoMap(header: string, customFields: CustomFieldDefinition[]): Target {
  const h = header.toLowerCase().replace(/[\s_-]+/g, "");
  // An exact match on a custom field's label or key wins over the heuristics.
  const cf = customFields.find(
    (d) => d.label.toLowerCase().replace(/[\s_-]+/g, "") === h || d.key === keyFromLabel(header),
  );
  if (cf) return { kind: "custom_field", definition_id: cf.id };
  if (["firstname", "first", "fname", "givenname"].includes(h))
    return { kind: "field", field: "first_name" };
  if (["lastname", "last", "lname", "surname", "familyname"].includes(h))
    return { kind: "field", field: "last_name" };
  if (h.includes("email") || h === "mail") return { kind: "field", field: "email" };
  if (h.includes("phone") || h === "mobile" || h === "cell")
    return { kind: "field", field: "phone" };
  if (h.includes("address")) return { kind: "field", field: "address" };
  if (h.includes("note")) return { kind: "field", field: "notes" };
  if (h === "source") return { kind: "field", field: "source" };
  if (h === "member" || h === "membership" || h === "memberstatus")
    return { kind: "field", field: "member_flag" };
  if (h === "newsletter" || h === "newsletteroptin" || h === "subscribed" || h === "subscriber")
    return { kind: "field", field: "newsletter_flag" };
  return { kind: "skip" };
}

export function ContactsImportDialog({ open, onOpenChange, onComplete }: Props) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, Target>>({});
  const [tagInput, setTagInput] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<null | {
    created: number;
    updated: number;
    invited: number;
    skipped: number;
    errors: Array<{ row: number; message: string }>;
  }>(null);

  const importFn = useServerFn(importContacts);
  const listFields = useServerFn(listCustomFieldDefinitions);
  const [customFields, setCustomFields] = useState<CustomFieldDefinition[]>([]);

  useEffect(() => {
    if (!open) return;
    listFields({ data: { entity: "contact" } })
      .then((r) => setCustomFields(r.definitions))
      .catch(() => setCustomFields([]));
  }, [open, listFields]);

  const reset = () => {
    setStep(1);
    setHeaders([]);
    setRows([]);
    setMapping({});
    setTagInput("");
    setTags([]);
    setResult(null);
  };

  const onFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      const parsed = parseCsv(text);
      if (!parsed.headers.length) {
        toast.error("Couldn't read that CSV.");
        return;
      }
      setHeaders(parsed.headers);
      setRows(parsed.rows);
      const m: Record<string, Target> = {};
      parsed.headers.forEach((h) => {
        m[h] = autoMap(h, customFields);
      });
      setMapping(m);
      setStep(2);
    };
    reader.readAsText(file);
  };

  const memberCount = useMemo(() => {
    const memberCol = Object.entries(mapping).find(
      ([, t]) => t.kind === "field" && t.field === "member_flag",
    )?.[0];
    if (!memberCol) return 0;
    return rows.filter((r) => (r[memberCol] ?? "").trim().toUpperCase() === "MEMBER").length;
  }, [rows, mapping]);

  const newsletterCount = useMemo(() => {
    const col = Object.entries(mapping).find(
      ([, t]) => t.kind === "field" && t.field === "newsletter_flag",
    )?.[0];
    if (!col) return 0;
    const truthy = new Set(["TRUE", "T", "YES", "Y", "1", "X"]);
    return rows.filter((r) => truthy.has((r[col] ?? "").trim().toUpperCase())).length;
  }, [rows, mapping]);

  const addTag = () => {
    const t = tagInput.trim();
    if (!t) return;
    if (tags.includes(t)) return;
    setTags([...tags, t]);
    setTagInput("");
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      const res = await importFn({
        data: { rows, mapping, tagNames: tags },
      });
      setResult(res);
      setStep(4);
      onComplete?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) reset();
      }}
    >
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            Import Contacts ·{" "}
            {step === 1
              ? "Upload"
              : step === 2
                ? "Map fields"
                : step === 3
                  ? "Tags & confirm"
                  : "Results"}
          </DialogTitle>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Upload a CSV with one contact per row. The first row should be column headers.
            </p>
            <Input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
              }}
            />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Detected {rows.length} rows. Match each column to a contact field, one of your custom
              fields, or skip it. Choose <strong>Add to notes</strong> to keep a column as a line in
              the contact&apos;s notes.
            </p>
            <div className="max-h-[420px] overflow-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left">CSV Column</th>
                    <th className="px-3 py-2 text-left">Sample</th>
                    <th className="px-3 py-2 text-left">Map to</th>
                  </tr>
                </thead>
                <tbody>
                  {headers.map((h) => {
                    const t = mapping[h];
                    const sel =
                      t.kind === "field"
                        ? `field:${t.field}`
                        : t.kind === "custom"
                          ? "custom"
                          : t.kind === "custom_field"
                            ? `cf:${t.definition_id}`
                            : "skip";
                    return (
                      <tr key={h} className="border-t border-border">
                        <td className="px-3 py-2 font-medium">{h}</td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {(rows[0]?.[h] ?? "").slice(0, 40) || "—"}
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={sel}
                            onChange={(e) => {
                              const v = e.target.value;
                              if (v === "skip") setMapping({ ...mapping, [h]: { kind: "skip" } });
                              else if (v === "custom")
                                setMapping({ ...mapping, [h]: { kind: "custom", label: h } });
                              else if (v.startsWith("cf:"))
                                setMapping({
                                  ...mapping,
                                  [h]: { kind: "custom_field", definition_id: v.slice(3) },
                                });
                              else
                                setMapping({
                                  ...mapping,
                                  [h]: { kind: "field", field: v.replace("field:", "") },
                                });
                            }}
                            className="rounded-md border border-input bg-background px-2 py-1 text-sm"
                          >
                            <option value="skip">Skip this column</option>
                            {FIELD_OPTIONS.map((f) => (
                              <option key={f.value} value={`field:${f.value}`}>
                                {f.label}
                              </option>
                            ))}
                            {customFields.length > 0 && (
                              <optgroup label="Custom fields">
                                {customFields.map((d) => (
                                  <option key={d.id} value={`cf:${d.id}`}>
                                    {d.label}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            <option value="custom">Add to notes (labelled line)</option>
                          </select>
                          {t.kind === "custom" && (
                            <Input
                              className="mt-1 h-7 text-xs"
                              value={t.label}
                              onChange={(e) =>
                                setMapping({
                                  ...mapping,
                                  [h]: { kind: "custom", label: e.target.value },
                                })
                              }
                              placeholder="Label"
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button variant="hero" onClick={() => setStep(3)}>
                Next
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div>
              <div className="text-sm font-medium">
                Apply tags to all imported contacts (optional)
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary"
                  >
                    {t}
                    <button type="button" onClick={() => setTags(tags.filter((x) => x !== t))}>
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <Input
                  placeholder="Add tag…"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addTag();
                    }
                  }}
                />
                <Button type="button" variant="outline" onClick={addTag}>
                  Add
                </Button>
              </div>
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3 text-sm">
              <div>
                About to import <strong>{rows.length}</strong> contacts.
              </div>
              {memberCount > 0 && (
                <div className="mt-1 text-muted-foreground">
                  <strong>{memberCount}</strong> flagged as members — they'll receive a portal
                  invite email.
                </div>
              )}
              {newsletterCount > 0 && (
                <div className="mt-1 text-muted-foreground">
                  <strong>{newsletterCount}</strong> opted in to the newsletter.
                </div>
              )}
            </div>
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(2)}>
                Back
              </Button>
              <Button variant="hero" onClick={submit} disabled={submitting}>
                {submitting ? "Importing…" : "Start Import"}
              </Button>
            </div>
          </div>
        )}

        {step === 4 && result && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { l: "Created", v: result.created },
                { l: "Updated", v: result.updated },
                { l: "Invited", v: result.invited },
                { l: "Skipped", v: result.skipped },
              ].map((s) => (
                <div key={s.l} className="rounded-md border border-border bg-card p-3 text-center">
                  <div className="text-2xl font-semibold text-primary">{s.v}</div>
                  <div className="text-xs text-muted-foreground">{s.l}</div>
                </div>
              ))}
            </div>
            {result.errors.length > 0 && (
              <div className="max-h-40 overflow-auto rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs">
                <div className="mb-1 font-medium text-destructive">
                  Errors ({result.errors.length})
                </div>
                <ul className="space-y-0.5">
                  {result.errors.map((e, i) => (
                    <li key={i}>
                      Row {e.row}: {e.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Button variant="hero" className="w-full" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ImportContactsButton({ onComplete }: { onComplete?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Upload className="mr-1 h-4 w-4" /> Import CSV
      </Button>
      <ContactsImportDialog open={open} onOpenChange={setOpen} onComplete={onComplete} />
    </>
  );
}
