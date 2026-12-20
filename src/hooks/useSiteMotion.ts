import { useEffect } from "react";

/**
 * Site-wide motion layer. Everything here is progressive enhancement:
 * pages are fully usable if it never runs, and none of it runs when the
 * visitor prefers reduced motion.
 *
 *  - scroll progress bar        (--scroll on <html>)
 *  - cursor glow                (--mx / --my on <html>)
 *  - 3D tilt + glare on cards   (.event-card, [data-tilt])
 *  - magnetic primary buttons   (translate via --tx / --ty)
 *  - reveal-on-scroll for below-the-fold blocks (data-reveal)
 */

const TILT_SELECTOR = ".event-card, .portfolio-demo-card, .organizer-stat-card, [data-tilt]";
const MAGNET_SELECTOR = ".primary-button, .create-event-button, .search-submit, .portfolio-demo-primary";
const REVEAL_SELECTOR = [
  ".organizer-stat-card",
  ".admin-table-card",
  ".admin-stats-grid > *",
  ".detail-fact",
  ".profile-card",
  ".legal-section",
  ".my-bookings-list > *",
  ".organizer-events-list > *",
  ".organizer-bookings-summary",
  ".portfolio-demo-grid > *",
  ".category-chip",
].join(",");

export function useSiteMotion() {
  useEffect(() => {
    const root = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) return undefined;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    root.classList.add("motion-ready");

    // --- scroll progress + cursor glow (batched in one rAF) ---
    let raf = 0;
    let mx = window.innerWidth / 2;
    let my = window.innerHeight / 3;
    const paint = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      root.style.setProperty("--scroll", max > 0 ? String(Math.min(1, window.scrollY / max)) : "0");
      root.style.setProperty("--mx", `${mx}px`);
      root.style.setProperty("--my", `${my}px`);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const onScroll = () => schedule();
    const onMove = (event: PointerEvent) => {
      mx = event.clientX;
      my = event.clientY;
      schedule();

      if (!finePointer || event.pointerType !== "mouse") return;
      const target = event.target as Element | null;

      const tilt = target?.closest<HTMLElement>(TILT_SELECTOR);
      if (tilt) {
        const rect = tilt.getBoundingClientRect();
        const px = (event.clientX - rect.left) / rect.width;
        const py = (event.clientY - rect.top) / rect.height;
        tilt.style.setProperty("--ry", `${((px - 0.5) * 11).toFixed(2)}deg`);
        tilt.style.setProperty("--rx", `${((0.5 - py) * 9).toFixed(2)}deg`);
        tilt.style.setProperty("--gx", `${(px * 100).toFixed(1)}%`);
        tilt.style.setProperty("--gy", `${(py * 100).toFixed(1)}%`);
        tilt.dataset.tilting = "true";
      }

      const magnet = target?.closest<HTMLElement>(MAGNET_SELECTOR);
      if (magnet) {
        const rect = magnet.getBoundingClientRect();
        const dx = event.clientX - (rect.left + rect.width / 2);
        const dy = event.clientY - (rect.top + rect.height / 2);
        magnet.style.setProperty("--tx", `${(dx * 0.12).toFixed(1)}px`);
        magnet.style.setProperty("--ty", `${(dy * 0.2).toFixed(1)}px`);
      }
    };
    const onLeave = (event: PointerEvent) => {
      const from = event.target as Element | null;
      const related = event.relatedTarget as Node | null;

      const tilt = from?.closest<HTMLElement>(TILT_SELECTOR);
      if (tilt && !tilt.contains(related)) {
        tilt.style.removeProperty("--rx");
        tilt.style.removeProperty("--ry");
        delete tilt.dataset.tilting;
      }
      const magnet = from?.closest<HTMLElement>(MAGNET_SELECTOR);
      if (magnet && !magnet.contains(related)) {
        magnet.style.removeProperty("--tx");
        magnet.style.removeProperty("--ty");
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerout", onLeave, { passive: true });
    schedule();

    // --- reveal on scroll ---
    // Only blocks that start below the fold are hidden, so nothing visible
    // on first paint ever flashes.
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target as HTMLElement;
          el.dataset.reveal = "in";
          io.unobserve(el);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );

    const seen = new WeakSet<Element>();
    let scanQueued = false;
    const scan = () => {
      scanQueued = false;
      document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((el) => {
        if (seen.has(el) || el.classList.contains("reveal-on-scroll")) return;
        seen.add(el);
        const top = el.getBoundingClientRect().top;
        if (top < window.innerHeight * 0.92) return; // already visible: leave as is
        const index = Array.prototype.indexOf.call(el.parentElement?.children ?? [], el);
        el.style.setProperty("--reveal-delay", `${Math.min(Math.max(index, 0), 6) * 70}ms`);
        el.dataset.reveal = "pending";
        io.observe(el);
      });
    };
    const queueScan = () => {
      if (scanQueued) return;
      scanQueued = true;
      requestAnimationFrame(scan);
    };
    const mutations = new MutationObserver(queueScan);
    mutations.observe(document.body, { childList: true, subtree: true });
    scan();

    return () => {
      root.classList.remove("motion-ready");
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onLeave);
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      mutations.disconnect();
    };
  }, []);
}
