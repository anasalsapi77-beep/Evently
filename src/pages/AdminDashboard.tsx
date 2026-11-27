import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity, ArrowLeft, CalendarDays, Check, ChevronDown, Landmark, RefreshCw,
  Search, ShieldCheck, Ticket, Users,
} from "lucide-react";
import { supabase } from "../services/supabase";
import "./AdminDashboard.css";

type AdminUser = {
  user_id: string;
  full_name: string;
  role: "user" | "organizer" | "admin";
  created_at: string;
  events_count: number;
  confirmed_bookings_count: number;
};

type AdminEvent = {
  event_id: string;
  title: string;
  category: string;
  organizer_id: string;
  organizer_name: string;
  starts_at: string;
  price: number | string;
  currency: string;
  capacity: number;
  status: "draft" | "published" | "cancelled" | "completed";
  confirmed_bookings: number;
  tickets_reserved: number;
};

type PaymentAccount = {
  user_id: string;
  country: string;
  currency: string;
  charges_enabled: boolean;
  payouts_enabled: boolean;
  onboarding_complete: boolean;
  disabled_reason: string | null;
};

type Tab = "users" | "events" | "payments";

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleDateString("en-MY", { dateStyle: "medium" });
}

function formatPrice(value: number | string, currency: string) {
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: currency || "MYR",
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

export default function AdminDashboard() {
  const [tab, setTab] = useState<Tab>("users");
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<PaymentAccount[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingKey, setSavingKey] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [userResult, eventResult, paymentResult] = await Promise.all([
        supabase.rpc("admin_list_users"),
        supabase.rpc("admin_list_events"),
        supabase.from("organizer_payment_accounts").select("user_id, country, currency, charges_enabled, payouts_enabled, onboarding_complete, disabled_reason"),
      ]);
      if (userResult.error || eventResult.error || paymentResult.error) {
        throw new Error(userResult.error?.message || eventResult.error?.message || paymentResult.error?.message || "Unable to load administration data.");
      }
      setUsers((userResult.data ?? []) as AdminUser[]);
      setEvents((eventResult.data ?? []) as AdminEvent[]);
      setPaymentAccounts((paymentResult.data ?? []) as PaymentAccount[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load administration data. Please try again.");
      setUsers([]);
      setEvents([]);
      setPaymentAccounts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const summary = useMemo(() => ({
    users: users.length,
    organizers: users.filter((entry) => entry.role === "organizer").length,
    events: events.length,
    published: events.filter((entry) => entry.status === "published").length,
    readyPayments: paymentAccounts.filter((entry) => entry.charges_enabled && entry.payouts_enabled && entry.onboarding_complete).length,
  }), [users, events, paymentAccounts]);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter((entry) =>
      `${entry.full_name} ${entry.role} ${entry.user_id}`.toLowerCase().includes(query),
    );
  }, [users, search]);

  const filteredEvents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return events.filter((entry) =>
      `${entry.title} ${entry.organizer_name} ${entry.category} ${entry.status}`.toLowerCase().includes(query),
    );
  }, [events, search]);

  const filteredPaymentAccounts = useMemo(() => {
    const query = search.trim().toLowerCase();
    const accountByUser = new Map(paymentAccounts.map((account) => [account.user_id, account]));
    return users.filter((entry) => entry.role === "organizer").map((entry) => ({
      user: entry,
      account: accountByUser.get(entry.user_id) ?? null,
    })).filter(({ user, account }) =>
      `${user.full_name} ${user.user_id} ${account?.country ?? "not connected"} ${account?.currency ?? ""} ${account?.disabled_reason ?? ""}`.toLowerCase().includes(query),
    );
  }, [users, paymentAccounts, search]);

  async function changeRole(entry: AdminUser, nextRole: "user" | "organizer") {
    if (savingKey) return;
    const verb = nextRole === "organizer" ? "grant organizer access to" : "remove organizer access from";
    if (!window.confirm(`Are you sure you want to ${verb} ${entry.full_name || "this user"}?`)) return;
    setSavingKey(entry.user_id);
    setError("");
    setNotice("");
    const { error: updateError } = await supabase.rpc("admin_set_user_role", {
      p_user_id: entry.user_id,
      p_role: nextRole,
    });
    if (updateError) setError(updateError.message);
    else {
      setNotice("User role updated.");
      await loadData();
    }
    setSavingKey("");
  }

  async function changeEventStatus(entry: AdminEvent, nextStatus: AdminEvent["status"]) {
    if (savingKey) return;
    if (nextStatus === "cancelled" && !window.confirm(`Cancel “${entry.title}”? Active paid bookings must be refunded first.`)) return;
    setSavingKey(entry.event_id);
    setError("");
    setNotice("");
    try {
      if (nextStatus === "cancelled") {
        const { data, error: cancelError } = await supabase.functions.invoke("stripe-connect", {
          body: { action: "cancel-event", eventId: entry.event_id },
        });
        if (cancelError) throw cancelError;
        const result = data as { cancelled?: boolean; refundedBookings?: number } | null;
        if (!result?.cancelled) throw new Error("The event cancellation was not confirmed by the server.");
        setNotice(`Event cancelled. ${result.refundedBookings ?? 0} paid booking refund(s) completed.`);
      } else {
        const { error: updateError } = await supabase.rpc("admin_set_event_status", {
          p_event_id: entry.event_id,
          p_status: nextStatus,
        });
        if (updateError) throw updateError;
        setNotice("Event status updated.");
      }
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update this event.");
    } finally {
      setSavingKey("");
    }
  }

  return (
    <main className="admin-page">
      <header className="admin-header">
        <Link to="/" className="admin-brand"><span><ShieldCheck size={20} /></span>evently<span>.</span></Link>
        <div className="admin-header-actions">
          <span className="admin-header-label">Platform administration</span>
          <Link to="/" className="admin-back-link"><ArrowLeft size={16} /> Marketplace</Link>
        </div>
      </header>

      <section className="admin-main">
        <div className="admin-page-heading">
          <div>
            <span className="admin-eyebrow">CONTROL CENTRE</span>
            <h1>Platform overview</h1>
            <p>Manage Evently accounts and published event activity.</p>
          </div>
          <button className="admin-refresh" type="button" onClick={() => void loadData()} disabled={loading}>
            <RefreshCw size={16} className={loading ? "admin-spin" : ""} /> Refresh
          </button>
        </div>

        <div className="admin-stats-grid">
          <article><span><Users size={19} /></span><small>Registered users</small><strong>{summary.users}</strong></article>
          <article><span><ShieldCheck size={19} /></span><small>Organizers</small><strong>{summary.organizers}</strong></article>
          <article><span><CalendarDays size={19} /></span><small>Total events</small><strong>{summary.events}</strong></article>
          <article><span><Activity size={19} /></span><small>Published events</small><strong>{summary.published}</strong></article>
          <article><span><ShieldCheck size={19} /></span><small>Ready for payments</small><strong>{summary.readyPayments}</strong></article>
        </div>

        <div className="admin-toolbar">
          <div className="admin-tabs" role="tablist" aria-label="Administration sections">
            <button type="button" role="tab" aria-selected={tab === "users"} className={tab === "users" ? "active" : ""} onClick={() => { setTab("users"); setSearch(""); }}><Users size={16} /> Users</button>
            <button type="button" role="tab" aria-selected={tab === "events"} className={tab === "events" ? "active" : ""} onClick={() => { setTab("events"); setSearch(""); }}><CalendarDays size={16} /> Events</button>
            <button type="button" role="tab" aria-selected={tab === "payments"} className={tab === "payments" ? "active" : ""} onClick={() => { setTab("payments"); setSearch(""); }}><Landmark size={16} /> Payments</button>
          </div>
          <label className="admin-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={tab === "users" ? "Search users..." : tab === "events" ? "Search events..." : "Search organizers..."} /></label>
        </div>

        {error && <div className="admin-alert error" role="alert">{error}</div>}
        {notice && <div className="admin-alert success" role="status"><Check size={16} /> {notice}</div>}

        {loading ? (
          <div className="admin-loading"><span className="admin-spinner" /> Loading platform data...</div>
        ) : tab === "users" ? (
          <section className="admin-table-card">
            <div className="admin-table-heading"><div><h2>Accounts</h2><p>Manage access to organizer tools.</p></div><span>{filteredUsers.length} accounts</span></div>
            {filteredUsers.length === 0 ? <div className="admin-empty">No users match this search.</div> : (
              <div className="admin-table-scroll"><table>
                <thead><tr><th>User</th><th>Role</th><th>Joined</th><th>Events</th><th>Bookings</th><th>Access</th></tr></thead>
                <tbody>{filteredUsers.map((entry) => (
                  <tr key={entry.user_id}>
                    <td><strong>{entry.full_name || "Unnamed user"}</strong><small>{entry.user_id}</small></td>
                    <td><span className={`admin-role ${entry.role}`}>{entry.role}</span></td>
                    <td>{formatDate(entry.created_at)}</td>
                    <td>{entry.events_count}</td>
                    <td>{entry.confirmed_bookings_count}</td>
                    <td>{entry.role === "admin" ? <span className="admin-protected">Protected</span> : (
                      <label className="admin-role-control"><select value={entry.role} disabled={savingKey === entry.user_id} onChange={(event) => void changeRole(entry, event.target.value as "user" | "organizer")} aria-label={`Change role for ${entry.full_name}`}><option value="user">User</option><option value="organizer">Organizer</option></select><ChevronDown size={14} /></label>
                    )}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
        ) : tab === "events" ? (
          <section className="admin-table-card">
            <div className="admin-table-heading"><div><h2>Events</h2><p>Review event information and visibility status.</p></div><span>{filteredEvents.length} events</span></div>
            {filteredEvents.length === 0 ? <div className="admin-empty">No events match this search.</div> : (
              <div className="admin-table-scroll"><table>
                <thead><tr><th>Event</th><th>Organizer</th><th>Date</th><th>Price</th><th>Tickets</th><th>Status</th><th>Bookings</th><th>Update</th></tr></thead>
                <tbody>{filteredEvents.map((entry) => (
                  <tr key={entry.event_id}>
                    <td><strong>{entry.title}</strong><small>{entry.category}</small></td>
                    <td>{entry.organizer_name}</td>
                    <td>{formatDate(entry.starts_at)}</td>
                    <td>{formatPrice(entry.price, entry.currency)}</td>
                    <td>{entry.tickets_reserved} / {entry.capacity}</td>
                    <td><span className={`admin-status ${entry.status}`}>{entry.status}</span></td>
                    <td><Link className="admin-bookings-link" to={`/organizer/events/${entry.event_id}/bookings`}>Manage</Link></td>
                    <td><label className="admin-role-control"><select value={entry.status} disabled={savingKey === entry.event_id} onChange={(event) => void changeEventStatus(entry, event.target.value as AdminEvent["status"])} aria-label={`Change status for ${entry.title}`}><option value="draft">Draft</option><option value="published">Published</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select><ChevronDown size={14} /></label></td>
                  </tr>
                ))}</tbody>
              </table></div>
            )}
          </section>
        ) : (
          <section className="admin-table-card">
            <div className="admin-table-heading"><div><h2>Organizer payment setup</h2><p>Monitor Stripe onboarding and payout readiness. Account credentials are never shown.</p></div><span>{filteredPaymentAccounts.length} organizers</span></div>
            {filteredPaymentAccounts.length === 0 ? <div className="admin-empty">No organizers match this search.</div> : (
              <div className="admin-table-scroll"><table>
                <thead><tr><th>Organizer</th><th>Country / Currency</th><th>Card payments</th><th>Payouts</th><th>Account readiness</th></tr></thead>
                <tbody>{filteredPaymentAccounts.map(({ user, account }) => {
                  const ready = Boolean(account?.charges_enabled && account?.payouts_enabled && account?.onboarding_complete);
                  return <tr key={user.user_id}>
                    <td><strong>{user.full_name || "Unnamed organizer"}</strong><small>{user.user_id}</small></td>
                    <td>{account ? `${account.country} · ${account.currency}` : "Not connected"}</td>
                    <td><span className={`admin-status ${account?.charges_enabled ? "published" : "draft"}`}>{account?.charges_enabled ? "Enabled" : "Pending"}</span></td>
                    <td><span className={`admin-status ${account?.payouts_enabled ? "published" : "draft"}`}>{account?.payouts_enabled ? "Enabled" : "Pending"}</span></td>
                    <td><span className={`admin-status ${ready ? "published" : "draft"}`}>{ready ? "Ready" : account ? "Action required" : "Not connected"}</span>{account?.disabled_reason && <small className="admin-payment-reason">{account.disabled_reason.replaceAll("_", " ")}</small>}</td>
                  </tr>;
                })}</tbody>
              </table></div>
            )}
          </section>
        )}

        <p className="admin-footnote"><Ticket size={15} /> Payment controls stay with Stripe and each organizer's connected account; the admin panel displays readiness only.</p>
      </section>
    </main>
  );
}
