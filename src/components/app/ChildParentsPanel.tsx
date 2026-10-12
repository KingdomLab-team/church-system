import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  listChildParents,
  suggestParentLinks,
  requestChildLink,
  removeChildParent,
} from "@/utils/child-links.functions";
import { UserPlus, Trash, Mail } from "lucide-react";
import { toast } from "sonner";
import { isLikelyEmail, EMAIL_ERROR } from "@/lib/validation/email";

export function ChildParentsPanel({ childId }: { childId: string }) {
  const list = useServerFn(listChildParents);
  const suggest = useServerFn(suggestParentLinks);
  const request = useServerFn(requestChildLink);
  const remove = useServerFn(removeChildParent);

  const [data, setData] = useState<Awaited<ReturnType<typeof listChildParents>> | null>(null);
  const [sugs, setSugs] = useState<Awaited<ReturnType<typeof suggestParentLinks>> | null>(null);
  const [email, setEmail] = useState("");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [rel, setRel] = useState("");
  const [showInvite, setShowInvite] = useState(false);

  async function load() {
    const [a, b] = await Promise.all([
      list({ data: { child_id: childId } }),
      suggest({ data: { child_id: childId } }),
    ]);
    setData(a);
    setSugs(b);
  }
  useEffect(() => {
    void load();
  }, [childId]);

  async function addExisting(profileId: string) {
    const r = await request({ data: { child_id: childId, target_profile_id: profileId } });
    if (!r.ok) {
      toast.error("Could not link");
      return;
    }
    toast.success("Link requested");
    void load();
  }
  async function sendInvite() {
    if (!email) return;
    if (!isLikelyEmail(email)) {
      toast.error(EMAIL_ERROR);
      return;
    }
    const r = await request({
      data: {
        child_id: childId,
        target_email: email,
        target_first_name: first,
        target_last_name: last,
        relationship: rel,
      },
    });
    if (!r.ok) {
      toast.error("Could not send");
      return;
    }
    toast.success(r.mode === "linked" ? "Linked" : "Invitation sent");
    setEmail("");
    setFirst("");
    setLast("");
    setRel("");
    setShowInvite(false);
    void load();
  }
  async function rm(linkId: string) {
    if (!confirm("Remove this parent link?")) return;
    const r = await remove({ data: { link_id: linkId } });
    if (!r.ok) {
      toast.error("Could not remove");
      return;
    }
    void load();
  }

  if (!data?.ok) return null;
  const profName = (id: string) => {
    const p = data.profiles.find((x) => x.id === id);
    return p ? `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || p.email || "—" : "—";
  };

  return (
    <div className="mt-3 rounded-md border border-border bg-accent/10 p-3">
      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Parents &amp; Guardians
      </div>
      <ul className="mt-2 space-y-1.5">
        {data.links.map((l) => (
          <li key={l.id} className="flex items-center justify-between text-sm">
            <span>
              {profName(l.parent_id)}
              {l.relationship ? (
                <span className="text-muted-foreground"> · {l.relationship}</span>
              ) : null}
              <span
                className={`ml-2 rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${l.status === "confirmed" ? "bg-emerald-500/15 text-emerald-700" : "bg-amber-500/15 text-amber-700"}`}
              >
                {l.status}
              </span>
            </span>
            <Button variant="ghost" size="icon" onClick={() => rm(l.id)}>
              <Trash className="h-3.5 w-3.5" />
            </Button>
          </li>
        ))}
        {data.links.length === 0 && (
          <li className="text-xs text-muted-foreground">No parents linked yet.</li>
        )}
      </ul>

      {sugs?.ok && sugs.suggestions.length > 0 && (
        <div className="mt-3">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
            Suggested (same household / address)
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {sugs.suggestions.map((p) => (
              <button
                key={p.id}
                onClick={() => addExisting(p.id)}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-1 text-xs hover:border-gold"
              >
                <UserPlus className="h-3 w-3" /> {p.first_name} {p.last_name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3">
        {!showInvite ? (
          <Button size="sm" variant="outline" onClick={() => setShowInvite(true)}>
            <Mail className="mr-1 h-3 w-3" /> Invite another parent by email
          </Button>
        ) : (
          <div className="grid gap-2 md:grid-cols-2">
            <Input
              placeholder="First name"
              value={first}
              onChange={(e) => setFirst(e.target.value)}
            />
            <Input placeholder="Last name" value={last} onChange={(e) => setLast(e.target.value)} />
            <Input
              className="md:col-span-2"
              placeholder="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Input
              className="md:col-span-2"
              placeholder="Relationship (e.g. mom, dad, guardian)"
              value={rel}
              onChange={(e) => setRel(e.target.value)}
            />
            <div className="flex gap-2 md:col-span-2">
              <Button size="sm" onClick={sendInvite}>
                Send invitation
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowInvite(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
