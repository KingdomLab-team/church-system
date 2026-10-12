import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CalendarPlus, Megaphone, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SectionTitle } from "@/components/app/AppPage";
import {
  RSVP_LABELS,
  draftState,
  myRsvp,
  nobodyHasAnswered,
  rsvpsForOccurrence,
  tallyRsvps,
  type RsvpResponse,
} from "@/lib/group-broadcast";
import { fmtDay, fmtTime } from "@/lib/app-data";
import {
  deleteGroupAnnouncement,
  deleteGroupEvent,
  getGroupBoard,
  postGroupAnnouncement,
  saveGroupEvent,
  setMyRsvp,
} from "@/utils/group-broadcast.functions";

/**
 * A group's own noticeboard: what the leader has posted, what the group is
 * doing next, and who is coming.
 *
 * One direction only. A leader broadcasts; members RSVP. There is no reply box
 * and no member-to-member messaging, deliberately — threads bring moderation
 * and minor-safety obligations that are a separate decision, not something to
 * arrive because a group page had room for a text field.
 */
export function GroupBoard({ groupId }: { groupId: string }) {
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ["app", "groups", "board", groupId],
    queryFn: () => getGroupBoard({ data: { group_id: groupId } }),
    staleTime: 20_000,
  });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["app", "groups", "board", groupId] });

  if (q.isPending) return null;
  if (!q.data?.ok) return null;
  const { is_leader, my_id, announcements, events, rsvps } = q.data;

  return (
    <div>
      <SectionTitle>Group notices</SectionTitle>
      {is_leader && <PostBox groupId={groupId} onPosted={refresh} />}
      {announcements.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          {is_leader
            ? "Nothing posted yet. Whatever you would otherwise put in a group chat goes here — it reaches everyone's phone and nobody has to be in the chat."
            : "No notices from your leader yet."}
        </p>
      ) : (
        <ul className="space-y-3">
          {announcements.map((a) => {
            const state = draftState(a);
            return (
              <li key={a.id} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium">{a.title}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {new Date(a.publish_at).toLocaleDateString()}
                      {is_leader && state !== "live" && (
                        <span className="ml-2 rounded-full bg-muted px-2 py-0.5">
                          {state === "scheduled" ? "Scheduled" : "Finished"}
                        </span>
                      )}
                      {is_leader && a.push_sent_at && (
                        <span className="ml-2">· sent to {a.push_sent_count} phones</span>
                      )}
                    </div>
                  </div>
                  {is_leader && (
                    <DeleteButton
                      label="Delete this notice?"
                      onConfirm={async () => {
                        await deleteGroupAnnouncement({ data: { announcement_id: a.id } });
                        refresh();
                      }}
                    />
                  )}
                </div>
                <div
                  className="prose prose-sm mt-2 max-w-none dark:prose-invert"
                  dangerouslySetInnerHTML={{ __html: a.body_html }}
                />
              </li>
            );
          })}
        </ul>
      )}

      <SectionTitle>What's on</SectionTitle>
      {is_leader && <EventBox groupId={groupId} onSaved={refresh} />}
      {events.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          {is_leader
            ? "Nothing on the calendar. Anything you add here is visible to this group only, not on the church's public calendar."
            : "Nothing on the group's calendar yet."}
        </p>
      ) : (
        <ul className="space-y-3">
          {events.map((e) => (
            <EventCard
              key={e.id}
              event={e}
              rsvps={rsvps.filter((r) => r.event_id === e.id)}
              myId={my_id}
              isLeader={is_leader}
              onChanged={refresh}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function DeleteButton({ label, onConfirm }: { label: string; onConfirm: () => Promise<void> }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
      onClick={async () => {
        if (!window.confirm(label)) return;
        try {
          await onConfirm();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : "Could not delete that");
        }
      }}
    >
      <Trash2 className="h-4 w-4" />
    </button>
  );
}

function PostBox({ groupId, onPosted }: { groupId: string; onPosted: () => void }) {
  const post = useServerFn(postGroupAnnouncement);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) {
    return (
      <Button variant="outline" className="mb-3 h-12 w-full" onClick={() => setOpen(true)}>
        <Megaphone className="mr-2 h-4 w-4" /> Post a notice to your group
      </Button>
    );
  }
  return (
    <div className="mb-3 rounded-2xl border border-border bg-card p-4">
      <div className="space-y-1.5">
        <Label htmlFor="gb-title">Subject</Label>
        <Input
          id="gb-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Bring a dessert on Tuesday"
        />
      </div>
      <div className="mt-3 space-y-1.5">
        <Label htmlFor="gb-body">Message</Label>
        <Textarea id="gb-body" rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Goes to this group only, in their app inbox and as a notification on their phone if they
        have them switched on.
      </p>
      <div className="mt-3 flex gap-2">
        <Button
          className="flex-1"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await post({
                data: {
                  group_id: groupId,
                  title,
                  body,
                  publish_at: null,
                  expires_at: null,
                  push: true,
                },
              });
              toast.success(
                r.pushed ? `Posted, and sent to ${r.pushed.sent} phones` : "Posted to your group",
              );
              setTitle("");
              setBody("");
              setOpen(false);
              onPosted();
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Could not post that");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Sending…" : "Send it"}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function EventBox({ groupId, onSaved }: { groupId: string; onSaved: () => void }) {
  const save = useServerFn(saveGroupEvent);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState("");
  const [where, setWhere] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) {
    return (
      <Button variant="outline" className="mb-3 h-12 w-full" onClick={() => setOpen(true)}>
        <CalendarPlus className="mr-2 h-4 w-4" /> Add something to the calendar
      </Button>
    );
  }
  return (
    <div className="mb-3 rounded-2xl border border-border bg-card p-4">
      <div className="space-y-1.5">
        <Label htmlFor="ge-title">What is it?</Label>
        <Input id="ge-title" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ge-when">When</Label>
          <Input
            id="ge-when"
            type="datetime-local"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ge-where">Where</Label>
          <Input id="ge-where" value={where} onChange={(e) => setWhere(e.target.value)} />
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Visible to this group only. It does not go on the church's public calendar.
      </p>
      <div className="mt-3 flex gap-2">
        <Button
          className="flex-1"
          disabled={busy || !title.trim() || !when}
          onClick={async () => {
            setBusy(true);
            try {
              await save({
                data: {
                  group_id: groupId,
                  event_id: null,
                  title,
                  description: null,
                  location: where.trim() || null,
                  starts_at: new Date(when).toISOString(),
                  duration_minutes: 90,
                },
              });
              toast.success("Added to your group's calendar");
              setTitle("");
              setWhen("");
              setWhere("");
              setOpen(false);
              onSaved();
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Could not add that");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : "Add it"}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

interface BoardEvent {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: string;
  duration_minutes: number | null;
  all_day: boolean | null;
}

function EventCard({
  event,
  rsvps,
  myId,
  isLeader,
  onChanged,
}: {
  event: BoardEvent;
  rsvps: {
    person_id: string;
    response: RsvpResponse;
    guests: number;
    occurrence_date: string | null;
  }[];
  myId: string;
  isLeader: boolean;
  onChanged: () => void;
}) {
  const setRsvp = useServerFn(setMyRsvp);
  const [busy, setBusy] = useState(false);
  const forThis = useMemo(() => rsvpsForOccurrence(rsvps, null), [rsvps]);
  const tally = useMemo(() => tallyRsvps(forThis), [forThis]);
  const mine = myRsvp(forThis, myId);

  async function answer(response: RsvpResponse) {
    setBusy(true);
    try {
      await setRsvp({
        data: {
          event_id: event.id,
          occurrence_date: null,
          response,
          guests: mine?.guests ?? 0,
          note: null,
        },
      });
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save that");
    } finally {
      setBusy(false);
    }
  }

  const start = new Date(event.starts_at);
  return (
    <li className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium">{event.title}</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            {fmtDay(start)}
            {!event.all_day && ` · ${fmtTime(start)}`}
            {event.location && ` · ${event.location}`}
          </div>
        </div>
        {isLeader && (
          <DeleteButton
            label={`Remove "${event.title}" from the calendar?`}
            onConfirm={async () => {
              await deleteGroupEvent({ data: { event_id: event.id } });
              onChanged();
            }}
          />
        )}
      </div>
      {event.description && <p className="mt-2 text-sm">{event.description}</p>}

      <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Are you coming?">
        {(["yes", "maybe", "no"] as const).map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={mine?.response === r}
            disabled={busy}
            onClick={() => void answer(r)}
            className={`h-11 rounded-xl border text-sm font-medium ${
              mine?.response === r
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background"
            }`}
          >
            {RSVP_LABELS[r]}
          </button>
        ))}
      </div>

      <div className="mt-2 text-xs text-muted-foreground">
        {nobodyHasAnswered(tally)
          ? "Nobody has answered yet."
          : `${tally.headcount} coming${tally.maybe ? `, ${tally.maybe} maybe` : ""}${
              tally.no ? `, ${tally.no} can't` : ""
            }.`}
      </div>

      {mine?.response === "yes" && (
        <div className="mt-2 flex items-center gap-2 text-xs">
          <Label htmlFor={`guests-${event.id}`} className="text-muted-foreground">
            Bringing anyone?
          </Label>
          <Input
            id={`guests-${event.id}`}
            type="number"
            inputMode="numeric"
            min={0}
            max={20}
            className="h-9 w-20"
            value={mine.guests}
            onChange={async (e) => {
              const guests = Math.max(0, Math.min(20, Number(e.target.value) || 0));
              try {
                await setRsvp({
                  data: {
                    event_id: event.id,
                    occurrence_date: null,
                    response: "yes",
                    guests,
                    note: null,
                  },
                });
                onChanged();
              } catch {
                toast.error("Could not save that");
              }
            }}
          />
        </div>
      )}
    </li>
  );
}
