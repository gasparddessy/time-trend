import { useEffect, useRef, useState } from "react";
import { FEATURES } from "../config/features";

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
  /** Optional Phase 17 Part D unified timeline progress (0..1); disables internal timer when supplied */
  externalProgress?: number | null;
  onSelectIndex: (idx: number, source: "auto" | "manual") => void;
  onPauseToggle?: (paused: boolean) => void;
  onResumeCarousel?: () => void;
}

const SLIDE_DURATION_MS = 6000;

export function StoryCarouselBar({
  slides,
  activeIndex,
  stoppedPermanently,
  externalPaused,
  externalProgress = null,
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

  const isExternallyDriven = typeof externalProgress === "number";
  const isRunning =
    !isExternallyDriven &&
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

  const isPausedVisual = isExternallyDriven
    ? stoppedPermanently || externalPaused || tabHidden || prefersReduced
    : !isRunning;

  // Phase 17 Part A & D: Thin single progress line for card play time (no number, no dots, no buttons)
  if (!FEATURES.carouselDotsAndCounter) {
    const activeProgress = isExternallyDriven ? externalProgress! : progress;
    const pct = prefersReduced
      ? 100
      : Math.max(0, Math.min(100, Math.round(activeProgress * 100)));
    return (
      <div
        className="mb-3 w-full"
        role="progressbar"
        aria-label="Card play progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="h-[2.5px] w-full rounded-full bg-[var(--hc-rule)] overflow-hidden">
          <div
            className="h-full rounded-full transition-[width] duration-75 bg-[var(--hc-accent)]"
            style={{ width: `${pct}%`, opacity: isPausedVisual ? 0.5 : 1 }}
          />
        </div>
      </div>
    );
  }

  const goPrev = () => {
    const prevIdx = (activeIndex - 1 + slides.length) % slides.length;
    onSelectIndex(prevIdx, "manual");
  };

  const goNext = () => {
    const nextIdx = (activeIndex + 1) % slides.length;
    onSelectIndex(nextIdx, "manual");
  };

  return (
    <div
      className="mb-3 flex items-center gap-2"
      aria-label="Story carousel progress"
    >
      {/* Calm editorial segmented progress bar (Stories / Reels style) */}
      <div className="flex-1 flex items-center gap-1.5 min-w-0">
        {slides.map((slide, idx) => {
          const fillPct =
            idx < activeIndex
              ? 100
              : idx === activeIndex
                ? isPausedVisual
                  ? Math.max(18, Math.round(progress * 100))
                  : Math.max(12, Math.round(progress * 100))
                : 0;
          return (
            <button
              key={slide.id}
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onSelectIndex(idx, "manual");
              }}
              title={slide.label}
              aria-label={`Jump to story ${idx + 1}: ${slide.label}`}
              aria-current={idx === activeIndex ? "step" : undefined}
              className="group flex-1 py-2.5 cursor-pointer focus:outline-none"
            >
              <div className="h-[3px] w-full rounded-full bg-[var(--hc-rule)] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-75 ${
                    idx === activeIndex && !isPausedVisual
                      ? "bg-[var(--hc-accent)]"
                      : "bg-[var(--hc-text)]"
                  }`}
                  style={{ width: `${fillPct}%` }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Stories / Reels Controls: ‹ 1/8 › + Clear Play/Pause Pill */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          className="ui-btn w-7 h-7 rounded-full border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:border-[var(--hc-text)] flex items-center justify-center cursor-pointer"
          aria-label="Previous story"
          title="Previous story"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>

        <span className="text-[11px] font-mono-num text-[var(--hc-text-secondary)] px-0.5">
          {activeIndex + 1}/{slides.length}
        </span>

        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          className="ui-btn w-7 h-7 rounded-full border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:border-[var(--hc-text)] flex items-center justify-center cursor-pointer"
          aria-label="Next story"
          title="Next story"
        >
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>

        {!prefersReduced && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (stoppedPermanently || isPausedVisual) {
                setUserPaused(false);
                onResumeCarousel?.();
                onPauseToggle?.(false);
              } else {
                setUserPaused(true);
                onPauseToggle?.(true);
              }
            }}
            className={
              isPausedVisual
                ? "ui-btn h-7 px-2.5 rounded-full border border-[var(--hc-accent)] bg-[var(--hc-accent)]/8 text-[var(--hc-accent)] hover:bg-[var(--hc-accent)]/15 inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                : "ui-btn h-7 px-2.5 rounded-full border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:border-[var(--hc-text)] inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
            }
            aria-label={isPausedVisual ? "Play stories" : "Pause stories"}
            aria-pressed={!isPausedVisual}
            title={isPausedVisual ? "Auto-play stories" : "Pause auto-play"}
          >
            {isPausedVisual ? (
              <>
                <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <polygon points="6,4 20,12 6,20" />
                </svg>
                <span>Play</span>
              </>
            ) : (
              <>
                <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="6" y="4" width="4" height="16" />
                  <rect x="14" y="4" width="4" height="16" />
                </svg>
                <span>Pause</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
