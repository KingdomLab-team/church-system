import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { myPendingChildLinks, decideChildLink } from "@/utils/child-links.functions";
import { Button } from "@/components/ui/button";
import { Baby, Check, X } from "lucide-react";
import { toast } from "sonner";

export function ChildLinkRequests() {
  const fetchPending = useServerFn(myPendingChildLinks);
  const decide = useServerFn(decideChildLink);
  const [data, setData] = useState<Awaited<ReturnType<typeof myPendingChildLinks>> | null>(null);

  async function load() {
    const res = await fetchPending();
    setData(res);
  }
  useEffect(() => {
    void load();
  }, []);

  async function act(args: { link_id?: string; request_id?: string }, approve: boolean) {
    const r = await decide({ data: { ...args, approve } });
    if (!r.ok) {
      toast.error("Could not update");
      return;
    }
    toast.success(approve ? "Confirmed" : "Declined");
    void load();
  }

  if (!data) return null;
  const total = data.links.length + data.requests.length;
  if (total === 0) return null;

  const childName = (id: string) => {
    const c = data.children.find((x) => x.id === id);
    return c ? `${c.first_name} ${c.last_name}` : "a child";
  };
  const profName = (id: string) => {
    const p = data.profiles.find((x) => x.id === id);
    return p ? `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() : "Someone";
  };

  return (
    <section className="mt-10 rounded-xl border border-gold/30 bg-gold/5 p-5">
      <div className="flex items-center gap-2">
        <Baby className="h-5 w-5 text-gold" />
        <h2 className="font-display text-xl text-primary">Confirm child link ({total})</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Someone added a child and is asking you to confirm that you are also a parent or guardian.
      </p>
      <ul className="mt-3 space-y-2">
        {data.links.map((l) => (
          <li
            key={l.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background p-3 text-sm"
          >
            <div>
              <strong>{childName(l.child_id)}</strong> — added by{" "}
              {l.requested_by ? profName(l.requested_by) : "your household"}
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => act({ link_id: l.id }, true)}>
                <Check className="mr-1 h-3 w-3" /> Yes, I'm a parent
              </Button>
              <Button size="sm" variant="ghost" onClick={() => act({ link_id: l.id }, false)}>
                <X className="mr-1 h-3 w-3" /> No
              </Button>
            </div>
          </li>
        ))}
        {data.requests.map((r) => (
          <li
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-background p-3 text-sm"
          >
            <div>
              <strong>{childName(r.child_id)}</strong> — invitation from {profName(r.requester_id)}
              {r.relationship ? ` (${r.relationship})` : ""}
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => act({ request_id: r.id }, true)}>
                <Check className="mr-1 h-3 w-3" /> Confirm
              </Button>
              <Button size="sm" variant="ghost" onClick={() => act({ request_id: r.id }, false)}>
                <X className="mr-1 h-3 w-3" /> Decline
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
