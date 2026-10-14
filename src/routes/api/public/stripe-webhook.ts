import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { getStripeConfig, verifyStripeSignature } from "@/utils/stripe.server";
import { sendDonationReceiptByDonationId } from "@/utils/receipts.server";
import { confirmHoldIntoRegistration } from "@/utils/registrations.server";
import { sendRegistrationConfirmation } from "@/utils/registration-email.server";

// Per-church Stripe webhook. Records donations when a gift succeeds and emails a
// receipt. Configure in the church's Stripe dashboard:
//   URL:    https://<domain>/api/public/stripe-webhook
//   Events: checkout.session.completed, invoice.paid,
//           payment_intent.succeeded, payment_intent.payment_failed
//
// The last two matter only for bank transfers (ACH), which settle days after
// checkout and can fail afterwards. Without them a church would count money
// that never arrived.
//   Secret: paste the signing secret into Admin → Settings → Stripe (webhook secret)
//
// Recording strategy (avoids double-counting subscriptions):
//   - one-time  → recorded on checkout.session.completed (mode = payment)
//   - recurring → recorded on invoice.paid (every cycle, incl. the first)
//
// Event registrations also arrive on checkout.session.completed, marked by
// metadata.kind = "event_registration". THIS IS THE ONLY PLACE A PAID
// REGISTRATION IS CREATED: until the payment lands there is only a hold, which
// reserves the seat and expires on its own. Stripe retries webhooks, so the
// creation is idempotent three ways over — see confirmHoldIntoRegistration.

