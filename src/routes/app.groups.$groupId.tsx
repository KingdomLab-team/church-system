import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Users, MapPin, Clock, Lock, Phone, Mail, ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import {
  getGroup,
  getRoster,
  listMeetings,
  requestToJoin,
  cancelJoinRequest,
  leaveGroup,
} from "@/utils/groups.functions";
import { meetingLabel, GROUP_ROLE_LABELS, JOIN_BLOCK_LABELS } from "@/lib/groups";
import { AppPage, EmptyState, ListSkeleton, SectionTitle } from "@/components/app/AppPage";
import { SignInGate, useSignInHref } from "@/components/app/SignInGate";
import { GroupLeaderTools } from "@/components/app/GroupLeaderTools";
import { GroupBoard } from "@/components/app/GroupBoard";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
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
import { Link } from "@tanstack/react-router";
import { fmtDay, fmtTime } from "@/lib/app-data";

export const Route = createFileRoute("/app/groups/$groupId")({
  head: () => ({ meta: [{ title: "Group" }] }),
  component: GroupDetailPage,
});

function GroupDetailPage() {
  const { groupId } = Route.useParams();
  const { user, loading } = useAuth();
  const signInHref = useSignInHref();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [joinOpen, setJoinOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [leaveOpen, setLeaveOpen] = useState(false);

  const detail = useQuery({
    queryKey: ["app", "groups", "detail", groupId, user?.id ?? "anon"],
    queryFn: () => getGroup({ data: { group_id: groupId } }),
    enabled: !!user,
    staleTime: 30_000,
  });
  // Logged-out visitors still get the public card from the browse list.
  const publicList = useQuery({
    queryKey: ["app", "groups", "public"],
    queryFn: async () => (await import("@/utils/groups.functions")).listPublicGroups(),
    enabled: !user && !loading,
    staleTime: 60_000,
  });
  const canViewRoster = detail.data?.ok ? detail.data.can_view_roster : false;
  const canManage = detail.data?.ok ? detail.data.can_manage : false;
  const roster = useQuery({
    queryKey: ["app", "groups", "roster", groupId],
    queryFn: () => getRoster({ data: { group_id: groupId } }),
    enabled: canViewRoster,
    staleTime: 30_000,
  });
  const meetings = useQuery({
    queryKey: ["app", "groups", "meetings", groupId],
    queryFn: () => listMeetings({ data: { group_id: groupId } }),
    enabled: canViewRoster,
    staleTime: 30_000,
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["app", "groups"] });
  };

  const join = useMutation({
    mutationFn: () => requestToJoin({ data: { group_id: groupId, message } }),
    onSuccess: (r) => {
      if (!r.ok) {
        toast.error(
          JOIN_BLOCK_LABELS[r.reason as keyof typeof JOIN_BLOCK_LABELS] ?? String(r.reason),
        );
        return;
      }
      setJoinOpen(false);
      setMessage("");
      toast.success("Request sent", { description: "A group leader will follow up." });
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not send request"),
  });
  const cancel = useMutation({
    mutationFn: () => cancelJoinRequest({ data: { group_id: groupId } }),
    onSuccess: () => {
      toast.success("Request withdrawn");
      invalidate();
    },
  });
  const leave = useMutation({
    mutationFn: () => leaveGroup({ data: { group_id: groupId } }),
    onSuccess: () => {
      toast.success("You've left the group");
      setLeaveOpen(false);
      invalidate();
      void navigate({ to: "/app/groups" });
    },
  });

  const group = detail.data?.ok
    ? detail.data.group
    : (publicList.data?.groups.find((g) => g.id === groupId) ?? null);
  const memberCount = detail.data?.ok
    ? detail.data.member_count
    : (publicList.data?.groups.find((g) => g.id === groupId)?.member_count ?? 0);

  if (loading || (user && detail.isPending) || (!user && publicList.isPending)) {
    return (
      <AppPage title="Group" back="/app/groups">
        <ListSkeleton rows={3} height="h-24" />
      </AppPage>
    );
  }
  if (!group) {
    return (
      <AppPage title="Group" back="/app/groups">
        <EmptyState
          icon={Users}
          title="Group not found"
          body="It may be private or no longer exist."
        />
      </AppPage>
    );
  }

  const schedule = meetingLabel(group);
  const access = detail.data?.ok ? detail.data.access : null;
  const isMember = access?.membership?.status === "active";
  const block = detail.data?.ok ? detail.data.join_block : null;

  return (
    <AppPage title={group.name} back="/app/groups">
      {group.image_url && (
        <img src={group.image_url} alt="" className="mb-4 h-44 w-full rounded-2xl object-cover" />
      )}
      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-widest">
          {group.group_type && <span className="text-gold">{group.group_type}</span>}
          {!group.is_public && (
            <span className="inline-flex items-center gap-0.5 text-muted-foreground">
              <Lock className="h-3 w-3" /> Private
            </span>
          )}
        </div>
        {group.description && (
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground">
            {group.description}
          </p>
        )}
        <div className="mt-3 space-y-1.5 text-sm text-muted-foreground">
          {schedule && (
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-gold" /> {schedule}
            </div>
          )}
          {group.location && (
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-gold" /> {group.location}
            </div>
          )}
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-gold" /> {memberCount}
            {group.capacity != null ? ` of ${group.capacity}` : ""} member
            {memberCount === 1 ? "" : "s"}
          </div>
        </div>

        <div className="mt-4">
          {!user ? (
            <Button asChild variant="hero" className="h-12 w-full text-base">
              <Link to="/login" search={{ redirect: signInHref }}>
                Sign in to join
              </Link>
            </Button>
          ) : isMember ? (
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium text-emerald-700">
                You&apos;re a {GROUP_ROLE_LABELS[access!.membership!.role].toLowerCase()} of this
                group
              </span>
              <Button variant="ghost" size="sm" onClick={() => setLeaveOpen(true)}>
                Leave
              </Button>
            </div>
          ) : block === "already_requested" ? (
            <Button
              variant="outline"
              className="h-12 w-full"
              disabled={cancel.isPending}
              onClick={() => cancel.mutate()}
            >
              Request sent · tap to withdraw
            </Button>
          ) : block ? (
            <Button variant="outline" className="h-12 w-full" disabled>
              {JOIN_BLOCK_LABELS[block]}
            </Button>
          ) : (
            <Button
              variant="hero"
              className="h-12 w-full text-base"
              onClick={() => setJoinOpen(true)}
            >
              Request to join
            </Button>
          )}
        </div>
      </div>

      {/* The group's own noticeboard: leader-to-group only, no member chat. */}
      {user && canViewRoster && <GroupBoard groupId={groupId} />}

      {user && canViewRoster && (
        <>
          <SectionTitle>Members</SectionTitle>
          {roster.isPending ? (
            <ListSkeleton rows={3} height="h-14" />
          ) : roster.data?.ok ? (
            <ul className="overflow-hidden rounded-2xl border border-border bg-card">
              {roster.data.members.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0"
                >
                  {m.photo_url ? (
                    <img src={m.photo_url} alt="" className="h-9 w-9 rounded-full object-cover" />
                  ) : (
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-sm font-medium text-muted-foreground">
                      {(m.first_name?.[0] ?? "") + (m.last_name?.[0] ?? "") || "·"}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {[m.first_name, m.last_name].filter(Boolean).join(" ") || "Member"}
                    </div>
                    <div className="text-xs text-muted-foreground">{GROUP_ROLE_LABELS[m.role]}</div>
                  </div>
                  {roster.data!.can_manage && (m.phone || m.email) && (
                    <div className="flex gap-1">
                      {m.phone && (
                        <a
                          href={`tel:${m.phone}`}
                          aria-label={`Call ${m.first_name ?? ""}`}
                          className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary"
                        >
                          <Phone className="h-4 w-4" />
                        </a>
                      )}
                      {m.email && (
                        <a
                          href={`mailto:${m.email}`}
                          aria-label={`Email ${m.first_name ?? ""}`}
                          className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary"
                        >
                          <Mail className="h-4 w-4" />
                        </a>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : null}

          {!canManage && meetings.data?.ok && meetings.data.meetings.length > 0 && (
            <>
              <SectionTitle>Meetings</SectionTitle>
              <ul className="overflow-hidden rounded-2xl border border-border bg-card">
                {meetings.data.meetings.slice(0, 10).map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center gap-3 border-b border-border px-4 py-3 text-sm last:border-0"
                  >
                    <ClipboardCheck className="h-4 w-4 text-gold" />
                    <div className="flex-1">
                      <div className="font-medium">{m.title || "Meeting"}</div>
                      <div className="text-xs text-muted-foreground">
                        {fmtDay(new Date(m.meets_at))} · {fmtTime(new Date(m.meets_at))}
                      </div>
                    </div>
                    {m.attendance[0] && (
                      <span className="text-xs text-muted-foreground">
                        {m.attendance[0].present ? "Present" : "Absent"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}

      {user && canManage && (
        <GroupLeaderTools groupId={groupId} isStaff={Boolean(access?.isStaff)} />
      )}

      <Drawer open={joinOpen} onOpenChange={setJoinOpen}>
        <DrawerContent>
          <div className="pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <DrawerHeader className="text-left">
              <DrawerTitle className="font-display text-xl text-primary">
                Request to join
              </DrawerTitle>
              <DrawerDescription>A leader of {group.name} will see your request.</DrawerDescription>
            </DrawerHeader>
            <SignInGate compact>
              <div className="space-y-3 px-4">
                <Textarea
                  aria-label="Message to the leaders"
                  placeholder="Say hello or ask a question (optional)"
                  rows={3}
                  value={message}
                  maxLength={500}
                  onChange={(e) => setMessage(e.target.value)}
                />
                <Button
                  className="h-12 w-full text-base"
                  variant="hero"
                  disabled={join.isPending}
                  onClick={() => join.mutate()}
                >
                  Send request
                </Button>
              </div>
            </SignInGate>
          </div>
        </DrawerContent>
      </Drawer>

      <AlertDialog open={leaveOpen} onOpenChange={setLeaveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave {group.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              You&apos;ll stop seeing the roster and meetings. You can request to join again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay</AlertDialogCancel>
            <AlertDialogAction onClick={() => leave.mutate()}>Leave group</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppPage>
  );
}
