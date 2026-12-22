import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search, ChevronLeft, ChevronRight, ArrowUpRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { CATEGORIES, DEVICES, devicesIn, searchCategories, type DeviceCategoryId } from "@/data/devices";
import { cn } from "@/lib/utils";

/** Device photos, keyed by device slug (src/assets/devices/<slug>.webp). */
const PHOTOS: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob("@/assets/devices/*.webp", { eager: true, import: "default" })).map(([path, url]) => [
    path.split("/").pop()!.replace(".webp", ""),
    url as string,
  ]),
);

/** Bento placement on a 12-column grid (desktop). Monitoring leads: it holds the live simulation. */
const LAYOUT: Record<DeviceCategoryId, string> = {
  monitoring: "lg:col-span-7 lg:row-span-2 min-h-[340px] lg:min-h-[560px]",
  diagnostic: "lg:col-span-5 min-h-[270px]",
  therapeutic: "lg:col-span-5 min-h-[270px]",
  "life-support": "lg:col-span-4 min-h-[300px]",
  rehabilitation: "lg:col-span-4 min-h-[300px]",
  laboratory: "lg:col-span-4 min-h-[300px]",
};

const BLURB: Record<DeviceCategoryId, string> = {
  monitoring: "Watch the body in real time: vitals, rhythms and alarms.",
  diagnostic: "Find out what is wrong: signals and images of the body.",
  therapeutic: "Deliver treatment: drugs, shocks and surgical energy.",
  "life-support": "Breathe and circulate for a patient who can't.",
  rehabilitation: "Restore movement and manage pain.",
  laboratory: "Measure what is in a sample.",
};

