
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
    ArrowLeft,
    CalendarDays,
    CheckCircle2,
    Clock3,
    MapPin,
    Minus,
    Plus,
    ShieldCheck,
    Ticket,
    Users,
} from "lucide-react";
import { supabase } from "../services/supabase";
import { formatCurrency } from "../services/format";
import EventImage from "../components/EventImage";
import "./EventDetails.css";

type EventDetailsData = {
    id: string;
    title: string;
    category: string;
    date: string;
    time: string;
    location: string;
    price: number;
    currency: "MYR" | "USD";
    image: string | null;
    description: string;
    organizer: string;
};

function EventDetails() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();

    const [event, setEvent] = useState<EventDetailsData | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState("");
    const [quantity, setQuantity] = useState(1);
    const [notice, setNotice] = useState("");
    const [bookingLoading, setBookingLoading] = useState(false);
    const [bookingConfirmed, setBookingConfirmed] = useState(false);

    useEffect(() => {
        let cancelled = false;

        async function loadEvent() {
            setLoading(true);
            setLoadError("");
            setNotice(searchParams.get("payment") === "cancelled" ? "Checkout was cancelled. No payment was taken." : "");
            setBookingConfirmed(false);
            setQuantity(1);

            if (!id) {
                setEvent(null);
                setLoading(false);
                return;
            }

            try {
                // First, look for the event in Supabase.
                const { data, error } = await supabase
                    .from("events")
                    .select(`
                        id,
                        title,
                        category,
                        description,
                        venue_name,
                        address,
                        city,
                        starts_at,
                        ends_at,
                        price,
                        currency,
                        image_url
                    `)
                    .eq("id", id)
                    .eq("status", "published")
                    .maybeSingle();

                if (cancelled) return;

                if (error) {
                    setEvent(null);
                    setLoadError(error.message);
                    return;
                }

                if (!data) {
                    setEvent(null);
                    return;
                }

                const startDate = new Date(data.starts_at);

                const endDate = data.ends_at
                    ? new Date(data.ends_at)
                    : null;

                const date = startDate.toLocaleDateString("en-US", {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                });

                const timeFormatter = new Intl.DateTimeFormat("en-US", {
                    hour: "numeric",
                    minute: "2-digit",
                });

                const time = endDate
                    ? `${timeFormatter.format(startDate)} – ${timeFormatter.format(endDate)}`
                    : timeFormatter.format(startDate);

                const location = [
                    data.venue_name,
                    data.address,
                    data.city,
                ]
                    .filter(Boolean)
                    .join(", ");

                let organizerName = "Event Organizer";
                const { data: organizerResult } = await supabase.rpc("get_public_event_organizer_name", {
                    p_event_id: data.id,
                });
                if (typeof organizerResult === "string" && organizerResult.trim()) {
                    organizerName = organizerResult;
                }

                if (cancelled) return;
                setEvent({
                    id: data.id,
                    title: data.title,
                    category: data.category,
                    date,
                    time,
                    location: location || "Location to be announced",
                    price: Number(data.price),
                    currency: data.currency === "USD" ? "USD" : "MYR",
                    image: data.image_url,
                    description: data.description,
                    organizer: organizerName,
                });
            } catch (error) {
                if (cancelled) return;

                setEvent(null);
                setLoadError(
                    error instanceof Error
                        ? error.message
                        : "Unable to load this event."
                );
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        }

        void loadEvent();

        return () => {
            cancelled = true;
        };
    }, [id, searchParams]);

    if (loading) {
        return (
            <main className="not-found">
                <h1>Loading event...</h1>
            </main>
        );
    }

    if (loadError) {
        return (
            <main className="not-found">
                <span>!</span>
                <h1>Unable to load event</h1>
                <p>{loadError}</p>
                <button onClick={() => navigate("/")}>
                    Explore events
                </button>
            </main>
        );
    }

    if (!event) {
        return (
            <main className="not-found">
                <span>404</span>
                <h1>Event not found</h1>
                <p>
                    This event may have been removed or does not exist.
                </p>
                <button onClick={() => navigate("/")}>
                    Explore events
                </button>
            </main>
        );
    }

    const total = event.price * quantity;

    async function handleBooking() {
        if (!event) {
            setNotice("Event details are unavailable.");
            return;
        }

        setNotice("");
        setBookingLoading(true);

        try {
            const { data: authData, error: authError } = await supabase.auth.getUser();
            if (authError || !authData.user) {
                navigate("/login", { state: { from: `/events/${event.id}` } });
                return;
            }

            if (event.price > 0) {
                const { data, error } = await supabase.functions.invoke("stripe-connect", {
                    body: { action: "checkout", eventId: event.id, quantity },
                });
                if (error) throw error;
                const checkoutUrl = (data as { url?: string } | null)?.url;
                if (!checkoutUrl) throw new Error("Stripe did not return a checkout link.");
                const parsed = new URL(checkoutUrl);
                if (parsed.protocol !== "https:" || !["checkout.stripe.com", "checkout.stripe.dev"].includes(parsed.hostname)) {
                    throw new Error("The checkout link returned by the payment service is not trusted.");
                }
                window.location.assign(parsed.toString());
                return;
            }

            const { data, error } = await supabase.rpc("create_booking", {
                p_event_id: event.id,
                p_quantity: quantity,
            });
            if (error) throw error;

            const booking = data as { id?: string; ticket_code?: string } | null;
            if (!booking?.ticket_code || !booking.id) {
                throw new Error("Booking was created, but the ticket details could not be retrieved. Check My bookings before retrying.");
            }

            // Ticket issuance is already committed in the database. Email is
            // a secondary notification and must not undo a successful booking.
            const { error: emailError } = await supabase.functions.invoke("send-booking-email", {
                body: { bookingId: booking.id },
            });
            setNotice(emailError
                ? `Booking confirmed! Your ticket code is: ${booking.ticket_code}. You can also find it in My bookings.`
                : `Booking confirmed! Your ticket code is: ${booking.ticket_code}`);
            setBookingConfirmed(true);
        } catch (error) {
            setNotice(error instanceof Error ? error.message : "Something went wrong. Please try again.");
        } finally {
            setBookingLoading(false);
        }
    }

    return (
        <div className="detail-page">
            <header className="detail-header">
                <button
                    className="back-button"
                    onClick={() => navigate("/")}
                >
                    <ArrowLeft size={18} />
                    Back to events
                </button>

                <a className="detail-brand" href="/">
                    <span className="detail-brand-icon">
                        <Ticket size={21} />
                    </span>
                    evently<span>.</span>
                </a>

                <div className="detail-header-label">
                    Event discovery
                </div>
            </header>

            <main className="detail-container">
                <div className="detail-breadcrumb">
                    <button onClick={() => navigate("/")}>Home</button>
                    <span>/</span>
                    <span>Events</span>
                    <span>/</span>
                    <strong>{event.title}</strong>
                </div>

                <section className="detail-hero">
                    <EventImage
                        src={event.image}
                        category={event.category}
                        alt={event.title}
                        className="detail-hero-image"
                        loading="eager"
                    />

                    <div className="detail-hero-overlay" />

                    <div className="detail-hero-content">
                        <span className="detail-category">
                            {event.category}
                        </span>

                        <h1>{event.title}</h1>

                        <div className="detail-hero-location">
                            <MapPin size={17} />
                            {event.location}
                        </div>
                    </div>
                </section>

                <div className="detail-layout">
                    <section className="detail-information">
                        <div className="detail-title-block">
                            <span className="section-kicker">
                                ABOUT THIS EXPERIENCE
                            </span>

                            <h2>Everything you need to know</h2>

                            <p>{event.description}</p>
                        </div>

                        <div className="detail-facts">
                            <div className="detail-fact">
                                <span className="fact-icon">
                                    <CalendarDays size={21} />
                                </span>

                                <div>
                                    <small>Event date</small>
                                    <strong>{event.date}</strong>
                                </div>
                            </div>

                            <div className="detail-fact">
                                <span className="fact-icon">
                                    <Clock3 size={21} />
                                </span>

                                <div>
                                    <small>Event time</small>
                                    <strong>{event.time}</strong>
                                </div>
                            </div>

                            <div className="detail-fact">
                                <span className="fact-icon">
                                    <MapPin size={21} />
                                </span>

                                <div>
                                    <small>Location</small>
                                    <strong>{event.location}</strong>
                                </div>
                            </div>

                            <div className="detail-fact">
                                <span className="fact-icon">
                                    <Users size={21} />
                                </span>

                                <div>
                                    <small>Organized by</small>
                                    <strong>{event.organizer}</strong>
                                </div>
                            </div>
                        </div>

                        <div className="detail-organizer">
                            <div className="organizer-avatar">
                                <Users size={23} />
                            </div>

                            <div>
                                <small>EVENT ORGANIZER</small>
                                <strong>{event.organizer}</strong>
                                <span>Evently event partner</span>
                            </div>
                        </div>
                    </section>

                    <aside className="booking-card">
                        <div className="booking-card-heading">
                            <span className="section-kicker">
                                GET YOUR TICKETS
                            </span>

                            <h2>Book your experience</h2>

                            <p>Choose how many tickets you need.</p>
                        </div>

                        <div className="ticket-option">
                            <div className="ticket-option-info">
                                <span className="ticket-option-icon">
                                    <Ticket size={21} />
                                </span>

                                <div>
                                    <strong>General admission</strong>
                                    <small>Standard event access</small>
                                </div>
                            </div>

                            <strong className="ticket-unit-price">
                                {formatCurrency(event.price, event.currency)}
                            </strong>
                        </div>

                        <div className="quantity-row">
                            <div>
                                <strong>Tickets</strong>
                                <small>Select your quantity</small>
                            </div>

                            <div className="quantity-control">
                                <button
                                    aria-label="Decrease quantity"
                                    disabled={quantity <= 1}
                                    onClick={() =>
                                        setQuantity((value) =>
                                            Math.max(1, value - 1)
                                        )
                                    }
                                >
                                    <Minus size={15} />
                                </button>

                                <strong>{quantity}</strong>

                                <button
                                    aria-label="Increase quantity"
                                    disabled={quantity >= 10}
                                    onClick={() =>
                                        setQuantity((value) =>
                                            Math.min(10, value + 1)
                                        )
                                    }
                                >
                                    <Plus size={15} />
                                </button>
                            </div>
                        </div>

                        <div className="booking-total">
                            <span>Total price</span>
                            <strong>{formatCurrency(total, event.currency)}</strong>
                        </div>


                        <button
                            className="booking-button"
                            onClick={handleBooking}
                            disabled={bookingLoading || bookingConfirmed}
                        >
                            {bookingLoading ? "Preparing checkout..." : bookingConfirmed ? "Booking confirmed" : event.price > 0 ? "Pay securely" : "Reserve free tickets"}
                            <ArrowLeft size={17} />
                        </button>


                        <div className="booking-security">
                            <ShieldCheck size={17} />
                            <span>
                                Payments are processed securely by Stripe. Tickets are confirmed only after Stripe verifies payment.
                            </span>
                        </div>

                        <div className="booking-policy">
                            <CheckCircle2 size={16} />
                            <span>
                                Cancellation requests are accepted at least 48 hours before the event. Paid refunds are processed through the original payment method.
                            </span>
                        </div>

                        {notice && (
                            <div className="booking-notice" role="status">
                                <p>{notice}</p>
                                {bookingConfirmed && (
                                    <Link to="/my-bookings" className="booking-view-ticket-link">
                                        View my ticket details
                                    </Link>
                                )}
                            </div>
                        )}
                    </aside>
                </div>
            </main>

            <footer className="detail-footer">
                <span>© 2026 Evently. All rights reserved.</span>
                <span>Discover experiences. Create memories.</span>
            </footer>
        </div>
    );
}

export default EventDetails;
