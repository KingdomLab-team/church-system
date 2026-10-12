import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  CheckCircle2,
  AlertTriangle,
  Loader2,
  PlugZap,
  RefreshCw,
  Square,
  Unplug,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { IMPORT_KIND_LABELS } from "@/lib/pco-import";
import {
  API_IMPORT_KINDS,
  API_KIND_PRODUCT,
  identityMapping,
  type ApiImportKind,
} from "@/lib/pco-api";
import {
  connectPco,
  disconnectPco,
  fetchPcoPage,
  getPcoConnection,
  testPcoConnection,
  type PcoPageResult,
} from "@/utils/pco-api.functions";
import { runImport, startImportRun } from "@/utils/pco-import.functions";

type ProductCheck = { product: string; ok: boolean; count: number | null; message?: string };
type Check = { ok: boolean; organization: string | null; error?: string; products: ProductCheck[] };

type KindState = {
  status: "pending" | "running" | "done" | "skipped" | "error" | "stopped";
  fetched: number;
  total: number | null;
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  message?: string;
};

const EMPTY: KindState = {
  status: "pending",
  fetched: 0,
  total: null,
  created: 0,
  updated: 0,
  skipped: 0,
  errors: 0,
};

const FILE_NAME = "Planning Center (API)";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function PcoApiMigrationCard({ onRunsChanged }: { onRunsChanged: () => void }) {
  const queryClient = useQueryClient();
  const getConnection = useServerFn(getPcoConnection);
  const connect = useServerFn(connectPco);
  const test = useServerFn(testPcoConnection);
  const disconnect = useServerFn(disconnectPco);
  const fetchPage = useServerFn(fetchPcoPage);
  const startRun = useServerFn(startImportRun);
  const run = useServerFn(runImport);

  const connection = useQuery({
    queryKey: ["admin", "import", "pco-connection"],
    queryFn: () => getConnection(),
  });

  const [appId, setAppId] = useState("");
  const [secret, setSecret] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Record<ApiImportKind, KindState> | null>(null);
  const stopRef = useRef(false);

  const connected = connection.data?.connected ?? false;

  async function onConnect() {
    setBusy(true);
    try {
      const r = await connect({ data: { appId, secret } });
      setCheck(r);
      if (r.ok) {
        setAppId("");
        setSecret("");
        toast.success(`Connected to ${r.organization ?? "Planning Center"}`);
        void queryClient.invalidateQueries({ queryKey: ["admin", "import", "pco-connection"] });
      } else {
        toast.error(r.error ?? "Planning Center did not accept that token");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not connect");
    } finally {
      setBusy(false);
    }
  }

  async function onTest() {
    setBusy(true);
    try {
      const r = await test();
      setCheck(r);
      if (!r.ok) toast.error(r.error ?? "Connection failed");
      return r;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Connection failed");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function onDisconnect() {
    if (
      !confirm(
        "Remove the Planning Center token from this app? Imported records stay. Also delete the token in Planning Center when you are finished migrating.",
      )
    )
      return;
    await disconnect();
    setCheck(null);
    setProgress(null);
    void queryClient.invalidateQueries({ queryKey: ["admin", "import", "pco-connection"] });
  }

  async function onMigrate() {
    const c = await onTest();
    if (!c?.ok) return;
    const access = new Map(c.products.map((p) => [p.product, p]));
    const state = Object.fromEntries(API_IMPORT_KINDS.map((k) => [k, { ...EMPTY }])) as Record<
      ApiImportKind,
      KindState
    >;
    const update = (k: ApiImportKind, patch: Partial<KindState>) => {
      state[k] = { ...state[k], ...patch };
      setProgress({ ...state });
    };
    setProgress({ ...state });
    stopRef.current = false;
    setRunning(true);
    try {
      for (const kind of API_IMPORT_KINDS) {
        if (stopRef.current) {
          update(kind, { status: "stopped" });
          continue;
        }
        const product = access.get(API_KIND_PRODUCT[kind]);
        if (!product?.ok) {
          update(kind, {
            status: "skipped",
            message: product?.message ?? "No access to this area",
          });
          continue;
        }
        update(kind, { status: "running" });
        const { runId } = await startRun({ data: { kind, fileName: FILE_NAME } });
        let cursor: Extract<PcoPageResult, { status: "ok" }>["next"] = null;
        let rowOffset = 0;
        let first = true;
        while (first || cursor) {
          first = false;
          if (stopRef.current) {
            update(kind, { status: "stopped" });
            break;
          }
          const page = await fetchPage({ data: { kind, cursor } });
          if (page.status === "retry") {
            await sleep(page.retryAfterMs);
            cursor = page.next;
            first = true; // retry the same cursor even when it is the first page
            continue;
          }
          if (page.status === "error") {
            update(kind, { status: "error", message: page.message });
            break;
          }
          if (page.rows.length || page.skipped.length) {
            const r = await run({
              data: {
                kind,
                rows: page.rows,
                mapping: identityMapping(kind),
                fileName: FILE_NAME,
                amountsInCents: kind === "giving",
                runId,
                rowOffset,
                upstreamSkipped: page.skipped,
              },
            });
            update(kind, {
              created: state[kind].created + r.created,
              updated: state[kind].updated + r.updated,
              skipped: state[kind].skipped + r.skipped,
              errors: state[kind].errors + r.errors.length,
            });
          }
          rowOffset += page.rows.length;
          update(kind, {
            fetched: state[kind].fetched + page.fetched,
            total: page.total ?? state[kind].total,
          });
          cursor = page.next;
        }
        if (state[kind].status === "running") update(kind, { status: "done" });
        onRunsChanged();
      }
      if (!stopRef.current) toast.success("Planning Center migration finished");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Migration stopped with an error");
    } finally {
      setRunning(false);
      onRunsChanged();
    }
  }

  const finished = progress && !running;

  return (
    <div className="rounded-xl border border-gold/40 bg-card p-5">
      <div className="flex items-center gap-2 font-display text-lg text-primary">
        <Zap className="h-5 w-5 text-gold" /> Migrate automatically
      </div>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
        Connect your Planning Center account and bring over people, households, groups, giving
        history and check-ins in one go. No exports. Safe to re-run as often as you like while you
        use both systems: records update, nothing duplicates.
      </p>

      {connection.isLoading ? (
        <Loader2 className="mt-4 h-5 w-5 animate-spin text-muted-foreground" />
      ) : !connected ? (
        <div className="mt-4 space-y-4">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>
              Sign in to Planning Center as someone who can see People, Groups, Giving and
              Check-Ins, then open{" "}
              <a
                className="text-primary underline"
                href="https://api.planningcenteronline.com/oauth/applications"
                target="_blank"
                rel="noreferrer"
              >
                api.planningcenteronline.com/oauth/applications
              </a>
              .
            </li>
            <li>
              Under <strong>Personal Access Tokens</strong>, choose{" "}
              <strong>New Personal Access Token</strong>, name it after this app, and submit.
            </li>
            <li>Copy the Application ID and Secret into the boxes below.</li>
          </ol>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="pco-app-id">Application ID</Label>
              <Input
                id="pco-app-id"
                autoComplete="off"
                value={appId}
                onChange={(e) => setAppId(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="pco-secret">Secret</Label>
              <Input
                id="pco-secret"
                type="password"
                autoComplete="off"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
              />
            </div>
          </div>
          <Button onClick={onConnect} disabled={busy || !appId.trim() || !secret.trim()}>
            {busy ? (
              <Loader2 className="mr-1 h-4 w-4 animate-spin" />
            ) : (
              <PlugZap className="mr-1 h-4 w-4" />
            )}
            Connect
          </Button>
          <p className="text-xs text-muted-foreground">
            The token is stored with your other integration keys and is never shown in a browser
            again. Delete it in Planning Center once you have moved over.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            Connected{check?.organization ? ` to ${check.organization}` : ""} (token{" "}
            {connection.data?.appIdHint})
          </div>

          {check?.ok && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {check.products.map((p) => (
                <div
                  key={p.product}
                  className="rounded-md border border-border bg-background p-3 text-sm"
                >
                  <div className="font-medium">{p.product}</div>
                  {p.ok ? (
                    <div className="text-muted-foreground">
                      {p.count === null ? "Ready" : `${p.count.toLocaleString()} records`}
                    </div>
                  ) : (
                    <div className="text-xs text-destructive">{p.message}</div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {running ? (
              <Button
                variant="outline"
                onClick={() => {
                  stopRef.current = true;
                }}
              >
                <Square className="mr-1 h-4 w-4" /> Stop after this page
              </Button>
            ) : (
              <Button onClick={onMigrate} disabled={busy}>
                {finished ? (
                  <RefreshCw className="mr-1 h-4 w-4" />
                ) : (
                  <Zap className="mr-1 h-4 w-4" />
                )}
                {finished ? "Re-sync now" : "Migrate everything"}
              </Button>
            )}
            <Button variant="outline" onClick={onTest} disabled={busy || running}>
              Test connection
            </Button>
            <Button variant="ghost" onClick={onDisconnect} disabled={busy || running}>
              <Unplug className="mr-1 h-4 w-4" /> Disconnect
            </Button>
          </div>

          {progress && (
            <div className="space-y-3">
              {API_IMPORT_KINDS.map((k) => (
                <KindProgress key={k} kind={k} s={progress[k]} />
              ))}
              {finished && (
                <p className="text-xs text-muted-foreground">
                  Error reports for each area are under <strong>Previous imports</strong> below.
                  Group members who have not created an app account yet are listed there; press{" "}
                  <strong>Re-sync now</strong> after your launch week to add them.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function KindProgress({ kind, s }: { kind: ApiImportKind; s: KindState }) {
  const label = kind === "people" ? "People and households" : IMPORT_KIND_LABELS[kind];
  const pct =
    s.status === "done"
      ? 100
      : s.total
        ? Math.min(100, Math.round((s.fetched / s.total) * 100))
        : s.status === "running"
          ? 5
          : 0;
  return (
    <div className="rounded-md border border-border bg-background p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {s.status === "running" && <Loader2 className="h-4 w-4 animate-spin text-gold" />}
        {s.status === "done" && <CheckCircle2 className="h-4 w-4 text-primary" />}
        {(s.status === "error" || s.status === "skipped") && (
          <AlertTriangle className="h-4 w-4 text-destructive" />
        )}
        <span className="font-medium">{label}</span>
        <span className="ml-auto text-xs text-muted-foreground">
          {s.status === "pending" && "Waiting"}
          {s.status === "stopped" && "Stopped"}
          {s.status === "skipped" && "Skipped"}
          {(s.status === "running" || s.status === "done" || s.status === "error") &&
            `${s.created} created · ${s.updated} updated · ${s.skipped} skipped · ${s.errors} errors`}
        </span>
      </div>
      {(s.status === "running" || s.status === "done") && <Progress className="mt-2" value={pct} />}
      {s.message && <div className="mt-1 text-xs text-destructive">{s.message}</div>}
    </div>
  );
}
