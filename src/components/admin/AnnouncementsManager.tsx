import { useMemo, useState } from "react";
import { useCampus } from "@/hooks/useCampus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, Send, Eye, Megaphone, Clock, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { RichTextEditor } from "@/components/admin/email/RichTextEditor";
import {
  adminListAnnouncements,
  upsertAnnouncement,
  deleteAnnouncement,
  sendAnnouncementPush,
  previewAnnouncementReach,
  type AnnouncementRow,
} from "@/utils/announcements.functions";
import {
  audienceLabel,
  isLive,
  AUDIENCE_ROLE_OPTIONS,
  type AudienceType,
} from "@/lib/announcements";
import { htmlToPreview } from "@/lib/push";

type Form = {
  id?: string;
  title: string;
  body_html: string;
  publish_at: string; // datetime-local
  expires_at: string; // datetime-local or ""
  audience_type: AudienceType;
  audience_group_ids: string[];
  audience_roles: string[];
};

function toLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function nowLocal(): string {
  return toLocal(new Date().toISOString());
}

const EMPTY: Form = {
  title: "",
  body_html: "",
  publish_at: nowLocal(),
  expires_at: "",
  audience_type: "everyone",
  audience_group_ids: [],
  audience_roles: [],
};

/**
 * Admin → Announcements: compose (rich text), schedule, target (everyone /
 * groups / roles), preview, and send the push. The in-app inbox shows every
 * live announcement to its audience whether or not a push was sent.
 */
