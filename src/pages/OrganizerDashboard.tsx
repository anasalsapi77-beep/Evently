import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  ClipboardList,
  Pencil,
  MapPin,
  Plus,
  Ticket,
  Users,
  ListChecks,
} from "lucide-react";
import { useAuth } from "../hooks/AuthProvider";
import { supabase } from "../services/supabase";
import "./OrganizerDashboard.css";
import { formatCurrency } from "../services/format";

type EventStatus = "draft" | "published" | "cancelled" | "completed";

type EventRow = {
  id: string;
  title: string;
  category: string;
  venue_name: string | null;
  city: string | null;
  starts_at: string;
  ends_at: string | null;
  image_url: string | null;
  price: number | string;
  currency: "MYR" | "USD";
  capacity: number;
  status: EventStatus;
};

type BookingRow = {
  event_id: string;
  quantity: number;
};

type OrganizerEvent = EventRow & {
  confirmedBookings: number;
  ticketsSold: number;
};

const fallbackImage =
  "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=900";

function formatEventDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatPrice(value: number | string, currency: string) {
  return formatCurrency(value, currency);
}

function OrganizerDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [events, setEvents] = useState<OrganizerEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionEventId, setActionEventId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      if (!user) {
        setEvents([]);
        setError("Please sign in to view your organizer dashboard.");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError("");

      try {
        const { data: eventRows, error: eventsError } = await supabase
          .from("events")
          .select(
            "id, title, category, venue_name, city, starts_at, ends_at, image_url, price, currency, capacity, status",
          )
          .eq("organizer_id", user.id)
          .order("starts_at", { ascending: true });

        if (eventsError) throw eventsError;

        const ownedEvents = (eventRows ?? []) as EventRow[];
        const eventIds = ownedEvents.map((event) => event.id);
        let bookingRows: BookingRow[] = [];

        if (eventIds.length > 0) {
          const { data: bookings, error: bookingsError } = await supabase
            .from("bookings")
            .select("event_id, quantity")
            .eq("status", "confirmed")
            .in("event_id", eventIds);

          if (bookingsError) throw bookingsError;
          bookingRows = (bookings ?? []) as BookingRow[];
        }

        const bookingTotals = new Map<string, { bookings: number; tickets: number }>();

        for (const booking of bookingRows) {
          const current = bookingTotals.get(booking.event_id) ?? {
            bookings: 0,
            tickets: 0,
          };
          current.bookings += 1;
          current.tickets += Number(booking.quantity) || 0;
          bookingTotals.set(booking.event_id, current);
        }

        const enrichedEvents: OrganizerEvent[] = ownedEvents.map((event) => {
          const totals = bookingTotals.get(event.id) ?? { bookings: 0, tickets: 0 };
          return {
            ...event,
            confirmedBookings: totals.bookings,
            ticketsSold: totals.tickets,
          };
        });

        if (active) setEvents(enrichedEvents);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load your organizer dashboard.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadDashboard();
    return () => {
      active = false;
    };
  }, [user]);

  const summary = useMemo(
    () => ({
      totalEvents: events.length,
      publishedEvents: events.filter((event) => event.status === "published").length,
      confirmedBookings: events.reduce((total, event) => total + event.confirmedBookings, 0),
      ticketsSold: events.reduce((total, event) => total + event.ticketsSold, 0),
    }),
    [events],
  );

  async function changeStatus(event: OrganizerEvent, nextStatus: EventStatus) {
    if (!user || actionEventId) return;

    const actionText = nextStatus === "cancelled" ? "cancel this event and process any paid ticket refunds" : "publish this event";
    if (!window.confirm(`Are you sure you want to ${actionText}?`)) return;

    setActionEventId(event.id);
    setError("");
    setNotice("");

    try {
      if (nextStatus === "cancelled") {
        // Route every cancellation through the server workflow so free-ticket
        // attendees receive transactional email as well as in-app notices,
        // and paid bookings are refunded before the event is cancelled.
        const { data, error: cancellationError } = await supabase.functions.invoke("stripe-connect", {
          body: { action: "cancel-event", eventId: event.id },
        });
        if (cancellationError) throw cancellationError;
        const result = data as { cancelled?: boolean; refundedBookings?: number } | null;
        if (!result?.cancelled) throw new Error("The event cancellation was not confirmed by the server.");
        setNotice(`Event cancelled. ${result.refundedBookings ?? 0} paid booking refund(s) completed.`);
      } else {
        const { error: updateError } = await supabase
          .from("events")
          .update({ status: nextStatus })
          .eq("id", event.id)
          .eq("organizer_id", user.id);
        if (updateError) throw updateError;
      }

      setEvents((current) =>
        current.map((item) =>
          item.id === event.id ? { ...item, status: nextStatus } : item,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update this event status.",
      );
    } finally {
      setActionEventId(null);
    }
  }

  return (
    <main className="organizer-dashboard">
      <header className="organizer-dashboard-header">
        <Link to="/" className="organizer-dashboard-brand" aria-label="Evently home">
          <span className="organizer-dashboard-brand-mark"><Ticket size={20} /></span>
          <span>evently<span className="organizer-dashboard-brand-dot">.</span></span>
        </Link>
        <div className="organizer-dashboard-header-actions">
          <Link to="/" className="organizer-dashboard-home-link">View marketplace</Link>
          <button type="button" className="organizer-dashboard-create-button" onClick={() => navigate("/create-event")}>
            <Plus size={17} /> Create event
          </button>
        </div>
      </header>

      <section className="organizer-dashboard-main">
        <div className="organizer-dashboard-heading">
          <div>
            <span className="organizer-dashboard-eyebrow">ORGANIZER SPACE</span>
            <h1>Event dashboard</h1>
            <p>Manage your events and keep track of confirmed bookings.</p>
          </div>
          <button type="button" className="organizer-dashboard-mobile-create" onClick={() => navigate("/create-event")}>
            <Plus size={17} /> New event
          </button>
        </div>

        <div className="organizer-dashboard-stats">
          <article className="organizer-stat-card">
            <span className="organizer-stat-icon purple"><CalendarDays size={20} /></span>
            <div><small>Total events</small><strong>{summary.totalEvents}</strong></div>
          </article>
          <article className="organizer-stat-card">
            <span className="organizer-stat-icon green"><ClipboardList size={20} /></span>
            <div><small>Published events</small><strong>{summary.publishedEvents}</strong></div>
          </article>
          <article className="organizer-stat-card">
            <span className="organizer-stat-icon blue"><Users size={20} /></span>
            <div><small>Confirmed bookings</small><strong>{summary.confirmedBookings}</strong></div>
          </article>
          <article className="organizer-stat-card">
            <span className="organizer-stat-icon amber"><Ticket size={20} /></span>
            <div><small>Tickets reserved</small><strong>{summary.ticketsSold}</strong></div>
          </article>
        </div>

        <section className="organizer-events-section">
          <div className="organizer-events-heading">
            <div>
              <span className="organizer-dashboard-eyebrow">YOUR WORKSPACE</span>
              <h2>Your events</h2>
            </div>
            <span className="organizer-events-count">{events.length} total</span>
          </div>

          {error && <div className="organizer-dashboard-error" role="alert"><p>{error}</p></div>}
          {notice && <div className="organizer-dashboard-notice" role="status">{notice}</div>}

          {loading ? (
            <div className="organizer-dashboard-state"><span className="organizer-dashboard-spinner" /><p>Loading your events...</p></div>
          ) : events.length === 0 ? (
            <div className="organizer-dashboard-empty">
              <span><CalendarDays size={27} /></span>
              <h3>You haven't created an event yet</h3>
              <p>Your events and booking activity will appear here after you publish your first event.</p>
              <button type="button" onClick={() => navigate("/create-event")}>Create your first event <ArrowRight size={16} /></button>
            </div>
          ) : (
            <div className="organizer-events-list">
              {events.map((event) => {
                const occupancy = event.capacity > 0
                  ? Math.min(100, (event.ticketsSold / event.capacity) * 100)
                  : 0;
                const canEdit = event.status !== "completed" && event.status !== "cancelled";
                const canPublish = event.status === "draft";
                const canCancel = event.status === "published";

                return (
                  <article className="organizer-event-card" key={event.id}>
                    <img className="organizer-event-image" src={event.image_url || fallbackImage} alt={event.title} loading="lazy" />
                    <div className="organizer-event-content">
                      <div className="organizer-event-title-row">
                        <div>
                          <span className="organizer-event-category">{event.category}</span>
                          <h3>{event.title}</h3>
                        </div>
                        <span className={`organizer-status ${event.status}`}>{event.status}</span>
                      </div>
                      <div className="organizer-event-meta">
                        <span><CalendarDays size={15} /> {formatEventDate(event.starts_at)}</span>
                        <span><MapPin size={15} /> {[event.venue_name, event.city].filter(Boolean).join(", ") || "Location not set"}</span>
                      </div>
                      <div className="organizer-event-bottom">
                        <div className="organizer-event-metrics">
                          <span><strong>{event.confirmedBookings}</strong> bookings</span>
                          <span><strong>{event.ticketsSold}</strong> / {event.capacity} tickets</span>
                          <span className="organizer-event-price">{formatPrice(event.price, event.currency)}</span>
                        </div>
                        <div className="organizer-event-actions">
                          {event.status === "published" && <Link to={`/events/${event.id}`}>View event <ArrowRight size={15} /></Link>}
                          <Link to={`/organizer/events/${event.id}/bookings`}><ListChecks size={15} /> Bookings</Link>
                          {canEdit && <Link to={`/organizer/events/${event.id}/edit`}><Pencil size={15} /> Edit</Link>}
                          {canPublish && <button type="button" disabled={actionEventId === event.id} onClick={() => void changeStatus(event, "published")}>Publish</button>}
                          {canCancel && <button type="button" className="organizer-cancel-event" disabled={actionEventId === event.id} title="Cancel event and issue refunds for confirmed paid bookings" onClick={() => void changeStatus(event, "cancelled")}>{actionEventId === event.id ? "Processing…" : "Cancel event"}</button>}
                        </div>
                      </div>
                      <div className="organizer-capacity-track" role="progressbar" aria-label={`${event.title} ticket capacity`} aria-valuemin={0} aria-valuemax={event.capacity} aria-valuenow={Math.min(event.ticketsSold, event.capacity)}>
                        <span style={{ width: `${occupancy}%` }} />
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}

export default OrganizerDashboard;
