import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CalendarDays, MapPin, RefreshCw, Ticket, XCircle } from "lucide-react";
import { useAuth } from "../hooks/AuthProvider";
import { supabase } from "../services/supabase";
import { formatCurrency } from "../services/format";
import EventImage from "../components/EventImage";

type EventSummary = {
  title: string; category: string; starts_at: string; venue_name: string | null; city: string | null;
  image_url: string | null; status: string; currency: string;
} | null;
type BookingRow = {
  id: string; event_id: string; quantity: number; unit_price: number | string;
  total_price: number | string; status: "pending" | "confirmed" | "cancelled";
  ticket_code: string; created_at: string; expires_at: string | null; event: EventSummary;
};
type PaymentState = { booking_id: string; payment_status: string; amount_subunits: number; refunded_amount_subunits: number; currency: string };

const CANCELLATION_NOTICE_MS = 48 * 60 * 60 * 1000;

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function MyBookings() {
  const { user } = useAuth();
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [paymentStates, setPaymentStates] = useState<Record<string, PaymentState>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [cancellingBookingId, setCancellingBookingId] = useState<string | null>(null);

  const loadBookings = useCallback(async (silent = false) => {
    if (!user) { setBookings([]); setLoading(false); return; }
    if (silent) setRefreshing(true); else setLoading(true);
    setError("");
    try {
      const [bookingResult, paymentResult] = await Promise.all([
        supabase.from("bookings").select(`
          id, event_id, quantity, unit_price, total_price, status, ticket_code, created_at, expires_at,
          event:events!bookings_event_id_fkey (title, category, starts_at, venue_name, city, image_url, status, currency)
        `).eq("user_id", user.id).order("created_at", { ascending: false }),
        supabase.rpc("get_my_booking_payment_totals"),
      ]);
      if (bookingResult.error) {
        console.error("Bookings query failed:", bookingResult.error);
        throw new Error(`Bookings query (${bookingResult.error.code}): ${bookingResult.error.message}`);
      }

      setBookings((bookingResult.data ?? []) as unknown as BookingRow[]);

      if (paymentResult.error) {
        console.error("Payment totals RPC failed:", paymentResult.error);
        throw new Error(`Payment totals RPC (${paymentResult.error.code}): ${paymentResult.error.message}`);
      }
      const states = (paymentResult.data ?? []) as PaymentState[];
      setPaymentStates(Object.fromEntries(states.map((item) => [item.booking_id, item])));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load your bookings. Please try again.");
      if (!silent) { setBookings([]); setPaymentStates({}); }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id, user]);

  useEffect(() => { void loadBookings(); }, [loadBookings]);

  async function cancelBooking(booking: BookingRow) {
    if (!user || cancellingBookingId) return;
    const eventTitle = booking.event?.title || "this event";
    const paid = Number(booking.total_price) > 0;
    const confirmed = window.confirm(paid
      ? `Request a full refund for your booking for ${eventTitle}? Refund eligibility is checked by the server.`
      : `Cancel your booking for ${eventTitle}? This action cannot be undone.`);
    if (!confirmed) return;

    setCancellingBookingId(booking.id); setActionError(""); setSuccessMessage("");
    try {
      if (paid) {
        const { data, error: refundError } = await supabase.functions.invoke("stripe-connect", {
          body: { action: "refund", bookingId: booking.id },
        });
        if (refundError) throw refundError;
        const result = data as { refunded?: boolean; status?: string } | null;
        if (result?.refunded) setSuccessMessage(`Your booking for ${eventTitle} was refunded and cancelled.`);
        else setSuccessMessage(`Your refund is ${result?.status ?? "processing"}. The ticket remains active until Stripe confirms the full refund.`);
      } else {
        const { error: cancellationError } = await supabase.rpc("cancel_booking", { p_booking_id: booking.id });
        if (cancellationError) throw cancellationError;
        setSuccessMessage(`Your booking for ${eventTitle} has been cancelled.`);
      }
      await loadBookings(true);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Unable to process this cancellation. Please try again.");
    } finally { setCancellingBookingId(null); }
  }

  return (
    <main className="my-bookings-page">
      <header className="my-bookings-header">
        <Link to="/" className="my-bookings-brand"><span><Ticket size={20} /></span>evently<span>.</span></Link>
        <Link to="/" className="my-bookings-back"><ArrowLeft size={16} /> Marketplace</Link>
      </header>
      <section className="my-bookings-container">
        <div className="my-bookings-heading"><div><span className="section-kicker">YOUR EVENT ACTIVITY</span><h1>My bookings</h1><p>Your ticket reservations, payment updates and refund status in one place.</p></div><button type="button" className="my-bookings-refresh" onClick={() => void loadBookings(true)} disabled={refreshing}><RefreshCw size={15} /> Refresh</button></div>
        {actionError && <div className="my-bookings-error" role="alert">{actionError}</div>}
        {successMessage && <div className="my-bookings-success" role="status">{successMessage}</div>}
        {loading ? <div className="my-bookings-state">Loading your bookings…</div> : error ? <div className="my-bookings-error" role="alert">Unable to load your bookings: {error}</div> : bookings.length === 0 ? (
          <div className="my-bookings-empty"><span><Ticket size={28} /></span><h2>No bookings yet</h2><p>When you reserve a ticket, it will appear here with its ticket and payment details.</p><Link to="/">Discover events <ArrowLeft size={15} /></Link></div>
        ) : (
          <div className="my-bookings-list">{bookings.map((booking) => {
            const startTime = booking.event ? new Date(booking.event.starts_at).getTime() : 0;
            const isPaid = Number(booking.total_price) > 0;
            const cancellationAllowed = booking.status === "confirmed" && booking.event?.status === "published" && Number.isFinite(startTime) && startTime > Date.now() + CANCELLATION_NOTICE_MS;
            const cancellationWindowClosed = booking.status === "confirmed" && booking.event?.status === "published" && Number.isFinite(startTime) && startTime <= Date.now() + CANCELLATION_NOTICE_MS;
            const paymentStatus = paymentStates[booking.id]?.payment_status ?? (isPaid ? "pending" : "not_required");
            return <article className="my-booking-card" key={booking.id}>
              <EventImage src={booking.event?.image_url} category={booking.event?.category} alt={booking.event?.title || "Event"} />
              <div className="my-booking-details">
                <div className="my-booking-title-row"><div><span className={`my-booking-status ${booking.status}`}>{booking.status}</span>{isPaid && <span className={`my-booking-payment-status ${paymentStatus}`}>{paymentStatus.replaceAll("_", " ")}</span>}<h2>{booking.event?.title || "Event details unavailable"}</h2></div><strong className="my-booking-total">{formatCurrency(booking.total_price, booking.event?.currency ?? "MYR")}</strong></div>
                {booking.event && <div className="my-booking-meta"><span><CalendarDays size={15} /> {formatDate(booking.event.starts_at)}</span><span><MapPin size={15} /> {[booking.event.venue_name, booking.event.city].filter(Boolean).join(", ") || "Location unavailable"}</span></div>}
                <div className="my-booking-ticket-row"><div><small>Ticket code</small><strong>{booking.status === "confirmed" ? booking.ticket_code : booking.status === "pending" ? "Waiting for payment" : "—"}</strong></div><div><small>Tickets</small><strong>{booking.quantity}</strong></div><div><small>Booking date</small><strong>{new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Asia/Kuala_Lumpur" }).format(new Date(booking.created_at))}</strong></div></div>
                {isPaid && paymentStates[booking.id] && Number(paymentStates[booking.id].refunded_amount_subunits) > 0 && <div className="my-booking-refund-breakdown"><span>Refunded <strong>{formatCurrency(Number(paymentStates[booking.id].refunded_amount_subunits) / 100, paymentStates[booking.id].currency)}</strong></span><span>Remaining refundable <strong>{formatCurrency(Math.max(0, Number(paymentStates[booking.id].amount_subunits) - Number(paymentStates[booking.id].refunded_amount_subunits)) / 100, paymentStates[booking.id].currency)}</strong></span></div>}
                {booking.status === "pending" && <p className="my-booking-pending-note">Payment is not yet confirmed. Your ticket will be activated only after Stripe verifies the payment.</p>}
                <div className="my-booking-actions">
                  {booking.status === "confirmed" && booking.event?.status === "published" && <Link className="my-booking-event-link" to={`/events/${booking.event_id}`}>View event details <ArrowLeft size={15} /></Link>}
                  {cancellationAllowed && paymentStatus !== "refunded" && <button type="button" className="my-booking-cancel-button" disabled={cancellingBookingId === booking.id || paymentStatus === "refund_pending"} onClick={() => void cancelBooking(booking)}><XCircle size={15} />{cancellingBookingId === booking.id ? "Processing…" : isPaid ? paymentStatus === "partially_refunded" ? "Refund remaining balance" : "Request refund" : "Cancel booking"}</button>}
                  {cancellationWindowClosed && <small className="my-booking-cancellation-note">The cancellation window closes 48 hours before the event.</small>}
                  {booking.status === "confirmed" && isPaid && !cancellationAllowed && !cancellationWindowClosed && <small className="my-booking-cancellation-note">Paid refunds are handled through the original Stripe payment. Contact the organizer if the event has been cancelled.</small>}
                  {paymentStatus === "refund_pending" && <small className="my-booking-cancellation-note">Refund is processing. The ticket remains active until the full refund is confirmed.</small>}
                </div>
              </div>
            </article>;
          })}</div>
        )}
      </section>
    </main>
  );
}

export default MyBookings;
