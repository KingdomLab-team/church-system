import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { HelpTip } from "./HelpTip";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";
import { X, Search, UserPlus, UserCog, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useServerFn } from "@tanstack/react-start";
import { inviteUser } from "@/utils/invites.functions";
import { beginImpersonation } from "@/lib/impersonation";

type Role = "admin" | "leader" | "member" | "superadmin" | "editor";
const ROLES: Role[] = ["admin", "leader", "editor", "member"];

interface Profile {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
}

interface RoleRow {
  user_id: string;
  role: Role;
}

const roleColor: Record<Role, string> = {
  superadmin: "bg-destructive text-destructive-foreground",
  admin: "bg-primary text-primary-foreground",
  leader: "bg-gold text-gold-foreground",
  editor: "bg-accent text-accent-foreground",
  member: "bg-muted text-muted-foreground",
};

export function RoleManager() {
  const { user, isAdmin, isSuperadmin } = useAuth();
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    email: "",
    first_name: "",
    last_name: "",
    role: "member" as Role,
  });
  const [inviting, setInviting] = useState(false);
  const inviteFn = useServerFn(inviteUser);

  useEffect(() => {
    if (!isAdmin) return;
    void load();
  }, [isAdmin]);

  async function sendInvite() {
    if (!inviteForm.email || !inviteForm.first_name || !inviteForm.last_name) {
      toast.error("First name, last name, and email are required");
      return;
    }
    if (!isLikelyEmail(inviteForm.email)) {
      toast.error(EMAIL_ERROR);
      return;
    }
    setInviting(true);
    try {
      await inviteFn({ data: inviteForm });
      toast.success(`Invitation sent to ${inviteForm.email}`);
      setInviteOpen(false);
      setInviteForm({ email: "", first_name: "", last_name: "", role: "member" });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Invite failed");
    } finally {
      setInviting(false);
    }
  }

  async function load() {
    setLoading(true);
    const [p, r] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, email, first_name, last_name")
        .order("created_at", { ascending: false }),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    if (p.error) toast.error("Could not load profiles", { description: p.error.message });
    if (r.error) toast.error("Could not load roles", { description: r.error.message });
    setProfiles((p.data as Profile[]) ?? []);
    setRoles((r.data as RoleRow[]) ?? []);
    setLoading(false);
  }

  const rolesByUser = useMemo(() => {
    const m = new Map<string, Role[]>();
    for (const row of roles) {
      const arr = m.get(row.user_id) ?? [];
      arr.push(row.role);
      m.set(row.user_id, arr);
    }
    return m;
  }, [roles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => {
      const name = `${p.first_name ?? ""} ${p.last_name ?? ""}`.toLowerCase();
      return name.includes(q) || (p.email ?? "").toLowerCase().includes(q);
    });
  }, [profiles, search]);

  async function addRole(userId: string, role: Role) {
    if (rolesByUser.get(userId)?.includes(role)) return;
    setBusy(userId);
    const { error } = await supabase.from("user_roles").insert({ user_id: userId, role });
    setBusy(null);
    if (error) {
      toast.error("Could not add role", { description: error.message });
      return;
    }
    setRoles((r) => [...r, { user_id: userId, role }]);
    toast.success(`Added ${role} role`);
  }

  async function removeRole(userId: string, role: Role) {
    if (userId === user?.id && role === "admin") {
      toast.error("You can't remove your own admin role");
      return;
    }
    if (role === "superadmin" && !isSuperadmin) {
      toast.error("Only a superadmin can remove the superadmin role");
      return;
    }
    setBusy(userId);
    const { error } = await supabase
      .from("user_roles")
      .delete()
      .eq("user_id", userId)
      .eq("role", role);
    setBusy(null);
    if (error) {
      toast.error("Could not remove role", { description: error.message });
      return;
    }
    setRoles((r) => r.filter((x) => !(x.user_id === userId && x.role === role)));
    toast.success(`Removed ${role} role`);
  }

  if (!isAdmin) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-muted-foreground">
          Only administrators can manage roles.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl text-primary">Role Management</CardTitle>
        <p className="text-sm text-muted-foreground">
          Assign admin, leader, editor, or member roles. Admins manage settings and all data;
          leaders manage CRM and ministry tools; editors manage public site content only (church
          info, homepage, About, events, sermons, ministries, staff); members can access the portal.
        </p>
      </CardHeader>
      <CardContent>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative max-w-sm flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name or email"
              className="pl-9"
            />
          </div>
          <Button onClick={() => setInviteOpen(true)} variant="hero" size="sm">
            <UserPlus className="h-4 w-4" /> Invite by email
          </Button>
        </div>

        {loading ? (
          <div className="py-8 text-center text-sm text-muted-foreground">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">No users found.</div>
        ) : (
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Email</th>
                  <th className="px-4 py-2 font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      Roles
                      <HelpTip label="About the superadmin role">
                        One role is not in the list above: <strong>superadmin</strong>, the owner.
                        Only an owner can see and edit the third-party keys on the Integrations tab,
                        generate push keys, or remove another owner. Claimed once when the site is
                        first set up. Keep at least one, or nobody can reach those screens again.
                      </HelpTip>
                    </span>
                  </th>
                  <th className="px-4 py-2 font-medium">Add role</th>
                  {isSuperadmin && <th className="px-4 py-2 font-medium">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => {
                  const userRoles = rolesByUser.get(p.id) ?? [];
                  const isMe = p.id === user?.id;
                  const available = ROLES.filter((r) => !userRoles.includes(r));
                  const fullName = [p.first_name, p.last_name].filter(Boolean).join(" ") || "—";
                  return (
                    <tr key={p.id} className="border-t border-border">
                      <td className="px-4 py-3">
                        {fullName}
                        {isMe && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{p.email ?? "—"}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {userRoles.length === 0 && (
                            <span className="text-xs text-muted-foreground">none</span>
                          )}
                          {userRoles.map((r) => (
                            <Badge key={r} className={`${roleColor[r]} gap-1 capitalize`}>
                              {r}
                              <button
                                onClick={() => removeRole(p.id, r)}
                                disabled={busy === p.id}
                                className="ml-0.5 rounded hover:bg-black/10"
                                aria-label={`Remove ${r} role`}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {available.length === 0 ? (
                          <span className="text-xs text-muted-foreground">all assigned</span>
                        ) : (
                          <Select
                            disabled={busy === p.id}
                            onValueChange={(v) => addRole(p.id, v as Role)}
                          >
                            <SelectTrigger className="h-8 w-32">
                              <SelectValue placeholder="Add…" />
                            </SelectTrigger>
                            <SelectContent>
                              {available.map((r) => (
                                <SelectItem key={r} value={r} className="capitalize">
                                  {r}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </td>
                      {isSuperadmin && (
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            {!isMe && !userRoles.includes("superadmin") && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy === p.id}
                                onClick={async () => {
                                  if (
                                    !confirm(
                                      `Make ${fullName} an owner (superadmin)? They will have full control of this instance, including managing other owners. Use this to hand the church its own owner account.`,
                                    )
                                  )
                                    return;
                                  setBusy(p.id);
                                  // Owners need admin too for the full console.
                                  const { error } = await supabase.from("user_roles").upsert(
                                    [
                                      { user_id: p.id, role: "superadmin" as Role },
                                      { user_id: p.id, role: "admin" as Role },
                                    ],
                                    { onConflict: "user_id,role", ignoreDuplicates: true },
                                  );
                                  setBusy(null);
                                  if (error) {
                                    toast.error("Could not grant owner access", {
                                      description: error.message,
                                    });
                                    return;
                                  }
                                  setRoles((r) => {
                                    const next = [...r];
                                    for (const role of ["superadmin", "admin"] as Role[]) {
                                      if (
                                        !next.some((x) => x.user_id === p.id && x.role === role)
                                      ) {
                                        next.push({ user_id: p.id, role });
                                      }
                                    }
                                    return next;
                                  });
                                  toast.success(`${fullName} is now an owner`);
                                }}
                              >
                                <ShieldCheck className="h-3.5 w-3.5" />
                                Make owner
                              </Button>
                            )}
                            {!isMe && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={async () => {
                                  if (
                                    !confirm(
                                      `Sign in as ${fullName}? You will see the site exactly as they do until you click "Exit impersonation". This action is logged.`,
                                    )
                                  )
                                    return;
                                  try {
                                    await beginImpersonation(p.id);
                                  } catch (e) {
                                    toast.error(
                                      e instanceof Error ? e.message : "Could not impersonate",
                                    );
                                  }
                                }}
                              >
                                <UserCog className="h-3.5 w-3.5" />
                                Impersonate
                              </Button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            Refresh
          </Button>
        </div>
      </CardContent>

      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Invite a new user</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              They'll get an email invitation to set a password and join the portal.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>First name</Label>
                <Input
                  value={inviteForm.first_name}
                  onChange={(e) => setInviteForm({ ...inviteForm, first_name: e.target.value })}
                />
              </div>
              <div>
                <Label>Last name</Label>
                <Input
                  value={inviteForm.last_name}
                  onChange={(e) => setInviteForm({ ...inviteForm, last_name: e.target.value })}
                />
              </div>
            </div>
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={inviteForm.email}
                onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
              />
            </div>
            <div>
              <Label>Role</Label>
              <Select
                value={inviteForm.role}
                onValueChange={(v) => setInviteForm({ ...inviteForm, role: v as Role })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLES.map((r) => (
                    <SelectItem key={r} value={r} className="capitalize">
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setInviteOpen(false)} disabled={inviting}>
              Cancel
            </Button>
            <Button onClick={sendInvite} disabled={inviting}>
              {inviting ? "Sending…" : "Send invitation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