export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const cfg = await getStripeConfig();
        if (!cfg?.webhookSecret) {
          return new Response(JSON.stringify({ error: "Webhook not configured" }), { status: 500 });
        }

        const rawBody = await request.text();
        const sig = request.headers.get("stripe-signature");
        const valid = await verifyStripeSignature(rawBody, sig, cfg.webhookSecret);
        if (!valid) {
          return new Response(JSON.stringify({ error: "Invalid signature" }), { status: 400 });
        }

        let event: any;
        try {
          event = JSON.parse(rawBody);
        } catch {
          return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400 });
        }

        const supabase = createClient(
          process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL!,
          process.env.SUPABASE_SERVICE_ROLE_KEY!,
          { auth: { autoRefreshToken: false, persistSession: false } },
        );

        // PAY-03. This used to ignore the insert error entirely and return
        // 200, so a gift that failed to save looked identical to one that
        // saved. Stripe does not retry a 200, so the money was taken and the
        // church had no record of it.
        //
        // A durable write that fails now throws, the outer catch returns 500,
        // and Stripe retries. Better a duplicate delivery against a unique
        // index than a gift that quietly never existed.
        async function record(
          row: Record<string, unknown>,
          dedupeKey: { col: string; val: string },
        ) {
          // Fast path. The unique index below is what actually guarantees
          // this; the read only saves a pointless insert on the common retry.
          const { data: existing, error: existingError } = await supabase
            .from("donations")
            .select("id")
            .eq(dedupeKey.col, dedupeKey.val)
            .maybeSingle();
          if (existingError) {
            throw new Error(`donation lookup failed: ${existingError.message}`);
          }
          if (existing) return;

          const { data: inserted, error: insertError } = await supabase
            .from("donations")
            .insert(row)
            .select("id")
            .single();

          if (insertError) {
            // 23505: another delivery of this same event won the race and the
            // gift is already recorded. That is success, not failure.
            if (insertError.code === "23505") return;
            throw new Error(`donation insert failed: ${insertError.message}`);
          }

          if (inserted?.id) {
            try {
              await sendDonationReceiptByDonationId(inserted.id, { force: false });
            } catch (e) {
              // A receipt is a courtesy; the gift is already safely recorded.
              // Failing the webhook here would make Stripe retry a write that
              // succeeded.
              console.error("donation receipt failed", e);
            }
          }
        }

        try {
          if (event.type === "checkout.session.completed") {
            const s = event.data.object;

            // An event registration, not a gift. Handled first and returned
            // early so it can never also be recorded as a donation.
            if (s.metadata?.kind === "event_registration") {
              if (s.payment_status !== "paid") {
                return new Response(JSON.stringify({ received: true, ignored: "unpaid" }), {
                  status: 200,
                  headers: { "Content-Type": "application/json" },
                });
              }
              const result = await confirmHoldIntoRegistration({
                stripeSessionId: String(s.id),
                paymentIntentId: s.payment_intent ? String(s.payment_intent) : null,
                amountPaidCents: Number(s.amount_total ?? 0),
                holdId: s.metadata?.hold_id ? String(s.metadata.hold_id) : null,
              });
              if (result.status === "created" && result.registrationId) {
                try {
                  await sendRegistrationConfirmation(result.registrationId);
                } catch (e) {
                  // A confirmation email that fails must never fail the
                  // webhook: Stripe would retry and the church would be left
                  // wondering whether the money went through.
                  console.error("registration confirmation email failed", e);
                }
              }
              return new Response(JSON.stringify({ received: true, registration: result.status }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
              });
            }

            // Bank transfers (ACH) do not settle at checkout: Stripe reports
            // `payment_status: "unpaid"` with `payment_intent.status` of
            // `processing`. The gift is recorded as PENDING so the church can
            // see it coming, and moves to succeeded or failed on the
            // payment_intent events below. Recording it as arrived here is how
            // a church would put money on a tax statement that never landed.
            if (s.mode === "payment" && s.payment_status !== "paid" && s.payment_intent) {
              await record(
                {
                  donor_name: s.customer_details?.name || "Online donor",
                  donor_email: s.customer_details?.email ?? null,
                  amount_cents: s.amount_total ?? 0,
                  fund: s.metadata?.fund || "General Fund",
                  is_recurring: false,
                  payment_method: "bank_transfer",
                  status: "pending",
                  stripe_payment_intent_id: s.payment_intent ?? null,
                  ...(s.client_reference_id || s.metadata?.user_id
                    ? { user_id: s.client_reference_id || s.metadata?.user_id }
                    : {}),
                },
                { col: "stripe_payment_intent_id", val: String(s.payment_intent) },
              );
              return new Response(JSON.stringify({ received: true, donation: "pending" }), {
                status: 200,
                headers: { "Content-Type": "application/json" },
              });
            }

            // Subscriptions are recorded via invoice.paid to avoid double-counting.
            if (s.mode === "payment" && s.payment_status === "paid") {
              await record(
                {
                  donor_name: s.customer_details?.name || "Online donor",
                  donor_email: s.customer_details?.email ?? null,
                  amount_cents: s.amount_total ?? 0,
                  fund: s.metadata?.fund || "General Fund",
                  is_recurring: false,
                  payment_method: "stripe",
                  status: "succeeded",
                  stripe_payment_intent_id: s.payment_intent ?? null,
                  // Set when the gift came from a signed-in app user.
                  ...(s.client_reference_id || s.metadata?.user_id
                    ? { user_id: s.client_reference_id || s.metadata?.user_id }
                    : {}),
                },
                { col: "stripe_payment_intent_id", val: String(s.payment_intent ?? s.id) },
              );
            }
          } else if (
            event.type === "payment_intent.succeeded" ||
            event.type === "payment_intent.payment_failed"
          ) {
            // A bank transfer settling, or failing days later. Only ever
            // UPDATES a gift we already recorded as pending — it never creates
            // one, so a card payment cannot be double-counted here.
            const pi = event.data.object;
            const succeeded = event.type === "payment_intent.succeeded";
            const { data: existing } = await supabase
              .from("donations")
              .select("id, status")
              .eq("stripe_payment_intent_id", String(pi.id))
              .maybeSingle();
            if (existing && existing.status === "pending") {
              await supabase
                .from("donations")
                .update({
                  status: succeeded ? "succeeded" : "failed",
                  failure_reason: succeeded
                    ? null
                    : (pi.last_payment_error?.message ?? "The bank transfer did not go through."),
                })
                .eq("id", existing.id);
              if (succeeded) {
                try {
                  await sendDonationReceiptByDonationId(existing.id, { force: false });
                } catch {
                  /* receipt failures shouldn't fail the webhook */
                }
              }
            }
          } else if (event.type === "invoice.paid") {
            const inv = event.data.object;
            const fund =
              inv.subscription_details?.metadata?.fund ||
              inv.lines?.data?.[0]?.metadata?.fund ||
              "General Fund";
            await record(
              {
                donor_name: inv.customer_name || "Online donor",
                donor_email: inv.customer_email ?? null,
                amount_cents: inv.amount_paid ?? 0,
                fund,
                is_recurring: true,
                payment_method: "stripe",
                status: "succeeded",
                stripe_subscription_id: inv.subscription ?? null,
                stripe_payment_intent_id: inv.payment_intent ?? `invoice_${inv.id}`,
                ...(inv.subscription_details?.metadata?.user_id
                  ? { user_id: inv.subscription_details.metadata.user_id }
                  : {}),
              },
              {
                col: "stripe_payment_intent_id",
                val: String(inv.payment_intent ?? `invoice_${inv.id}`),
              },
            );
          }
        } catch (e) {
          console.error("stripe-webhook handler error", e);
          return new Response(JSON.stringify({ error: "Handler error" }), { status: 500 });
        }

        return new Response(JSON.stringify({ received: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    },
  },
});
