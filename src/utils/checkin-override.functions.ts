import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { notifyTrigger } from "@/utils/notifications.server";

// Salted SHA-256 PIN hashing (Web Crypto, Worker-safe).
// Format: "v1:<hex-salt>:<hex-hash>"
async function hashPin(pin: string, saltHex?: string): Promise<string> {
  const salt = saltHex
    ? new Uint8Array(saltHex.match(/.{2}/g)!.map((b) => parseInt(b, 16)))
    : crypto.getRandomValues(new Uint8Array(16));
  const enc = new TextEncoder();
  const data = new Uint8Array(salt.length + pin.length);
  data.set(salt, 0);
  data.set(enc.encode(pin), salt.length);
  const digest = await crypto.subtle.digest("SHA-256", data);
  const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `v1:${hex(salt)}:${hex(new Uint8Array(digest))}`;
}

async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const recomputed = await hashPin(pin, parts[1]);
  return recomputed === stored;
}

async function isStaff(userId: string) {
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r) => r.role === "admin" || r.role === "leader");
}

const SetPinInput = z.object({ pin: z.string().regex(/^\d{4,8}$/) });

export const setMyCheckoutPin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => SetPinInput.parse(i))
  .handler(async ({ data, context }) => {
    if (!(await isStaff(context.userId))) return { ok: false as const, reason: "forbidden" };
    const hash = await hashPin(data.pin);
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ staff_checkout_pin_hash: hash })
      .eq("id", context.userId);
    if (error) return { ok: false as const, reason: error.message };
    return { ok: true as const };
  });

export const myPinStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await supabaseAdmin
      .from("profiles")
      .select("staff_checkout_pin_hash")
      .eq("id", context.userId)
      .maybeSingle();
    return { hasPin: Boolean(data?.staff_checkout_pin_hash) };
  });

// List staff who have a PIN set (for picking a co-signer)
export const listCoSigners = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await isStaff(context.userId))) return { staff: [] };
    const { data: roles } = await supabaseAdmin
      .from("user_roles")
      .select("user_id, role")
      .in("role", ["admin", "leader"]);
    const ids = Array.from(new Set((roles ?? []).map((r) => r.user_id))).filter(
      (id) => id !== context.userId,
    );
    if (ids.length === 0) return { staff: [] };
    const { data: profs } = await supabaseAdmin
      .from("profiles")
      .select("id, first_name, last_name, email, staff_checkout_pin_hash")
      .in("id", ids);
    const staff = (profs ?? [])
      .filter((p) => Boolean(p.staff_checkout_pin_hash))
      .map((p) => ({ id: p.id, first_name: p.first_name, last_name: p.last_name, email: p.email }));
    return { staff };
  });

const OverrideInput = z.object({
  session_id: z.string().uuid(),
  released_to_name: z.string().min(1).max(200),
  released_to_relationship: z.string().max(60).optional(),
  reason: z.string().min(3).max(500),
  co_admin_user_id: z.string().uuid(),
  co_admin_pin: z.string().regex(/^\d{4,8}$/),
});

