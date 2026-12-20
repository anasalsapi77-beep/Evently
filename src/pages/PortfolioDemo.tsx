import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Heart,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
  Users,
  X,
} from "lucide-react";
import EventImage from "../components/EventImage";
import Marquee from "../components/Marquee";
import "./PortfolioDemo.css";

const Hero3D = lazy(() => import("../components/Hero3D"));

type DemoEvent = {
  id: string;
  title: string;
  category: string;
  daysFromNow: number;
  venue: string;
  area: string;
  price: number;
  description: string;
  capacity: number;
  image: string | null;
};

const sampleEvents: DemoEvent[] = [
  {
    id: "demo-music",
    title: "Kuala Lumpur Live Music Night",
    category: "Music",
    daysFromNow: 10,
    venue: "The Riverfront Hall",
    area: "Kuala Lumpur",
    price: 45,
    description:
      "A sample live-music listing to demonstrate event discovery, category imagery, dates, venue details, and ticket pricing.",
    capacity: 250,
    image: null,
  },
  {
    id: "demo-tech",
    title: "Future Technology Forum",
    category: "Technology",
    daysFromNow: 16,
    venue: "KL Convention Centre",
    area: "Kuala Lumpur City Centre",
    price: 99,
    description:
      "A sample technology gathering featuring product talks, practical demonstrations, and community networking.",
    capacity: 400,
    image: null,
  },
  {
    id: "demo-business",
    title: "Creative Business Connect",
    category: "Business",
    daysFromNow: 22,
    venue: "The Exchange",
    area: "Tun Razak Exchange",
    price: 35,
    description:
      "A sample evening for founders, independent teams, and creative professionals to meet and exchange ideas.",
    capacity: 120,
    image: null,
  },
  {
    id: "demo-sports",
    title: "Community Football Weekend",
    category: "Sports",
    daysFromNow: 28,
    venue: "National Sports Complex",
    area: "Bukit Jalil",
    price: 25,
    description:
      "A sample sports event demonstrating category discovery, venue information, event dates, and ticket pricing.",
    capacity: 500,
    image: null,
  },
  {
    id: "demo-arts",
    title: "Contemporary Art Walk",
    category: "Arts",
    daysFromNow: 34,
    venue: "Ilham Gallery",
    area: "Jalan Binjai",
    price: 18,
    description:
      "A sample gallery experience exploring contemporary work and local creative voices.",
    capacity: 90,
    image: null,
  },
  {
    id: "demo-food",
    title: "Malaysian Food Discovery",
    category: "Food",
    daysFromNow: 40,
    venue: "Central Market",
    area: "Jalan Hang Kasturi",
    price: 55,
    description:
      "A sample food event showcasing a variety of flavours and a relaxed community atmosphere.",
    capacity: 180,
    image: null,
  },
  {
    id: "demo-wellness",
    title: "Sunrise Wellness Session",
    category: "Wellness",
    daysFromNow: 46,
    venue: "KLCC Park",
    area: "Kuala Lumpur City Centre",
    price: 0,
    description:
      "A sample outdoor wellness session with guided movement, breathing, and a calm morning setting.",
    capacity: 80,
    image: null,
  },
  {
    id: "demo-education",
    title: "Practical Design Workshop",
    category: "Education",
    daysFromNow: 52,
    venue: "Common Ground",
    area: "Bangsar South",
    price: 29,
    description:
      "A sample hands-on workshop for people who want to learn, collaborate, and make something together.",
    capacity: 60,
    image: null,
  },
  {
    id: "demo-festival",
    title: "City Lights Community Festival",
    category: "Festival",
    daysFromNow: 58,
    venue: "River of Life",
    area: "Masjid Jamek",
    price: 15,
    description:
      "A sample outdoor festival listing used to demonstrate event cards and category cover fallbacks.",
    capacity: 600,
    image: null,
  },
  {
    id: "demo-rooftop",
    title: "Rooftop Indie Sessions",
    category: "Music",
    daysFromNow: 64,
    venue: "Skyline Terrace",
    area: "Bukit Bintang",
    price: 38,
    description:
      "A sample open-air evening of independent artists with city views and an intimate crowd.",
    capacity: 140,
    image: null,
  },
];

const categories = [
  "All",
  "Music",
  "Technology",
  "Business",
  "Sports",
  "Arts",
  "Food",
  "Wellness",
  "Education",
  "Festival",
];

