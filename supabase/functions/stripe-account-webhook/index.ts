import Stripe from "npm:stripe@23.2.0";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const STRIPE_SECRET_KEY = Deno.env.get("STRIPE_SECRET_KEY") ?? "";
const STRIPE_ACCOUNT_WEBHOOK_SECRET = Deno.env.get("STRIPE_ACCOUNT_WEBHOOK_SECRET") ?? "";

function readDefaultSecretKey(): string {
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const values = JSON.parse(raw) as Record<string, unknown>;
      if (typeof values.default === "string") return values.default;
    } catch {
      // Continue with legacy environment variables.
    }
  }
  return Deno.env.get("SUPABASE_SECRET_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}

const SUPABASE_SERVICE_ROLE_KEY = readDefaultSecretKey();

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

type StripeV2MerchantAccount = {
  id: string;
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

function accountState(account: StripeV2MerchantAccount) {
  const merchant = account.configuration?.merchant;
  const chargesEnabled = merchant?.capabilities?.card_payments?.status === "active";
  const payoutsEnabled = merchant?.capabilities?.stripe_balance?.payouts?.status === "active";
  const blockingRequirements = (account.requirements?.entries ?? []).filter((entry) =>
    entry.awaiting_action_from === "user" && entry.minimum_deadline?.status !== "eventually_due"
  );
  const reason = blockingRequirements.map((entry) => entry.description || entry.code).filter(Boolean).join("; ")
    || merchant?.capabilities?.card_payments?.status_details?.[0]?.code
    || merchant?.capabilities?.stripe_balance?.payouts?.status_details?.[0]?.code
    || null;

  return {
    charges_enabled: chargesEnabled,
    payouts_enabled: payoutsEnabled,
    onboarding_complete: chargesEnabled && payoutsEnabled && blockingRequirements.length === 0,
    disabled_reason: reason ? String(reason) : null,
    updated_at: new Date().toISOString(),
  };
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return response({ error: "Method not allowed." }, 405);
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !STRIPE_SECRET_KEY || !STRIPE_ACCOUNT_WEBHOOK_SECRET) {
    console.error("Stripe Accounts v2 webhook secrets are not configured.");
    return response({ error: "Account webhook configuration is incomplete." }, 503);
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) return response({ error: "Missing Stripe signature." }, 400);

  const stripe = new Stripe(STRIPE_SECRET_KEY);
  const cryptoProvider = Stripe.createSubtleCryptoProvider();
  const body = await request.text();

  try {
    // Accounts v2 sends thin event notifications. They must be parsed with
    // parseEventNotificationAsync, not constructEventAsync (snapshot events).
    const client = stripe as unknown as {
      parseEventNotificationAsync: (
        payload: string,
        signature: string,
        secret: string,
        tolerance?: number,
        cryptoProvider?: unknown,
      ) => Promise<{
        id: string;
        type: string;
        relatedObject?: { id?: string; type?: string };
        fetchRelatedObject: () => Promise<unknown>;
      }>;
    };
    const notification = await client.parseEventNotificationAsync(
      body,
      signature,
      STRIPE_ACCOUNT_WEBHOOK_SECRET,
      undefined,
      cryptoProvider,
    );

    if (!(
      notification.type === "v2.core.account.created" ||
      notification.type === "v2.core.account.updated" ||
      notification.type.startsWith("v2.core.account[")
    )) {
      return response({ received: true, ignored: true });
    }

    const related = await notification.fetchRelatedObject() as StripeV2MerchantAccount | null;
    const accountId = related?.id || notification.relatedObject?.id;
    if (!accountId) throw new Error("The account notification did not include a connected account ID.");

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    let ownsProcessingLease = false;
    try {
      const { data: existing, error: lookupError } = await admin
        .from("stripe_webhook_events")
        .select("processed_at")
        .eq("stripe_event_id", notification.id)
        .maybeSingle();
      if (lookupError) throw lookupError;
      if (existing?.processed_at) return response({ received: true, duplicate: true });

      if (!existing) {
        const { error: insertError } = await admin.from("stripe_webhook_events").insert({
          stripe_event_id: notification.id,
          event_type: notification.type,
          connected_account_id: accountId,
        });
        if (insertError && insertError.code !== "23505") throw insertError;
      }

      const claimedAt = new Date();
      const staleBefore = new Date(claimedAt.getTime() - 5 * 60 * 1000).toISOString();
      const { data: lease, error: leaseError } = await admin.from("stripe_webhook_events")
        .update({ processing_started_at: claimedAt.toISOString() })
        .eq("stripe_event_id", notification.id)
        .is("processed_at", null)
        .or(`processing_started_at.is.null,processing_started_at.lt.${staleBefore}`)
        .select("stripe_event_id")
        .maybeSingle();
      if (leaseError) throw leaseError;
      if (!lease) return response({ error: "This account notification is already being processed. Retry shortly." }, 503);
      ownsProcessingLease = true;

      // Do a fresh V2 read to ensure requirements and capability states are
      // complete even when the notification contains only a thin reference.
      const query = new URLSearchParams();
      ["configuration.merchant", "requirements", "identity", "defaults"].forEach((field, index) => {
        query.set(`include[${index}]`, field);
      });
      const accountResponse = await fetch(
        `https://api.stripe.com/v2/core/accounts/${encodeURIComponent(accountId)}?${query.toString()}`,
        {
          headers: {
            Authorization: `Bearer ${STRIPE_SECRET_KEY}`,
            "Stripe-Version": "2026-11-18.endive",
          },
        },
      );
      const account = await accountResponse.json() as StripeV2MerchantAccount & { error?: { message?: string } };
      if (!accountResponse.ok) throw new Error(account.error?.message || "Unable to refresh the connected Stripe account.");

      const { error: updateError } = await admin
        .from("organizer_payment_accounts")
        .update(accountState(account))
        .eq("stripe_account_id", accountId);
      if (updateError) throw updateError;

      const { error: processedError } = await admin.from("stripe_webhook_events")
        .update({ processed_at: new Date().toISOString(), processing_started_at: null })
        .eq("stripe_event_id", notification.id);
      if (processedError) throw processedError;
      ownsProcessingLease = false;

      return response({ received: true });
    } catch (error) {
      if (ownsProcessingLease) {
        const { error: releaseError } = await admin.from("stripe_webhook_events")
          .update({ processing_started_at: null })
          .eq("stripe_event_id", notification.id)
          .is("processed_at", null);
        if (releaseError) console.error("Unable to release Stripe account webhook processing lease:", releaseError.message);
      }
      throw error;
    }
  } catch (error) {
    console.error("Stripe Accounts v2 webhook processing failed:", error);
    return response({ error: "Account webhook processing failed. Stripe can retry this event." }, 500);
  }
});
