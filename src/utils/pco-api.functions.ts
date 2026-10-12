// One-click Planning Center migration: server side. The church pastes a
// Personal Access Token (App ID + Secret), stored under the owner-only
// `pco.*` settings keys. The browser drives the migration one page at a
// time: fetchPcoPage makes one Planning Center request (never a long-running
// function, so serverless timeouts don't matter) and returns rows in the CSV
// importer's shape; the browser then hands them to runImport.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "./admin.server";
import {
  API_FIRST_PAGE,
  API_IMPORT_KINDS,
  API_KIND_PRODUCT,
  PCO_API_BASE,
  groupIdsOf,
  groupMembershipsUrl,
  isPcoApiUrl,
  mapCheckinsPage,
  mapDonationsPage,
  mapFundsPage,
  mapGroupsPage,
  mapMembershipsPage,
  mapPeoplePage,
  pcoErrorMessage,
  type JsonApiPage,
  type MappedPage,
} from "@/lib/pco-api";

const KEY_APP_ID = "pco.app_id";
const KEY_SECRET = "pco.secret";

async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  if (!(data ?? []).some((r) => r.role === "admin")) throw new Error("Only admins can import");
}

interface Creds {
  appId: string;
  secret: string;
}

async function loadCreds(): Promise<Creds | null> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("key, value")
    .in("key", [KEY_APP_ID, KEY_SECRET]);
  const m: Record<string, string> = {};
  for (const r of data ?? []) m[r.key] = (r.value ?? "").trim();
  if (!m[KEY_APP_ID] || !m[KEY_SECRET]) return null;
  return { appId: m[KEY_APP_ID], secret: m[KEY_SECRET] };
}

type PcoResult =
  | { ok: true; page: JsonApiPage }
  | { ok: false; status: number; retryAfterMs?: number };

async function pcoGet(url: string, creds: Creds): Promise<PcoResult> {
  if (!isPcoApiUrl(url)) throw new Error("Refusing to send Planning Center credentials elsewhere");
  const auth = btoa(`${creds.appId}:${creds.secret}`);
  const res = await fetch(url, {
    headers: { Authorization: `Basic ${auth}`, Accept: "application/json" },
  });
  if (res.status === 429) {
    const retry = Number(res.headers.get("retry-after"));
    return {
      ok: false,
      status: 429,
      retryAfterMs: Number.isFinite(retry) && retry > 0 ? retry * 1000 : 5000,
    };
  }
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, page: (await res.json()) as JsonApiPage };
}

// ---------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------
type ProductCheck = { product: string; ok: boolean; count: number | null; message?: string };

async function checkConnection(creds: Creds): Promise<{
  ok: boolean;
  organization: string | null;
  error?: string;
  products: ProductCheck[];
}> {
  const org = await pcoGet(`${PCO_API_BASE}/people/v2`, creds);
  if (!org.ok) {
    return {
      ok: false,
      organization: null,
      error: pcoErrorMessage(org.status, "People"),
      products: [],
    };
  }
  const orgData = Array.isArray(org.page.data) ? org.page.data[0] : org.page.data;
  const name = orgData?.attributes?.name;
  const probes: [string, string][] = [
    ["People", `${PCO_API_BASE}/people/v2/people?per_page=1`],
    ["Groups", `${PCO_API_BASE}/groups/v2/groups?per_page=1`],
    ["Giving", `${PCO_API_BASE}/giving/v2/donations?per_page=1`],
    ["Check-Ins", `${PCO_API_BASE}/check-ins/v2/check_ins?per_page=1`],
  ];
  const products: ProductCheck[] = [];
  for (const [product, url] of probes) {
    const r = await pcoGet(url, creds);
    products.push(
      r.ok
        ? { product, ok: true, count: r.page.meta?.total_count ?? null }
        : { product, ok: false, count: null, message: pcoErrorMessage(r.status, product) },
    );
  }
  return { ok: true, organization: typeof name === "string" ? name : null, products };
}

/** Whether a token is saved. Never returns the secret. */
export const getPcoConnection = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    const creds = await loadCreds();
    return {
      connected: Boolean(creds),
      appIdHint: creds ? `…${creds.appId.slice(-4)}` : null,
    };
  });

/** Test a token and, if Planning Center accepts it, save it. */
export const connectPco = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z
      .object({
        appId: z.string().trim().min(8).max(200),
        secret: z.string().trim().min(8).max(200),
      })
      .parse(i),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const creds = { appId: data.appId, secret: data.secret };
    const result = await checkConnection(creds);
    if (!result.ok) return result;
    const now = new Date().toISOString();
    const { error } = await supabaseAdmin.from("app_settings").upsert([
      { key: KEY_APP_ID, value: creds.appId, updated_by: context.userId, updated_at: now },
      { key: KEY_SECRET, value: creds.secret, updated_by: context.userId, updated_at: now },
    ]);
    if (error) throw new Error(error.message);
    return result;
  });

/** Re-test the saved token (shows what the token can reach and how much there is). */
export const testPcoConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    const creds = await loadCreds();
    if (!creds) throw new Error("Connect Planning Center first");
    return checkConnection(creds);
  });

export const disconnectPco = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    const { error } = await supabaseAdmin
      .from("app_settings")
      .delete()
      .in("key", [KEY_APP_ID, KEY_SECRET]);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------------------------------------------------------------------------
