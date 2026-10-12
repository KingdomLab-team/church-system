import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, ClipboardCopy, FilePlus2, Link2, Send, Webhook } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  NEXT_ACTION,
  REQUEST_STATUS_LABELS,
  daysSinceMoved,
  isOpen,
  isStalled,
  sortRequests,
  summarizeRequests,
  consentPath,
  type RequestStatus,
} from "@/lib/background-check-requests";
import { defaultExpiry } from "@/lib/background-checks";
import { searchContactsForBackgroundCheck } from "@/utils/background-checks.functions";
import {
  advanceBackgroundCheckRequest,
  createBackgroundCheckRequest,
  deleteBackgroundCheckRequest,
  getBackgroundCheckRequestEvents,
  listBackgroundCheckRequests,
  recordBackgroundCheckResult,
  rotateBackgroundCheckWebhookSecret,
  sendConsentLink,
  type RequestRow,
} from "@/utils/background-check-requests.functions";

/**
 * Ordering a check: request it, get consent signed, send it off, record what
 * came back.
 *
 * No vendor is named anywhere, because a church may use a national screening
 * company, its denomination, or the county sheriff. Keying a result in by hand
 * is the FIRST-CLASS path, not the fallback — it is what most small churches
 * will actually do, and a workflow that treats it as the awkward case is one
 * they stop using.
 */
