import Stripe from "npm:stripe@23.2.0";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.2";
import { sendBookingEmail } from "../_shared/email.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";

function readDefaultSecretKey(): string {
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const values = JSON.parse(raw) as Record<string, unknown>;
      if (typeof values.default === "string") return values.default;
    } catch {
      // Continue with the single-key and legacy environment variables below.
    }
  }
  return Deno.env.get("SUPABASE_SECRET_KEY")
    || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
    || "";
}

const SUPABASE_SERVICE_ROLE_KEY = readDefaultSecretKey();
const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const STRIPE_WEBHOOK_SECRET = Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? "";

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function refundLatePaidCheckout(
  admin: SupabaseClient,
  stripe: Stripe,
  input: {
    transactionId: string;
    bookingId: string;
    connectedAccountId: string;
    paymentIntentId: string;
  },
) {
  if (!input.paymentIntentId) {
    throw new Error("A late paid checkout has no payment intent to refund.");
  }

  const { data, error } = await admin.rpc("start_late_paid_booking_refund", {
    p_transaction_id: input.transactionId,
    p_payment_intent_id: input.paymentIntentId,
  });
  if (error) throw error;
  const attempt = Array.isArray(data) ? data[0] : data;
  if (!attempt) throw new Error("The late-payment refund attempt could not be prepared.");
  if (attempt.refund_status === "succeeded") return;
  if (!attempt.refund_attempt_id || !attempt.idempotency_key || !attempt.amount_subunits) {
    throw new Error("The late-payment refund attempt is incomplete.");
  }

  let refund: Stripe.Refund;
  try {
    refund = await stripe.refunds.create({
      payment_intent: input.paymentIntentId,
      amount: Number(attempt.amount_subunits),
      reason: "requested_by_customer",
      metadata: {
        booking_id: input.bookingId,
        evently_reason: "checkout_paid_after_reservation_expired",
        refund_attempt_id: String(attempt.refund_attempt_id),
      },
    }, {
      stripeAccount: input.connectedAccountId,
      idempotencyKey: String(attempt.idempotency_key),
    });
  } catch (error) {
    const statusCode = (error as { statusCode?: number })?.statusCode;
    if (typeof statusCode === "number" && statusCode >= 400 && statusCode < 500 && statusCode !== 429) {
      const { error: attemptError } = await admin.from("payment_refunds")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("id", attempt.refund_attempt_id)
        .is("stripe_refund_id", null);
      if (attemptError) throw attemptError;
      const { error: reconcileError } = await admin.rpc("reconcile_payment_refunds", {
        p_transaction_id: input.transactionId,
      });
      if (reconcileError) throw reconcileError;
      // A definitive Stripe 4xx is not recoverable by replaying the same
      // idempotency key. Persist the failed attempt and acknowledge the
      // webhook so Stripe does not retry an unchanged rejected request forever.
      console.error("Automatic refund for a late payment was rejected by Stripe; manual review is required:", error);
      return;
    }
    // Unknown/network/5xx outcomes keep the ledger pending and return 500 to
    // Stripe. Its retry will reuse the same durable idempotency key safely.
    throw error;
  }

  const status = refund.status === "succeeded"
    ? "succeeded"
    : refund.status === "requires_action"
      ? "requires_action"
      : refund.status === "failed"
        ? "failed"
        : refund.status === "canceled"
          ? "canceled"
          : "pending";
  const { error: saveError } = await admin.from("payment_refunds")
    .update({
      stripe_refund_id: refund.id,
      status,
      amount_subunits: Number(refund.amount),
      currency: String(refund.currency).toLowerCase(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", attempt.refund_attempt_id);
  if (saveError) throw saveError;

  const { error: reconcileError } = await admin.rpc("reconcile_payment_refunds", {
    p_transaction_id: input.transactionId,
  });
  if (reconcileError) throw reconcileError;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return response({ error: "Method not allowed." }, 405);
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !STRIPE_SECRET_KEY || !STRIPE_WEBHOOK_SECRET) {
    console.error("Stripe webhook secrets are not configured.");
    return response({ error: "Webhook configuration is incomplete." }, 503);
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) return response({ error: "Missing Stripe signature." }, 400);

  const stripe = new Stripe(STRIPE_SECRET_KEY);
  const cryptoProvider = Stripe.createSubtleCryptoProvider();
  const body = await request.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body,
      signature,
      STRIPE_WEBHOOK_SECRET,
      undefined,
      cryptoProvider,
    );
  } catch (error) {
    console.error("Stripe signature verification failed:", error);
    return response({ error: "Invalid webhook signature." }, 400);
  }

  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let ownsProcessingLease = false;
  try {
    const { data: existing, error: lookupError } = await admin
      .from("stripe_webhook_events")
      .select("processed_at")
      .eq("stripe_event_id", event.id)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing?.processed_at) return response({ received: true, duplicate: true });

    if (!existing) {
      const { error: insertError } = await admin.from("stripe_webhook_events").insert({
        stripe_event_id: event.id,
        event_type: event.type,
        connected_account_id: event.account ?? null,
      });
      if (insertError && insertError.code !== "23505") throw insertError;
    }

    // Claim a short processing lease atomically. Duplicate Stripe deliveries
    // must not process the same event concurrently. A stale lease can be
    // reclaimed after a crashed invocation; all financial writes remain
    // idempotent and reconciled from durable provider IDs.
    const claimedAt = new Date();
    const staleBefore = new Date(claimedAt.getTime() - 5 * 60 * 1000).toISOString();
    const { data: lease, error: leaseError } = await admin.from("stripe_webhook_events")
      .update({ processing_started_at: claimedAt.toISOString() })
      .eq("stripe_event_id", event.id)
      .is("processed_at", null)
      .or(`processing_started_at.is.null,processing_started_at.lt.${staleBefore}`)
      .select("stripe_event_id")
      .maybeSingle();
    if (leaseError) throw leaseError;
    if (!lease) return response({ error: "This webhook event is already being processed. Retry shortly." }, 503);
    ownsProcessingLease = true;

    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== "payment") throw new Error("Unsupported checkout mode.");
      if (session.payment_status === "paid") {
        const bookingId = session.metadata?.booking_id ?? session.client_reference_id;
        const connectedAccountId = event.account;
        if (!bookingId || !connectedAccountId) throw new Error("Paid checkout event is missing booking or connected account metadata.");

        const { data: transaction, error: transactionError } = await admin
          .from("payment_transactions")
          .select("id, booking_id, connected_account_id, checkout_session_id, amount_subunits, currency, status, payment_intent_id")
          .eq("booking_id", bookingId)
          .maybeSingle();
        if (transactionError) throw transactionError;
        if (!transaction || transaction.connected_account_id !== connectedAccountId) {
          throw new Error("The checkout event does not match an Evently payment.");
        }
        if (transaction.checkout_session_id && transaction.checkout_session_id !== session.id) {
          throw new Error("The checkout session id does not match the stored transaction.");
        }
        if (
          Number(session.amount_total) !== Number(transaction.amount_subunits) ||
          String(session.currency).toLowerCase() !== String(transaction.currency).toLowerCase()
        ) {
          throw new Error("The paid amount or currency does not match the booking.");
        }

        const paymentIntentId = typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id ?? null;

        if (transaction.status === "paid") {
          // Repair the rare case where payment was recorded but the booking
          // update failed on a previous webhook attempt.
          const { error: bookingRepairError } = await admin.from("bookings")
            .update({ status: "confirmed", expires_at: null })
            .eq("id", bookingId)
            .eq("status", "pending");
          if (bookingRepairError) throw bookingRepairError;
        } else if (!["refunded", "partially_refunded", "refund_pending"].includes(transaction.status)) {
          const { data: appliedPayment, error: paymentUpdateError } = await admin.from("payment_transactions")
            .update({
              status: "paid",
              payment_intent_id: paymentIntentId,
              checkout_session_id: session.id,
              updated_at: new Date().toISOString(),
              paid_at: new Date().toISOString(),
            })
            .eq("id", transaction.id)
            .in("status", ["pending", "failed", "expired"])
            .select("id")
            .maybeSingle();
          if (paymentUpdateError) throw paymentUpdateError;

          if (appliedPayment) {
            const { error: bookingUpdateError } = await admin.from("bookings")
              .update({ status: "confirmed", expires_at: null })
              .eq("id", bookingId)
              .eq("status", "pending");
            if (bookingUpdateError) throw bookingUpdateError;
          }
        }

        // An async payment can complete after an expiry/failure webhook has
        // already released the reservation. Never issue a ticket in that case:
        // send an idempotent refund to the organizer's connected account.
        const { data: bookingState, error: bookingStateError } = await admin
          .from("bookings")
          .select("status")
          .eq("id", bookingId)
          .maybeSingle();
        if (bookingStateError) throw bookingStateError;
        if (!bookingState) throw new Error("The paid checkout booking no longer exists.");

        const { data: latestPayment, error: latestPaymentError } = await admin
          .from("payment_transactions")
          .select("status, refund_id")
          .eq("id", transaction.id)
          .maybeSingle();
        if (latestPaymentError) throw latestPaymentError;

        if (
          bookingState.status === "cancelled" &&
          (latestPayment?.status === "paid" ||
            (latestPayment?.status === "refund_pending" && !latestPayment.refund_id))
        ) {
          await refundLatePaidCheckout(admin, stripe, {
            transactionId: transaction.id,
            bookingId,
            connectedAccountId,
            paymentIntentId: paymentIntentId ?? transaction.payment_intent_id ?? "",
          });
        }

        if (bookingState.status === "confirmed" && latestPayment?.status === "paid") {
          try {
            await sendBookingEmail(admin, bookingId, "ticket_confirmed");
          } catch (emailError) {
            // Email delivery must never make Stripe retry a payment already
            // reconciled and a ticket already issued. The outbox records failure.
            console.error("Ticket confirmation email failed:", emailError);
          }
        }
      }
    }

    if (
      event.type === "checkout.session.expired" ||
      event.type === "checkout.session.async_payment_failed"
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      const bookingId = session.metadata?.booking_id ?? session.client_reference_id;
      if (bookingId && event.account) {
        const nextStatus = event.type === "checkout.session.expired" ? "expired" : "failed";
        const { data: transaction, error: transactionError } = await admin
          .from("payment_transactions")
          .select("id, status, checkout_session_id")
          .eq("booking_id", bookingId)
          .eq("connected_account_id", event.account)
          .maybeSingle();
        if (transactionError) throw transactionError;
        if (transaction && (!transaction.checkout_session_id || transaction.checkout_session_id === session.id)) {
          const { data: appliedFailure, error: paymentUpdateError } = await admin.from("payment_transactions")
            .update({ status: nextStatus, updated_at: new Date().toISOString() })
            .eq("id", transaction.id)
            .eq("status", "pending")
            .select("id")
            .maybeSingle();
          if (paymentUpdateError) throw paymentUpdateError;

          // Cancel the reservation only if this event actually won the race
          // to move the payment out of pending. A late expiry must never undo
          // a concurrently confirmed payment.
          if (appliedFailure) {
            const { error: bookingUpdateError } = await admin.from("bookings")
              .update({ status: "cancelled" })
              .eq("id", bookingId)
              .eq("status", "pending");
            if (bookingUpdateError) throw bookingUpdateError;
          }
        }
      }
    }

    if (event.type === "refund.updated") {
      const refund = event.data.object as Stripe.Refund;
      const paymentIntentId = typeof refund.payment_intent === "string"
        ? refund.payment_intent
        : refund.payment_intent?.id;
      if (paymentIntentId && event.account) {
        const { data: transaction, error: transactionError } = await admin
          .from("payment_transactions")
          .select("id, booking_id, connected_account_id, amount_subunits, currency")
          .eq("payment_intent_id", paymentIntentId)
          .eq("connected_account_id", event.account)
          .maybeSingle();
        if (transactionError) throw transactionError;

        if (transaction) {
          const nextStatus = refund.status === "succeeded"
            ? "succeeded"
            : refund.status === "requires_action"
              ? "requires_action"
              : refund.status === "failed"
                ? "failed"
                : refund.status === "canceled"
                  ? "canceled"
                  : "pending";
          const attemptId = typeof refund.metadata?.refund_attempt_id === "string"
            ? refund.metadata.refund_attempt_id
            : "";

          let ledgerEntry: { id: string; status: string } | null = null;
          if (attemptId) {
            const { data: byAttempt, error: attemptLookupError } = await admin
              .from("payment_refunds")
              .select("id, status")
              .eq("id", attemptId)
              .eq("payment_transaction_id", transaction.id)
              .maybeSingle();
            if (attemptLookupError) throw attemptLookupError;
            ledgerEntry = byAttempt;
          }

          if (!ledgerEntry) {
            const { data: byStripeId, error: stripeIdLookupError } = await admin
              .from("payment_refunds")
              .select("id, status")
              .eq("stripe_refund_id", refund.id)
              .maybeSingle();
            if (stripeIdLookupError) throw stripeIdLookupError;
            ledgerEntry = byStripeId;
          }

          if (ledgerEntry) {
            // A succeeded refund is terminal. Never allow a late pending or
            // failure notification to downgrade its ledger record.
            const terminal = ["succeeded", "failed", "canceled"].includes(ledgerEntry.status);
            if (!terminal || nextStatus === "succeeded") {
              const { error: updateRefundError } = await admin.from("payment_refunds")
                .update({
                  stripe_refund_id: refund.id,
                  status: nextStatus,
                  amount_subunits: Number(refund.amount),
                  currency: String(refund.currency || transaction.currency).toLowerCase(),
                  updated_at: new Date().toISOString(),
                })
                .eq("id", ledgerEntry.id);
              if (updateRefundError) throw updateRefundError;
            }
          } else {
            const { error: insertRefundError } = await admin.from("payment_refunds").insert({
              payment_transaction_id: transaction.id,
              stripe_refund_id: refund.id,
              idempotency_key: `stripe-webhook-refund-${refund.id}`,
              amount_subunits: Number(refund.amount),
              currency: String(refund.currency || transaction.currency).toLowerCase(),
              status: nextStatus,
              reason: "external_or_dashboard_refund",
            });
            if (insertRefundError && insertRefundError.code !== "23505") throw insertRefundError;
          }

          const { error: reconcileError } = await admin.rpc("reconcile_payment_refunds", {
            p_transaction_id: transaction.id,
          });
          if (reconcileError) throw reconcileError;

          if (nextStatus === "succeeded") {
            try {
              await sendBookingEmail(admin, transaction.booking_id, "refund_confirmed", refund.id);
            } catch (emailError) {
              console.error("Refund confirmation email failed:", emailError);
            }
          }
        }
      }
    }

    const { error: processedError } = await admin.from("stripe_webhook_events")
      .update({ processed_at: new Date().toISOString(), processing_started_at: null })
      .eq("stripe_event_id", event.id);
    if (processedError) throw processedError;
    ownsProcessingLease = false;

    return response({ received: true });
  } catch (error) {
    if (ownsProcessingLease) {
      const { error: releaseError } = await admin.from("stripe_webhook_events")
        .update({ processing_started_at: null })
        .eq("stripe_event_id", event.id)
        .is("processed_at", null);
      if (releaseError) console.error("Unable to release Stripe webhook processing lease:", releaseError.message);
    }
    console.error(`Stripe webhook processing failed (${event.id}):`, error);
    return response({ error: "Webhook processing failed. Stripe can retry this event." }, 500);
  }
});
