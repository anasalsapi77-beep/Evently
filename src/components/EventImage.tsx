import type { SyntheticEvent } from "react";
import musicCover from "../assets/event-covers/music.webp";
import technologyCover from "../assets/event-covers/technology.webp";
import businessCover from "../assets/event-covers/business.webp";
import sportsCover from "../assets/event-covers/sports.webp";
import artsCover from "../assets/event-covers/arts.webp";
import foodCover from "../assets/event-covers/food.webp";
import wellnessCover from "../assets/event-covers/wellness.webp";
import educationCover from "../assets/event-covers/education.webp";
import festivalCover from "../assets/event-covers/festival.webp";

type EventImageProps = {
  src?: string | null;
  category?: string | null;
  alt: string;
  className?: string;
  loading?: "eager" | "lazy";
};

const categoryCovers: Record<string, string> = {
  music: musicCover,
  concert: musicCover,
  technology: technologyCover,
  tech: technologyCover,
  business: businessCover,
  networking: businessCover,
  sports: sportsCover,
  sport: sportsCover,
  art: artsCover,
  arts: artsCover,
  culture: artsCover,
  food: foodCover,
  culinary: foodCover,
  wellness: wellnessCover,
  fitness: wellnessCover,
  education: educationCover,
  workshop: educationCover,
  learning: educationCover,
  festival: festivalCover,
};

export function getEventCover(category?: string | null) {
  const key = category?.trim().toLowerCase() ?? "";
  return categoryCovers[key] ?? festivalCover;
}

export default function EventImage({
  src,
  category,
  alt,
  className,
  loading = "lazy",
}: EventImageProps) {
  const fallback = getEventCover(category);
  const candidate = src?.trim() || fallback;

  function handleImageError(event: SyntheticEvent<HTMLImageElement>) {
    const image = event.currentTarget;
    if (image.dataset.fallbackApplied !== "true" && candidate !== fallback) {
      image.dataset.fallbackApplied = "true";
      image.src = fallback;
      return;
    }

    // A local bundled cover should always be available. If it is missing too,
    // hide the broken icon and let the styled image container show through.
    image.style.visibility = "hidden";
  }

  return (
    <img
      key={candidate}
      src={candidate}
      alt={alt}
      className={className}
      loading={loading}
      decoding="async"
      onError={handleImageError}
    />
  );
}
