import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, RefreshCw, RotateCcw, Ticket, Users } from "lucide-react";
import { supabase } from "../services/supabase";
import { formatCurrency } from "../services/format";
import { useAuth } from "../hooks/AuthProvider";
import "./OrganizerEventBookings.css";

type EventSummary = { id: string; title: string; starts_at: string; currency: string; status: string };
type Booking = { booking_id: string; ticket_code: string; quantity: number; unit_price: number | string; total_price: number | string; status: string; created_at: string; attendee_name: string };
type PaymentState = { booking_id: string; payment_status: string; amount_subunits: number; refunded_amount_subunits: number; currency: string };

export default function OrganizerEventBookings() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const [event, setEvent] = useState<EventSummary | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [paymentStates, setPaymentStates] = useState<Record<string, PaymentState>>({});
  const [partialAmounts, setPartialAmounts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!id || !user) return;
    setLoading(true); setError("");
    try {
      const [{ data: profile, error: profileError }, bookingResult] = await Promise.all([
        supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
        supabase.rpc("get_organizer_event_bookings", { p_event_id: id }),
      ]);
      if (profileError) throw profileError;
      if (bookingResult.error) throw bookingResult.error;
      let eventRow: EventSummary | null = null;
      if (profile?.role === "admin") {
        const { data, error } = await supabase.rpc("admin_list_events");
        if (error) throw error;
        const found = ((data ?? []) as Array<{ event_id: string; title: string; starts_at: string; currency: string; status: string }>).find((row) => row.event_id === id);
        eventRow = found ? { id: found.event_id, title: found.title, starts_at: found.starts_at, currency: found.currency, status: found.status } : null;
      } else {
        const { data, error } = await supabase.from("events").select("id, title, starts_at, currency, status").eq("id", id).eq("organizer_id", user.id).maybeSingle();
        if (error) throw error;
        eventRow = (data as EventSummary | null) ?? null;
      }
      setEvent(eventRow);
      setBookings((bookingResult.data ?? []) as Booking[]);
      if (eventRow) {
        const { data: paymentData, error: paymentError } = await supabase.rpc("get_organizer_payment_states", { p_event_id: id });
        if (paymentError) throw paymentError;
        const paymentRows = (paymentData ?? []) as PaymentState[];
        setPaymentStates(Object.fromEntries(paymentRows.map((row) => [row.booking_id, row])));
        setPartialAmounts((current) => Object.fromEntries(paymentRows.map((row) => [row.booking_id, current[row.booking_id] ?? ""])));
      } else {
        setPaymentStates({});
        setPartialAmounts({});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load bookings. Please try again.");
      setEvent(null); setBookings([]);
    } finally {
      setLoading(false);
    }
  }, [id, user?.id, user]);

  useEffect(() => { void load(); }, [load]);

  async function refund(booking: Booking, partial = false) {
    const payment = paymentStates[booking.booking_id];
    const remaining = payment ? Math.max(0, Number(payment.amount_subunits) - Number(payment.refunded_amount_subunits)) : 0;
    const entered = partial ? Number(partialAmounts[booking.booking_id]) : remaining;
    const amountSubunits = partial ? Math.round(entered * 100) : undefined;
    if (!payment || remaining <= 0 || (partial && (!Number.isFinite(entered) || entered <= 0 || !Number.isSafeInteger(amountSubunits) || Number(amountSubunits) > remaining))) {
      setError("Enter a valid refund amount that does not exceed the remaining refundable balance.");
      return;
    }
    const displayAmount = formatCurrency((amountSubunits ?? remaining) / 100, event?.currency ?? "MYR");
    const prompt = partial
      ? `Refund ${displayAmount} for ${booking.attendee_name}'s booking? The ticket stays active unless the full remaining balance is refunded.`
      : `Refund the full remaining balance (${displayAmount}) for ${booking.attendee_name}'s booking? The ticket will be cancelled after Stripe confirms the complete refund.`;
    if (!window.confirm(prompt)) return;
    setBusyId(booking.booking_id); setError(""); setNotice("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("stripe-connect", {
        body: { action: "refund", bookingId: booking.booking_id, ...(partial ? { amountSubunits } : {}) },
      });
      if (invokeError) throw invokeError;
      const state = data as { status?: string; refunded?: boolean; refundedAmountSubunits?: number };
      setNotice(state.refunded
        ? "The full remaining refund succeeded and the booking was cancelled."
        : `Refund submitted (${displayAmount}). Current payment status: ${state.status ?? "processing"}. The ticket stays active until the total refunded amount reaches the full payment.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to process the refund. Please try again.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="organizer-bookings-page">
      <header className="organizer-bookings-header"><Link to="/organizer-dashboard" className="organizer-bookings-brand"><Ticket size={20} /> evently<span>.</span></Link><Link to="/organizer-dashboard"><ArrowLeft size={16} /> Dashboard</Link></header>
      <section className="organizer-bookings-main">
        <div className="organizer-bookings-heading"><div><span className="section-kicker">ORGANIZER WORKSPACE</span><h1>Event bookings</h1><p>{event?.title ?? "Manage attendees and ticket reservations."}</p></div><button type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={16} /> Refresh</button></div>
        {error && <div className="organizer-bookings-alert error" role="alert">{error}</div>}
        {notice && <div className="organizer-bookings-alert success" role="status">{notice}</div>}
        {loading ? <div className="organizer-bookings-empty">Loading booking records…</div> : !event ? <div className="organizer-bookings-empty">This event could not be found under your organizer account.</div> : (
          <section className="organizer-bookings-card">
            <div className="organizer-bookings-summary"><span><CalendarDays size={16} /> {new Date(event.starts_at).toLocaleString()}</span><span><Users size={16} /> {bookings.length} bookings</span><span><Ticket size={16} /> {bookings.filter((b) => b.status === "confirmed").reduce((n, b) => n + Number(b.quantity), 0)} confirmed tickets</span></div>
            {bookings.length ? <div className="organizer-bookings-table-wrap"><table><thead><tr><th>Attendee</th><th>Ticket code</th><th>Quantity</th><th>Total</th><th>Status</th><th>Payment / Refunded</th><th>Booked</th><th>Refund actions</th></tr></thead><tbody>{bookings.map((booking) => {
              const paid = Number(booking.total_price) > 0;
              const payment = paymentStates[booking.booking_id];
              const amount = Number(payment?.amount_subunits ?? 0);
              const refunded = Number(payment?.refunded_amount_subunits ?? 0);
              const remaining = Math.max(0, amount - refunded);
              const canRefund = paid && booking.status === "confirmed" && payment && remaining > 0 && ["paid", "partially_refunded"].includes(payment.payment_status);
              const refundBusy = busyId === booking.booking_id;
              return <tr key={booking.booking_id}>
                <td><strong>{booking.attendee_name || "Attendee"}</strong></td>
                <td><code>{booking.ticket_code}</code></td>
                <td>{booking.quantity}</td>
                <td>{formatCurrency(booking.total_price, event.currency)}</td>
                <td><span className={`organizer-booking-status ${booking.status}`}>{booking.status}</span></td>
                <td>{paid && payment ? <div className="organizer-payment-summary"><strong>{payment.payment_status.replaceAll("_", " ")}</strong><small>Refunded {formatCurrency(refunded / 100, payment.currency.toUpperCase())}</small><small>Remaining {formatCurrency(remaining / 100, payment.currency.toUpperCase())}</small></div> : paid ? "Payment record unavailable" : "Not required"}</td>
                <td>{new Date(booking.created_at).toLocaleDateString()}</td>
                <td>{canRefund ? <div className="organizer-refund-actions">
                  <button type="button" className="organizer-refund-button" disabled={Boolean(busyId)} onClick={() => void refund(booking)}><RotateCcw size={14} /> {refundBusy ? "Processing…" : "Full refund"}</button>
                  <div className="organizer-partial-refund"><label htmlFor={`refund-${booking.booking_id}`}>Partial refund ({payment.currency.toUpperCase()})</label><div><input id={`refund-${booking.booking_id}`} type="number" min="0.01" max={(remaining / 100).toFixed(2)} step="0.01" inputMode="decimal" value={partialAmounts[booking.booking_id] ?? ""} onChange={(e) => setPartialAmounts((current) => ({ ...current, [booking.booking_id]: e.target.value }))} placeholder={`Max ${(remaining / 100).toFixed(2)}`} disabled={Boolean(busyId)} /><button type="button" className="organizer-partial-refund-button" disabled={Boolean(busyId) || !partialAmounts[booking.booking_id]} onClick={() => void refund(booking, true)}>Refund amount</button></div></div>
                </div> : paid && payment?.payment_status === "refund_pending" ? <span className="organizer-refund-pending">Refund processing</span> : "—"}</td>
              </tr>;
            })}</tbody></table></div> : <div className="organizer-bookings-empty">There are no bookings for this event yet.</div>}
            <p className="organizer-bookings-footnote">Partial refunds keep the ticket active. The booking is cancelled only after Stripe confirms that the total refunded amount equals the original payment. Full event-cancellation refunds are handled automatically by the server workflow.</p>
          </section>
        )}
      </section>
    </main>
  );
}