export function RequestsPanel({ canEdit }: { canEdit: boolean }) {
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ["admin", "background-check-requests"],
    queryFn: () => listBackgroundCheckRequests(),
  });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["admin", "background-check-requests"] });

  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState<RequestRow | null>(null);
  const [trail, setTrail] = useState<RequestRow | null>(null);
  const [showClosed, setShowClosed] = useState(false);

  const rows = useMemo(() => q.data?.rows ?? [], [q.data]);
  const visible = useMemo(
    () => sortRequests(rows).filter((r) => showClosed || isOpen(r.status)),
    [rows, showClosed],
  );
  const summary = useMemo(() => summarizeRequests(rows), [rows]);

  return (
    <div className="mt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl text-primary">Checks in progress</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Ordering a check, from asking for it to recording what came back. Asking for a check
            never changes whether somebody may serve — only a recorded result does.
          </p>
        </div>
        {canEdit && (
          <Button variant="hero" onClick={() => setCreating(true)}>
            <FilePlus2 className="mr-1 h-4 w-4" /> Request a check
          </Button>
        )}
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        <Tile label="Open" value={summary.open} />
        <Tile
          label="Waiting on consent"
          value={summary.awaitingConsent}
          tone="text-amber-700 dark:text-amber-300"
        />
        <Tile label="With the provider" value={summary.withProvider} />
        <Tile
          label="Sitting too long"
          value={summary.stalled}
          tone={summary.stalled > 0 ? "text-destructive" : undefined}
        />
      </div>

      <WebhookCard
        canEdit={canEdit}
        configured={q.data?.webhook.configured ?? false}
        url={q.data?.webhook.url ?? ""}
      />

      <div className="mt-6 flex items-center justify-between gap-3">
        <h3 className="font-medium text-primary">
          {showClosed ? "Every request" : "Open requests"}
        </h3>
        <Button variant="ghost" size="sm" onClick={() => setShowClosed((v) => !v)}>
          {showClosed ? "Hide finished" : "Show finished"}
        </Button>
      </div>

      {q.isPending ? (
        <p className="mt-3 text-sm text-muted-foreground">Loading…</p>
      ) : visible.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
          {showClosed
            ? "No checks have been ordered yet."
            : "Nothing in progress. Everything ordered has come back."}
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {visible.map((r) => (
            <li key={r.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.name}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                      {REQUEST_STATUS_LABELS[r.status]}
                    </span>
                    {isStalled(r) && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive">
                        <AlertTriangle className="h-3 w-3" /> {daysSinceMoved(r)} days with no
                        movement
                      </span>
                    )}
                    {r.result && (
                      <span
                        className={
                          r.result === "cleared"
                            ? "rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-800 dark:bg-green-900/40 dark:text-green-300"
                            : "rounded-full bg-destructive/10 px-2 py-0.5 text-xs text-destructive"
                        }
                      >
                        {r.result === "cleared" ? "Cleared" : "Not cleared"}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {r.email ?? "no email on file"}
                    {r.provider ? ` · ${r.provider}` : ""}
                    {r.provider_reference ? ` · ref ${r.provider_reference}` : ""}
                  </div>
                  {isOpen(r.status) && (
                    <div className="mt-1 text-sm">
                      <span className="text-muted-foreground">Next: </span>
                      {NEXT_ACTION[r.status]}
                    </div>
                  )}
                  {r.notes && <div className="mt-1 text-xs text-muted-foreground">{r.notes}</div>}
                </div>

                {canEdit && (
                  <div className="flex flex-wrap gap-1.5">
                    <ConsentButtons row={r} onDone={refresh} />
                    {isOpen(r.status) && (
                      <>
                        <StepButton
                          row={r}
                          to="submitted"
                          label="Sent to provider"
                          onDone={refresh}
                        />
                        <Button size="sm" onClick={() => setResult(r)}>
                          Record result
                        </Button>
                        <StepButton row={r} to="cancelled" label="Cancel" onDone={refresh} ghost />
                      </>
                    )}
                    <Button variant="ghost" size="sm" onClick={() => setTrail(r)}>
                      History
                    </Button>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {creating && (
        <NewRequestDialog
          forms={q.data?.forms ?? []}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            refresh();
          }}
        />
      )}
      {result && (
        <ResultDialog
          row={result}
          onClose={() => setResult(null)}
          onSaved={() => {
            setResult(null);
            refresh();
          }}
        />
      )}
      {trail && <HistoryDialog row={trail} onClose={() => setTrail(null)} onDeleted={refresh} />}
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`mt-1 font-display text-2xl ${tone ?? "text-primary"}`}>{value}</div>
    </div>
  );
}

async function copy(text: string, what = "Link") {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Could not copy — select it and copy by hand");
  }
}

/**
 * The consent link is always shown, and always copyable.
 *
 * Emailing it is a convenience. A church with no transactional email set up
 * still has to be able to order a check, so the copy button is the path that
 * always works and the email button is the one that might not.
 */
function ConsentButtons({ row, onDone }: { row: RequestRow; onDone: () => void }) {
  const send = useServerFn(sendConsentLink);
  const [busy, setBusy] = useState(false);
  if (!isOpen(row.status)) return null;

  const link =
    row.consent_slug && row.consent_token
      ? `${window.location.origin}${consentPath(row.consent_slug, row.consent_token)}`
      : null;

  async function email(nudge: boolean) {
    setBusy(true);
    try {
      const r = await send({ data: { request_id: row.id, nudge } });
      if (r.ok) toast.success(nudge ? "Reminder sent" : "Consent form emailed");
      else if (r.reason === "no_form")
        toast.error("Pick a consent form for this request first", {
          description: "Build one in Admin → Forms, then request the check again.",
        });
      else if (r.reason === "form_draft")
        toast.error("That consent form is still a draft", {
          description: "Open it in Admin → Forms and set it to Open.",
        });
      else if (r.reason === "no_email")
        toast.error("No email on file for this person", {
          description: "Copy the link and send it however you normally reach them.",
        });
      else
        toast.error("Email is not set up on this site", {
          description: "Copy the link instead — the consent form itself works fine.",
        });
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not send that");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {link && (
        <Button variant="outline" size="sm" onClick={() => void copy(link, "Consent link")}>
          <Link2 className="mr-1 h-3.5 w-3.5" /> Copy link
        </Button>
      )}
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => void email(row.status !== "requested")}
      >
        <Send className="mr-1 h-3.5 w-3.5" />
        {row.status === "requested" ? "Email consent" : "Nudge"}
      </Button>
    </>
  );
}

function StepButton({
  row,
  to,
  label,
  onDone,
  ghost,
}: {
  row: RequestRow;
  to: RequestStatus & ("submitted" | "cancelled");
  label: string;
  onDone: () => void;
  ghost?: boolean;
}) {
  const advance = useServerFn(advanceBackgroundCheckRequest);
  const [busy, setBusy] = useState(false);
  if (row.status === to) return null;
  return (
    <Button
      variant={ghost ? "ghost" : "outline"}
      size="sm"
      disabled={busy}
      onClick={async () => {
        if (to === "cancelled" && !window.confirm(`Cancel the check for ${row.name}?`)) return;
        setBusy(true);
        try {
          await advance({
            data: { request_id: row.id, to, note: null, provider: null, provider_reference: null },
          });
          onDone();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Could not do that");
        } finally {
          setBusy(false);
        }
      }}
    >
      {label}
    </Button>
  );
}

