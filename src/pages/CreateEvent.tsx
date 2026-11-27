import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, Save, Ticket } from "lucide-react";
import { useAuth } from "../hooks/AuthProvider";
import { supabase } from "../services/supabase";
import EventImage from "../components/EventImage";
import "./CreateEvent.css";

type EventForm = {
  title: string;
  description: string;
  category: string;
  venue_name: string;
  address: string;
  city: string;
  starts_at: string;
  ends_at: string;
  price: string;
  currency: "MYR" | "USD";
  capacity: string;
  image_url: string;
};

type EventFormRow = {
  id: string;
  title: string;
  description: string;
  category: string;
  venue_name: string | null;
  address: string | null;
  city: string | null;
  starts_at: string;
  ends_at: string | null;
  price: number | string;
  currency?: "MYR" | "USD";
  capacity: number;
  image_url: string | null;
};

const emptyForm: EventForm = {
  title: "",
  description: "",
  category: "Music",
  venue_name: "",
  address: "",
  city: "",
  starts_at: "",
  ends_at: "",
  price: "0",
  currency: "MYR",
  capacity: "100",
  image_url: "",
};

function toLocalDateTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

export default function CreateEvent() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const isEditing = Boolean(id);

  const [form, setForm] = useState<EventForm>(emptyForm);
  const [loadingEvent, setLoadingEvent] = useState(isEditing);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadEventForEditing() {
      if (!id || !user) {
        setLoadingEvent(false);
        return;
      }

      setLoadingEvent(true);
      setError("");

      const { data, error: loadError } = await supabase
        .from("events")
        .select(
          "id, title, description, category, venue_name, address, city, starts_at, ends_at, price, currency, capacity, image_url",
        )
        .eq("id", id)
        .eq("organizer_id", user.id)
        .maybeSingle();

      if (!active) return;

      if (loadError || !data) {
        setError(loadError?.message || "This event could not be found in your account.");
        setLoadingEvent(false);
        return;
      }

      const event = data as EventFormRow;
      setForm({
        title: event.title,
        description: event.description,
        category: event.category || "Other",
        venue_name: event.venue_name || "",
        address: event.address || "",
        city: event.city || "",
        starts_at: toLocalDateTime(event.starts_at),
        ends_at: toLocalDateTime(event.ends_at),
        price: String(event.price),
        currency: event.currency === "USD" ? "USD" : "MYR",
        capacity: String(event.capacity),
        image_url: event.image_url || "",
      });
      setLoadingEvent(false);
    }

    void loadEventForEditing();

    return () => {
      active = false;
    };
  }, [id, user?.id, user]);

  function updateField(name: keyof EventForm, value: string) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!user) {
      setError("Please sign in with an organizer account before continuing.");
      return;
    }

    const startDate = new Date(form.starts_at);
    const endDate = form.ends_at ? new Date(form.ends_at) : null;
    const price = Number(form.price);
    const capacity = Number(form.capacity);

    if (Number.isNaN(startDate.getTime()) || startDate <= new Date()) {
      setError("Please choose a future event date.");
      return;
    }

    if (endDate && (Number.isNaN(endDate.getTime()) || endDate <= startDate)) {
      setError("End date must be after start date.");
      return;
    }

    if (!Number.isFinite(price) || price < 0 || Math.abs(price - Math.round(price * 100) / 100) > 1e-8) {
      setError("Enter a valid ticket price with no more than two decimal places.");
      return;
    }
    if (price > 0 && ((form.currency === "MYR" && price < 2) || (form.currency === "USD" && price < 0.5))) {
      setError(form.currency === "MYR" ? "Paid online tickets must cost at least MYR 2.00." : "Paid online tickets must cost at least USD 0.50.");
      return;
    }

    if (!Number.isInteger(capacity) || capacity < 1) {
      setError("Ticket capacity must be a whole number greater than zero.");
      return;
    }

    if (form.image_url.trim()) {
      try {
        const parsedUrl = new URL(form.image_url.trim());
        if (!["http:", "https:"].includes(parsedUrl.protocol)) {
          throw new Error("Invalid URL protocol");
        }
      } catch {
        setError("Please enter a valid image URL beginning with http:// or https://.");
        return;
      }
    }

    const eventValues = {
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category,
      venue_name: form.venue_name.trim(),
      address: form.address.trim(),
      city: form.city.trim(),
      starts_at: startDate.toISOString(),
      ends_at: endDate?.toISOString() ?? null,
      image_url: form.image_url.trim() || null,
      price,
      currency: form.currency,
      capacity,
    };

    if (!eventValues.title || !eventValues.description) {
      setError("Please complete the event title and description.");
      return;
    }

    setLoading(true);

    try {
      if (isEditing && id) {
        const { error: updateError } = await supabase
          .from("events")
          .update(eventValues)
          .eq("id", id)
          .eq("organizer_id", user.id);

        if (updateError) throw updateError;
        navigate("/organizer-dashboard", { replace: true });
      } else {
        const { data, error: insertError } = await supabase
          .from("events")
          .insert({
            ...eventValues,
            organizer_id: user.id,
            status: "published",
          })
          .select("id")
          .single();

        if (insertError) throw insertError;
        navigate(`/events/${data.id}`);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Something went wrong while ${isEditing ? "updating" : "creating"} the event.`,
      );
    } finally {
      setLoading(false);
    }
  }

  if (loadingEvent) {
    return <div className="auth-loading">Loading event details...</div>;
  }

  return (
    <main className="event-form-page">
      <header className="event-form-header">
        <Link to="/organizer-dashboard" className="event-form-brand">
          <span><Ticket size={20} /></span>
          evently<span>.</span>
        </Link>
        <Link to="/organizer-dashboard" className="event-form-back">
          <ArrowLeft size={16} /> Back to dashboard
        </Link>
      </header>

      <section className="event-form-container">
        <div className="event-form-heading">
          <span className="section-kicker">ORGANIZER WORKSPACE</span>
          <h1>{isEditing ? "Edit event" : "Create an event"}</h1>
          <p>
            {isEditing
              ? "Update the details of your event. Changes will be saved to your published listing."
              : "Add the details below to publish your event on Evently."}
          </p>
        </div>

        <form className="event-form-card" onSubmit={handleSubmit}>
          <div className="event-form-grid">
            <div className="event-form-field full-width">
              <label htmlFor="event-title">Event title</label>
              <input id="event-title" value={form.title} onChange={(e) => updateField("title", e.target.value)} placeholder="Enter event title" required maxLength={150} />
            </div>

            <div className="event-form-field full-width">
              <label htmlFor="event-description">Description</label>
              <textarea id="event-description" value={form.description} onChange={(e) => updateField("description", e.target.value)} placeholder="Describe what attendees can expect" required maxLength={5000} />
            </div>

            <div className="event-form-field">
              <label htmlFor="event-category">Category</label>
              <select id="event-category" value={form.category} onChange={(e) => updateField("category", e.target.value)}>
                <option>Music</option>
                <option>Technology</option>
                <option>Business</option>
                <option>Sports</option>
                <option>Art</option>
                <option>Arts</option>
                <option>Food</option>
                <option>Wellness</option>
                <option>Education</option>
                <option>Other</option>
              </select>
            </div>

            <div className="event-form-field">
              <label htmlFor="event-venue">Venue name</label>
              <input id="event-venue" value={form.venue_name} onChange={(e) => updateField("venue_name", e.target.value)} required maxLength={150} />
            </div>

            <div className="event-form-field full-width">
              <label htmlFor="event-address">Street address</label>
              <input id="event-address" value={form.address} onChange={(e) => updateField("address", e.target.value)} required maxLength={250} />
            </div>

            <div className="event-form-field">
              <label htmlFor="event-city">City</label>
              <input id="event-city" value={form.city} onChange={(e) => updateField("city", e.target.value)} required maxLength={100} />
            </div>

            <div className="event-form-field full-width event-image-field">
              <label htmlFor="event-image">Event cover image (optional)</label>
              <input id="event-image" type="url" value={form.image_url} onChange={(e) => updateField("image_url", e.target.value)} placeholder="Paste an image URL (https://...)" aria-describedby="event-image-help" />
              <p className="event-image-help" id="event-image-help">Add a direct image link, or leave it blank and Evently will use a matching cover for the selected category.</p>
              <div className="event-image-preview">
                <EventImage src={form.image_url} category={form.category} alt={`${form.category} event cover preview`} loading="eager" />
                <div className="event-image-preview-copy">
                  <span>IMAGE PREVIEW</span>
                  <strong>{form.category} cover</strong>
                  <small>{form.image_url.trim() ? "Your image will be used when it loads successfully." : "A category cover will be added automatically."}</small>
                </div>
              </div>
            </div>

            <div className="event-form-field">
              <label htmlFor="event-start">Start date & time</label>
              <input id="event-start" type="datetime-local" value={form.starts_at} onChange={(e) => updateField("starts_at", e.target.value)} required />
            </div>

            <div className="event-form-field">
              <label htmlFor="event-end">End date & time (optional)</label>
              <input id="event-end" type="datetime-local" value={form.ends_at} onChange={(e) => updateField("ends_at", e.target.value)} />
            </div>

            <div className="event-form-field">
              <label htmlFor="event-price">Ticket price ({form.currency})</label>
              <input id="event-price" type="number" min="0" step="0.01" inputMode="decimal" value={form.price} onChange={(e) => updateField("price", e.target.value)} required />
            </div>

            <div className="event-form-field">
              <label htmlFor="event-currency">Ticket currency</label>
              <select id="event-currency" value={form.currency} onChange={(e) => updateField("currency", e.target.value)}>
                <option value="MYR">MYR — Malaysian Ringgit</option>
                <option value="USD">USD — US Dollar</option>
              </select>
            </div>

            <div className="event-form-field">
              <label htmlFor="event-capacity">Ticket capacity</label>
              <input id="event-capacity" type="number" min="1" step="1" value={form.capacity} onChange={(e) => updateField("capacity", e.target.value)} required />
            </div>
          </div>

          {error && <div className="event-form-error" role="alert">{error}</div>}

          <div className="event-form-actions">
            <button type="button" className="event-form-cancel" onClick={() => navigate("/organizer-dashboard")}>
              Cancel
            </button>
            <button type="submit" className="event-form-submit" disabled={loading}>
              {loading ? <CalendarDays size={17} /> : <Save size={17} />}
              {loading ? "Saving..." : isEditing ? "Save changes" : "Publish event"}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
