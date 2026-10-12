import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Upload,
  ArrowRight,
  ArrowLeft,
  Download,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PcoApiMigrationCard } from "@/components/admin/PcoApiMigrationCard";
import {
  IMPORT_FIELDS,
  IMPORT_KIND_LABELS,
  IMPORT_ORDER,
  autoMapColumns,
  detectImportKind,
  errorReportCsv,
  missingRequired,
  parseCsv,
  type ColumnTarget,
  type ImportKind,
} from "@/lib/pco-import";
import {
  getImportRunErrors,
  importTargets,
  listImportRuns,
  previewImport,
  runImport,
} from "@/utils/pco-import.functions";

export const Route = createFileRoute("/admin/import")({
  head: () => ({ meta: [{ title: "Import · Admin" }] }),
  component: ImportPage,
});

type Step = "upload" | "map" | "preview" | "done";

function downloadCsv(name: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function ImportPage() {
  const queryClient = useQueryClient();
  const preview = useServerFn(previewImport);
  const run = useServerFn(runImport);
  const targets = useServerFn(importTargets);
  const getErrors = useServerFn(getImportRunErrors);
  const runs = useQuery({ queryKey: ["admin", "import", "runs"], queryFn: () => listImportRuns() });

  const [step, setStep] = useState<Step>("upload");
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [kind, setKind] = useState<ImportKind>("people");
  const [mapping, setMapping] = useState<Record<string, ColumnTarget>>({});
  const [customFields, setCustomFields] = useState<{ id: string; label: string; key: string }[]>(
    [],
  );
  const [amountsInCents, setAmountsInCents] = useState(false);
  const [dry, setDry] = useState<{
    created: number;
    updated: number;
    skipped: number;
    unmatched: number;
    errors: { row: number; reason: string }[];
  } | null>(null);
  const [result, setResult] = useState<{
    runId: string | null;
    created: number;
    updated: number;
    skipped: number;
    errors: { row: number; reason: string }[];
  } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    targets()
      .then((r) => setCustomFields(r.customFields))
      .catch(() => setCustomFields([]));
  }, [targets]);

  const missing = useMemo(() => missingRequired(kind, mapping), [kind, mapping]);

  function onFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseCsv(String(reader.result ?? ""));
      if (!parsed.headers.length) return toast.error("Could not read that CSV.");
      const detected = detectImportKind(parsed.headers) ?? "people";
      setFileName(file.name);
      setHeaders(parsed.headers);
      setRows(parsed.rows);
      setKind(detected);
      setMapping(autoMapColumns(detected, parsed.headers, customFields));
      setDry(null);
      setResult(null);
      setStep("map");
    };
    reader.readAsText(file);
  }

  function changeKind(k: ImportKind) {
    setKind(k);
    setMapping(autoMapColumns(k, headers, customFields));
  }

  async function onPreview() {
    setBusy(true);
    try {
      const r = await preview({ data: { kind, rows, mapping, fileName, amountsInCents } });
      setDry(r);
      setStep("preview");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Preview failed");
    } finally {
      setBusy(false);
    }
  }

  async function onCommit() {
    if (
      !confirm(
        `Import ${rows.length} rows as ${IMPORT_KIND_LABELS[kind].toLowerCase()}? Re-running the same file later updates rather than duplicates.`,
      )
    )
      return;
    setBusy(true);
    try {
      const r = await run({ data: { kind, rows, mapping, fileName, amountsInCents } });
      setResult(r);
      setStep("done");
      void queryClient.invalidateQueries({ queryKey: ["admin", "import", "runs"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }

  const specs = IMPORT_FIELDS[kind];

  return (
    <div className="mx-auto max-w-5xl p-4 md:p-8">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">Migration</div>
      <h1 className="mt-2 font-display text-3xl text-primary">Import from Planning Center</h1>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        The fastest way is to connect your Planning Center account below. The guide in{" "}
        <code>docs/MIGRATING_FROM_PLANNING_CENTER.md</code> covers both ways in detail.
      </p>

      <div className="mt-6">
        <PcoApiMigrationCard
          onRunsChanged={() =>
            void queryClient.invalidateQueries({ queryKey: ["admin", "import", "runs"] })
          }
        />
      </div>

      <h2 className="mt-10 font-display text-xl text-primary">Or import CSV exports</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Upload a CSV exported from Planning Center. The importer detects what it is, maps the
        columns, shows you what would change, and only then writes. Every imported record keeps its
        Planning Center ID, so you can re-run an export any time and nothing duplicates. CSV and
        automatic imports recognise each other&apos;s records.
      </p>

      <ol className="mt-4 flex flex-wrap gap-2 text-xs">
        {IMPORT_ORDER.map((o, i) => (
          <li key={o.kind} className="rounded-full border border-border bg-card px-3 py-1">
            <span className="font-semibold">{i + 1}.</span> {IMPORT_KIND_LABELS[o.kind]}
          </li>
        ))}
      </ol>

      <div className="mt-6 rounded-xl border border-border bg-card p-5">
        {step === "upload" && (
          <div className="space-y-3">
            <Label htmlFor="import-file">CSV file</Label>
            <Input
              id="import-file"
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
              }}
            />
            <p className="text-xs text-muted-foreground">
              Import in the order above. People first; everything else links to people by their
              Planning Center Person ID.
            </p>
          </div>
        )}

        {step === "map" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="inline-flex items-center gap-2 text-sm">
                <FileSpreadsheet className="h-4 w-4 text-gold" /> {fileName} · {rows.length} rows
              </div>
              <div className="ml-auto">
                <Label htmlFor="import-kind">This file is</Label>
                <select
                  id="import-kind"
                  className="mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={kind}
                  onChange={(e) => changeKind(e.target.value as ImportKind)}
                >
                  {(Object.keys(IMPORT_KIND_LABELS) as ImportKind[]).map((k) => (
                    <option key={k} value={k}>
                      {IMPORT_KIND_LABELS[k]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {kind === "giving" && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={amountsInCents}
                  onChange={(e) => setAmountsInCents(e.target.checked)}
                />{" "}
                Amounts are in cents (some API exports)
              </label>
            )}
            <div className="max-h-[420px] overflow-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-left">CSV column</th>
                    <th className="px-3 py-2 text-left">Sample</th>
                    <th className="px-3 py-2 text-left">Import as</th>
                  </tr>
                </thead>
                <tbody>
                  {headers.map((h) => {
                    const t = mapping[h] ?? { kind: "skip" };
                    const sel =
                      t.kind === "field"
                        ? `field:${t.key}`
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
                              setMapping({
                                ...mapping,
                                [h]:
                                  v === "skip"
                                    ? { kind: "skip" }
                                    : v.startsWith("cf:")
                                      ? { kind: "custom_field", definition_id: v.slice(3) }
                                      : { kind: "field", key: v.slice(6) },
                              });
                            }}
                            className="rounded-md border border-input bg-background px-2 py-1 text-sm"
                          >
                            <option value="skip">Skip this column</option>
                            {specs.map((f) => (
                              <option key={f.key} value={`field:${f.key}`}>
                                {f.label}
                                {f.required ? " *" : ""}
                              </option>
                            ))}
                            {kind === "people" && customFields.length > 0 && (
                              <optgroup label="Custom fields">
                                {customFields.map((d) => (
                                  <option key={d.id} value={`cf:${d.id}`}>
                                    {d.label}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {missing.length > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600" />
                <div>
                  Map these required fields before previewing:{" "}
                  {missing.map((m) => m.label).join(", ")}.
                </div>
              </div>
            )}
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep("upload")}>
                <ArrowLeft className="mr-1 h-4 w-4" /> Back
              </Button>
              <Button onClick={onPreview} disabled={busy || missing.length > 0}>
                {busy ? "Checking…" : "Preview (dry run)"} <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {step === "preview" && dry && (
          <div className="space-y-4">
            <h2 className="font-display text-lg text-primary">
              Dry run: nothing has been written yet
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { l: "Would create", v: dry.created },
                { l: "Would update", v: dry.updated },
                { l: "Would skip", v: dry.skipped + dry.unmatched },
                { l: "Errors", v: dry.errors.length },
              ].map((s) => (
                <div
                  key={s.l}
                  className="rounded-md border border-border bg-background p-3 text-center"
                >
                  <div className="text-2xl font-semibold text-primary">{s.v}</div>
                  <div className="text-xs text-muted-foreground">{s.l}</div>
                </div>
              ))}
            </div>
            {dry.unmatched > 0 && (
              <p className="text-sm text-muted-foreground">
                {dry.unmatched} row(s) reference people that are not imported yet; they will be
                skipped and listed in the error report. Import the People export first, then re-run
                this file.
              </p>
            )}
            {dry.errors.length > 0 && (
              <div className="max-h-40 overflow-auto rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs">
                {dry.errors.slice(0, 50).map((e, i) => (
                  <div key={i}>
                    {e.row ? `Row ${e.row}: ` : ""}
                    {e.reason}
                  </div>
                ))}
                {dry.errors.length > 50 && (
                  <div>… and {dry.errors.length - 50} more (download the report after import).</div>
                )}
              </div>
            )}
            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep("map")}>
                <ArrowLeft className="mr-1 h-4 w-4" /> Back to mapping
              </Button>
              <Button
                variant="hero"
                onClick={onCommit}
                disabled={busy || dry.created + dry.updated === 0}
              >
                {busy ? "Importing…" : `Import ${dry.created + dry.updated} rows`}
              </Button>
            </div>
          </div>
        )}

        {step === "done" && result && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 font-display text-lg text-primary">
              <CheckCircle2 className="h-5 w-5" /> Import finished
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { l: "Created", v: result.created },
                { l: "Updated", v: result.updated },
                { l: "Skipped", v: result.skipped },
                { l: "Errors", v: result.errors.length },
              ].map((s) => (
                <div
                  key={s.l}
                  className="rounded-md border border-border bg-background p-3 text-center"
                >
                  <div className="text-2xl font-semibold text-primary">{s.v}</div>
                  <div className="text-xs text-muted-foreground">{s.l}</div>
                </div>
              ))}
            </div>
            {result.errors.length > 0 && (
              <Button
                variant="outline"
                onClick={() =>
                  downloadCsv(
                    `${fileName.replace(/\.csv$/i, "")}-errors.csv`,
                    errorReportCsv(result.errors),
                  )
                }
              >
                <Download className="mr-1 h-4 w-4" /> Download error report ({result.errors.length}{" "}
                rows)
              </Button>
            )}
            <div>
              <Button onClick={() => setStep("upload")}>
                <Upload className="mr-1 h-4 w-4" /> Import another file
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="mt-8">
        <h2 className="font-display text-lg text-primary">Previous imports</h2>
        {runs.data?.runs.length ? (
          <table className="mt-2 w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="py-2 pr-3">When</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">File</th>
                <th className="py-2 pr-3">Rows</th>
                <th className="py-2 pr-3">Created / updated / skipped</th>
                <th className="py-2 pr-3">Errors</th>
              </tr>
            </thead>
            <tbody>
              {runs.data.runs.map((r) => (
                <tr key={r.id} className="border-t border-border/60">
                  <td className="py-2 pr-3 whitespace-nowrap">
                    {new Date(r.created_at).toLocaleString()}
                  </td>
                  <td className="py-2 pr-3">{IMPORT_KIND_LABELS[r.kind]}</td>
                  <td className="py-2 pr-3 text-muted-foreground">{r.file_name ?? "—"}</td>
                  <td className="py-2 pr-3">{r.row_count}</td>
                  <td className="py-2 pr-3">
                    {r.created_count} / {r.updated_count} / {r.skipped_count}
                  </td>
                  <td className="py-2 pr-3">
                    {r.error_count > 0 ? (
                      <button
                        type="button"
                        className="text-destructive underline"
                        onClick={async () => {
                          const { errors } = await getErrors({ data: { id: r.id } });
                          downloadCsv(
                            `${(r.file_name ?? "import").replace(/\.csv$/i, "")}-errors.csv`,
                            errorReportCsv(errors),
                          );
                        }}
                      >
                        {r.error_count} (download)
                      </button>
                    ) : (
                      "0"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">No imports yet.</p>
        )}
      </div>
    </div>
  );
}