// Paging
// ---------------------------------------------------------------------------
const CursorSchema = z.object({
  /** Next Planning Center URL for the current list; absent = first page. */
  url: z.string().max(2000).optional(),
  /** Giving: fund id → name, loaded once on the first call. */
  funds: z.record(z.string(), z.string().max(200)).optional(),
  /** Memberships: every group id, collected first, then walked in order. */
  groupIds: z.array(z.string().max(40)).max(20000).optional(),
  groupsUrl: z.string().max(2000).optional(),
  groupIndex: z.number().int().min(0).optional(),
});
type Cursor = z.infer<typeof CursorSchema>;

export type PcoPageResult =
  | {
      status: "ok";
      rows: Record<string, string>[];
      skipped: string[];
      /** Planning Center records read on this call (for the progress bar). */
      fetched: number;
      /** Total records (or groups, for memberships) when Planning Center says. */
      total: number | null;
      next: Cursor | null;
    }
  | { status: "retry"; retryAfterMs: number; next: Cursor }
  | { status: "error"; message: string };

function fail(r: { status: number; retryAfterMs?: number }, product: string, cursor: Cursor) {
  if (r.status === 429)
    return { status: "retry" as const, retryAfterMs: r.retryAfterMs ?? 5000, next: cursor };
  return { status: "error" as const, message: pcoErrorMessage(r.status, product) };
}

function countOf(page: JsonApiPage): number {
  return Array.isArray(page.data) ? page.data.length : 1;
}

async function membershipsStep(creds: Creds, cursor: Cursor): Promise<PcoPageResult> {
  // Phase 1: collect every group id (no rows yet).
  if (!cursor.groupIds || cursor.groupsUrl) {
    const url = cursor.groupsUrl ?? `${PCO_API_BASE}/groups/v2/groups?per_page=100`;
    const r = await pcoGet(url, creds);
    if (!r.ok) return fail(r, "Groups", cursor);
    const groupIds = [...(cursor.groupIds ?? []), ...groupIdsOf(r.page)];
    const nextUrl = r.page.links?.next ?? undefined;
    return {
      status: "ok",
      rows: [],
      skipped: [],
      fetched: 0,
      total: nextUrl ? null : groupIds.length,
      next: nextUrl
        ? { groupIds, groupsUrl: nextUrl }
        : groupIds.length
          ? { groupIds, groupIndex: 0 }
          : null,
    };
  }
  // Phase 2: one memberships page of one group.
  const gi = cursor.groupIndex ?? 0;
  const groupId = cursor.groupIds[gi];
  if (!groupId) return { status: "ok", rows: [], skipped: [], fetched: 0, total: 0, next: null };
  const r = await pcoGet(cursor.url ?? groupMembershipsUrl(groupId), creds);
  if (!r.ok) return fail(r, "Groups", cursor);
  const mapped = mapMembershipsPage(r.page, groupId);
  const nextUrl = r.page.links?.next ?? undefined;
  const nextIndex = nextUrl ? gi : gi + 1;
  return {
    status: "ok",
    ...mapped,
    fetched: nextUrl ? 0 : 1,
    total: cursor.groupIds.length,
    next:
      nextIndex < cursor.groupIds.length
        ? { groupIds: cursor.groupIds, groupIndex: nextIndex, url: nextUrl }
        : null,
  };
}

async function loadFunds(
  creds: Creds,
): Promise<
  { funds: Record<string, string> } | { failed: { status: number; retryAfterMs?: number } }
> {
  const funds: Record<string, string> = {};
  let url: string | null | undefined = `${PCO_API_BASE}/giving/v2/funds?per_page=100`;
  for (let i = 0; url && i < 20; i++) {
    const r = await pcoGet(url, creds);
    if (!r.ok) return { failed: r };
    for (const [id, name] of mapFundsPage(r.page)) funds[id] = name;
    url = r.page.links?.next;
  }
  return { funds };
}

/** One Planning Center request's worth of rows for a kind. */
export const fetchPcoPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) =>
    z.object({ kind: z.enum(API_IMPORT_KINDS), cursor: CursorSchema.nullable() }).parse(i),
  )
  .handler(async ({ data, context }): Promise<PcoPageResult> => {
    await assertAdmin(context.userId);
    const creds = await loadCreds();
    if (!creds) return { status: "error", message: "Connect Planning Center first" };
    const cursor: Cursor = data.cursor ?? {};
    const product = API_KIND_PRODUCT[data.kind];
    if (data.kind === "group_members") return membershipsStep(creds, cursor);

    let funds = cursor.funds;
    if (data.kind === "giving" && !funds) {
      const loaded = await loadFunds(creds);
      if ("failed" in loaded) return fail(loaded.failed, product, cursor);
      funds = loaded.funds;
    }

    const url = cursor.url ?? API_FIRST_PAGE[data.kind];
    const r = await pcoGet(url, creds);
    if (!r.ok) return fail(r, product, { ...cursor, funds });
    let mapped: MappedPage;
    switch (data.kind) {
      case "people":
        mapped = mapPeoplePage(r.page);
        break;
      case "groups":
        mapped = mapGroupsPage(r.page);
        break;
      case "giving":
        mapped = mapDonationsPage(r.page, new Map(Object.entries(funds ?? {})));
        break;
      case "checkins":
        mapped = mapCheckinsPage(r.page);
        break;
    }
    const nextUrl = r.page.links?.next;
    return {
      status: "ok",
      ...mapped,
      fetched: countOf(r.page),
      total: r.page.meta?.total_count ?? null,
      next: nextUrl ? { url: nextUrl, funds } : null,
    };
  });