function NewRequestDialog({
  forms,
  onClose,
  onCreated,
}: {
  forms: { id: string; slug: string; title: string; status: string }[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const create = useServerFn(createBackgroundCheckRequest);
  const search = useServerFn(searchContactsForBackgroundCheck);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; email: string | null }[]>([]);
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [provider, setProvider] = useState("");
  const [formId, setFormId] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const openForms = forms.filter((f) => f.status !== "draft");

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Request a background check</DialogTitle>
          <DialogDescription>
            This records that you have asked for one. It does not change whether this person may
            serve — only a recorded result does that.
          </DialogDescription>
        </DialogHeader>

        {picked ? (
          <div className="flex items-center justify-between rounded-md border border-border p-3 text-sm">
            <span className="font-medium">{picked.name}</span>
            <Button variant="ghost" size="sm" onClick={() => setPicked(null)}>
              Change
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="bcr-search">Who is this for?</Label>
            <Input
              id="bcr-search"
              value={q}
              placeholder="Name or email…"
              onChange={async (e) => {
                setQ(e.target.value);
                if (e.target.value.trim().length < 2) return setResults([]);
                try {
                  setResults(await search({ data: { q: e.target.value.trim() } }));
                } catch {
                  setResults([]);
                }
              }}
            />
            <ul className="max-h-48 overflow-y-auto">
              {results.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className="w-full rounded-md p-2 text-left text-sm hover:bg-accent"
                    onClick={() => setPicked({ id: r.id, name: r.name })}
                  >
                    {r.name}
                    {r.email && <span className="ml-2 text-muted-foreground">{r.email}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="bcr-consent">Consent form</Label>
          <select
            id="bcr-consent"
            value={formId}
            onChange={(e) => setFormId(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="">None — I will collect consent on paper</option>
            {openForms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.title}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            {openForms.length === 0
              ? "Build a consent-and-authorisation form in Admin → Forms and it will appear here. Written consent on paper is easy to lose; a form is not."
              : "They get a personal link. When they sign, this request moves on by itself."}
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bcr-provider">Who will run it? (optional)</Label>
          <Input
            id="bcr-provider"
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            placeholder="Your screening company, the diocese, the county sheriff…"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bcr-notes">Notes (optional)</Label>
          <Textarea
            id="bcr-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!picked || busy}
            onClick={async () => {
              if (!picked) return;
              setBusy(true);
              try {
                await create({
                  data: {
                    contact_id: picked.id,
                    provider: provider.trim() || null,
                    consent_form_id: formId || null,
                    notes: notes.trim() || null,
                  },
                });
                toast.success("Requested");
                onCreated();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not request that");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Saving…" : "Request it"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResultDialog({
  row,
  onClose,
  onSaved,
}: {
  row: RequestRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const record = useServerFn(recordBackgroundCheckResult);
  const today = new Date().toISOString().slice(0, 10);
  const [result, setResult] = useState<"cleared" | "not_cleared">("cleared");
  const [completedOn, setCompletedOn] = useState(today);
  const [expiresOn, setExpiresOn] = useState(defaultExpiry(today));
  const [provider, setProvider] = useState(row.provider ?? "");
  const [reference, setReference] = useState(row.provider_reference ?? "");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record the result for {row.name}</DialogTitle>
          <DialogDescription>
            This is the step that decides whether they may serve with children.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant={result === "cleared" ? "default" : "outline"}
            className="h-12"
            onClick={() => setResult("cleared")}
          >
            Cleared
          </Button>
          <Button
            type="button"
            variant={result === "not_cleared" ? "destructive" : "outline"}
            className="h-12"
            onClick={() => setResult("not_cleared")}
          >
            Not cleared
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="bcr-done">Date of the check</Label>
            <Input
              id="bcr-done"
              type="date"
              value={completedOn}
              onChange={(e) => {
                setCompletedOn(e.target.value);
                if (e.target.value) setExpiresOn(defaultExpiry(e.target.value));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bcr-expires">Renew by</Label>
            <Input
              id="bcr-expires"
              type="date"
              value={expiresOn}
              onChange={(e) => setExpiresOn(e.target.value)}
              disabled={result !== "cleared"}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="bcr-prov">Who ran it</Label>
            <Input id="bcr-prov" value={provider} onChange={(e) => setProvider(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bcr-ref">Their reference</Label>
            <Input id="bcr-ref" value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bcr-rnotes">Notes</Label>
          <Textarea
            id="bcr-rnotes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <p className="rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
          Recording <strong>cleared</strong> lets this person sign up for roles that require a
          check, until the renewal date. Recording <strong>not cleared</strong> blocks them.
        </p>

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await record({
                  data: {
                    request_id: row.id,
                    result,
                    provider: provider.trim() || null,
                    provider_reference: reference.trim() || null,
                    completed_on: completedOn || null,
                    expires_on: result === "cleared" ? expiresOn || null : null,
                    notes: notes.trim() || null,
                  },
                });
                if (r.applied) toast.success("Recorded");
                else toast.warning("Recorded, but not applied", { description: r.heldReason });
                onSaved();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not record that");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Saving…" : "Record it"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HistoryDialog({
  row,
  onClose,
  onDeleted,
}: {
  row: RequestRow;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const remove = useServerFn(deleteBackgroundCheckRequest);
  const q = useQuery({
    queryKey: ["admin", "background-check-requests", row.id, "events"],
    queryFn: () => getBackgroundCheckRequestEvents({ data: { request_id: row.id } }),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{row.name}</DialogTitle>
          <DialogDescription>
            Who did what, and when. Kept so a church can answer that question years later.
          </DialogDescription>
        </DialogHeader>
        {q.isPending ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <ol className="space-y-2 text-sm">
            {(q.data ?? []).map((e) => (
              <li key={e.id} className="rounded-md border border-border p-3">
                <div className="font-medium">
                  {e.to_status ? REQUEST_STATUS_LABELS[e.to_status as RequestStatus] : "Note"}
                </div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {new Date(e.created_at).toLocaleString()} ·{" "}
                  {e.source === "webhook"
                    ? "from the provider"
                    : e.source === "consent"
                      ? "by the person signing"
                      : (e.actor ?? "staff")}
                </div>
                {e.note && <div className="mt-1 text-xs">{e.note}</div>}
              </li>
            ))}
          </ol>
        )}
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={async () => {
              if (
                !window.confirm(
                  `Delete this request and its history for ${row.name}? Their clearance record is not affected.`,
                )
              )
                return;
              try {
                await remove({ data: { request_id: row.id } });
                onDeleted();
                onClose();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not delete that");
              }
            }}
          >
            Delete request
          </Button>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Where a provider posts results. Optional: everything above works without it,
 * and most churches will never turn it on.
 */
function WebhookCard({
  canEdit,
  configured,
  url,
}: {
  canEdit: boolean;
  configured: boolean;
  url: string;
}) {
  const rotate = useServerFn(rotateBackgroundCheckWebhookSecret);
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  return (
    <div className="mt-6 rounded-xl border border-border bg-card p-4">
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 text-left"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="flex items-center gap-2 font-medium text-primary">
          <Webhook className="h-4 w-4" /> Let a provider post results automatically
        </span>
        <span className="text-xs text-muted-foreground">
          {configured ? "Set up" : "Optional, not set up"} · {open ? "hide" : "show"}
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-3 text-sm text-muted-foreground">
          <p>
            Most churches key results in by hand and never need this. If your screening company, or
            a tool like Zapier, can send a web request when a check finishes, point it here and the
            result lands by itself.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-muted px-2 py-1 text-xs">{url}</code>
            <Button variant="outline" size="sm" onClick={() => void copy(url, "URL")}>
              <ClipboardCopy className="mr-1 h-3.5 w-3.5" /> Copy
            </Button>
          </div>
          <p>
            Full instructions, including the exact payload to send, are in{" "}
            <code>docs/BACKGROUND_CHECKS.md</code>.
          </p>
          {canEdit && (
            <div>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={async () => {
                  if (
                    configured &&
                    !window.confirm(
                      "Generate a new secret? Anything using the old one will stop working until you update it.",
                    )
                  )
                    return;
                  setBusy(true);
                  try {
                    const r = await rotate();
                    setSecret(r.secret);
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Could not generate a secret");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {configured ? "Generate a new secret" : "Generate a secret"}
              </Button>
              {secret && (
                <div className="mt-3 rounded-md border border-amber-500/40 bg-amber-500/5 p-3">
                  <p className="font-medium text-amber-900 dark:text-amber-200">
                    Copy this now — it is not shown again.
                  </p>
                  <code className="mt-1 block break-all text-xs">{secret}</code>
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-2"
                    onClick={() => void copy(secret, "Secret")}
                  >
                    <ClipboardCopy className="mr-1 h-3.5 w-3.5" /> Copy secret
                  </Button>
                </div>
              )}
            </div>
          )}
          <p className="text-xs">
            Until a secret exists this address refuses everything, so nothing can post a result to
            your site by accident.
          </p>
        </div>
      )}
    </div>
  );
}