export function AnnouncementsManager() {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ["admin", "announcements"],
    queryFn: () => adminListAnnouncements(),
  });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY);
  const [preview, setPreview] = useState<AnnouncementRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<AnnouncementRow | null>(null);
  const [confirmSend, setConfirmSend] = useState<AnnouncementRow | null>(null);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "announcements"] });
    void queryClient.invalidateQueries({ queryKey: ["app", "announcements"] });
  };

  const groups = useMemo(() => (list.data?.ok ? list.data.groups : []), [list.data]);
  const groupNames = useMemo(() => Object.fromEntries(groups.map((g) => [g.id, g.name])), [groups]);
  const campus = useCampus();
  const rows = campus.filter(list.data?.ok ? list.data.announcements : []);

  const save = useMutation({
    mutationFn: () =>
      upsertAnnouncement({
        data: {
          id: form.id,
          title: form.title,
          body_html: form.body_html,
          publish_at: new Date(form.publish_at).toISOString(),
          expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
          audience_type: form.audience_type,
          audience_group_ids: form.audience_group_ids,
          audience_roles: form.audience_roles as ("member" | "leader" | "admin" | "editor")[],
        },
      }),
    onSuccess: (r) => {
      if (!r.ok) return toast.error("Could not save", { description: String(r.reason) });
      toast.success(form.id ? "Announcement updated" : "Announcement saved");
      setOpen(false);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save"),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteAnnouncement({ data: { announcement_id: id } }),
    onSuccess: () => {
      toast.success("Deleted");
      setConfirmDelete(null);
      invalidate();
    },
  });
  const reach = useQuery({
    queryKey: ["admin", "announcements", "reach", confirmSend?.id],
    queryFn: () => previewAnnouncementReach({ data: { announcement_id: confirmSend!.id } }),
    enabled: !!confirmSend,
  });
  const send = useMutation({
    mutationFn: (id: string) => sendAnnouncementPush({ data: { announcement_id: id } }),
    onSuccess: (r) => {
      setConfirmSend(null);
      if (!r.ok) {
        const msg =
          r.reason === "not_configured"
            ? "Push isn't set up yet. Generate keys under Church App → Push notifications."
            : r.reason === "not_live"
              ? "This announcement isn't live yet (scheduled or expired)."
              : String(r.reason);
        return toast.error("Not sent", { description: msg });
      }
      toast.success(`Push sent to ${r.sent} device${r.sent === 1 ? "" : "s"}`, {
        description: `${r.people} people in the audience · ${r.skipped} opted out · ${r.pruned} stale devices removed`,
      });
      invalidate();
    },
  });

  const bodyOk = htmlToPreview(form.body_html).length > 0;
  const audienceOk =
    form.audience_type === "everyone" ||
    (form.audience_type === "groups" && form.audience_group_ids.length > 0) ||
    (form.audience_type === "roles" && form.audience_roles.length > 0);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
            Church App
          </div>
          <h1 className="mt-2 font-display text-4xl text-primary">Announcements</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Posts that appear in the app inbox. Schedule them, target a group or role, and send a
            push notification to phones that have the app installed.
          </p>
        </div>
        <Button
          onClick={() => {
            setForm({ ...EMPTY, publish_at: nowLocal() });
            setOpen(true);
          }}
        >
          <Plus className="mr-2 h-4 w-4" /> New announcement
        </Button>
      </div>

      <div className="mt-8 space-y-3">
        {list.isPending ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
            <Megaphone className="mx-auto mb-2 h-8 w-8 text-gold" />
            No announcements yet. Write the first one and it shows up in the app inbox right away.
          </div>
        ) : (
          rows.map((a) => {
            const live = isLive(a);
            const scheduled = new Date(a.publish_at).getTime() > Date.now();
            return (
              <div
                key={a.id}
                className="flex flex-wrap items-start gap-4 rounded-xl border border-border bg-card p-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-primary">{a.title}</span>
                    {scheduled ? (
                      <Badge variant="outline">
                        <Clock className="mr-1 h-3 w-3" /> Scheduled
                      </Badge>
                    ) : live ? (
                      <Badge className="bg-emerald-600 text-white">Live</Badge>
                    ) : (
                      <Badge variant="secondary">Expired</Badge>
                    )}
                    {a.push_sent_at && (
                      <Badge variant="outline">Push sent · {a.push_sent_count}</Badge>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {htmlToPreview(a.body_html)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" /> {audienceLabel(a, groupNames)}
                    </span>
                    <span>Publishes {new Date(a.publish_at).toLocaleString()}</span>
                    {a.expires_at && <span>Expires {new Date(a.expires_at).toLocaleString()}</span>}
                    <span>{a.read_count} read</span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setPreview(a)}>
                    <Eye className="mr-1 h-4 w-4" /> Preview
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setForm({
                        id: a.id,
                        title: a.title,
                        body_html: a.body_html,
                        publish_at: toLocal(a.publish_at),
                        expires_at: toLocal(a.expires_at),
                        audience_type: a.audience_type,
                        audience_group_ids: a.audience_group_ids,
                        audience_roles: a.audience_roles,
                      });
                      setOpen(true);
                    }}
                  >
                    <Pencil className="mr-1 h-4 w-4" /> Edit
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!live}
                    onClick={() => setConfirmSend(a)}
                  >
                    <Send className="mr-1 h-4 w-4" />{" "}
                    {a.push_sent_at ? "Re-send push" : "Send push"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete"
                    onClick={() => setConfirmDelete(a)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Compose */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit announcement" : "New announcement"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <div>
              <Label htmlFor="a-title">Title</Label>
              <Input
                id="a-title"
                value={form.title}
                maxLength={160}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </div>
            <div>
              <Label>Body</Label>
              <RichTextEditor
                value={form.body_html}
                onChange={(html) => setForm({ ...form, body_html: html })}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="a-publish">Publish at</Label>
                <Input
                  id="a-publish"
                  type="datetime-local"
                  value={form.publish_at}
                  onChange={(e) => setForm({ ...form, publish_at: e.target.value })}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Set a future time to schedule it.
                </p>
              </div>
              <div>
                <Label htmlFor="a-expires">Expires at (optional)</Label>
                <Input
                  id="a-expires"
                  type="datetime-local"
                  value={form.expires_at}
                  onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label>Audience</Label>
              <div className="mt-1 inline-flex rounded-md border border-border bg-background p-0.5">
                {(["everyone", "groups", "roles"] as AudienceType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setForm({ ...form, audience_type: t })}
                    className={`rounded-sm px-3 py-1.5 text-sm capitalize transition-colors ${form.audience_type === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {t === "everyone"
                      ? "Everyone"
                      : t === "groups"
                        ? "Specific groups"
                        : "Specific roles"}
                  </button>
                ))}
              </div>
              {form.audience_type === "groups" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {groups.length === 0 && (
                    <span className="text-sm text-muted-foreground">No groups yet.</span>
                  )}
                  {groups.map((g) => {
                    const on = form.audience_group_ids.includes(g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            audience_group_ids: on
                              ? form.audience_group_ids.filter((x) => x !== g.id)
                              : [...form.audience_group_ids, g.id],
                          })
                        }
                        className={`rounded-full border px-3 py-1 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"}`}
                      >
                        {g.name}
                      </button>
                    );
                  })}
                </div>
              )}
              {form.audience_type === "roles" && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {AUDIENCE_ROLE_OPTIONS.map((r) => {
                    const on = form.audience_roles.includes(r.value);
                    return (
                      <button
                        key={r.value}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            audience_roles: on
                              ? form.audience_roles.filter((x) => x !== r.value)
                              : [...form.audience_roles, r.value],
                          })
                        }
                        className={`rounded-full border px-3 py-1 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"}`}
                      >
                        {r.label}
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                &quot;Everyone&quot; is visible to anyone who opens the app, signed in or not. Group
                and role audiences only see it when signed in.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={save.isPending || !form.title.trim() || !bodyOk || !audienceOk}
              onClick={() => save.mutate()}
            >
              {save.isPending ? "Saving…" : form.id ? "Save changes" : "Save announcement"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Preview, as the app renders it */}
      <Dialog open={!!preview} onOpenChange={(v) => !v && setPreview(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Preview</DialogTitle>
          </DialogHeader>
          {preview && (
            <div className="rounded-2xl border border-border bg-card p-4">
              <div className="font-display text-xl text-primary">{preview.title}</div>
              <div className="text-xs text-muted-foreground">
                {new Date(preview.publish_at).toLocaleDateString(undefined, {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
              </div>
              <div
                className="prose prose-sm mt-3 max-w-none [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
                dangerouslySetInnerHTML={{ __html: preview.body_html }}
              />
              <div className="mt-4 rounded-lg bg-muted p-3 text-xs">
                <div className="font-medium">Push preview</div>
                <div className="mt-1 font-medium">{preview.title}</div>
                <div className="line-clamp-3 text-muted-foreground">
                  {htmlToPreview(preview.body_html)}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmSend} onOpenChange={(v) => !v && setConfirmSend(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send push for “{confirmSend?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              {reach.data?.ok
                ? `${reach.data.people} people are in the audience; ${reach.data.devices} of their devices have notifications on. People who turned announcements off are skipped.`
                : "Working out who this reaches…"}
              {confirmSend?.push_sent_at ? " This announcement was already pushed once." : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={send.isPending}
              onClick={() => confirmSend && send.mutate(confirmSend.id)}
            >
              Send
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{confirmDelete?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              It disappears from every inbox. Notifications already delivered stay on phones.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDelete && del.mutate(confirmDelete.id)}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