function eventDate(daysFromNow: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  date.setHours(18, 0, 0, 0);
  return date;
}

function formatDate(daysFromNow: number): string {
  return eventDate(daysFromNow).toLocaleDateString("en-MY", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatPrice(price: number): string {
  return price === 0
    ? "Free"
    : new Intl.NumberFormat("en-MY", {
        style: "currency",
        currency: "MYR",
        maximumFractionDigits: 0,
      }).format(price);
}

export default function PortfolioDemo() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<DemoEvent | null>(null);

  useEffect(() => {
    if (!selectedEvent) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedEvent(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selectedEvent]);

  const visibleEvents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return sampleEvents.filter((event) => {
      const matchesCategory = category === "All" || event.category === category;
      const searchable = `${event.title} ${event.category} ${event.venue} ${event.area}`.toLowerCase();
      const matchesSearch = searchable.includes(query);
      const matchesFavorite = !favoritesOnly || favorites.includes(event.id);
      return matchesCategory && matchesSearch && matchesFavorite;
    });
  }, [category, favorites, favoritesOnly, search]);

  function toggleFavorite(eventId: string) {
    setFavorites((current) =>
      current.includes(eventId)
        ? current.filter((id) => id !== eventId)
        : [...current, eventId],
    );
  }

  return (
    <main className="portfolio-demo">
      <header className="portfolio-demo-header">
        <a className="portfolio-demo-brand" href="#top" aria-label="Evently demo home">
          <span className="portfolio-demo-brand-icon"><Ticket size={20} /></span>
          <span>evently<span className="portfolio-demo-dot">.</span></span>
        </a>
        <div className="portfolio-demo-header-right">
          <span className="portfolio-demo-status"><span /> Interactive preview</span>
          <a className="portfolio-demo-header-link" href="#events">Explore events <ArrowRight size={15} /></a>
        </div>
      </header>

      <section className="portfolio-demo-hero" id="top">
        <div className="portfolio-demo-hero-glow" />
        <div className="portfolio-demo-hero-content">
          <span className="portfolio-demo-eyebrow"><Sparkles size={14} /> EVENT DISCOVERY · PORTFOLIO EDITION</span>
          <h1>Find your next<br /><span>great experience.</span></h1>
          <p>
            Explore a sample collection of events in Kuala Lumpur. Search,
            browse categories, save favourites, and open event details.
          </p>
          <a className="portfolio-demo-primary" href="#events">Explore events <ArrowRight size={17} /></a>
          <div className="portfolio-demo-hero-meta">
            <span><CalendarDays size={16} /> Sample upcoming events</span>
            <span><MapPin size={16} /> Kuala Lumpur, Malaysia</span>
          </div>
        </div>
        <Suspense fallback={null}>
          <Hero3D />
        </Suspense>
      </section>

      <Marquee />

      <section className="portfolio-demo-main" id="events">
        <div className="portfolio-demo-intro">
          <div>
            <span className="portfolio-demo-section-kicker">YOUR NEXT EXPERIENCE</span>
            <h2>Explore upcoming events</h2>
            <p>Use the controls to filter the sample listings.</p>
          </div>
          <div className="portfolio-demo-count"><strong>{visibleEvents.length}</strong><span>of {sampleEvents.length} events</span></div>
        </div>

        <div className="portfolio-demo-notice" role="note">
          <ShieldCheck size={18} />
          <p><strong>Sample preview.</strong> This page uses local demo data. No account, booking, or payment is created or stored.</p>
        </div>

        <div className="portfolio-demo-toolbar">
          <label className="portfolio-demo-search">
            <Search size={19} />
            <span className="sr-only">Search sample events</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search events, categories, or venues"
            />
            {search && <button type="button" aria-label="Clear search" onClick={() => setSearch("")}><X size={16} /></button>}
          </label>
          <button
            type="button"
            className={`portfolio-demo-favorites-toggle ${favoritesOnly ? "is-active" : ""}`}
            aria-pressed={favoritesOnly}
            onClick={() => setFavoritesOnly((current) => !current)}
          >
            <Heart size={16} fill={favoritesOnly ? "currentColor" : "none"} />
            Favourites <span>{favorites.length}</span>
          </button>
        </div>

        <div className="portfolio-demo-categories" aria-label="Filter events by category">
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              className={category === item ? "is-selected" : ""}
              aria-pressed={category === item}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>

        {visibleEvents.length ? (
          <div className="portfolio-demo-grid">
            {visibleEvents.map((event) => (
              <article className="portfolio-demo-card" key={event.id}>
                <div className="portfolio-demo-image-wrap">
                  <EventImage
                    category={event.category}
                    src={event.image}
                    alt={`${event.category} sample event cover`}
                    className="portfolio-demo-image"
                  />
                  <span className="portfolio-demo-category-label">{event.category}</span>
                  <button
                    type="button"
                    className={`portfolio-demo-favourite ${favorites.includes(event.id) ? "is-active" : ""}`}
                    aria-label={favorites.includes(event.id) ? `Remove ${event.title} from favourites` : `Save ${event.title} to favourites`}
                    aria-pressed={favorites.includes(event.id)}
                    onClick={() => toggleFavorite(event.id)}
                  >
                    <Heart size={17} fill={favorites.includes(event.id) ? "currentColor" : "none"} />
                  </button>
                </div>
                <div className="portfolio-demo-card-content">
                  <span className="portfolio-demo-card-date"><CalendarDays size={14} /> {formatDate(event.daysFromNow)}</span>
                  <h3>{event.title}</h3>
                  <span className="portfolio-demo-card-location"><MapPin size={14} /> {event.area}</span>
                  <div className="portfolio-demo-card-bottom">
                    <strong>{formatPrice(event.price)}</strong>
                    <button type="button" onClick={() => setSelectedEvent(event)}>View details <ArrowRight size={15} /></button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="portfolio-demo-empty">
            <Search size={25} />
            <h3>No sample events found</h3>
            <p>Try another search or clear your filters.</p>
            <button type="button" onClick={() => { setSearch(""); setCategory("All"); setFavoritesOnly(false); }}>Clear filters</button>
          </div>
        )}
      </section>

      <section className="portfolio-demo-bottom">
        <div className="portfolio-demo-bottom-icon"><Users size={23} /></div>
        <div>
          <span className="portfolio-demo-section-kicker">BUILT FOR EVENT COMMUNITIES</span>
          <h2>Discover. Connect. Experience.</h2>
          <p>The full application source includes attendee accounts, organizer tools, bookings, notifications, and protected workflows.</p>
        </div>
        <div className="portfolio-demo-bottom-badge">Portfolio preview</div>
      </section>

      <footer className="portfolio-demo-footer">
        <a className="portfolio-demo-brand" href="#top"><span className="portfolio-demo-brand-icon"><Ticket size={18} /></span><span>evently<span className="portfolio-demo-dot">.</span></span></a>
        <span>Concept and sample data for a software engineering portfolio.</span>
      </footer>

      {selectedEvent && (
        <div className="portfolio-demo-modal-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setSelectedEvent(null); }}>
          <section className="portfolio-demo-modal" role="dialog" aria-modal="true" aria-labelledby="portfolio-demo-modal-title">
            <button type="button" className="portfolio-demo-modal-close" aria-label="Close event details" onClick={() => setSelectedEvent(null)}><X size={20} /></button>
            <EventImage category={selectedEvent.category} src={selectedEvent.image} alt="" className="portfolio-demo-modal-image" />
            <span className="portfolio-demo-category-label">{selectedEvent.category}</span>
            <h2 id="portfolio-demo-modal-title">{selectedEvent.title}</h2>
            <p className="portfolio-demo-modal-description">{selectedEvent.description}</p>
            <div className="portfolio-demo-modal-facts">
              <span><CalendarDays size={16} /> {formatDate(selectedEvent.daysFromNow)}</span>
              <span><MapPin size={16} /> {selectedEvent.venue}, {selectedEvent.area}</span>
              <span><Users size={16} /> Sample capacity: {selectedEvent.capacity}</span>
            </div>
            <div className="portfolio-demo-modal-footer">
              <strong>{formatPrice(selectedEvent.price)}</strong>
              <button type="button" disabled title="Booking is not enabled in the static portfolio preview">Booking unavailable in preview</button>
            </div>
            <p className="portfolio-demo-modal-note">This is sample content for reviewing the interface. No reservation is submitted.</p>
          </section>
        </div>
      )}
    </main>
  );
}
