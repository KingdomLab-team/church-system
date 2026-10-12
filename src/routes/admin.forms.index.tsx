import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, FileText, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { listForms, saveForm } from "@/utils/forms.functions";
import { FORM_STATUS_LABELS, formAvailability, slugifyForm } from "@/lib/forms";

export const Route = createFileRoute("/admin/forms/")({
  head: () => ({ meta: [{ title: "Forms · Admin" }] }),
  component: FormsListPage,
});

function FormsListPage() {
  const navigate = useNavigate();
  const create = useServerFn(saveForm);
  const q = useQuery({ queryKey: ["admin", "forms"], queryFn: () => listForms() });
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  async function onCreate() {
    if (!title.trim()) return;
    setBusy(true);
    try {
      const { form } = await create({ data: { title: title.trim(), status: "draft" } });
      setOpen(false);
      setTitle("");
      void navigate({ to: "/admin/forms/$formId", params: { formId: form.id } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not create form");
    } finally {
      setBusy(false);
    }
  }

  const forms = q.data?.forms ?? [];
  const now = new Date();

  return (
    <div className="p-6 md:p-10">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
            Communications
          </div>
          <h1 className="mt-2 font-display text-4xl text-primary">Forms</h1>
          <p className="mt-1 max-w-2xl text-muted-foreground">
            Build sign-ups, applications and requests without a developer. Each form gets its own
            page on the website and appears in the church app while it is open.
          </p>
        </div>
        <Button variant="hero" onClick={() => setOpen(true)}>
          <Plus className="mr-1 h-4 w-4" /> New form
        </Button>
      </div>

      <div className="mt-8 overflow-hidden rounded-xl border border-border bg-card">
        {q.isLoading ? (
          <div className="p-12 text-center text-muted-foreground">Loading…</div>
        ) : forms.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground">
            <FileText className="mx-auto mb-3 h-8 w-8 text-gold" />
            No forms yet. Create one for VBS sign-ups, volunteer applications, or a prayer request.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Form</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Window</th>
                <th className="px-5 py-3">Responses</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {forms.map((f) => {
                const a = formAvailability(f, f.submissionCount, now);
                return (
                  <tr
                    key={f.id}
                    onClick={() =>
                      navigate({ to: "/admin/forms/$formId", params: { formId: f.id } })
                    }
                    className="cursor-pointer border-t border-border hover:bg-accent/30"
                  >
                    <td className="px-5 py-3">
                      <div className="font-medium text-foreground">{f.title}</div>
                      <div className="text-xs text-muted-foreground">/forms/{f.slug}</div>
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          a.state === "open"
                            ? "bg-primary/10 text-primary"
                            : f.status === "draft"
                              ? "bg-muted text-muted-foreground"
                              : "bg-gold/15 text-gold"
                        }`}
                      >
                        {a.state === "open"
                          ? "Accepting"
                          : a.state === "full"
                            ? "Full"
                            : a.state === "not_yet_open"
                              ? "Scheduled"
                              : FORM_STATUS_LABELS[f.status]}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-xs text-muted-foreground">
                      {f.opens_at || f.closes_at
                        ? `${f.opens_at ? new Date(f.opens_at).toLocaleDateString() : "…"} → ${f.closes_at ? new Date(f.closes_at).toLocaleDateString() : "…"}`
                        : "Always"}
                    </td>
                    <td className="px-5 py-3">
                      {f.submissionCount}
                      {f.submission_limit ? ` / ${f.submission_limit}` : ""}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {f.status !== "draft" && (
                        <Link
                          to="/forms/$slug"
                          params={{ slug: f.slug }}
                          target="_blank"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                        >
                          <ExternalLink className="h-3 w-3" /> View
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New form</DialogTitle>
          </DialogHeader>
          <div>
            <Label htmlFor="new-form-title">Title</Label>
            <Input
              id="new-form-title"
              className="mt-1"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VBS 2026 Sign-Up"
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && void onCreate()}
            />
            {title.trim() && (
              <p className="mt-1 text-xs text-muted-foreground">
                Web address: /forms/{slugifyForm(title)}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="hero" onClick={onCreate} disabled={busy || !title.trim()}>
              {busy ? "Creating…" : "Create draft"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
