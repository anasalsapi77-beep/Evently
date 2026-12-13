import Stripe from "npm:stripe@23.2.0";
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.119.2";
import { sendBookingEmail } from "../_shared/email.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";

function readDefaultKey(dictionaryName: string): string {
  const raw = Deno.env.get(dictionaryName);
  if (!raw) return "";
  try {
    const values = JSON.parse(raw) as Record<string, unknown>;
    return typeof values.default === "string" ? values.default : "";
  } catch {
    return "";
  }
}

// Prefer the current publishable/secret key dictionaries; retain legacy fallbacks
// for existing Supabase projects and local CLI environments.
const SUPABASE_ANON_KEY = readDefaultKey("SUPABASE_PUBLISHABLE_KEYS")
  || Deno.env.get("SUPABASE_PUBLISHABLE_KEY")
  || Deno.env.get("SUPABASE_ANON_KEY")
  || "";
const SUPABASE_SERVICE_ROLE_KEY = readDefaultKey("SUPABASE_SECRET_KEYS")
  || Deno.env.get("SUPABASE_SECRET_KEY")
  || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  || "";
const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const APP_BASE_URL = (Deno.env.get("APP_BASE_URL") ?? "").replace(/\/$/, "");
const ALLOWED_ORIGINS = (Deno.env.get("APP_ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);

const admin = SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  : null;

function json(body: unknown, status = 200, origin?: string | null) {
  const allowed = origin && (
    origin === APP_BASE_URL ||
    ALLOWED_ORIGINS.includes(origin) ||
    /^http:\/\/localhost(:\d+)?$/.test(origin)
  ) ? origin : "";

  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...(allowed ? {
        "Access-Control-Allow-Origin": allowed,
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin",
      } : {}),
    },
  });
}

function message(error: unknown) {
  return error instanceof Error ? error.message : "Unexpected server error.";
}

function getStripe() {
  if (!STRIPE_SECRET_KEY) throw new Error("Stripe is not configured. Add STRIPE_SECRET_KEY to Supabase Edge Function secrets.");
  return new Stripe(STRIPE_SECRET_KEY);
}

// New connected accounts use Stripe Accounts v2. This is the supported
// Malaysia model for direct charges with Stripe collecting its fees and
// covering connected-account negative-balance liability.
const STRIPE_V2_VERSION = "2026-11-18.endive";

type StripeV2Account = {
  id: string;
  object?: string;
  dashboard?: string;
  configuration?: {
    merchant?: {
      capabilities?: {
        card_payments?: { status?: string; status_details?: Array<{ code?: string }> };
        stripe_balance?: { payouts?: { status?: string; status_details?: Array<{ code?: string }> } };
      };
    };
  };
  requirements?: {
    entries?: Array<{
      code?: string;
      description?: string;
      awaiting_action_from?: string;
      minimum_deadline?: { status?: string };
    }>;
  };
};

