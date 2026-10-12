import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listServiceSetup,
  removeTeamMember,
  saveServicePosition,
  saveServiceTeam,
  saveServiceType,
  saveTeamMember,
} from "@/utils/services.functions";

/**
 * Teams (Worship, Tech, Hospitality), the positions inside them, and who is on
 * each team. A team's LEADER manages their own team here; staff manage all of
 * them. Service types are the named orders of worship a church repeats.
 */
export function TeamsAndPositions() {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "service-setup"], queryFn: () => listServiceSetup() });
  const refresh = () =>
    void queryClient.invalidateQueries({ queryKey: ["admin", "service-setup"] });

  const saveTeam = useServerFn(saveServiceTeam);
  const savePosition = useServerFn(saveServicePosition);
  const saveMember = useServerFn(saveTeamMember);
  const dropMember = useServerFn(removeTeamMember);
  const saveType = useServerFn(saveServiceType);

  const [newTeam, setNewTeam] = useState("");
  const [newType, setNewType] = useState("");

  if (q.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (q.isError) {
    return (
      <p className="text-sm text-destructive">
        {q.error instanceof Error ? q.error.message : "Could not load the setup."}
      </p>
    );
  }

  const { teams, positions, members, types, people, ledTeamIds, isStaff } = q.data;
  const canEditTeam = (teamId: string) => isStaff || ledTeamIds.includes(teamId);
  const nameOf = (id: string) => {
    const p = people.find((x) => x.id === id);
    return p ? [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email : id.slice(0, 8);
  };

  return (
    <div className="space-y-10">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-primary">Teams &amp; positions</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              A team leader manages their own team&apos;s positions, roster and scheduling — and
              nothing else. They never see giving or member records.
            </p>
          </div>
          {isStaff && (
            <div className="flex items-end gap-2">
              <div className="space-y-1.5">
                <Label>New team</Label>
                <Input
                  value={newTeam}
                  onChange={(e) => setNewTeam(e.target.value)}
                  placeholder="Worship"
                  className="w-[180px]"
                />
              </div>
              <Button
                variant="outline"
                disabled={!newTeam.trim()}
                onClick={async () => {
                  try {
                    await saveTeam({
                      data: {
                        id: null,
                        name: newTeam.trim(),
                        description: null,
                        sort_order: teams.length,
                        is_active: true,
                      },
                    });
                    setNewTeam("");
                    refresh();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Could not add the team");
                  }
                }}
              >
                <Plus className="mr-1 h-4 w-4" /> Add
              </Button>
            </div>
          )}
        </div>

        {teams.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No teams yet. Add one — most churches start with Worship and Tech.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            {teams.map((team) => {
              const teamPositions = positions.filter((p) => p.team_id === team.id);
              const teamMembers = members.filter((m) => m.team_id === team.id);
              const editable = canEditTeam(team.id);
              return (
                <div key={team.id} className="rounded-xl border border-border bg-card p-4">
                  <h3 className="font-display text-lg text-primary">{team.name}</h3>

                  <div className="mt-3">
                    <div className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
                      Positions
                    </div>
                    {teamPositions.length === 0 ? (
                      <p className="mt-1 text-sm text-muted-foreground">None yet.</p>
                    ) : (
                      <ul className="mt-1 flex flex-wrap gap-1.5">
                        {teamPositions.map((p) => (
                          <li
                            key={p.id}
                            className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground"
                          >
                            {p.name}
                          </li>
                        ))}
                      </ul>
                    )}
                    {editable && (
                      <AddPositionRow
                        onAdd={async (name) => {
                          await savePosition({
                            data: {
                              id: null,
                              team_id: team.id,
                              name,
                              sort_order: teamPositions.length,
                              is_active: true,
                            },
                          });
                          refresh();
                        }}
                      />
                    )}
                  </div>

                  <div className="mt-4">
                    <div className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">
                      Who is on this team
                    </div>
                    {teamMembers.length === 0 ? (
                      <p className="mt-1 text-sm text-muted-foreground">Nobody yet.</p>
                    ) : (
                      <ul className="mt-1 space-y-1">
                        {teamMembers.map((m) => (
                          <li
                            key={m.id}
                            className="flex items-center justify-between gap-2 text-sm"
                          >
                            <span>
                              {nameOf(m.person_id)}
                              {m.role === "leader" && (
                                <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
                                  leader
                                </span>
                              )}
                            </span>
                            {editable && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={async () => {
                                  try {
                                    await dropMember({
                                      data: { team_id: team.id, person_id: m.person_id },
                                    });
                                    refresh();
                                  } catch (e) {
                                    toast.error(
                                      e instanceof Error ? e.message : "Could not remove",
                                    );
                                  }
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {editable && (
                      <AddMemberRow
                        people={people}
                        already={teamMembers.map((m) => m.person_id)}
                        onAdd={async (personId, role) => {
                          await saveMember({
                            data: {
                              team_id: team.id,
                              person_id: personId,
                              role,
                              is_active: true,
                            },
                          });
                          refresh();
                        }}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-xl text-primary">Service types</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              The named orders of worship this church repeats: Sunday Morning, Youth, Christmas Eve.
            </p>
          </div>
          <div className="flex items-end gap-2">
            <div className="space-y-1.5">
              <Label>New service type</Label>
              <Input
                value={newType}
                onChange={(e) => setNewType(e.target.value)}
                placeholder="Sunday Morning"
                className="w-[200px]"
              />
            </div>
            <Button
              variant="outline"
              disabled={!newType.trim()}
              onClick={async () => {
                try {
                  await saveType({
                    data: {
                      id: null,
                      name: newType.trim(),
                      description: null,
                      sort_order: types.length,
                      is_active: true,
                    },
                  });
                  setNewType("");
                  refresh();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not add the service type");
                }
              }}
            >
              <Plus className="mr-1 h-4 w-4" /> Add
            </Button>
          </div>
        </div>
        {types.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">None yet.</p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2">
            {types.map((t) => (
              <li key={t.id} className="rounded-full border border-border px-3 py-1 text-sm">
                {t.name}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function AddPositionRow({ onAdd }: { onAdd: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  return (
    <div className="mt-2 flex gap-2">
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Drums"
        className="h-8 max-w-[180px] text-sm"
      />
      <Button
        variant="outline"
        size="sm"
        disabled={!name.trim()}
        onClick={async () => {
          try {
            await onAdd(name.trim());
            setName("");
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not add the position");
          }
        }}
      >
        Add
      </Button>
    </div>
  );
}

function AddMemberRow({
  people,
  already,
  onAdd,
}: {
  people: {
    id: string;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
  }[];
  already: string[];
  onAdd: (personId: string, role: "leader" | "member") => Promise<void>;
}) {
  const [personId, setPersonId] = useState("");
  const [role, setRole] = useState<"leader" | "member">("member");
  const available = people.filter((p) => !already.includes(p.id));
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Select value={personId} onValueChange={setPersonId}>
        <SelectTrigger className="h-8 max-w-[200px] text-sm">
          <SelectValue placeholder="Add someone" />
        </SelectTrigger>
        <SelectContent>
          {available.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {[p.first_name, p.last_name].filter(Boolean).join(" ") || p.email || p.id.slice(0, 8)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={role} onValueChange={(v) => setRole(v as "leader" | "member")}>
        <SelectTrigger className="h-8 w-[120px] text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="member">Member</SelectItem>
          <SelectItem value="leader">Leader</SelectItem>
        </SelectContent>
      </Select>
      <Button
        variant="outline"
        size="sm"
        disabled={!personId}
        onClick={async () => {
          try {
            await onAdd(personId, role);
            setPersonId("");
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not add them");
          }
        }}
      >
        Add
      </Button>
    </div>
  );
}
