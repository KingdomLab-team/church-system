import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  getStripeConfig,
  createCheckoutSession,
  findOrCreateCustomer,
  createBillingPortalSession as stripeBillingPortal,
} from "@/utils/stripe.server";
import { DEFAULT_CHURCH_NAME } from "@/lib/church-settings";
import { GIVING_MIN_CENTS, GIVING_MAX_CENTS } from "@/lib/giving";

export const getGivingStatus = createServerFn({ method: "GET" }).handler(async () => {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("key, value")
    .in("key", ["stripe.secret_key", "stripe.publishable_key", "stripe.allow_bank_transfer"]);
  const map: Record<string, string> = {};
  for (const row of data ?? []) map[row.key] = (row.value ?? "").trim();
  return {
    enabled: Boolean(map["stripe.secret_key"] && map["stripe.publishable_key"]),
    // So the Give page can tell a giver, before they leave for Stripe, that
    // paying from a bank account is an option and what it costs them in time.
    bankTransfer: map["stripe.allow_bank_transfer"]?.toLowerCase() === "true",
  };
});

function origin(): string {
  const o = getRequestHeader("origin");
  if (o) return o.replace(/\/$/, "");
  const host = getRequestHeader("host");
  return host ? `https://${host}` : "";
}

const MIN_CENTS = GIVING_MIN_CENTS;
const MAX_CENTS = GIVING_MAX_CENTS;

/** Where Stripe sends the giver back: the public Give page or the app's Give tab. */
function returnUrls(base: string, returnTo: "give" | "app") {
  return returnTo === "app"
    ? {
        successUrl: `${base}/app/give?status=success&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${base}/app/give?status=cancelled`,
      }
    : { successUrl: `${base}/give?status=success`, cancelUrl: `${base}/give?status=cancelled` };
}

/** Public: create a Stripe Checkout Session for a one-time or recurring gift. */
export const createGivingCheckout = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => {
    const x = (d ?? {}) as {
      amountCents?: number;
      fund?: string;
      recurring?: boolean;
      returnTo?: string;
    };
    const amountCents = Math.round(Number(x.amountCents));
    if (!Number.isFinite(amountCents) || amountCents < MIN_CENTS || amountCents > MAX_CENTS) {
      throw new Error("Please enter an amount between $1 and $50,000.");
    }
    return {
      amountCents,
      fund: (x.fund || "General Fund").slice(0, 80),
      recurring: Boolean(x.recurring),
      returnTo: x.returnTo === "app" ? ("app" as const) : ("give" as const),
    };
  })
  .handler(async ({ data }) => {
    const cfg = await getStripeConfig();
    if (!cfg) return { ok: false as const, error: "Online giving isn't configured yet." };

    const base = origin();
    const result = await createCheckoutSession({
      secretKey: cfg.secretKey,
      amountCents: data.amountCents,
      fund: data.fund,
      recurring: data.recurring,
      allowBankTransfer: await bankTransferEnabled(),
      ...returnUrls(base, data.returnTo),
    });
    if ("error" in result) return { ok: false as const, error: result.error };
    return { ok: true as const, url: result.url };
  });

/**
 * Has the church turned bank transfer on?
 *
 * A setting rather than always-on, because a Stripe account that has not
 * enabled `us_bank_account` rejects the whole Checkout session — so switching
 * it on before Stripe is ready would break giving entirely rather than
 * degrade it.
 */
async function bankTransferEnabled(): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from("app_settings")
    .select("value")
    .eq("key", "stripe.allow_bank_transfer")
    .maybeSingle();
  return (data?.value ?? "").trim().toLowerCase() === "true";
}

const AppCheckoutInput = z.object({
  amountCents: z.number().int().min(MIN_CENTS).max(MAX_CENTS),
  fund: z.string().min(1).max(80),
  recurring: z.boolean(),
});

/**
 * The giver's VERIFIED email, from auth.users, not profiles.email.
 *
 * SEC-03: profiles.email is an ordinary profile field a member can edit. Using
 * it to look up a Stripe customer meant typing somebody else's address was
 * enough to be handed their billing account. auth.users.email is the address
 * Supabase actually confirmed, so it is the only one identity may rest on.
 */
async function verifiedEmail(userId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin.auth.admin.getUserById(userId);
  if (error) return null;
  const email = data.user?.email?.trim().toLowerCase();
  // An unconfirmed address proves nothing, so it does not count as identity.
  if (!email || !data.user?.email_confirmed_at) return null;
  return email;
}

