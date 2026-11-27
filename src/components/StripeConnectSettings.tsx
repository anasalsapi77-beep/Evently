import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Landmark, RefreshCw, ShieldCheck } from "lucide-react";
import { supabase } from "../services/supabase";

type AccountRow = {
  stripe_account_id: string;
  charges_enabled: boolean;
  payouts_enabled: boolean;
  onboarding_complete: boolean;
  disabled_reason: string | null;
  country: string;
  currency: string;
};

export default function StripeConnectSettings() {
  const [account, setAccount] = useState<AccountRow | null>(null);
  const [businessType, setBusinessType] = useState<"individual" | "company">("individual");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dashboardUrl, setDashboardUrl] = useState("");

  const loadAccount = useCallback(async (refreshStripe = false) => {
    setLoading(true);
    setError("");
    try {
      const { data, error: queryError } = await supabase
        .from("organizer_payment_accounts")
        .select("stripe_account_id, charges_enabled, payouts_enabled, onboarding_complete, disabled_reason, country, currency")
        .maybeSingle();
      if (queryError) throw queryError;
      setAccount((data as AccountRow | null) ?? null);
      if (!data) setDashboardUrl("");
      if (refreshStripe && data) {
        const { data: status, error: statusError } = await supabase.functions.invoke("stripe-connect", { body: { action: "connect-status" } });
        if (statusError) throw statusError;
        const state = status as { connected?: boolean; chargesEnabled?: boolean; payoutsEnabled?: boolean; onboardingComplete?: boolean; disabledReason?: string | null; dashboardUrl?: string | null };
        if (state.connected) {
          setAccount((current) => current ? {
            ...current,
            charges_enabled: Boolean(state.chargesEnabled),
            payouts_enabled: Boolean(state.payoutsEnabled),
            onboarding_complete: Boolean(state.onboardingComplete),
            disabled_reason: state.disabledReason ?? null,
          } : current);
          setDashboardUrl(state.dashboardUrl ?? "");
          setMessage(state.onboardingComplete ? "Your Stripe account is ready to receive ticket payments." : "Stripe still needs some information to activate charges or payouts.");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load your Stripe account. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  const startOnboarding = useCallback(async (redirect = true) => {
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("stripe-connect", {
        body: { action: "connect-start", businessType },
      });
      if (invokeError) throw invokeError;
      const url = (data as { url?: string } | null)?.url;
      if (!url) throw new Error("Stripe did not return an onboarding link.");
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" || !["accounts.stripe.com", "connect.stripe.com"].includes(parsed.hostname)) {
        throw new Error("The onboarding URL is not a trusted Stripe URL.");
      }
      if (redirect) window.location.assign(parsed.toString());
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start Stripe onboarding.");
      setBusy(false);
      return false;
    }
  }, [businessType]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const stripeReturn = params.get("stripe") === "return";
    const stripeRefresh = params.get("stripe") === "refresh";
    void loadAccount(stripeReturn || stripeRefresh);
    // Stripe's one-time onboarding link can expire or be used. The refresh
    // return regenerates a fresh authenticated link before redirecting.
    if (stripeRefresh) void startOnboarding(true);
  }, [loadAccount, startOnboarding]);

  async function connect() {
    await startOnboarding(true);
  }

  async function refresh() {
    setBusy(true);
    try {
      await loadAccount(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stripe-settings-card">
      <div className="stripe-settings-heading">
        <span className="stripe-settings-icon"><Landmark size={20} /></span>
        <div><h3>Payments and payouts</h3><p>Connect a Stripe account to receive ticket payments directly.</p></div>
      </div>
      {loading ? <div className="stripe-settings-state">Loading payment account…</div> : account ? (
        <>
          <div className="stripe-account-status">
            <span className={`stripe-status-dot ${account.onboarding_complete ? "ready" : "pending"}`} />
            <strong>{account.onboarding_complete ? "Stripe account connected" : "Setup in progress"}</strong>
            <small>{account.country} · {account.currency}</small>
          </div>
          <div className="stripe-capabilities">
            <span><ShieldCheck size={15} /> Charges <b>{account.charges_enabled ? "Enabled" : "Pending"}</b></span>
            <span><Landmark size={15} /> Payouts <b>{account.payouts_enabled ? "Enabled" : "Pending"}</b></span>
          </div>
          {account.disabled_reason && <p className="stripe-settings-warning">Stripe requires additional information: {account.disabled_reason.replaceAll("_", " ")}.</p>}
          <div className="stripe-settings-actions">
            {!account.onboarding_complete && <button type="button" className="stripe-connect-primary" onClick={() => void connect()} disabled={busy}><Landmark size={15} /> Continue Stripe setup</button>}
            <button type="button" className="stripe-connect-primary stripe-connect-secondary" onClick={() => void refresh()} disabled={busy}><RefreshCw size={15} /> Refresh Stripe status</button>
            {dashboardUrl && <a href={dashboardUrl} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Stripe dashboard</a>}
          </div>
        </>
      ) : (
        <>
          <p className="stripe-settings-description">Stripe will collect the required identity and bank details securely during its hosted onboarding. Payment activation depends on Stripe review and account eligibility.</p>
          <label className="stripe-business-label" htmlFor="stripe-business-type">Business type</label>
          <select id="stripe-business-type" value={businessType} onChange={(event) => setBusinessType(event.target.value as "individual" | "company")}>
            <option value="individual">Individual</option>
            <option value="company">Company</option>
          </select>
          <button type="button" className="stripe-connect-primary" onClick={() => void connect()} disabled={busy}><Landmark size={16} /> {busy ? "Opening Stripe…" : "Connect Stripe account"}</button>
        </>
      )}
      {message && <p className="stripe-settings-success" role="status">{message}</p>}
      {error && <p className="stripe-settings-error" role="alert">{error}</p>}
      <small className="stripe-settings-footnote">Each organizer is the merchant for their own direct charges. Stripe collects its processing fees and handles negative-balance liability under the platform's approved Malaysia Connect configuration. Refunds are taken from the organizer's Stripe balance; processing fees are not returned.</small>
    </section>
  );
}
