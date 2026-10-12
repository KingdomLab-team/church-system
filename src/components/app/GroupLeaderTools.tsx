import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserPlus, Check, X, Trash2, ClipboardCheck, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import {
  getRoster,
  listJoinRequests,
  decideJoinRequest,
  searchPeople,
  addGroupMember,
  removeGroupMember,
  setGroupMemberRole,
  listMeetings,
  createMeeting,
  saveAttendance,
  deleteMeeting,
} from "@/utils/groups.functions";
import { GROUP_ROLE_LABELS, type GroupRole } from "@/lib/groups";
import { fmtDay, fmtTime } from "@/lib/app-data";
import { SectionTitle, EmptyState, ListSkeleton } from "@/components/app/AppPage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

/**
 * Leader tools inside a group screen: manage the roster (add/remove/roles),
 * review join requests, and take attendance per meeting. Every action goes
 * through a server function that re-checks the leader predicate.
 */
export function GroupLeaderTools({ groupId, isStaff }: { groupId: string; isStaff: boolean }) {
  const queryClient = useQueryClient();
  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ["app", "groups"] });

  const roster = useQuery({
    queryKey: ["app", "groups", "roster", groupId],
    queryFn: () => getRoster({ data: { group_id: groupId } }),
    staleTime: 30_000,
  });
  const requests = useQuery({
    queryKey: ["app", "groups", "requests", groupId],
    queryFn: () => listJoinRequests({ data: { group_id: groupId } }),
    staleTime: 15_000,
  });
  const meetings = useQuery({
    queryKey: ["app", "groups", "meetings", groupId],
    queryFn: () => listMeetings({ data: { group_id: groupId } }),
    staleTime: 15_000,
  });

  const [addOpen, setAddOpen] = useState(false);
  const [q, setQ] = useState("");
  const people = useQuery({
    queryKey: ["app", "groups", "people", groupId, q],
    queryFn: () => searchPeople({ data: { group_id: groupId, q } }),
    enabled: addOpen && q.trim().length >= 2,
  });

  const add = useMutation({
    mutationFn: (person_id: string) => addGroupMember({ data: { group_id: groupId, person_id } }),
    onSuccess: (r) => {
      if (!r.ok) return toast.error("Could not add");
      toast.success("Added to the group");
      invalidate();
    },
  });
  const remove = useMutation({
    mutationFn: (member_id: string) => removeGroupMember({ data: { member_id } }),
    onSuccess: (r) => {
      if (!r.ok)
        return toast.error(
          r.reason === "forbidden" ? "Only staff can remove a leader." : "Could not remove",
        );
      toast.success("Removed");
      invalidate();
    },
  });
  const setRole = useMutation({
    mutationFn: (v: { member_id: string; role: GroupRole }) => setGroupMemberRole({ data: v }),
    onSuccess: (r) => {
      if (!r.ok) return toast.error("Only staff can assign the leader role.");
      invalidate();
    },
  });
  const decide = useMutation({
    mutationFn: (v: { request_id: string; approve: boolean }) => decideJoinRequest({ data: v }),
    onSuccess: (r, v) => {
      if (!r.ok) return toast.error("Could not update the request");
      toast.success(v.approve ? "Welcomed to the group" : "Request declined");
      invalidate();
    },
  });

  const [meetingOpen, setMeetingOpen] = useState(false);
  const [meetsAt, setMeetsAt] = useState(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  });
  const [meetingTitle, setMeetingTitle] = useState("");
  const create = useMutation({
    mutationFn: () =>
      createMeeting({
        data: { group_id: groupId, meets_at: new Date(meetsAt).toISOString(), title: meetingTitle },
      }),
    onSuccess: (r) => {
      if (!r.ok) return toast.error("Could not create the meeting");
      setMeetingOpen(false);
      setMeetingTitle("");
      invalidate();
      setAttendanceFor(r.meeting_id);
    },
  });
  const del = useMutation({
    mutationFn: (meeting_id: string) => deleteMeeting({ data: { meeting_id } }),
    onSuccess: () => invalidate(),
  });

  const [attendanceFor, setAttendanceFor] = useState<string | null>(null);
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const openAttendance = (meetingId: string) => {
    const m = meetings.data?.ok ? meetings.data.meetings.find((x) => x.id === meetingId) : null;
    const initial: Record<string, boolean> = {};
    for (const a of m?.attendance ?? []) initial[a.person_id] = a.present;
    setMarks(initial);
    setAttendanceFor(meetingId);
  };
  const save = useMutation({
    mutationFn: () =>
      saveAttendance({
        data: {
          meeting_id: attendanceFor!,
          marks: (roster.data?.ok ? roster.data.members : []).map((m) => ({
            person_id: m.person_id,
            present: Boolean(marks[m.person_id]),
          })),
        },
      }),
    onSuccess: (r) => {
      if (!r.ok) return toast.error("Could not save attendance");
      toast.success("Attendance saved");
      setAttendanceFor(null);
      invalidate();
    },
  });

  const members = roster.data?.ok ? roster.data.members : [];
  const pending = requests.data?.ok ? requests.data.requests : [];
  const meetingList = meetings.data?.ok ? meetings.data.meetings : [];

  return (
    <div className="mt-6 rounded-2xl border border-gold/40 bg-gold/5 p-3">
      <div className="mb-2 px-1 text-xs font-semibold uppercase tracking-[0.2em] text-gold">
        Leader tools
      </div>
      <Tabs defaultValue={pending.length > 0 ? "requests" : "roster"}>
        <TabsList className="grid h-11 w-full grid-cols-3">
          <TabsTrigger value="roster">Roster</TabsTrigger>
          <TabsTrigger value="requests">
            Requests{pending.length > 0 ? ` (${pending.length})` : ""}
          </TabsTrigger>
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
        </TabsList>

        <TabsContent value="roster" className="mt-3">
          <Button className="mb-3 h-11 w-full" variant="outline" onClick={() => setAddOpen(true)}>
            <UserPlus className="mr-2 h-4 w-4" /> Add someone
          </Button>
          {roster.isPending ? (
            <ListSkeleton rows={3} height="h-14" />
          ) : (
            <ul className="overflow-hidden rounded-xl border border-border bg-card">
              {members.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center gap-2 border-b border-border px-3 py-2 last:border-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {[m.first_name, m.last_name].filter(Boolean).join(" ") || "Member"}
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {m.email ?? m.phone ?? ""}
                    </div>
                  </div>
                  <select
                    aria-label="Role"
                    value={m.role}
                    disabled={m.role === "leader" && !isStaff}
                    onChange={(e) =>
                      setRole.mutate({ member_id: m.id, role: e.target.value as GroupRole })
                    }
                    className="h-10 rounded-md border border-input bg-background px-2 text-xs"
                  >
                    {(["member", "co_leader", "leader"] as GroupRole[])
                      .filter((r) => r !== "leader" || isStaff || m.role === "leader")
                      .map((r) => (
                        <option key={r} value={r}>
                          {GROUP_ROLE_LABELS[r]}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    aria-label="Remove from group"
                    disabled={m.role === "leader" && !isStaff}
                    onClick={() => remove.mutate(m.id)}
                    className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-accent disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="requests" className="mt-3">
          {requests.isPending ? (
            <ListSkeleton rows={2} height="h-16" />
          ) : pending.length === 0 ? (
            <EmptyState icon={Check} title="No pending requests" />
          ) : (
            <ul className="space-y-2">
              {pending.map((r) => (
                <li key={r.id} className="rounded-xl border border-border bg-card p-3">
                  <div className="text-sm font-medium">
                    {[r.first_name, r.last_name].filter(Boolean).join(" ") || r.email || "Someone"}
                  </div>
                  {r.message && <p className="mt-1 text-sm text-muted-foreground">“{r.message}”</p>}
                  <div className="mt-2 flex gap-2">
                    <Button
                      className="h-10 flex-1"
                      onClick={() => decide.mutate({ request_id: r.id, approve: true })}
                    >
                      <Check className="mr-1 h-4 w-4" /> Approve
                    </Button>
                    <Button
                      variant="outline"
                      className="h-10 flex-1"
                      onClick={() => decide.mutate({ request_id: r.id, approve: false })}
                    >
                      <X className="mr-1 h-4 w-4" /> Decline
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="attendance" className="mt-3">
          <Button
            className="mb-3 h-11 w-full"
            variant="outline"
            onClick={() => setMeetingOpen(true)}
          >
            <Plus className="mr-2 h-4 w-4" /> New meeting
          </Button>
          {meetings.isPending ? (
            <ListSkeleton rows={2} height="h-14" />
          ) : meetingList.length === 0 ? (
            <EmptyState
              icon={ClipboardCheck}
              title="No meetings yet"
              body="Add a meeting, then tap it to take attendance."
            />
          ) : (
            <ul className="overflow-hidden rounded-xl border border-border bg-card">
              {meetingList.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center gap-2 border-b border-border last:border-0"
                >
                  <button
                    type="button"
                    onClick={() => openAttendance(m.id)}
                    className="flex min-h-14 flex-1 items-center gap-3 px-3 text-left active:bg-accent/60"
                  >
                    <ClipboardCheck className="h-4 w-4 text-gold" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{m.title || "Meeting"}</div>
                      <div className="text-xs text-muted-foreground">
                        {fmtDay(new Date(m.meets_at))} · {fmtTime(new Date(m.meets_at))}
                      </div>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {m.present_count}/{members.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="Delete meeting"
                    onClick={() => del.mutate(m.id)}
                    className="mr-1 flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-accent"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>

      {/* Add someone */}
      <Drawer open={addOpen} onOpenChange={setAddOpen}>
        <DrawerContent>
          <div className="pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <DrawerHeader className="text-left">
              <DrawerTitle className="font-display text-xl text-primary">Add someone</DrawerTitle>
              <DrawerDescription>Search people who have an account.</DrawerDescription>
            </DrawerHeader>
            <div className="space-y-3 px-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  autoFocus
                  aria-label="Search people"
                  placeholder="Name or email"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="h-12 pl-10 text-base"
                />
              </div>
              <ul className="max-h-72 overflow-y-auto rounded-xl border border-border bg-card">
                {(people.data?.ok ? people.data.people : []).map((p) => (
                  <li
                    key={p.id}
                    className="flex items-center gap-2 border-b border-border px-3 py-2 last:border-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">
                        {[p.first_name, p.last_name].filter(Boolean).join(" ") || "Unnamed"}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">{p.email_hint}</div>
                    </div>
                    <Button
                      size="sm"
                      className="h-10"
                      disabled={p.in_group || add.isPending}
                      onClick={() => add.mutate(p.id)}
                    >
                      {p.in_group ? "In group" : "Add"}
                    </Button>
                  </li>
                ))}
                {q.trim().length >= 2 && people.data?.ok && people.data.people.length === 0 && (
                  <li className="px-3 py-4 text-sm text-muted-foreground">No one found.</li>
                )}
              </ul>
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      {/* New meeting */}
      <Drawer open={meetingOpen} onOpenChange={setMeetingOpen}>
        <DrawerContent>
          <div className="pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <DrawerHeader className="text-left">
              <DrawerTitle className="font-display text-xl text-primary">New meeting</DrawerTitle>
              <DrawerDescription>Then take attendance for it.</DrawerDescription>
            </DrawerHeader>
            <div className="space-y-3 px-4">
              <div>
                <Label htmlFor="meeting-when">When</Label>
                <Input
                  id="meeting-when"
                  type="datetime-local"
                  className="h-12 text-base"
                  value={meetsAt}
                  onChange={(e) => setMeetsAt(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="meeting-title">Title (optional)</Label>
                <Input
                  id="meeting-title"
                  className="h-12 text-base"
                  value={meetingTitle}
                  maxLength={120}
                  onChange={(e) => setMeetingTitle(e.target.value)}
                />
              </div>
              <Button
                className="h-12 w-full text-base"
                disabled={create.isPending}
                onClick={() => create.mutate()}
              >
                Create meeting
              </Button>
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      {/* Attendance */}
      <Drawer open={!!attendanceFor} onOpenChange={(v) => !v && setAttendanceFor(null)}>
        <DrawerContent className="max-h-[92dvh]">
          <div className="flex min-h-0 flex-1 flex-col">
            <DrawerHeader className="text-left">
              <DrawerTitle className="font-display text-xl text-primary">
                Take attendance
              </DrawerTitle>
              <DrawerDescription>Tap everyone who was there.</DrawerDescription>
            </DrawerHeader>
            <ul className="min-h-0 flex-1 overflow-y-auto px-4">
              {members.map((m) => {
                const on = Boolean(marks[m.person_id]);
                return (
                  <li key={m.person_id}>
                    <label className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-border py-2 last:border-0">
                      <Checkbox
                        checked={on}
                        onCheckedChange={(v) =>
                          setMarks((p) => ({ ...p, [m.person_id]: Boolean(v) }))
                        }
                        className="h-6 w-6"
                      />
                      <span className="text-sm">
                        {[m.first_name, m.last_name].filter(Boolean).join(" ") || "Member"}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-border p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <Button
                className="h-12 w-full text-base"
                disabled={save.isPending}
                onClick={() => save.mutate()}
              >
                Save attendance ({Object.values(marks).filter(Boolean).length} present)
              </Button>
            </div>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
