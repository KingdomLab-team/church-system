import { Link } from "@tanstack/react-router";
import { Users, MapPin, Clock, Lock } from "lucide-react";
import { meetingLabel, GROUP_ROLE_LABELS, type GroupRole } from "@/lib/groups";
import type { GroupRow } from "@/utils/groups.functions";

export interface GroupCardData extends GroupRow {
  member_count: number;
  my_role?: GroupRole | null;
  pending?: boolean;
}

export function GroupCard({ g }: { g: GroupCardData }) {
  const schedule = meetingLabel(g);
  const full = g.capacity != null && g.member_count >= g.capacity;
  return (
    <Link
      to="/app/groups/$groupId"
      params={{ groupId: g.id }}
      className="flex gap-3 rounded-2xl border border-border bg-card p-3 active:bg-accent/60"
    >
      {g.image_url ? (
        <img
          src={g.image_url}
          alt=""
          className="h-20 w-20 shrink-0 rounded-xl object-cover"
          loading="lazy"
        />
      ) : (
        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-[image:var(--gradient-hero)] text-primary-foreground">
          <Users className="h-7 w-7 opacity-80" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {g.group_type && (
            <span className="text-[10px] font-semibold uppercase tracking-widest text-gold">
              {g.group_type}
            </span>
          )}
          {!g.is_public && (
            <span className="inline-flex items-center gap-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">
              <Lock className="h-3 w-3" /> Private
            </span>
          )}
        </div>
        <div className="font-display text-lg leading-tight text-primary">{g.name}</div>
        <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
          {schedule && (
            <div className="flex items-center gap-1 truncate">
              <Clock className="h-3 w-3 shrink-0" /> <span className="truncate">{schedule}</span>
            </div>
          )}
          {g.location && (
            <div className="flex items-center gap-1 truncate">
              <MapPin className="h-3 w-3 shrink-0" /> <span className="truncate">{g.location}</span>
            </div>
          )}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
            <Users className="h-3 w-3" /> {g.member_count}
            {g.capacity != null ? ` / ${g.capacity}` : ""}
          </span>
          {g.my_role && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">
              {GROUP_ROLE_LABELS[g.my_role]}
            </span>
          )}
          {g.pending && (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-700">
              Requested
            </span>
          )}
          {!g.my_role && !g.pending && (full || !g.is_open) && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
              {full ? "Full" : "Closed"}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