/**
 * Signed-in giving from the app. Attaches the giver's Stripe customer (found
 * or created by email and remembered on the profile) so returning givers get
 * their saved payment methods, and links the gift to the account.
 */
export const createAppGivingCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => AppCheckoutInput.parse(i))
  .handler(async ({ data, context }) => {
    const cfg = await getStripeConfig();
    if (!cfg) return { ok: false as const, error: "Online giving isn't configured yet." };
    const { data: prof } = await supabaseAdmin
      .from("profiles")
      .select("first_name, last_name, stripe_customer_id")
      .eq("id", context.userId)
      .maybeSingle();

    // Verified address only. profiles.email is user-editable (SEC-03).
    const email = await verifiedEmail(context.userId);

    let customer = prof?.stripe_customer_id ?? null;
    if (!customer && email) {
      const found = await findOrCreateCustomer({
        secretKey: cfg.secretKey,
        email,
        name: `${prof?.first_name ?? ""} ${prof?.last_name ?? ""}`.trim() || undefined,
      });
      if ("id" in found) {
        customer = found.id;
        await supabaseAdmin
          .from("profiles")
          .update({ stripe_customer_id: customer })
          .eq("id", context.userId);
      }
    }

    const base = origin();
    const result = await createCheckoutSession({
      secretKey: cfg.secretKey,
      amountCents: data.amountCents,
      fund: data.fund,
      recurring: data.recurring,
      allowBankTransfer: await bankTransferEnabled(),
      customer: customer ?? undefined,
      customerEmail: customer ? undefined : (email ?? undefined),
      clientReferenceId: context.userId,
      ...returnUrls(base, "app"),
    });
    if ("error" in result) return { ok: false as const, error: result.error };
    return { ok: true as const, url: result.url };
  });

/** Signed-in: open the Stripe billing portal to manage or cancel a recurring gift. */
export const createBillingPortalSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const cfg = await getStripeConfig();
    if (!cfg) return { ok: false as const, error: "Online giving isn't configured yet." };
    const { data: prof } = await supabaseAdmin
      .from("profiles")
      .select("stripe_customer_id")
      .eq("id", context.userId)
      .maybeSingle();
    let customer = prof?.stripe_customer_id ?? null;
    if (!customer) {
      // Gifts given before the app existed still created a Stripe customer by
      // email, so a lookup is the only way to reunite a giver with their
      // history. It runs against the VERIFIED address from auth.users and never
      // against profiles.email, which the giver can edit: matching on an
      // editable field handed out other people's billing portals (SEC-03).
      const email = await verifiedEmail(context.userId);
      if (email) {
        const found = await findOrCreateCustomer({ secretKey: cfg.secretKey, email });
        if ("id" in found) {
          customer = found.id;
          await supabaseAdmin
            .from("profiles")
            .update({ stripe_customer_id: customer })
            .eq("id", context.userId);
        }
      }
    }
    if (!customer)
      return { ok: false as const, error: "No giving account found for your email yet." };
    const result = await stripeBillingPortal({
      secretKey: cfg.secretKey,
      customer,
      returnUrl: `${origin()}/app/giving`,
    });
    if ("error" in result) return { ok: false as const, error: result.error };
    return { ok: true as const, url: result.url };
  });

/**
 * Signed-in: the giver's own donations plus the church details a statement
 * needs. Donations are read with the caller's token so RLS applies.
 */
export const getMyGivingStatement = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase } = context;
    const [{ data: donations }, { data: settings }] = await Promise.all([
      supabase
        .from("donations")
        .select(
          "id, amount_cents, fund, is_recurring, payment_method, donated_at, receipt_sent_at, status, failure_reason",
        )
        .order("donated_at", { ascending: false }),
      supabaseAdmin
        .from("app_settings")
        .select("key, value")
        .in("key", [
          "church.name",
          "church.address",
          "church.ein",
          "church.email",
          "church.website_url",
        ]),
    ]);
    const cfg: Record<string, string> = {};
    for (const r of settings ?? []) cfg[r.key] = (r.value ?? "").trim();
    return {
      donations: donations ?? [],
      church: {
        name: cfg["church.name"] || DEFAULT_CHURCH_NAME,
        address: cfg["church.address"] || "",
        ein: cfg["church.ein"] || "",
        email: cfg["church.email"] || "",
        website: cfg["church.website_url"] || "",
      },
    };
  });
