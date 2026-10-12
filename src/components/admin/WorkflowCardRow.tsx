import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowRight, Check, Clock, MessageSquare, UserRound, X, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { daysFromDue, isOverdue } from "@/lib/workflows";
import {
  addCardNote,
  advanceCard,
  assignCard,
  completeCard,
  snoozeCard,
  type CardView,
} from "@/utils/workflows.functions";

/**
 * One workflow card with its actions: assign, snooze, note, advance,
 * complete or remove. Used on the board and in "My cards".
 */
export function WorkflowCardRow({
  card,
  staff = [],
  showWorkflow = false,
  onChanged,
}: {
  card: CardView;
  staff?: {
    id: string;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
  }[];
  showWorkflow?: boolean;
  onChanged: () => void;
}) {
  const assign = useServerFn(assignCard);
  const snooze = useServerFn(snoozeCard);
  const note = useServerFn(addCardNote);
  const advance = useServerFn(advanceCard);
  const complete = useServerFn(completeCard);
  const [dialog, setDialog] = useState<"assign" | "snooze" | "note" | null>(null);
  const [assignee, setAssignee] = useState(card.assignee_user_id ?? "");
  const [until, setUntil] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const now = new Date();
  const overdue = isOverdue(card, now);
  const days = daysFromDue(card, now);
  const name = card.contact
    ? [card.contact.first_name, card.contact.last_name].filter(Boolean).join(" ")
    : "Unknown person";

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      setDialog(null);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const dueLabel =
    card.status === "snoozed"
      ? `Snoozed until ${card.snoozed_until ? new Date(card.snoozed_until).toLocaleDateString() : "later"}`
      : days === null
        ? "No due date"
        : overdue
          ? `${days} day${days === 1 ? "" : "s"} overdue`
          : days === 0
            ? "Due today"
            : `Due in ${-days} day${days === -1 ? "" : "s"}`;

  return (
    <li
      className={`rounded-lg border p-3 ${overdue ? "border-destructive/50 bg-destructive/5" : "border-border bg-background"}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            to="/admin/contacts/$id"
            params={{ id: card.contact_id }}
            className="font-medium text-foreground hover:underline"
          >
            {name}
          </Link>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            {showWorkflow && <span>{card.workflow_name}</span>}
            {card.step_name && <span>Step: {card.step_name}</span>}
            <span
              className={`inline-flex items-center gap-1 ${overdue ? "font-medium text-destructive" : ""}`}
            >
              <Clock className="h-3 w-3" /> {dueLabel}
            </span>
            <span className="inline-flex items-center gap-1">
              <UserRound className="h-3 w-3" />{" "}
              {card.assignee_name ??
                (card.assignee_role ? `Any ${card.assignee_role}` : "Unassigned")}
            </span>
          </div>
          {card.contact && (card.contact.email || card.contact.phone) && (
            <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
              {card.contact.email && (
                <a
                  href={`mailto:${card.contact.email}`}
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <Mail className="h-3 w-3" /> {card.contact.email}
                </a>
              )}
              {card.contact.phone && (
                <a
                  href={`tel:${card.contact.phone}`}
                  className="inline-flex items-center gap-1 hover:underline"
                >
                  <Phone className="h-3 w-3" /> {card.contact.phone}
                </a>
              )}
            </div>
          )}
          {card.notes && (
            <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{card.notes}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-1">
          <Button
            size="sm"
            variant="ghost"
            title="Assign"
            onClick={() => setDialog("assign")}
            disabled={busy}
          >
            <UserRound className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            title="Snooze"
            onClick={() => setDialog("snooze")}
            disabled={busy}
          >
            <Clock className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            title="Add note"
            onClick={() => setDialog("note")}
            disabled={busy}
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            title="Done with this step"
            onClick={() => void run(() => advance({ data: { id: card.id } }), "Advanced")}
            disabled={busy}
          >
            <ArrowRight className="mr-1 h-3.5 w-3.5" /> Next
          </Button>
          <Button
            size="sm"
            variant="ghost"
            title="Complete"
            onClick={() => void run(() => complete({ data: { id: card.id } }), "Completed")}
            disabled={busy}
          >
            <Check className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            title="Remove from workflow"
            className="text-destructive hover:text-destructive"
            onClick={() => {
              if (confirm(`Remove ${name} from this workflow?`))
                void run(() => complete({ data: { id: card.id, remove: true } }), "Removed");
            }}
            disabled={busy}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <Dialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {dialog === "assign" ? "Assign" : dialog === "snooze" ? "Snooze" : "Add a note"}
            </DialogTitle>
          </DialogHeader>
          {dialog === "assign" && (
            <div>
              <Label htmlFor={`assign-${card.id}`}>Assignee</Label>
              <select
                id={`assign-${card.id}`}
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
              >
                <option value="">Unassigned</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {[s.first_name, s.last_name].filter(Boolean).join(" ") || s.email}
                  </option>
                ))}
              </select>
              {staff.length === 0 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Open the workflow to assign to a specific person.
                </p>
              )}
            </div>
          )}
          {dialog === "snooze" && (
            <div>
              <Label htmlFor={`snooze-${card.id}`}>Until</Label>
              <Input
                id={`snooze-${card.id}`}
                type="datetime-local"
                className="mt-1"
                value={until}
                onChange={(e) => setUntil(e.target.value)}
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {[1, 3, 7].map((d) => (
                  <Button
                    key={d}
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const t = new Date(Date.now() + d * 86_400_000);
                      const pad = (n: number) => String(n).padStart(2, "0");
                      setUntil(
                        `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T${pad(t.getHours())}:${pad(t.getMinutes())}`,
                      );
                    }}
                  >
                    {d} day{d === 1 ? "" : "s"}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {dialog === "note" && (
            <Textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Left a voicemail, will try again Thursday."
              autoFocus
            />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)} disabled={busy}>
              Cancel
            </Button>
            <Button
              variant="hero"
              disabled={
                busy || (dialog === "snooze" && !until) || (dialog === "note" && !text.trim())
              }
              onClick={() => {
                if (dialog === "assign")
                  void run(
                    () => assign({ data: { id: card.id, assignee_user_id: assignee || null } }),
                    "Assigned",
                  );
                else if (dialog === "snooze")
                  void run(
                    () => snooze({ data: { id: card.id, until: new Date(until).toISOString() } }),
                    "Snoozed",
                  );
                else if (dialog === "note")
                  void run(
                    () =>
                      note({ data: { id: card.id, text: text.trim() } }).then(() => setText("")),
                    "Note added",
                  );
              }}
            >
              {busy ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
