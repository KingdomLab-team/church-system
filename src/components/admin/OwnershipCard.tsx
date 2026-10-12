import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  GitBranch,
  KeyRound,
  Package,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { schedulerIsHealthy } from "@/lib/scheduler";
import { shortCommit } from "@/lib/version";
import { community } from "@/config/community";
import {
  getInstanceHealth,
  markHandedOver,
  rotateIntegrationSecrets,
} from "@/utils/ownership.functions";

/**
 * Admin → Settings → Ownership: the version stamp, instance health, the
 * handoff checklist and the owner-only "rotate integration secrets" flow.
 * Church-facing and generic: nothing here knows about any other install.
 */
export function OwnershipCard({ isOwner }: { isOwner: boolean }) {
  const queryClient = useQueryClient();
  const rotate = useServerFn(rotateIntegrationSecrets);
  const handover = useServerFn(markHandedOver);
  const q = useQuery({ queryKey: ["admin", "ownership"], queryFn: () => getInstanceHealth() });
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [regenPush, setRegenPush] = useState(false);
  const [busy, setBusy] = useState(false);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "ownership"] });

  const h = q.data;
  const configured = (h?.secrets ?? []).filter((s) => s.configured);
  const pushConfigured = configured.some((s) => s.key === "push.vapid_private_key");
  const chosen = Object.entries(selected)
    .filter(([, v]) => v)
    .map(([k]) => k);
  const healthy = h ? schedulerIsHealthy(h.schedulerLastRunAt, new Date()) : false;

  async function onRotate() {
    if (chosen.length === 0 && !regenPush) return;
    if (
      !confirm(
        `Clear ${chosen.length} credential(s)${regenPush ? " and regenerate push keys (every phone must re-enable push)" : ""}? The integrations stop working until new keys are entered.`,
      )
    )
      return;
    setBusy(true);
    try {
      const r = await rotate({
        data: {
          keys: chosen,
          regeneratePush: regenPush,
        },
      });
      toast.success(
        `Cleared ${r.cleared} credential(s)${r.pushRotated ? `, regenerated push keys (${r.subscriptionsDropped} device subscriptions dropped)` : ""}`,
      );
      setSelected({});
      setRegenPush(false);
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not rotate");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* The front door for a church that now runs this itself. Deliberately
          the first thing on the Ownership tab. */}
      <div className="rounded-xl border border-primary/30 bg-primary/5 p-6">
        <h2 className="flex items-center gap-2 font-display text-xl text-primary">
          <BookOpen className="h-5 w-5" /> Start here: owning this platform
        </h2>
        <p className="mt-2 max-w-2xl text-sm">
          <a
            href={`${community.docsUrl.replace(/#readme$/, "")}/blob/main/docs/OWNING_THIS_PLATFORM.md`}
            target="_blank"
            rel="noreferrer"
            className="underline"
          >
            <code>docs/OWNING_THIS_PLATFORM.md</code>
          </a>{" "}
          in this project is the single page for a church that owns its installation: the first-week
          checks, the weekly and monthly routine, what runs where, what to do when something breaks,
          and links to every other guide in the order you will need them. Written for a church's own
          tech person, not for a developer.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Before anything else, open the <strong>Diagnostics</strong> tab. It checks everything this
          site depends on and says, in plain words, what to do about anything that is wrong.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="flex items-center gap-2 font-display text-xl text-primary">
          <Package className="h-5 w-5" /> This installation
        </h2>
        {h ? (
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs uppercase tracking-wider text-muted-foreground">
                Template version
              </dt>
              <dd className="font-mono text-base">{h.version.template_version}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-muted-foreground">Build</dt>
              <dd className="font-mono text-base">
                <GitBranch className="mr-1 inline h-3.5 w-3.5" />
                {shortCommit(h.version.commit)}
                {h.version.built_at && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    {new Date(h.version.built_at).toLocaleString()}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-muted-foreground">Scheduler</dt>
              <dd className={healthy ? "text-primary" : "text-amber-700 dark:text-amber-300"}>
                {healthy ? (
                  <CheckCircle2 className="mr-1 inline h-4 w-4" />
                ) : (
                  <AlertTriangle className="mr-1 inline h-4 w-4" />
                )}
                {h.schedulerLastRunAt
                  ? `last ran ${new Date(h.schedulerLastRunAt).toLocaleString()}`
                  : "never run"}
                {h.deadJobs > 0 && ` · ${h.deadJobs} failed job(s)`}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-muted-foreground">
                Integrations configured
              </dt>
              <dd>
                {Array.from(new Set(configured.map((s) => s.integration))).join(", ") || "none"}
              </dd>
            </div>
          </dl>
        ) : (
          <div className="mt-3 text-sm text-muted-foreground">Loading…</div>
        )}
        <p className="mt-4 text-xs text-muted-foreground">
          To check for template updates, run <code>npm run update:check</code> in the project, or
          compare this build with <code>/api/version</code> on other installs. See{" "}
          <code>docs/UPDATING.md</code>.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="flex items-center gap-2 font-display text-xl text-primary">
          <ShieldCheck className="h-5 w-5" /> Handoff checklist
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          When this installation changes hands (to the church, or to a new administrator), work
          through these. Details in <code>docs/HANDOFF.md</code>.
        </p>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm">
          <li>
            Make the new owner a super admin under Settings → Roles, then remove the old owner's
            roles.
          </li>
          <li>
            <strong>Rotate integration secrets</strong> below: every database backup taken before
            today contains the old keys.
          </li>
          <li>
            Rotate the Supabase service-role key and update it in the hosting environment (Vercel)
            and the cron jobs (email queue and scheduler).
          </li>
          <li>Hand over the hosting, domain and Supabase project ownership in their dashboards.</li>
          <li>
            Take a fresh backup with <code>npm run backup</code> and store the passphrase with the
            new owner.
          </li>
        </ol>
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          {h?.handedOverAt ? (
            <span className="text-muted-foreground">
              Handed over {new Date(h.handedOverAt).toLocaleString()}.
            </span>
          ) : (
            <span className="text-muted-foreground">Not marked as handed over.</span>
          )}
          {isOwner && (
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                try {
                  await handover();
                  toast.success("Marked as handed over");
                  refresh();
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Could not save");
                }
              }}
            >
              Mark as handed over today
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-6">
        <h2 className="flex items-center gap-2 font-display text-xl text-primary">
          <KeyRound className="h-5 w-5" /> Rotate integration secrets
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Clears the selected credentials so they must be entered again under Settings →
          Integrations (the integration stops until then). Required at every handoff because a
          database dump contains these values.
          {h?.secretsRotatedAt && (
            <> Last rotated {new Date(h.secretsRotatedAt).toLocaleString()}.</>
          )}
        </p>
        {!isOwner ? (
          <p className="mt-3 text-sm text-amber-700 dark:text-amber-300">
            Only the owner (super admin) can rotate secrets.
          </p>
        ) : (
          <>
            <ul className="mt-4 divide-y divide-border rounded-md border border-border">
              {(h?.secrets ?? [])
                .filter((s) => !s.key.startsWith("push.") && s.key !== "app.vapid_public_key")
                .map((s) => (
                  <li key={s.key} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      disabled={!s.configured}
                      checked={Boolean(selected[s.key])}
                      onChange={(e) => setSelected({ ...selected, [s.key]: e.target.checked })}
                      aria-label={`Clear ${s.label}`}
                    />
                    <span
                      className={`inline-block h-2 w-2 rounded-full ${s.configured ? "bg-green-500" : "bg-muted"}`}
                      aria-hidden
                    />
                    <span className="flex-1">
                      {s.label}{" "}
                      <span className="text-xs text-muted-foreground">
                        ({s.integration}
                        {s.sensitive ? ", secret" : ""})
                      </span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {s.configured ? "set" : "not set"}
                    </span>
                  </li>
                ))}
              <li className="flex items-center gap-3 px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  disabled={!pushConfigured}
                  checked={regenPush}
                  onChange={(e) => setRegenPush(e.target.checked)}
                  aria-label="Regenerate push keys"
                />
                <span
                  className={`inline-block h-2 w-2 rounded-full ${pushConfigured ? "bg-green-500" : "bg-muted"}`}
                  aria-hidden
                />
                <span className="flex-1">
                  Regenerate push (VAPID) keys{" "}
                  <span className="text-xs text-muted-foreground">
                    (every phone must re-enable notifications)
                  </span>
                </span>
              </li>
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const all: Record<string, boolean> = {};
                  for (const s of configured)
                    if (!s.key.startsWith("push.") && s.key !== "app.vapid_public_key")
                      all[s.key] = true;
                  setSelected(all);
                  setRegenPush(pushConfigured);
                }}
              >
                Select everything that is set
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={onRotate}
                disabled={busy || (chosen.length === 0 && !regenPush)}
              >
                <RefreshCw className="mr-1 h-3.5 w-3.5" />{" "}
                {busy ? "Clearing…" : "Clear selected and re-prompt"}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
