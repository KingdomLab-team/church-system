import { useMemo, useState } from "react";
import { useCampus } from "@/hooks/useCampus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, Users, ClipboardCheck, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
import {
  adminListGroups,
  upsertGroup,
  deleteGroup,
  attendanceRollup,
  type GroupRow,
} from "@/utils/groups.functions";
import { meetingLabel } from "@/lib/groups";
import { GroupLeaderTools } from "@/components/app/GroupLeaderTools";

type Form = {
  id?: string;
  name: string;
  description: string;
  group_type: string;
  meeting_schedule: string;
  meeting_day: string;
  meeting_time: string;
  location: string;
  is_public: boolean;
  is_open: boolean;
  capacity: string;
  image_url: string;
};

const EMPTY: Form = {
  name: "",
  description: "",
  group_type: "",
  meeting_schedule: "",
  meeting_day: "",
  meeting_time: "",
  location: "",
  is_public: true,
  is_open: true,
  capacity: "",
  image_url: "",
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function toForm(g: GroupRow): Form {
  return {
    id: g.id,
    name: g.name,
    description: g.description ?? "",
    group_type: g.group_type ?? "",
    meeting_schedule: g.meeting_schedule ?? "",
    meeting_day: g.meeting_day == null ? "" : String(g.meeting_day),
    meeting_time: g.meeting_time ?? "",
    location: g.location ?? "",
    is_public: g.is_public,
    is_open: g.is_open,
    capacity: g.capacity == null ? "" : String(g.capacity),
    image_url: g.image_url ?? "",
  };
}

/**
 * Admin → Groups: full CRUD, leader assignment, join-request review, rosters
 * and attendance rollups. Roster/request/attendance editing reuses the same
 * leader tools the app shows group leaders (staff pass every check).
 */
export function GroupsManager() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ["admin", "groups"], queryFn: () => adminListGroups() });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY);
  const [manage, setManage] = useState<GroupRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<GroupRow | null>(null);
  const [q, setQ] = useState("");

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "groups"] });
    void queryClient.invalidateQueries({ queryKey: ["app", "groups"] });
  };

  const save = useMutation({
    mutationFn: () =>
      upsertGroup({
        data: {
          id: form.id,
          name: form.name,
          description: form.description || null,
          group_type: form.group_type || null,
          meeting_schedule: form.meeting_schedule || null,
          meeting_day: form.meeting_day === "" ? null : Number(form.meeting_day),
          meeting_time: form.meeting_time || null,
          location: form.location || null,
          is_public: form.is_public,
          is_open: form.is_open,
          capacity: form.capacity === "" ? null : Number(form.capacity),
          image_url: form.image_url || null,
        },
      }),
    onSuccess: (r) => {
      if (!r.ok) return toast.error("Could not save", { description: String(r.reason) });
      toast.success(form.id ? "Group updated" : "Group created");
      setOpen(false);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save"),
  });
  const del = useMutation({
    mutationFn: (id: string) => deleteGroup({ data: { group_id: id } }),
    onSuccess: () => {
      toast.success("Group deleted");
      setConfirmDelete(null);
      invalidate();
    },
  });

  const campus = useCampus();
  const groups = useMemo(
    () => campus.filter(list.data?.ok ? list.data.groups : []),
    [list.data, campus],
  );
  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return term
      ? groups.filter(
          (g) =>
            g.name.toLowerCase().includes(term) ||
            (g.group_type ?? "").toLowerCase().includes(term),
        )
      : groups;
  }, [groups, q]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.25em] text-gold">
            Church App
          </div>
          <h1 className="mt-2 font-display text-4xl text-primary">Groups</h1>
          <p className="mt-2 max-w-2xl text-muted-foreground">
            Small groups, classes, and teams people can browse and join from the app. Leaders manage
            their own rosters and attendance; you can step in anywhere.
          </p>
        </div>
        <Button
          onClick={() => {
            setForm(EMPTY);
            setOpen(true);
          }}
        >
          <Plus className="mr-2 h-4 w-4" /> New group
        </Button>
      </div>

      <div className="mt-6 max-w-sm">
        <Input
          placeholder="Search groups"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search groups"
        />
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.isPending ? (
          <div className="text-sm text-muted-foreground">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground md:col-span-2 xl:col-span-3">
            {q ? "No groups match." : "No groups yet. Create the first one and assign a leader."}
          </div>
        ) : (
          filtered.map((g) => (
            <Card key={g.id}>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-start justify-between gap-2 font-display text-lg text-primary">
                  <span>{g.name}</span>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Edit"
                      onClick={() => {
                        setForm(toForm(g));
                        setOpen(true);
                      }}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Delete"
                      onClick={() => setConfirmDelete(g)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardTitle>
                <div className="flex flex-wrap gap-1.5">
                  {g.group_type && <Badge variant="secondary">{g.group_type}</Badge>}
                  <Badge variant="outline">{g.is_public ? "Public" : "Private"}</Badge>
                  <Badge variant="outline">{g.is_open ? "Open" : "Closed"}</Badge>
                  {g.pending_requests > 0 && (
                    <Badge className="bg-destructive text-destructive-foreground">
                      {g.pending_requests} pending
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {meetingLabel(g) && <div className="text-muted-foreground">{meetingLabel(g)}</div>}
                {g.location && <div className="text-muted-foreground">{g.location}</div>}
                <div className="flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-gold" /> {g.member_count}
                  {g.capacity != null ? ` / ${g.capacity}` : ""} members
                </div>
                <div className="flex items-center gap-1.5">
                  <UserCheck className="h-4 w-4 text-gold" />
                  {g.leaders.length ? (
                    g.leaders.join(", ")
                  ) : (
                    <span className="text-amber-700">No leader assigned</span>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2 w-full"
                  onClick={() => setManage(g)}
                >
                  <ClipboardCheck className="mr-2 h-4 w-4" /> Roster, requests &amp; attendance
                </Button>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Create / edit */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit group" : "New group"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="g-name">Name</Label>
                <Input
                  id="g-name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  maxLength={120}
                />
              </div>
              <div>
                <Label htmlFor="g-type">Type</Label>
                <Input
                  id="g-type"
                  placeholder="Small group, Class, Team…"
                  value={form.group_type}
                  onChange={(e) => setForm({ ...form, group_type: e.target.value })}
                  maxLength={60}
                />
              </div>
              <div>
                <Label htmlFor="g-location">Location</Label>
                <Input
                  id="g-location"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  maxLength={200}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="g-desc">Description</Label>
              <Textarea
                id="g-desc"
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                maxLength={4000}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <Label htmlFor="g-day">Meeting day</Label>
                <select
                  id="g-day"
                  value={form.meeting_day}
                  onChange={(e) => setForm({ ...form, meeting_day: e.target.value })}
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Not set</option>
                  {DAYS.map((d, i) => (
                    <option key={d} value={i}>
                      {d}s
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="g-time">Meeting time</Label>
                <Input
                  id="g-time"
                  type="time"
                  value={form.meeting_time}
                  onChange={(e) => setForm({ ...form, meeting_time: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor="g-cap">Capacity</Label>
                <Input
                  id="g-cap"
                  type="number"
                  min={1}
                  placeholder="No limit"
                  value={form.capacity}
                  onChange={(e) => setForm({ ...form, capacity: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label htmlFor="g-schedule">Schedule notes</Label>
              <Input
                id="g-schedule"
                placeholder="Every other week, September through May"
                value={form.meeting_schedule}
                onChange={(e) => setForm({ ...form, meeting_schedule: e.target.value })}
                maxLength={200}
              />
            </div>
            <div>
              <Label htmlFor="g-image">Image URL (optional)</Label>
              <Input
                id="g-image"
                placeholder="https://…"
                value={form.image_url}
                onChange={(e) => setForm({ ...form, image_url: e.target.value })}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
                <span>
                  <span className="font-medium">Listed in the app</span>
                  <span className="block text-xs text-muted-foreground">
                    Off = private; only members and staff see it.
                  </span>
                </span>
                <Switch
                  checked={form.is_public}
                  onCheckedChange={(v) => setForm({ ...form, is_public: v })}
                />
              </label>
              <label className="flex items-center justify-between rounded-lg border border-border p-3 text-sm">
                <span>
                  <span className="font-medium">Accepting requests</span>
                  <span className="block text-xs text-muted-foreground">
                    Off = people can look but not ask to join.
                  </span>
                </span>
                <Switch
                  checked={form.is_open}
                  onCheckedChange={(v) => setForm({ ...form, is_open: v })}
                />
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={save.isPending || form.name.trim().length < 2}
              onClick={() => save.mutate()}
            >
              {save.isPending ? "Saving…" : "Save group"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manage: roster / requests / attendance + rollup */}
      <Dialog open={!!manage} onOpenChange={(v) => !v && setManage(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{manage?.name}</DialogTitle>
          </DialogHeader>
          {manage && (
            <>
              <AttendanceRollup groupId={manage.id} />
              <GroupLeaderTools groupId={manage.id} isStaff />
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {confirmDelete?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The roster, join requests, meetings, and attendance history for this group will be
              deleted. This cannot be undone.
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

function AttendanceRollup({ groupId }: { groupId: string }) {
  const q = useQuery({
    queryKey: ["admin", "groups", "rollup", groupId],
    queryFn: () => attendanceRollup({ data: { group_id: groupId } }),
  });
  if (!q.data?.ok) return null;
  return (
    <div className="grid grid-cols-3 gap-3 text-center text-sm">
      <div className="rounded-lg bg-muted p-3">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Members</div>
        <div className="font-display text-xl text-primary">{q.data.member_count}</div>
      </div>
      <div className="rounded-lg bg-muted p-3">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Meetings</div>
        <div className="font-display text-xl text-primary">{q.data.meetings.length}</div>
      </div>
      <div className="rounded-lg bg-muted p-3">
        <div className="text-xs uppercase tracking-wider text-muted-foreground">Avg present</div>
        <div className="font-display text-xl text-primary">{q.data.average_present}</div>
      </div>
    </div>
  );
}