async function stripeV2Request<T>(
  path: string,
  method: "GET" | "POST",
  payload?: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<T> {
  if (!STRIPE_SECRET_KEY) throw new Error("Stripe is not configured. Add STRIPE_SECRET_KEY to Supabase Edge Function secrets.");
  const headers: Record<string, string> = {
    Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
    "Stripe-Version": STRIPE_V2_VERSION,
  };
  if (payload) headers["Content-Type"] = "application/json";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

  const response = await fetch(`https://api.stripe.com${path}`, {
    method,
    headers,
    ...(payload && method !== "GET" ? { body: JSON.stringify(payload) } : {}),
  });
  const result = await response.json().catch(() => ({})) as {
    error?: { message?: string; code?: string };
  } & T;
  if (!response.ok) {
    const detail = result.error?.message || `Stripe Accounts v2 request failed (${response.status}).`;
    throw new Error(detail);
  }
  return result;
}

function mapV2MerchantStatus(account: StripeV2Account) {
  const merchant = account.configuration?.merchant;
  const chargesEnabled = merchant?.capabilities?.card_payments?.status === "active";
  const payoutsEnabled = merchant?.capabilities?.stripe_balance?.payouts?.status === "active";
  const blockingRequirements = (account.requirements?.entries ?? []).filter((entry) =>
    entry.awaiting_action_from === "user" && entry.minimum_deadline?.status !== "eventually_due"
  );
  const disabledReason = blockingRequirements
    .map((entry) => entry.description || entry.code)
    .filter(Boolean)
    .join("; ") ||
    merchant?.capabilities?.card_payments?.status_details?.[0]?.code ||
    merchant?.capabilities?.stripe_balance?.payouts?.status_details?.[0]?.code || null;

  return {
    chargesEnabled,
    payoutsEnabled,
    onboardingComplete: chargesEnabled && payoutsEnabled && blockingRequirements.length === 0,
    disabledReason: disabledReason ? String(disabledReason) : null,
  };
}

async function retrieveV2Account(accountId: string) {
  const query = new URLSearchParams();
  ["configuration.merchant", "requirements", "identity", "defaults"].forEach((field, index) => {
    query.set(`include[${index}]`, field);
  });
  return await stripeV2Request<StripeV2Account>(
    `/v2/core/accounts/${encodeURIComponent(accountId)}?${query.toString()}`,
    "GET",
  );
}

async function authenticate(request: Request): Promise<{
  userId: string;
  email: string | null;
  userClient: SupabaseClient;
}> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !admin) {
    throw new Error("Supabase Edge Function environment is incomplete.");
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) throw new Error("Authentication required.");

  const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await userClient.auth.getUser();
  if (error || !data.user) throw new Error("Your session is invalid. Please sign in again.");

  return { userId: data.user.id, email: data.user.email ?? null, userClient };
}

async function requireOrganizer(userId: string) {
  if (!admin) throw new Error("Supabase service configuration is missing.");
  const { data, error } = await admin
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  if (data?.role !== "organizer" && data?.role !== "admin") {
    throw new Error("Organizer access is required.");
  }
}

function baseUrl(request: Request) {
  if (APP_BASE_URL) return APP_BASE_URL;
  const origin = request.headers.get("Origin") ?? "";
  if (/^http:\/\/localhost(:\d+)?$/.test(origin)) return origin;
  throw new Error("Set APP_BASE_URL in Supabase Edge Function secrets before using Stripe redirects.");
}

async function startConnect(request: Request, userId: string, email: string | null, body: Record<string, unknown>) {
  if (!admin) throw new Error("Supabase service configuration is missing.");
  await requireOrganizer(userId);

  const businessType = body.businessType === "company" ? "company" : "individual";
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("full_name")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) throw profileError;

  const { data: existing, error: accountError } = await admin
    .from("organizer_payment_accounts")
    .select("stripe_account_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (accountError) throw accountError;

  let accountId = existing?.stripe_account_id as string | undefined;
  if (accountId) {
    // Do not silently replace a legacy or inaccessible connected account.
    // No connected accounts existed in this Evently project when this migration
    // was prepared; existing IDs require an explicit Stripe-assisted migration.
    await retrieveV2Account(accountId);
  } else {
    const account = await stripeV2Request<StripeV2Account>(
      "/v2/core/accounts",
      "POST",
      {
        contact_email: email ?? undefined,
        display_name: String(profile?.full_name || email || "Evently Organizer").slice(0, 100),
        identity: { country: "my", entity_type: businessType },
        configuration: {
          merchant: { capabilities: { card_payments: { requested: true } } },
        },
        defaults: {
          currency: "myr",
          responsibilities: { fees_collector: "stripe", losses_collector: "stripe" },
        },
        dashboard: "full",
        include: ["configuration.merchant", "identity", "defaults", "requirements"],
      },
      `evently-connect-v2-${userId}`,
    );
    accountId = account.id;

    const initial = mapV2MerchantStatus(account);
    const { error: saveError } = await admin.from("organizer_payment_accounts").upsert({
      user_id: userId,
      provider: "stripe",
      stripe_account_id: accountId,
      country: "MY",
      entity_type: businessType,
      currency: "MYR",
      charges_enabled: initial.chargesEnabled,
      payouts_enabled: initial.payoutsEnabled,
      onboarding_complete: initial.onboardingComplete,
      disabled_reason: initial.disabledReason,
      updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (saveError) throw saveError;
  }

  const origin = baseUrl(request);
  const link = await stripeV2Request<{ url: string }>(
    "/v2/core/account_links",
    "POST",
    {
      account: accountId,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          collection_options: { fields: "eventually_due", future_requirements: "include" },
          refresh_url: `${origin}/profile?stripe=refresh`,
          return_url: `${origin}/profile?stripe=return`,
        },
      },
    },
  );

  return { url: link.url };
}

