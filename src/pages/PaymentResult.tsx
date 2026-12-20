import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, Clock3, Ticket } from "lucide-react";
import { supabase } from "../services/supabase";
import { formatCurrency } from "../services/format";
import { useAuth } from "../hooks/AuthProvider";
import "./PaymentResult.css";

type PaymentState = { booking_id: string; payment_status: string; currency: string };
type BookingState = { status: string; ticket_code: string | null; total_price: number | string };

export default function PaymentResult() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const bookingId = params.get("booking_id") ?? "";
  const [payment, setPayment] = useState<PaymentState | null>(null);
  const [booking, setBooking] = useState<BookingState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [gaveUp, setGaveUp] = useState(false);

  const refresh = useCallback(async () => {
    if (!user || !bookingId) {
      setLoading(false);
      if (!bookingId) setError("The booking reference is missing.");
      return;
    }
    setError("");
    try {
      const [paymentResult, bookingResult] = await Promise.all([
        supabase.rpc("get_my_booking_payment_states"),
        supabase.from("bookings").select("status, ticket_code, total_price").eq("id", bookingId).eq("user_id", user.id).maybeSingle(),
      ]);
      if (paymentResult.error || bookingResult.error) {
        throw new Error(paymentResult.error?.message || bookingResult.error?.message || "Unable to check payment status.");
      }
      const found = ((paymentResult.data ?? []) as PaymentState[]).find((item) => item.booking_id === bookingId) ?? null;
      setPayment(found);
      setBooking((bookingResult.data as BookingState | null) ?? null);
      if (!found && !bookingResult.data) setError("This booking could not be found in your account.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to check payment status. Please retry.");
    } finally {
      setLastChecked(new Date());
      setLoading(false);
    }
  }, [user?.id, user, bookingId]);

  const status = payment?.payment_status ?? "pending";
  const paid = status === "paid" && booking?.status === "confirmed";
  const failed = status === "failed" || status === "expired";
  const refunded = status === "refunded";
  const partiallyRefunded = status === "partially_refunded";
  const refundPending = status === "refund_pending";
  const terminal = paid || failed || refunded || partiallyRefunded;

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (terminal || gaveUp) return;
    const timer = window.setInterval(() => {
      // Stop polling after two minutes instead of spinning forever.
      if (Date.now() - startedAt > 120_000) {
        setGaveUp(true);
        return;
      }
      void refresh();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [terminal, gaveUp, startedAt, refresh]);

  function checkAgain() {
    setGaveUp(false);
    setStartedAt(Date.now());
    void refresh();
  }

  return (
    <main className="payment-result-page">
      <section className="payment-result-card">
        <span className={`payment-result-icon ${paid ? "paid" : failed ? "failed" : "pending"}`}>
          {paid ? <CheckCircle2 size={32} /> : failed ? <AlertCircle size={32} /> : refunded ? <CheckCircle2 size={32} /> : <Clock3 size={32} />}
        </span>
        <span className="section-kicker">EVENTLY CHECKOUT</span>
        <h1>{paid ? "Your ticket is confirmed" : refunded ? "Refund completed" : partiallyRefunded ? "Partial refund completed" : refundPending ? "Refund processing" : failed ? "Payment was not completed" : "Confirming your payment"}</h1>
        <p>
          {paid
            ? "Stripe has confirmed your payment and your booking is now active. Your ticket code is ready."
            : refunded
              ? "The payment record shows a full refund. Visit My bookings for the latest booking details."
              : partiallyRefunded
                ? "A partial refund was recorded. Your booking remains active; any remaining refundable amount can be requested from My bookings."
                : refundPending
                  ? "Stripe has accepted the refund request. The booking remains active until Stripe confirms the full refund. This page will refresh automatically."
                  : failed
                ? "No active ticket was issued for this checkout. You can return to the event and try again."
                : "We received your return from checkout. We are waiting for the signed payment confirmation from Stripe. This page checks the booking status automatically."}
        </p>
        {error && <div className="payment-result-alert" role="alert">{error}</div>}
        {booking?.ticket_code && paid && (
          <div className="payment-ticket-code"><small>Ticket code</small><strong>{booking.ticket_code}</strong><span>{formatCurrency(booking.total_price, payment?.currency ?? "MYR")}</span></div>
        )}
        {!terminal && !gaveUp && <div className="payment-result-polling"><span className="payment-spinner" /> Waiting for verified confirmation…</div>}
        {!terminal && gaveUp && (
          <div className="payment-result-alert" role="status">
            We have not received the payment confirmation yet. If you completed the payment, it can take a little longer.
            Your card is only charged once Stripe confirms it. <button type="button" className="payment-result-secondary" onClick={checkAgain}>Check again</button>
          </div>
        )}
        {lastChecked && <small className="payment-result-checked">Last checked {lastChecked.toLocaleTimeString()}</small>}
        <div className="payment-result-actions">
          <Link to="/my-bookings" className="payment-result-primary"><Ticket size={17} /> My bookings</Link>
          <Link to="/" className="payment-result-secondary">Explore events</Link>
        </div>
        {loading && <small className="payment-result-checked">Loading booking status…</small>}
      </section>
    </main>
  );
}
