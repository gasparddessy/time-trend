import { useEffect, useRef, useState } from "react";

export interface CarouselSlideItem {
  id: string;
  label: string;
  isCreateSlide?: boolean;
}

interface StoryCarouselBarProps {
  slides: CarouselSlideItem[];
  activeIndex: number;
  stoppedPermanently: boolean;
  externalPaused: boolean;
  onSelectIndex: (idx: number, source: "auto" | "manual") => void;
  onPauseToggle?: (paused: boolean) => void;
}

const SLIDE_DURATION_MS = 9000; // ~4s reveal + ~5s hook hold

export function StoryCarouselBar({
  slides,
  activeIndex,
  stoppedPermanently,
  externalPaused,
  onSelectIndex,
  onPauseToggle,
}: StoryCarouselBarProps) {
  const [userPaused, setUserPaused] = useState(false);
  const [tabHidden, setTabHidden] = useState(
    () => typeof document !== "undefined" && document.hidden
  );
  const [prefersReduced, setPrefersReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
  );
  const [progress, setProgress] = useState(0);
  const elapsedRef = useRef(0);
  const lastTickRef = useRef<number | null>(null);

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setPrefersReduced(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  // Reset segment progress whenever slide changes
  useEffect(() => {
    elapsedRef.current = 0;
    lastTickRef.current = null;
    setProgress(0);
  }, [activeIndex, slides.length]);

  const isRunning =
    !stoppedPermanently &&
    !userPaused &&
    !externalPaused &&
    !tabHidden &&
    !prefersReduced &&
    slides.length > 1;

  useEffect(() => {
    if (!isRunning) {
      lastTickRef.current = null;
      return;
    }

    let rafId = 0;
    const tick = (now: number) => {
      if (lastTickRef.current === null) {
        lastTickRef.current = now;
      }
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;
      elapsedRef.current += delta;

      const frac = Math.min(1, elapsedRef.current / SLIDE_DURATION_MS);
      setProgress(frac);

      if (elapsedRef.current >= SLIDE_DURATION_MS) {
        elapsedRef.current = 0;
        lastTickRef.current = null;
        const nextIdx = (activeIndex + 1) % slides.length;
        onSelectIndex(nextIdx, "auto");
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning, activeIndex, slides.length, onSelectIndex]);

  if (slides.length <= 1) return null;

  const isPausedVisual = !isRunning;

  return (
    <div
      className="mb-2.5 flex items-center gap-2"
      aria-label="Story carousel progress"
    >
      {/* Instagram-Stories style segmented progress bars */}
      <div className="flex-1 flex items-center gap-1 min-w-0">
        {slides.map((slide, idx) => {
          const fillPct =
            idx < activeIndex
              ? 100
              : idx === activeIndex
                ? stoppedPermanently
                  ? 100
                  : Math.round(progress * 100)
                : 0;
          return (
            <button
              key={slide.id}
              type="button"
              onClick={() => onSelectIndex(idx, "manual")}
              title={slide.label}
              aria-label={`Jump to story ${idx + 1}: ${slide.label}`}
              aria-current={idx === activeIndex ? "step" : undefined}
              className="group flex-1 py-1.5 cursor-pointer focus:outline-none"
            >
              <div className="h-1 w-full rounded-full bg-slate-800 overflow-hidden group-hover:bg-slate-700 transition-colors">
                <div
                  className={
                    slide.isCreateSlide
                      ? "h-full rounded-full bg-indigo-400 transition-[width] duration-75"
                      : "h-full rounded-full bg-sky-400 transition-[width] duration-75"
                  }
                  style={{ width: `${fillPct}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Compact Prev / Pause-Play (WCAG) / Next controls */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() =>
            onSelectIndex(
              (activeIndex - 1 + slides.length) % slides.length,
              "manual"
            )
          }
          className="ui-btn w-6 h-6 rounded-lg bg-[#080E1E] border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 flex items-center justify-center text-[11px] cursor-pointer"
          aria-label="Previous story"
          title="Previous story"
        >
          ‹
        </button>
        {!stoppedPermanently && !prefersReduced && (
          <button
            type="button"
            aria-pressed={userPaused}
            onClick={() => {
              const next = !userPaused;
              setUserPaused(next);
              onPauseToggle?.(next);
            }}
            className="ui-btn px-2 h-6 rounded-lg bg-[#080E1E] border border-slate-800 text-[10px] font-semibold text-slate-300 hover:text-white hover:border-slate-700 cursor-pointer"
            aria-label={isPausedVisual ? "Resume story auto-advance" : "Pause story auto-advance"}
            title={isPausedVisual ? "Resume Stories" : "Pause Stories"}
          >
            {isPausedVisual ? "▶" : "❚❚"}
          </button>
        )}
        <button
          type="button"
          onClick={() => onSelectIndex((activeIndex + 1) % slides.length, "manual")}
          className="ui-btn w-6 h-6 rounded-lg bg-[#080E1E] border border-slate-800 text-slate-400 hover:text-white hover:border-slate-700 flex items-center justify-center text-[11px] cursor-pointer"
          aria-label="Next story"
          title="Next story"
        >
          ›
        </button>
      </div>
    </div>
  );
}