async function refreshConnectStatus(userId: string) {
  if (!admin) throw new Error("Supabase service configuration is missing.");
  await requireOrganizer(userId);
  const { data: row, error } = await admin
    .from("organizer_payment_accounts")
    .select("stripe_account_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!row?.stripe_account_id) return { connected: false };

  const account = await retrieveV2Account(row.stripe_account_id);
  const status = mapV2MerchantStatus(account);
  const { error: updateError } = await admin
    .from("organizer_payment_accounts")
    .update({
      charges_enabled: status.chargesEnabled,
      payouts_enabled: status.payoutsEnabled,
      onboarding_complete: status.onboardingComplete,
      disabled_reason: status.disabledReason,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);
  if (updateError) throw updateError;

  return {
    connected: true,
    chargesEnabled: status.chargesEnabled,
    payoutsEnabled: status.payoutsEnabled,
    onboardingComplete: status.onboardingComplete,
    disabledReason: status.disabledReason,
    dashboardUrl: "https://dashboard.stripe.com/",
  };
}

async function refreshOrganizerMerchantStatus(organizerId: string) {
  if (!admin) throw new Error("Supabase service configuration is missing.");
  const { data: row, error } = await admin
    .from("organizer_payment_accounts")
    .select("stripe_account_id")
    .eq("user_id", organizerId)
    .maybeSingle();
  if (error) throw error;
  if (!row?.stripe_account_id) throw new Error("The organizer has not connected a Stripe account yet.");

  const account = await retrieveV2Account(row.stripe_account_id);
  const status = mapV2MerchantStatus(account);
  const { error: updateError } = await admin.from("organizer_payment_accounts")
    .update({
      charges_enabled: status.chargesEnabled,
      payouts_enabled: status.payoutsEnabled,
      onboarding_complete: status.onboardingComplete,
      disabled_reason: status.disabledReason,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", organizerId);
  if (updateError) throw updateError;
  if (!status.chargesEnabled || !status.payoutsEnabled) {
    throw new Error(
      status.disabledReason
        ? `The organizer's Stripe account is not ready: ${status.disabledReason}`
        : "The organizer's Stripe account is not yet enabled for both card payments and payouts.",
    );
  }

  return row.stripe_account_id as string;
}

async function createCheckout(userClient: SupabaseClient, request: Request, userId: string, body: Record<string, unknown>) {
  if (!admin) throw new Error("Supabase service configuration is missing.");
  const eventId = typeof body.eventId === "string" ? body.eventId : "";
  const quantity = Number(body.quantity);
  if (!eventId || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
    throw new Error("Choose a valid event and ticket quantity.");
  }

  const { data: event, error: eventLookupError } = await admin
    .from("events")
    .select("organizer_id")
    .eq("id", eventId)
    .maybeSingle();
  if (eventLookupError) throw eventLookupError;
  if (!event?.organizer_id) throw new Error("Event not found.");
  // Do not trust cached database flags alone: re-check current Stripe v2
  // capabilities before reserving a paid ticket.
  await refreshOrganizerMerchantStatus(event.organizer_id);
  // Resume an existing pending checkout instead of creating another booking.
  const { data: existingBooking, error: existingBookingError } = await admin
    .from("bookings")
    .select("id, quantity")
    .eq("event_id", eventId)
    .eq("user_id", userId)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingBookingError) throw existingBookingError;

  if (existingBooking) {
    if (existingBooking.quantity !== quantity) {
      throw new Error(
        "You already have a pending checkout with a different ticket quantity. Resume it or wait for it to expire.",
      );
    }

    const { data: existingPayment, error: existingPaymentError } = await admin
      .from("payment_transactions")
      .select("connected_account_id, checkout_session_id, status")
      .eq("booking_id", existingBooking.id)
      .maybeSingle();

    if (existingPaymentError) throw existingPaymentError;

    if (
      !existingPayment ||
      existingPayment.status !== "pending" ||
      !existingPayment.connected_account_id ||
      !existingPayment.checkout_session_id
    ) {
      throw new Error(
        "Your previous checkout is still being processed. Please refresh your bookings before retrying.",
      );
    }

    const stripe = getStripe();

    const existingSession = await stripe.checkout.sessions.retrieve(
      existingPayment.checkout_session_id,
      undefined,
      {
        stripeAccount: String(existingPayment.connected_account_id),
      },
    );

    if (
      existingSession.status === "open" &&
      existingSession.url &&
      existingSession.expires_at > Math.floor(Date.now() / 1000)
    ) {
      return {
        url: existingSession.url,
        bookingId: existingBooking.id,
      };
    }

    if (existingSession.status === "complete") {
      throw new Error(
        "Payment was already submitted. Refresh My Tickets to check its status.",
      );
    }

    throw new Error(
      "Your previous checkout has expired or is no longer available. Refresh your booking status before trying again.",
    );
  }

  const { data, error } = await userClient.rpc("create_paid_booking", {
    p_event_id: eventId,
    p_quantity: quantity,
  });
  if (error) throw error;
  const booking = Array.isArray(data) ? data[0] : data;
  if (!booking?.booking_id || !booking.connected_account_id) {
    throw new Error("The paid booking could not be prepared.");
  }

  const stripe = getStripe();
  const expiresAt = Math.floor(new Date(booking.expires_at).getTime() / 1000);
  // A network timeout can happen after Stripe created a session. Never cancel
  // the pending booking on an ambiguous API error: that could leave a payable
  // Checkout URL attached to a cancelled ticket reservation. The reservation
  // expires at the same time as the Checkout Session (31 minutes).
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    expires_at: expiresAt,
    customer_email: booking.customer_email ?? undefined,
    client_reference_id: booking.booking_id,
    metadata: { booking_id: booking.booking_id, event_id: eventId },
    payment_intent_data: {
      metadata: { booking_id: booking.booking_id, event_id: eventId },
    },
    line_items: [{
      quantity,
      price_data: {
        currency: String(booking.currency).toLowerCase(),
        unit_amount: Number(booking.unit_amount),
        product_data: { name: String(booking.event_title || "Event ticket") },
      },
    }],
    success_url: `${baseUrl(request)}/payment/result?booking_id=${encodeURIComponent(booking.booking_id)}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl(request)}/events/${encodeURIComponent(eventId)}?payment=cancelled`,
  }, {
    stripeAccount: String(booking.connected_account_id),
    idempotencyKey: `evently-checkout-${booking.booking_id}`,
  });

  if (!session.url) throw new Error("Stripe created a checkout session but did not return a usable URL. The pending reservation will expire automatically.");
  const { error: saveError } = await admin
    .from("payment_transactions")
    .update({ checkout_session_id: session.id, updated_at: new Date().toISOString() })
    .eq("booking_id", booking.booking_id)
    .eq("status", "pending");
  if (saveError) {
    // The webhook also verifies booking ID, connected account, amount and
    // currency; it can safely process a session when this optional cache write
    // failed. Return the active Checkout URL rather than cancelling a payable session.
    console.error("Unable to cache Stripe Checkout session ID:", saveError.message);
  }
  return { url: session.url, bookingId: booking.booking_id };
}

async function refundBooking(userClient: SupabaseClient, body: Record<string, unknown>) {
  if (!admin) throw new Error("Supabase service configuration is missing.");
  const bookingId = typeof body.bookingId === "string" ? body.bookingId : "";
  if (!bookingId) throw new Error("Booking id is required.");

  // This RPC re-checks the authenticated caller's relationship to the booking,
  // locks the payment row, and creates/reuses one durable refund attempt.
  const requestedAmount = body.amountSubunits === undefined || body.amountSubunits === null
    ? null
    : Number(body.amountSubunits);
  if (requestedAmount !== null && (!Number.isSafeInteger(requestedAmount) || requestedAmount <= 0)) {
    throw new Error("Refund amount must be a positive integer in the currency's minor units.");
  }
  if (body.forEventCancellation === true && requestedAmount !== null) {
    throw new Error("Event cancellation must refund the full remaining balance.");
  }

  const { data, error } = await userClient.rpc("start_payment_refund", {
    p_booking_id: bookingId,
    p_for_event_cancellation: body.forEventCancellation === true,
    p_refund_amount_subunits: requestedAmount,
  });
  if (error) throw error;
  const attempt = Array.isArray(data) ? data[0] : data;
  if (
    !attempt?.refund_attempt_id || !attempt.payment_transaction_id ||
    !attempt.idempotency_key || !attempt.payment_intent_id ||
    !attempt.connected_account_id
  ) {
    throw new Error("The refund request could not be prepared securely.");
  }

  let refund: Stripe.Refund;
  try {
    refund = await getStripe().refunds.create({
      payment_intent: String(attempt.payment_intent_id),
      amount: Number(attempt.amount_subunits),
      reason: "requested_by_customer",
      metadata: {
        booking_id: bookingId,
        event_id: typeof body.eventId === "string" ? body.eventId : "",
        refund_attempt_id: String(attempt.refund_attempt_id),
      },
    }, {
      stripeAccount: String(attempt.connected_account_id),
      idempotencyKey: String(attempt.idempotency_key),
    });
  } catch (error) {
    // For a definite client-side Stripe rejection, close the attempt and
    // restore the aggregate payment state. Network/5xx errors remain pending:
    // retrying uses the same Stripe idempotency key and cannot double-refund.
    const statusCode = (error as { statusCode?: number })?.statusCode;
    if (typeof statusCode === "number" && statusCode >= 400 && statusCode < 500 && statusCode !== 429) {
      const { error: attemptError } = await admin.from("payment_refunds")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("id", attempt.refund_attempt_id)
        .is("stripe_refund_id", null);
      if (attemptError) console.error("Unable to mark rejected refund attempt as failed:", attemptError.message);
      const { error: reconcileError } = await admin.rpc("reconcile_payment_refunds", {
        p_transaction_id: attempt.payment_transaction_id,
      });
      if (reconcileError) console.error("Unable to reconcile rejected refund attempt:", reconcileError.message);
    }
    throw error;
  }

  const refundStatus = refund.status === "succeeded"
    ? "succeeded"
    : refund.status === "requires_action"
      ? "requires_action"
      : refund.status === "failed"
        ? "failed"
        : refund.status === "canceled"
          ? "canceled"
          : "pending";

  const { error: attemptUpdateError } = await admin.from("payment_refunds")
    .update({
      stripe_refund_id: refund.id,
      status: refundStatus,
      updated_at: new Date().toISOString(),
    })
    .eq("id", attempt.refund_attempt_id);
  if (attemptUpdateError) {
    // The signed Stripe webhook can still reconcile this attempt. Do not issue
    // another refund with a new idempotency key if this cache update fails.
    console.error("Unable to save Stripe refund reference:", attemptUpdateError.message);
    throw new Error("Stripe received the refund request, but Evently could not save its status yet. Refresh the booking shortly; it will be reconciled by Stripe's webhook.");
  }

  const { data: reconciled, error: reconcileError } = await admin.rpc("reconcile_payment_refunds", {
    p_transaction_id: attempt.payment_transaction_id,
  });
  if (reconcileError) {
    console.error("Unable to reconcile Stripe refund:", reconcileError.message);
    throw new Error("Stripe received the refund request. Evently is waiting to reconcile the verified refund status.");
  }
  const state = Array.isArray(reconciled) ? reconciled[0] : reconciled;
  return {
    status: state?.payment_status ?? (refundStatus === "succeeded" ? "partially_refunded" : "refund_pending"),
    refundId: refund.id,
    refundedAmount: Number(state?.refunded_amount_subunits ?? 0),
    refunded: state?.payment_status === "refunded",
    refundedAmountSubunits: Number(state?.refunded_amount_subunits ?? 0),
  };
}

async function cancelEventAndRefund(userClient: SupabaseClient, userId: string, body: Record<string, unknown>) {
  if (!admin) throw new Error("Supabase service configuration is missing.");
  const eventId = typeof body.eventId === "string" ? body.eventId : "";
  if (!eventId) throw new Error("Event id is required.");

  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("role").eq("id", userId).maybeSingle();
  if (profileError) throw profileError;
  if (profile?.role !== "organizer" && profile?.role !== "admin") throw new Error("Organizer access is required.");

  const { data: event, error: eventError } = await admin.from("events")
    .select("id, title, organizer_id, status")
    .eq("id", eventId).maybeSingle();
  if (eventError) throw eventError;
  if (!event) throw new Error("Event not found.");
  if (event.organizer_id !== userId && profile.role !== "admin") throw new Error("You do not have permission to cancel this event.");
  if (!["draft", "published"].includes(event.status)) throw new Error("Only draft or published events can be cancelled.");

  // Snapshot only active confirmed bookings before changing any of them.
  // Previously cancelled buyer bookings must not receive an event-cancellation email.
  const { data: activeBookings, error: activeBookingsError } = await admin.from("bookings")
    .select("id, total_price")
    .eq("event_id", eventId)
    .eq("status", "confirmed");
  if (activeBookingsError) throw activeBookingsError;
  const paidBookings = (activeBookings ?? []).filter((booking) => Number(booking.total_price) > 0);

  let refundedCount = 0;
  for (const booking of paidBookings) {
    const result = await refundBooking(userClient, {
      bookingId: booking.id,
      eventId,
      forEventCancellation: true,
    });
    if (!result.refunded) {
      throw new Error(`Refund for booking ${booking.id} is still ${result.status}. ${refundedCount} earlier refund(s) may already have completed. Refresh and retry after Stripe confirms the pending refund.`);
    }
    refundedCount += 1;
  }

  const { error: cancelError } = await userClient.rpc("cancel_event", { p_event_id: eventId });
  if (cancelError) {
    throw new Error(`All ${refundedCount} paid refund(s) completed, but the event could not be cancelled: ${cancelError.message}`);
  }

  for (const booking of activeBookings ?? []) {
    try {
      await sendBookingEmail(admin, booking.id, "event_cancelled");
    } catch (emailError) {
      // The event cancellation is already committed; email retries are handled
      // independently and must not roll back or misreport the cancellation.
      console.error("Event cancellation email failed:", emailError);
    }
  }
  return { cancelled: true, refundedBookings: refundedCount };
}

Deno.serve(async (request) => {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": origin && (origin === APP_BASE_URL || ALLOWED_ORIGINS.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin)) ? origin : "",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin",
      },
    });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);

  try {
    const { userId, email, userClient } = await authenticate(request);
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const action = body.action;

    let result: unknown;
    if (action === "connect-start") {
      result = await startConnect(request, userId, email, body);
    } else if (action === "connect-status") {
      result = await refreshConnectStatus(userId);
    } else if (action === "checkout") {
      result = await createCheckout(userClient, request, userId, body);
    } else if (action === "refund") {
      result = await refundBooking(userClient, body);
    } else if (action === "cancel-event") {
      result = await cancelEventAndRefund(userClient, userId, body);
    } else {
      return json({ error: "Unsupported action." }, 400, origin);
    }

    return json(result, 200, origin);
  } catch (error) {
    console.error("stripe-connect handler error:", error);
    const text = message(error);
    const status = /Authentication required|session is invalid/i.test(text) ? 401
      : /Organizer access is required|permission/i.test(text) ? 403
        : /already being processed|already have an active checkout|pending checkout with a different ticket quantity/i.test(text) ? 409
          : /not configured|incomplete|APP_BASE_URL/i.test(text) ? 503
            : 400;
    return json({ error: text }, status, origin);
  }
});
