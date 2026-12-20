const ITEMS = [
  "Live music",
  "Tech meetups",
  "Food festivals",
  "Art walks",
  "Wellness mornings",
  "Sports days",
  "Workshops",
  "Business summits",
];

/** Decorative ticker under the hero. Duplicated once so the loop is seamless. */
export default function Marquee() {
  const row = ITEMS.map((item) => (
    <span className="ev-marquee-item" key={item}>
      {item}
      <i />
    </span>
  ));
  return (
    <div className="ev-marquee" aria-hidden="true">
      <div className="ev-marquee-track">
        {row}
        {row}
      </div>
    </div>
  );
}
