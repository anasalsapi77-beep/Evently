import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Bookmark,
  BriefcaseBusiness,
  CalendarDays,
  MapPin,
  Menu,
  Music,
  Palette,
  Search,
  Sparkles,
  Ticket,
  Utensils,
  Users,
  X,
} from "lucide-react";
import { supabase } from "../services/supabase";
import { useAuth } from "../hooks/AuthProvider";
import NotificationBell from "../components/NotificationBell";
import EventImage from "../components/EventImage";
import Marquee from "../components/Marquee";
import { formatCurrency } from "../services/format";

const Hero3D = lazy(() => import("../components/Hero3D"));

type EventItem = {
  id: string;
  title: string;
  category: string;
  date: string;
  location: string;
  price: number;
  currency: "MYR" | "USD";
  image: string | null;
};

type EventRow = {
  id: string;
  title: string;
  category: string;
  starts_at: string;
  venue_name: string | null;
  address: string | null;
  city: string | null;
  price: number | string;
  currency?: string;
  image_url: string | null;
};

function getCategoryIcon(category: string) {
  switch (category.toLowerCase()) {
    case "music":
      return Music;
    case "business":
    case "technology":
      return BriefcaseBusiness;
    case "art":
    case "arts":
      return Palette;
    case "food":
      return Utensils;
    case "wellness":
      return Activity;
    default:
      return Sparkles;
  }
}

function formatEventDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "Date to be announced";

  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [favorites, setFavorites] = useState<string[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadEvents() {
      setLoadingEvents(true);
      setLoadError("");
      try {
        const { data, error } = await supabase
          .from("events")
          .select(
            "id, title, category, starts_at, venue_name, address, city, price, currency, image_url",
          )
          .eq("status", "published")
          .gte("starts_at", new Date().toISOString())
          .order("starts_at", { ascending: true });

        if (error) throw error;
        if (!active) return;
        const rows = (data ?? []) as EventRow[];
        setEvents(rows.map((event) => ({
          id: event.id,
          title: event.title,
          category: event.category || "Other",
          date: formatEventDate(event.starts_at),
          location: event.city || event.venue_name || event.address || "Location to be announced",
          price: Number(event.price) || 0,
          currency: event.currency === "USD" ? "USD" : "MYR",
          image: event.image_url,
        })));
      } catch {
        if (!active) return;
        setEvents([]);
        setLoadError(
          "The event list could not be loaded. Check that your local Supabase migrations are up to date, then refresh the page.",
        );
      } finally {
        if (active) setLoadingEvents(false);
      }
    }

    void loadEvents();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const revealTargets = document.querySelectorAll<HTMLElement>(".reveal-on-scroll");

    if (!("IntersectionObserver" in window)) {
      revealTargets.forEach((target) => target.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -36px 0px" });

    revealTargets.forEach((target) => observer.observe(target));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    async function loadFavorites() {
      if (user) {
        try {
          const { data, error } = await supabase.from("favorites").select("event_id").eq("user_id", user.id);
          if (error) throw error;
          if (active) setFavorites((data ?? []).map((row) => row.event_id));
        } catch {
          if (active) setFavorites([]);
        }
      } else {
        try {
          const saved = JSON.parse(window.localStorage.getItem("evently:favorites") ?? "[]");
          if (active && Array.isArray(saved)) setFavorites(saved.filter((value): value is string => typeof value === "string"));
        } catch {
          if (active) setFavorites([]);
        }
      }
    }
    void loadFavorites();
    return () => { active = false; };
  }, [user?.id, user]);

  const categories = useMemo(() => {
    const names = Array.from(
      new Set(events.map((event) => event.category)),
    ).sort((a, b) => a.localeCompare(b));

    return [
      { name: "All", icon: Sparkles },
      ...names.map((name) => ({ name, icon: getCategoryIcon(name) })),
    ];
  }, [events]);

  const filteredEvents = useMemo(() => {
    const query = search.trim().toLowerCase();

    return events.filter((event) => {
      const categoryMatches =
        activeCategory === "All" || event.category === activeCategory;
      const searchableText =
        `${event.title} ${event.location} ${event.category}`.toLowerCase();

      return categoryMatches && searchableText.includes(query);
    });
  }, [events, search, activeCategory]);

  async function toggleFavorite(id: string) {
    const wasFavorite = favorites.includes(id);
    const next = wasFavorite ? favorites.filter((eventId) => eventId !== id) : [...favorites, id];
    setFavorites(next);
    if (user) {
      try {
        const result = wasFavorite
          ? await supabase.from("favorites").delete().eq("user_id", user.id).eq("event_id", id)
          : await supabase.from("favorites").insert({ user_id: user.id, event_id: id });
        if (result.error) throw result.error;
      } catch {
        setFavorites(favorites);
      }
    } else {
      try {
        window.localStorage.setItem("evently:favorites", JSON.stringify(next));
      } catch {
        setFavorites(favorites);
      }
    }
  }

  function goToEvents() {
    document.getElementById("events")?.scrollIntoView({ behavior: "smooth" });
  }

  function goToCreateEvent() {
    setMenuOpen(false);
    navigate("/create-event");
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#home" aria-label="Evently home">
          <span className="brand-mark">
            <Ticket size={21} />
          </span>
          <span>
            evently<span className="brand-dot">.</span>
          </span>
        </a>

        <nav className={`main-nav ${menuOpen ? "nav-open" : ""}`}>
          <a className="nav-link active" href="#events" onClick={() => setMenuOpen(false)}>
            Discover
          </a>
          <a className="nav-link" href="#categories" onClick={() => setMenuOpen(false)}>
            Categories
          </a>
          {user && (
            <>
              <Link className="nav-link" to="/my-bookings" onClick={() => setMenuOpen(false)}>
                My bookings
              </Link>
              <Link className="nav-link" to="/profile" onClick={() => setMenuOpen(false)}>
                My profile
              </Link>
            </>
          )}
          <Link className="nav-link" to="/organizer-dashboard" onClick={() => setMenuOpen(false)}>
            Organizer dashboard
          </Link>
          <a className="nav-link" href="#organizers" onClick={() => setMenuOpen(false)}>
            For organizers
          </a>
          <button
            className="mobile-sign-in"
            onClick={() => {
              setMenuOpen(false);
              navigate(user ? "/my-bookings" : "/login");
            }}
          >
            {user ? "My bookings" : "Sign in"}
          </button>
          <button className="mobile-create-event" type="button" onClick={goToCreateEvent}>
            {user ? "Create an event" : "Become an organizer"} <ArrowRight size={15} />
          </button>
        </nav>

        <div className="header-actions">
          <NotificationBell />
          <button className="sign-in-button" onClick={() => navigate(user ? "/profile" : "/login")}>
            {user ? "My profile" : "Sign in"}
          </button>
          <button className="create-event-button" onClick={goToCreateEvent}>
            {user ? "Create event" : "Become an organizer"} <ArrowRight size={16} />
          </button>
        </div>

        <button
          className="mobile-menu-button"
          aria-label="Toggle navigation"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={23} /> : <Menu size={23} />}
        </button>
      </header>

      <main id="home">
        <section className="hero">
          <div className="hero-overlay" />
          <Suspense fallback={null}>
            <Hero3D />
          </Suspense>
          <div className="hero-content">
            <div className="eyebrow">
              <Sparkles size={15} />
              MAKE EVERY MOMENT COUNT
            </div>

            <h1>
              Find your next
              <br />
              <span>great experience.</span>
            </h1>

            <p>
              Discover events worth remembering. Meet new people, explore your
              passions, and make every day an experience.
            </p>

            <div className="hero-actions">
              <button className="primary-button" onClick={goToEvents}>
                Explore events <ArrowRight size={18} />
              </button>
              <a className="text-button" href="#categories">
                Browse categories
              </a>
            </div>

            <div className="hero-footnote">
              <span className="hero-footnote-icon">
                <Users size={18} />
              </span>
              <span>
                <strong>Experiences bring us together</strong>
                <small>Your next story starts here.</small>
              </span>
            </div>
          </div>
          <div className="hero-caption">LIVE. CONNECT. EXPERIENCE.</div>
        </section>

        <Marquee />

        <section className="search-section reveal-on-scroll">
          <div className="section-heading">
            <div>
              <span className="section-kicker">YOUR NEXT EXPERIENCE</span>
              <h2>What are you looking for?</h2>
            </div>
            <span className="location-hint">
              <MapPin size={16} /> Discover upcoming events
            </span>
          </div>

          <div className="search-panel">
            <div className="search-input-area">
              <Search size={21} />
              <div>
                <label htmlFor="event-search">Search events</label>
                <input
                  id="event-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Concerts, workshops, festivals..."
                />
              </div>
            </div>

            <div className="search-separator" />

            <div className="search-location">
              <MapPin size={21} />
              <div>
                <span>Location</span>
                <strong>Malaysia</strong>
              </div>
            </div>

            <button className="search-submit" onClick={goToEvents}>
              Search events <ArrowRight size={17} />
            </button>
          </div>
        </section>

        <section className="categories-section reveal-on-scroll" id="categories">
          <div className="section-heading">
            <div>
              <span className="section-kicker">EXPLORE BY INTEREST</span>
              <h2>Browse categories</h2>
            </div>
            <p className="section-subtitle">Find experiences that match your vibe.</p>
          </div>

          <div className="category-list">
            {categories.map((category) => {
              const Icon = category.icon;
              const selected = activeCategory === category.name;

              return (
                <button
                  key={category.name}
                  className={`category-chip ${selected ? "selected" : ""}`}
                  onClick={() => {
                    setActiveCategory(category.name);
                    goToEvents();
                  }}
                >
                  <Icon size={18} />
                  {category.name}
                </button>
              );
            })}
          </div>
        </section>

        <section className="events-section reveal-on-scroll" id="events">
          <div className="section-heading events-heading">
            <div>
              <span className="section-kicker">HANDPICKED FOR YOU</span>
              <h2>Popular experiences</h2>
              <p className="section-subtitle">
                Explore published events worth putting on your calendar.
              </p>
            </div>

            <button
              className="view-all-button"
              onClick={() => {
                setActiveCategory("All");
                setSearch("");
              }}
            >
              View all events <ArrowRight size={17} />
            </button>
          </div>

          <div className="events-toolbar">
            <span>
              {loadError ? (
                <strong className="events-unavailable-label">Event count unavailable</strong>
              ) : loadingEvents ? (
                "Loading events…"
              ) : (
                <>Showing <strong>{filteredEvents.length}</strong> events</>
              )}
            </span>
            <button
              className="clear-filters"
              onClick={() => {
                setSearch("");
                setActiveCategory("All");
              }}
            >
              Clear filters <X size={14} />
            </button>
          </div>

          {loadingEvents ? (
            <div className="empty-state">
              <Activity size={30} />
              <h3>Loading events...</h3>
              <p>Finding upcoming experiences for you.</p>
            </div>
          ) : loadError ? (
            <div className="empty-state" role="alert">
              <Activity size={30} />
              <h3>Events are temporarily unavailable</h3>
              <p>{loadError}</p>
            </div>
          ) : filteredEvents.length > 0 ? (
            <div className="events-grid">
              {filteredEvents.map((event) => {
                const isFavorite = favorites.includes(event.id);

                return (
                  <article className="event-card" key={event.id}>
                    <div className="event-image-wrap">
                      <EventImage
                        src={event.image}
                        category={event.category}
                        alt={event.title}
                        className="event-image"
                        loading="lazy"
                      />
                      <span className="event-category">{event.category}</span>
                      <button
                        className={`favorite-button ${isFavorite ? "favorited" : ""}`}
                        aria-label={isFavorite ? "Remove from favorites" : "Save to favorites"}
                        aria-pressed={isFavorite}
                        onClick={() => toggleFavorite(event.id)}
                      >
                        <Bookmark size={18} fill={isFavorite ? "currentColor" : "none"} />
                      </button>
                    </div>

                    <div className="event-card-body">
                      <div className="event-date">
                        <CalendarDays size={15} />
                        {event.date}
                      </div>
                      <h3>{event.title}</h3>
                      <div className="event-location-line">
                        <MapPin size={15} />
                        {event.location}
                      </div>

                      <div className="event-card-bottom">
                        <div className="event-price">
                          <small>Starting from</small>
                          <strong>{formatCurrency(event.price, event.currency)}</strong>
                        </div>
                        <button
                          className="event-arrow"
                          aria-label={`View ${event.title}`}
                          onClick={() => navigate(`/events/${event.id}`)}
                        >
                          <ArrowRight size={19} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="empty-state">
              <Search size={30} />
              <h3>{events.length === 0 ? "No upcoming events yet" : "No events found"}</h3>
              <p>
                {events.length === 0
                  ? "Published events will appear here when organizers add them."
                  : "Try another search or choose a different category."}
              </p>
              <button
                onClick={() => {
                  setSearch("");
                  setActiveCategory("All");
                }}
              >
                Clear search
              </button>
            </div>
          )}
        </section>

        <section className="organizer-banner reveal-on-scroll" id="organizers">
          <div className="organizer-icon">
            <Users size={27} />
          </div>
          <div className="organizer-copy">
            <span>BRING PEOPLE TOGETHER</span>
            <h2>Have an event to share?</h2>
            <p>Create an event and connect with the people who matter.</p>
          </div>
          <button onClick={goToCreateEvent}>
            Become an organizer <ArrowRight size={17} />
          </button>
        </section>
      </main>

      <footer className="site-footer reveal-on-scroll">
        <div className="footer-main">
          <a className="brand footer-brand" href="#home">
            <span className="brand-mark"><Ticket size={20} /></span>
            <span>evently<span className="brand-dot">.</span></span>
          </a>
          <p>Discover experiences. Create memories.</p>
        </div>
        <nav className="footer-links" aria-label="Footer navigation">
          <a href="#events">Discover</a>
          <a href="#categories">Categories</a>
          <a href="#organizers">For organizers</a>
          <Link to="/my-bookings">My bookings</Link>
          <Link to="/legal/privacy">Privacy</Link>
          <Link to="/legal/terms">Terms</Link>
          <Link to="/legal/refunds">Refunds</Link>
          <Link to="/legal/cookies">Cookies</Link>
        </nav>
        <span className="footer-copyright">© 2026 Evently. All rights reserved.</span>
      </footer>
    </div>
  );
}

export default Home;