const INTERVAL = 5200;

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const CategoryTile = ({ id, delay }: { id: DeviceCategoryId; delay: number }) => {
  const navigate = useNavigate();
  const cat = CATEGORIES.find((c) => c.id === id)!;
  const items = devicesIn(id);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced] = useState(prefersReducedMotion);
  const started = useRef(false);

  useEffect(() => {
    if (paused || reduced || items.length < 2) return;
    // Stagger the first change so the six tiles never flip together.
    const wait = started.current ? INTERVAL : INTERVAL + delay;
    const t = setTimeout(() => {
      started.current = true;
      setIndex((i) => (i + 1) % items.length);
    }, wait);
    return () => clearTimeout(t);
  }, [index, paused, reduced, items.length, delay]);

  const go = (i: number) => setIndex((i + items.length) % items.length);
  const current = items[index];
  const big = id === "monitoring";

  return (
    <section
      aria-roledescription="carousel"
      aria-label={cat.title}
      className={cn("group relative overflow-hidden rounded-[22px] bg-card shadow-soft flex flex-col", LAYOUT[id])}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setPaused(false)}
    >
      {/* Slides */}
      <button
        type="button"
        onClick={() => navigate(`/app/simulations/${current.slug}`)}
        className="relative flex-1 min-h-0 overflow-hidden bg-secondary text-left"
        aria-label={`Open ${current.name}`}
      >
        {items.map((d, i) => (
          <img
            key={d.slug}
            src={PHOTOS[d.slug]}
            alt={i === index ? d.name : ""}
            aria-hidden={i !== index}
            loading={big || i === 0 ? "eager" : "lazy"}
            className={cn(
              "absolute inset-0 h-full w-full object-cover transition-[opacity,transform] duration-[1200ms] ease-out",
              i === index ? "opacity-100 scale-100" : "opacity-0 scale-[1.03]",
              "group-hover:scale-[1.02]",
            )}
          />
        ))}
        <span
          className={cn(
            "absolute top-4 left-4 rounded-full px-3 py-1 text-xs font-bold",
            current.available ? "bg-primary text-primary-foreground" : "bg-white/90 text-[#28382C]",
          )}
        >
          {current.available ? "Live" : "On the bench"}
        </span>
      </button>

      {/* Arrows (pointer users); dots below serve keyboard and touch too */}
      {items.length > 1 && (
        <div className="pointer-events-none absolute inset-x-3 top-[38%] flex justify-between opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={() => go(index - 1)}
            className="pointer-events-auto h-9 w-9 grid place-items-center rounded-full bg-white/90 text-[hsl(var(--rich))] shadow"
            aria-label={`Previous ${cat.title.toLowerCase()}`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => go(index + 1)}
            className="pointer-events-auto h-9 w-9 grid place-items-center rounded-full bg-white/90 text-[hsl(var(--rich))] shadow"
            aria-label={`Next ${cat.title.toLowerCase()}`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Caption */}
      <div className={cn("px-5 pt-4 pb-4 bg-card", big && "lg:px-7 lg:pt-5 lg:pb-6")}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className={cn("text-[hsl(var(--rich))]", big ? "text-2xl lg:text-[34px]" : "text-xl")}>{cat.title.replace(" Devices", "").replace(" / Analytical", "")}</h2>
            {big && <p className="text-sm text-muted-foreground mt-1 max-w-md">{BLURB[id]}</p>}
          </div>
          <span className="shrink-0 text-xs font-semibold text-[hsl(var(--olive))] mt-1.5">{items.length} devices</span>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <Link
            to={`/app/simulations/${current.slug}`}
            className="min-w-0 inline-flex items-center gap-1 text-sm font-semibold text-[hsl(var(--deep))] hover:underline"
            aria-live={paused ? "polite" : "off"}
          >
            <span className="truncate">{current.name}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
          </Link>
          <div className="flex gap-1.5" role="group" aria-label={`${cat.title} slides`}>
            {items.map((d, i) => (
              <button
                key={d.slug}
                type="button"
                onClick={() => go(i)}
                aria-label={`Show ${d.name}`}
                aria-current={i === index}
                className={cn(
                  "h-2 rounded-full transition-all duration-500",
                  i === index ? "w-6 bg-[hsl(var(--deep))]" : "w-2 bg-[hsl(var(--olive))]/40 hover:bg-[hsl(var(--olive))]",
                )}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

const ORDER: DeviceCategoryId[] = ["monitoring", "diagnostic", "therapeutic", "life-support", "rehabilitation", "laboratory"];

const SimulationCatalog = () => {
  const [query, setQuery] = useState("");
  const results = searchCategories(query);
  const live = DEVICES.filter((d) => d.available);

  return (
    <div className="min-h-full bg-background">
      <div className="px-6 md:px-10 pt-10 pb-12 max-w-[1280px]">
        <header className="flex flex-wrap items-end justify-between gap-6 mb-8">
          <div>
            <h1 className="text-[clamp(32px,4vw,48px)]">Pick a device to explore</h1>
            <p className="text-muted-foreground mt-2 max-w-xl">
              {DEVICES.length} pieces of hospital equipment in six families. The {live.map((d) => d.name.toLowerCase()).join(", ")}{" "}
              {live.length === 1 ? "is" : "are"} live; the rest are on the bench.
            </p>
          </div>
          <div className="relative w-full max-w-72">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search devices"
              aria-label="Search devices"
              className="pl-10 h-11 rounded-full bg-card border-transparent shadow-soft"
            />
          </div>
        </header>

        {!query.trim() ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-5">
            {ORDER.map((id, i) => (
              <CategoryTile key={id} id={id} delay={i * 870} />
            ))}
          </div>
        ) : (
          <section aria-label="Search results" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {results.flatMap((cat) =>
              cat.items.map((d) => (
                <Link key={d.slug} to={`/app/simulations/${d.slug}`} className="paper-card lift overflow-hidden flex">
                  <img src={PHOTOS[d.slug]} alt="" className="w-28 h-24 object-cover shrink-0" />
                  <div className="p-4 min-w-0">
                    <p className="font-accent text-lg text-[hsl(var(--rich))] leading-tight">{d.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{d.desc}</p>
                    <p className="text-[11px] font-bold mt-1.5 text-[hsl(var(--deep))]">{d.available ? "Live" : "On the bench"}</p>
                  </div>
                </Link>
              )),
            )}
            {results.length === 0 && (
              <p className="text-sm text-muted-foreground col-span-full">
                No devices match "{query}". Try a device name such as ECG, or a family such as monitoring.
              </p>
            )}
          </section>
        )}
      </div>
    </div>
  );
};

export default SimulationCatalog;