export const overrideCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => OverrideInput.parse(i))
  .handler(async ({ data, context }) => {
    const userId = context.userId;
    if (!(await isStaff(userId))) return { ok: false as const, reason: "forbidden" };
    if (data.co_admin_user_id === userId)
      return { ok: false as const, reason: "co_admin_must_differ" };
    if (!(await isStaff(data.co_admin_user_id)))
      return { ok: false as const, reason: "co_admin_not_staff" };

    const { data: co } = await supabaseAdmin
      .from("profiles")
      .select("staff_checkout_pin_hash")
      .eq("id", data.co_admin_user_id)
      .maybeSingle();
    if (!co?.staff_checkout_pin_hash) return { ok: false as const, reason: "co_admin_no_pin" };
    const ok = await verifyPin(data.co_admin_pin, co.staff_checkout_pin_hash);
    if (!ok) return { ok: false as const, reason: "co_admin_pin_invalid" };

    const { data: session } = await supabaseAdmin
      .from("checkin_sessions")
      .select("id, child_id, status")
      .eq("id", data.session_id)
      .maybeSingle();
    if (!session) return { ok: false as const, reason: "session_not_found" };
    if (session.status !== "checked_in" && session.status !== "alert") {
      return { ok: false as const, reason: "session_not_active" };
    }

    const note = `OVERRIDE: ${data.released_to_name} — ${data.reason}`;
    const { error: upErr } = await supabaseAdmin
      .from("checkin_sessions")
      .update({
        status: "checked_out",
        checked_out_at: new Date().toISOString(),
        checked_out_by: userId,
        checked_out_to: note,
        override: true,
      })
      .eq("id", data.session_id);
    if (upErr) return { ok: false as const, reason: upErr.message };

    await supabaseAdmin.from("checkin_override_log").insert({
      session_id: data.session_id,
      child_id: session.child_id,
      performed_by: userId,
      co_signed_by: data.co_admin_user_id,
      released_to_name: data.released_to_name,
      released_to_relationship: data.released_to_relationship ?? null,
      reason: data.reason,
    });

    // Fire admin notification (best-effort)
    try {
      const [{ data: child }, { data: perf }, { data: cosign }, { data: parents }] =
        await Promise.all([
          supabaseAdmin
            .from("children")
            .select("first_name, last_name, household_id")
            .eq("id", session.child_id)
            .maybeSingle(),
          supabaseAdmin
            .from("profiles")
            .select("first_name, last_name, email")
            .eq("id", userId)
            .maybeSingle(),
          supabaseAdmin
            .from("profiles")
            .select("first_name, last_name, email")
            .eq("id", data.co_admin_user_id)
            .maybeSingle(),
          supabaseAdmin
            .from("child_parents")
            .select("parent_id")
            .eq("child_id", session.child_id)
            .eq("status", "confirmed"),
        ]);
      const parentIds = (parents ?? []).map((p) => p.parent_id);
      const { data: parentProfs } = parentIds.length
        ? await supabaseAdmin.from("profiles").select("first_name, last_name").in("id", parentIds)
        : { data: [] };
      const parentNames = (parentProfs ?? [])
        .map((p) => `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim())
        .filter(Boolean)
        .join(", ");
      const fullName = (p: { first_name: string | null; last_name: string | null } | null) =>
        p ? `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() : "";
      await notifyTrigger("checkout_override", {
        child_name: child ? `${child.first_name} ${child.last_name}` : "(unknown)",
        released_to_name: data.released_to_name,
        released_to_relationship: data.released_to_relationship,
        reason: data.reason,
        performed_by_name: fullName(perf),
        co_signed_by_name: fullName(cosign),
        parent_names: parentNames || "(none on file)",
        when: new Date().toLocaleString(),
      });
    } catch (e) {
      console.error("override notify failed", e);
    }

    return { ok: true as const };
  });

export const listOverrideLog = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!(await isStaff(context.userId))) return { entries: [] };
    const { data: rows } = await supabaseAdmin
      .from("checkin_override_log")
      .select(
        "id, session_id, child_id, performed_by, co_signed_by, released_to_name, released_to_relationship, reason, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    const childIds = Array.from(new Set((rows ?? []).map((r) => r.child_id)));
    const staffIds = Array.from(
      new Set([
        ...(rows ?? []).map((r) => r.performed_by),
        ...(rows ?? []).map((r) => r.co_signed_by),
      ]),
    );
    const { data: kids } = childIds.length
      ? await supabaseAdmin.from("children").select("id, first_name, last_name").in("id", childIds)
      : { data: [] };
    const { data: staff } = staffIds.length
      ? await supabaseAdmin
          .from("profiles")
          .select("id, first_name, last_name, email")
          .in("id", staffIds)
      : { data: [] };
    return { entries: rows ?? [], children: kids ?? [], staff: staff ?? [] };
  });
