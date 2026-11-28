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
  onResumeCarousel?: () => void;
}

const SLIDE_DURATION_MS = 9000;

export function StoryCarouselBar({
  slides,
  activeIndex,
  stoppedPermanently,
  externalPaused,
  onSelectIndex,
  onPauseToggle,
  onResumeCarousel,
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
      className="mb-3 flex items-center gap-2.5"
      aria-label="Story carousel progress"
    >
      {/* Calm editorial segmented progress bar matching v1-story.png */}
      <div className="flex-1 flex items-center gap-1.5 min-w-0">
        {slides.map((slide, idx) => {
          const fillPct =
            idx < activeIndex
              ? 100
              : idx === activeIndex
                ? stoppedPermanently
                  ? 100
                  : Math.max(12, Math.round(progress * 100))
                : 0;
          return (
            <button
              key={slide.id}
              type="button"
              onClick={() => onSelectIndex(idx, "manual")}
              title={slide.label}
              aria-label={`Jump to story ${idx + 1}: ${slide.label}`}
              aria-current={idx === activeIndex ? "step" : undefined}
              className="group flex-1 py-2.5 cursor-pointer focus:outline-none"
            >
              <div className="h-[3px] w-full rounded-full bg-[var(--hc-rule)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--hc-text)] transition-[width] duration-75"
                  style={{ width: `${fillPct}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Story counter ("1 of 7") + subtle WCAG Pause/Play button */}
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-xs font-mono-num text-[var(--hc-text-secondary)]">
          {activeIndex + 1} of {slides.length}
        </span>
        {!prefersReduced && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (stoppedPermanently) {
                setUserPaused(false);
                onResumeCarousel?.();
                onPauseToggle?.(false);
              } else {
                const next = !userPaused;
                setUserPaused(next);
                onPauseToggle?.(next);
              }
            }}
            className="ui-btn w-7 h-7 rounded-full text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] flex items-center justify-center text-[11px] cursor-pointer"
            aria-label={isPausedVisual ? "Resume story carousel" : "Pause story carousel"}
            aria-pressed={isPausedVisual}
            title={isPausedVisual ? "Resume auto-advance" : "Pause auto-advance"}
          >
            {isPausedVisual ? (
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <polygon points="6,4 20,12 6,20" />
              </svg>
            ) : (
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <rect x="6" y="4" width="4" height="16" />
                <rect x="14" y="4" width="4" height="16" />
              </svg>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
