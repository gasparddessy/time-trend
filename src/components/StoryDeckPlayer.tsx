import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getTimeWindow } from "../data/builtinTrends";
import {
  buildStoryDeckPath,
  buildStoryDeckShareUrl,
  CURATED_STORY_DECKS,
  getSlideDurationMs,
  resolveChartSlideAsStory,
} from "../data/storyDecks";
import { handleStoryDeckRequest } from "../../server/storyDeckEditor";
import type { Trend } from "../types/trend";
import type { StoryDeck, StoryDeckAiResponse } from "../types/storyDeck";
import { triggerDownload } from "../utils/exporters";
import {
  drawStoryDeckSlideOnCanvas,
  exportStoryDeckCarouselPngs,
  exportStoryDeckMp4,
} from "../utils/storyDeckRenderer";
import type { VideoFormat } from "../utils/videoExporter";
import { LogChartSVG } from "./LogChartSVG";

interface StoryDeckPlayerProps {
  initialDeck: StoryDeck;
  allTrends: Trend[];
  initialEditorOpen?: boolean;
  onBackToFeed: () => void;
  onOpenDeck: (deck: StoryDeck) => void;
}

interface DeckChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  patchSummary?: string;
  suggestedPrompts?: string[];
}

export function StoryDeckPlayer({
  initialDeck,
  allTrends,
  initialEditorOpen = false,
  onBackToFeed,
  onOpenDeck,
}: StoryDeckPlayerProps) {
  const [deck, setDeck] = useState<StoryDeck>(initialDeck);
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [paused, setPaused] = useState<boolean>(false);
  const [holding, setHolding] = useState<boolean>(false);
  const [editorOpen, setEditorOpen] = useState<boolean>(initialEditorOpen);
  const [shareOpen, setShareOpen] = useState<boolean>(false);
  const [shareFormat, setShareFormat] = useState<VideoFormat>("portrait");
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState<boolean>(false);

  // AI Story Editor state
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [messages, setMessages] = useState<DeckChatMessage[]>([]);
  const [undoDeck, setUndoDeck] = useState<StoryDeck | null>(null);

  const elapsedRef = useRef<number>(0);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastSwipeAtRef = useRef<number>(0);
  const shareCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const prefersReduced =
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);

  useEffect(() => {
    setDeck(initialDeck);
    setSlideIndex(0);
    const startMs = prefersReduced ? getSlideDurationMs(initialDeck.slides[0]) : 0;
    elapsedRef.current = startMs;
    setElapsedMs(startMs);
    setPaused(false);
    setMessages([]);
    setUndoDeck(null);
  }, [initialDeck, prefersReduced]);

  // Sync URL cleanly to /story/<slug> (or encoded custom deck link)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const nextPath = buildStoryDeckPath(deck);
    const curPath = `${window.location.pathname}${window.location.search}`;
    if (curPath !== nextPath) {
      window.history.replaceState(null, "", nextPath);
    }
    document.title = `${deck.title} — Humanity Curve`;
  }, [deck]);

  const activeSlide = deck.slides[slideIndex] ?? deck.slides[0];
  const activeDuration = activeSlide ? getSlideDurationMs(activeSlide) : 5000;
  const isLastSlide = slideIndex >= deck.slides.length - 1;

  const goToSlide = useCallback(
    (nextIdx: number) => {
      const clamped = Math.max(0, Math.min(deck.slides.length - 1, nextIdx));
      setSlideIndex(clamped);
      const startMs = prefersReduced
        ? getSlideDurationMs(deck.slides[clamped])
        : 0;
      elapsedRef.current = startMs;
      setElapsedMs(startMs);
    },
    [deck.slides, prefersReduced]
  );

  const goNext = useCallback(() => {
    if (slideIndex < deck.slides.length - 1) {
      goToSlide(slideIndex + 1);
    } else {
      // Snap to final frame on last slide
      elapsedRef.current = activeDuration;
      setElapsedMs(activeDuration);
    }
  }, [slideIndex, deck.slides.length, goToSlide, activeDuration]);

  const goPrev = useCallback(() => {
    if (slideIndex > 0) {
      goToSlide(slideIndex - 1);
    } else {
      goToSlide(0);
    }
  }, [slideIndex, goToSlide]);

  // Keyboard navigation (← / → / Space)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === " ") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goNext, goPrev]);

  // Settle on final frame when opening Edit or Share so closing never restarts
  useEffect(() => {
    if (editorOpen || shareOpen) {
      elapsedRef.current = activeDuration;
      setElapsedMs(activeDuration);
    }
  }, [editorOpen, shareOpen, activeDuration]);

  // Auto-advance timer (Instagram / Facebook Stories feel)
  const isPlaying =
    !paused && !holding && !editorOpen && !shareOpen && !prefersReduced;

  useEffect(() => {
    if (!isPlaying) return;
    if (elapsedRef.current >= activeDuration) return;

    let rafId = 0;
    let lastNow: number | null = null;
    const tick = (now: number) => {
      if (lastNow === null) lastNow = now;
      const dt = Math.min(100, Math.max(0, now - lastNow));
      lastNow = now;
      const next = Math.min(activeDuration, elapsedRef.current + dt);
      elapsedRef.current = next;
      setElapsedMs(next);

      if (next >= activeDuration) {
        if (slideIndex < deck.slides.length - 1) {
          goToSlide(slideIndex + 1);
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, activeDuration, slideIndex, deck.slides.length, goToSlide]);

  // Live animated preview inside Share sheet
  useEffect(() => {
    if (!shareOpen) return;
    const canvas = shareCanvasRef.current;
    if (!canvas) return;
    const dims =
      shareFormat === "story"
        ? { w: 360, h: 640 }
        : shareFormat === "landscape"
          ? { w: 512, h: 288 }
          : { w: 400, h: 500 };
    canvas.width = dims.w;
    canvas.height = dims.h;

    let rafId = 0;
    const start = performance.now();
    const totalMs = deck.slides.reduce((acc, s) => acc + getSlideDurationMs(s), 0);

    const drawLoop = (now: number) => {
      const loopMs = (now - start) % Math.max(2000, totalMs);
      let acc = 0;
      let idx = 0;
      let local = 0;
      for (let i = 0; i < deck.slides.length; i++) {
        const d = getSlideDurationMs(deck.slides[i]);
        if (loopMs < acc + d || i === deck.slides.length - 1) {
          idx = i;
          local = Math.min(d, Math.max(0, loopMs - acc));
          break;
        }
        acc += d;
      }
      drawStoryDeckSlideOnCanvas({
        canvas,
        deck,
        slideIndex: idx,
        allTrends,
        format: shareFormat,
        slideElapsedMs: local,
      });
      rafId = requestAnimationFrame(drawLoop);
    };
    rafId = requestAnimationFrame(drawLoop);
    return () => cancelAnimationFrame(rafId);
  }, [shareOpen, shareFormat, deck, allTrends]);

  const resolvedChart = useMemo(() => {
    if (!activeSlide || activeSlide.kind !== "chart") return null;
    return resolveChartSlideAsStory(activeSlide, deck, allTrends);
  }, [activeSlide, deck, allTrends]);

  const nextCuratedDeck = useMemo(() => {
    const idx = CURATED_STORY_DECKS.findIndex((d) => d.slug === deck.slug);
    return CURATED_STORY_DECKS[(idx + 1 + CURATED_STORY_DECKS.length) % CURATED_STORY_DECKS.length];
  }, [deck.slug]);

  const handleSendDeckPrompt = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if (!prompt || chatLoading) return;
      setChatInput("");
      setChatLoading(true);
      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "user", text: prompt },
      ]);

      try {
        let data: StoryDeckAiResponse;
        try {
          const res = await fetch("/api/research-trend", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "story_deck",
              prompt,
              deck,
              activeSlideIndex: slideIndex,
            }),
          });
          if (!res.ok) throw new Error("API unavailable");
          data = (await res.json()) as StoryDeckAiResponse;
        } catch {
          // Local deterministic fallback keeps editing instant even offline/preview
          const local = handleStoryDeckRequest({
            prompt,
            deck,
            activeSlideIndex: slideIndex,
            existingTrends: allTrends,
          });
          data = local.body;
        }

        if (data.deck) {
          setUndoDeck(deck);
          setDeck(data.deck);
          const nextIdx =
            typeof data.activeSlideIndex === "number"
              ? Math.max(0, Math.min(data.deck.slides.length - 1, data.activeSlideIndex))
              : Math.min(slideIndex, data.deck.slides.length - 1);
          setSlideIndex(nextIdx);
          const dur = getSlideDurationMs(data.deck.slides[nextIdx]);
          elapsedRef.current = dur;
          setElapsedMs(dur);
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `m-${Date.now()}`,
            role: "model",
            text: data.replyText || "Updated your story.",
            patchSummary: data.patchSummary,
            suggestedPrompts: data.suggestedPrompts,
          },
        ]);
      } finally {
        setChatLoading(false);
      }
    },
    [chatLoading, deck, slideIndex, allTrends]
  );

  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Date.now() - lastSwipeAtRef.current < 350) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, a, input, textarea")) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
    if (relX < 0.24) {
      goPrev();
    } else if (relX > 0.76) {
      goNext();
    } else {
      setPaused((p) => !p);
    }
  };

  const handleExportMp4 = async () => {
    setExportBusy(true);
    setExportStatus("Rendering story video…");
    try {
      const { blob, filename } = await exportStoryDeckMp4({
        deck,
        allTrends,
        format: shareFormat,
        onProgress: (pct) => setExportStatus(`Rendering story video… ${pct}%`),
      });
      triggerDownload(blob, filename, "video/mp4");
      setExportStatus("Saved MP4 video.");
    } catch (err) {
      setExportStatus(err instanceof Error ? err.message : "Could not export video.");
    } finally {
      setExportBusy(false);
    }
  };

  const handleExportCarousel = async () => {
    setExportBusy(true);
    setExportStatus("Saving carousel slides…");
    try {
      const count = await exportStoryDeckCarouselPngs({
        deck,
        allTrends,
        format: shareFormat,
        onProgress: (pct) => setExportStatus(`Saving slides… ${pct}%`),
      });
      setExportStatus(`Saved ${count} PNG slides.`);
    } finally {
      setExportBusy(false);
    }
  };

  const handleCopyLink = async () => {
    const url = buildStoryDeckShareUrl(deck);
    try {
      await navigator.clipboard.writeText(url);
      setExportStatus("Story link copied.");
    } catch {
      setExportStatus(url);
    }
  };

  const slideProgressFrac = Math.max(0, Math.min(1, elapsedMs / Math.max(1, activeDuration)));

  return (
    <div className="flex-1 flex flex-col lg:flex-row lg:items-start gap-5 py-1" data-testid="story-deck-player">
      {/* Main Story Stage (crisp & unblurred on left while AI editor is open on desktop) */}
      <div className="w-full lg:flex-1 min-w-0 flex flex-col">
        {/* Top Story Context Bar */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <button
            type="button"
            onClick={onBackToFeed}
            className="text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer inline-flex items-center gap-1"
          >
            <span aria-hidden="true">←</span>
            <span>All cards</span>
          </button>
          <div className="text-xs font-medium text-[var(--hc-text-secondary)] truncate">
            {deck.title}
          </div>
          <span className="text-[11px] font-mono-num text-[var(--hc-text-secondary)] shrink-0">
            {slideIndex + 1}/{deck.slides.length}
          </span>
        </div>

        {/* Instagram / Facebook-style Segmented Story Progress Bar */}
        <div
          className="flex items-center gap-1.5 mb-4"
          role="tablist"
          aria-label="Story slides"
          data-testid="story-segments"
        >
          {deck.slides.map((sl, idx) => {
            const fillPct =
              idx < slideIndex
                ? 100
                : idx === slideIndex
                  ? Math.round(slideProgressFrac * 100)
                  : 0;
            return (
              <button
                key={sl.id}
                type="button"
                role="tab"
                aria-selected={idx === slideIndex}
                aria-label={`Slide ${idx + 1}: ${sl.kind === "chart" ? "Chart" : "Text"}`}
                onClick={() => goToSlide(idx)}
                className="flex-1 py-2 cursor-pointer focus:outline-none"
              >
                <div className="h-[3px] w-full rounded-full bg-[var(--hc-rule)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--hc-accent)] transition-[width] duration-75"
                    style={{ width: `${fillPct}%`, opacity: paused && idx === slideIndex ? 0.55 : 1 }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Interactive Story Stage: tap left 25% = prev, right 25% = next, center / hold = pause, swipe left/right */}
        <div
          data-testid="story-stage"
          onClick={handleStageTap}
          onTouchStart={(e) => {
            if (editorOpen || shareOpen) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest("button, a, input, textarea")) return;
            setHolding(true);
            if (e.touches.length === 1) {
              touchStartRef.current = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY,
                time: Date.now(),
              };
            }
          }}
          onTouchEnd={(e) => {
            setHolding(false);
            if (!touchStartRef.current || e.changedTouches.length === 0) return;
            const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
            const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
            touchStartRef.current = null;
            if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              lastSwipeAtRef.current = Date.now();
              if (dx < 0) goNext();
              else goPrev();
            }
          }}
          onTouchCancel={() => {
            setHolding(false);
            touchStartRef.current = null;
          }}
          className="relative flex-1 min-h-[460px] lg:min-h-[560px] flex flex-col justify-center select-none"
        >
          {activeSlide.kind === "text" ? (
            <div
              data-testid="story-text-slide"
              className="w-full max-w-2xl mx-auto px-2 sm:px-6 py-10 sm:py-16 space-y-5"
            >
              <div
                className="w-10 h-[3px] rounded-full"
                style={{
                  backgroundColor:
                    activeSlide.tone === "hope" ? "#1F7A4D" : "#C2410C",
                }}
              />
              {activeSlide.eyebrow && (
                <div
                  className="text-[11px] font-mono-num font-bold uppercase tracking-[0.12em]"
                  style={{
                    color: activeSlide.tone === "hope" ? "#1F7A4D" : "#C2410C",
                  }}
                >
                  {activeSlide.eyebrow}
                </div>
              )}
              <h2
                className="font-editorial text-[30px] sm:text-[40px] lg:text-[44px] font-medium text-[var(--hc-text)] leading-[1.14] tracking-tight transition-opacity duration-500"
                style={{ opacity: Math.min(1, Math.max(0.15, elapsedMs / 500)) }}
              >
                {activeSlide.headline}
              </h2>
              {activeSlide.body && (
                <p
                  className="text-base sm:text-lg text-[var(--hc-text-secondary)] leading-relaxed max-w-xl transition-opacity duration-500"
                  style={{ opacity: Math.min(1, Math.max(0, (elapsedMs - 350) / 500)) }}
                >
                  {activeSlide.body}
                </p>
              )}
              {activeSlide.authorName && (
                <p className="text-sm font-medium text-[var(--hc-text-secondary)]">
                  — {activeSlide.authorName}
                </p>
              )}
            </div>
          ) : resolvedChart && resolvedChart.activeTrends.length > 0 ? (
            <div data-testid="story-chart-slide">
              <LogChartSVG
                activeTrends={resolvedChart.activeTrends}
                allTrends={allTrends}
                yMode={resolvedChart.story.yMode}
                onChangeYMode={() => {}}
                pinnedTrendIds={resolvedChart.story.pinnedTrendIds}
                yRatio={resolvedChart.story.yRatio}
                onChangeYRatio={() => {}}
                p={resolvedChart.story.p}
                onChangeP={() => {}}
                timeWindow={resolvedChart.story.timeWindow}
                onChangeTimeWindow={() => {}}
                maxYbp={getTimeWindow(resolvedChart.story.timeWindow).maxYbp}
                windowLabel={getTimeWindow(resolvedChart.story.timeWindow).label}
                activeStory={null}
                currentStory={resolvedChart.story}
                yOffsets={{}}
                isAutoFit={true}
                isEmbed={true}
                onSelectStory={() => {}}
                onApplyAutoFit={() => {}}
                onTogglePinScale={() => {}}
                onShiftTrendOffset={() => {}}
                onChangeHook={() => {}}
                onChangeHeadline={() => {}}
                onChangeTheme={() => {}}
                onChangeShowCredit={() => {}}
                onCompareWithTrend={() => {}}
                overrideTimelineMs={elapsedMs}
              />
            </div>
          ) : null}
        </div>

        {/* Clean Bottom Action Bar for the Story */}
        <div className="mt-4 pt-3 border-t border-[var(--hc-rule)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goPrev}
              disabled={slideIndex === 0}
              aria-label="Previous slide"
              className="ui-btn h-10 px-3 rounded-xl border border-[var(--hc-rule)] text-sm font-medium text-[var(--hc-text)] disabled:opacity-35 hover:border-[var(--hc-text)] cursor-pointer"
            >
              ←
            </button>
            <button
              type="button"
              onClick={() => {
                if (isLastSlide && elapsedMs >= activeDuration) {
                  goToSlide(0);
                  setPaused(false);
                } else {
                  goNext();
                }
              }}
              className="ui-btn h-10 px-3.5 rounded-xl border border-[var(--hc-rule)] text-sm font-medium text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
            >
              {isLastSlide && elapsedMs >= activeDuration ? "↻ Replay" : "Next slide →"}
            </button>
            {isLastSlide && (
              <button
                type="button"
                onClick={() => onOpenDeck(nextCuratedDeck)}
                className="text-xs font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] px-2 cursor-pointer"
              >
                Next story →
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditorOpen((v) => !v)}
              className="ui-btn h-10 px-4 rounded-xl bg-[var(--hc-accent)] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span aria-hidden="true">✦</span>
              <span>Edit story with AI</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setExportStatus(null);
                setShareOpen(true);
              }}
              className="ui-btn h-10 px-4 rounded-xl border border-[var(--hc-text)] bg-[var(--hc-surface)] text-[var(--hc-text)] text-sm font-semibold hover:bg-[var(--hc-subtle)] cursor-pointer"
            >
              Share
            </button>
          </div>
        </div>
      </div>

      {/* Live Unblurred Split-Screen AI Story Editor (docked right on desktop, bottom sheet on mobile) */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/10 flex items-end lg:static lg:inset-auto lg:z-auto lg:bg-transparent lg:block lg:w-[420px] lg:shrink-0"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditorOpen(false);
          }}
        >
          <aside
            role="dialog"
            aria-label="Edit story with AI"
            className="w-full bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-t-3xl lg:rounded-2xl border border-[var(--hc-rule)] shadow-2xl lg:shadow-sm flex flex-col overflow-hidden max-h-[68vh] h-[68vh] lg:h-[calc(100vh-130px)] lg:max-h-[760px]"
          >
            {/* Header + 1-row clickable Slide Filmstrip */}
            <div className="px-4 pt-3 pb-3 border-b border-[var(--hc-rule)] space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold text-[var(--hc-text)]">
                  ✦ Edit story ({deck.slides.length} slides)
                </div>
                <div className="flex items-center gap-1.5">
                  {undoDeck && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeck(undoDeck);
                        setUndoDeck(null);
                        setSlideIndex((i) => Math.min(i, undoDeck.slides.length - 1));
                      }}
                      className="text-xs font-medium text-[var(--hc-accent)] hover:underline cursor-pointer px-1.5"
                    >
                      Undo
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditorOpen(false)}
                    aria-label="Close story editor"
                    className="w-8 h-8 rounded-lg text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] flex items-center justify-center cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* 1-Row Slide Filmstrip: click any slide to inspect & edit live on the left */}
              <div
                className="flex flex-wrap items-center gap-1.5"
                data-testid="story-slide-filmstrip"
              >
                {deck.slides.map((sl, idx) => (
                  <button
                    key={sl.id}
                    type="button"
                    onClick={() => {
                      setSlideIndex(idx);
                      const dur = getSlideDurationMs(sl);
                      elapsedRef.current = dur;
                      setElapsedMs(dur);
                    }}
                    className={
                      idx === slideIndex
                        ? "px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--hc-accent)]/12 text-[var(--hc-accent)] border border-[var(--hc-accent)]/40 shrink-0 cursor-pointer"
                        : "px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--hc-subtle)] text-[var(--hc-text-secondary)] border border-[var(--hc-rule)] hover:text-[var(--hc-text)] shrink-0 cursor-pointer"
                    }
                  >
                    {idx + 1} · {sl.kind === "chart" ? "Chart" : "Text"}
                  </button>
                ))}
                {deck.slides.length < 8 && (
                  <button
                    type="button"
                    onClick={() => handleSendDeckPrompt("Add a hope slide")}
                    className="px-2.5 py-1 rounded-full text-[11px] font-medium border border-dashed border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] shrink-0 cursor-pointer"
                  >
                    + Hope slide
                  </button>
                )}
              </div>
            </div>

            {/* Chat history & Quick Starters */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {messages.length === 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs text-[var(--hc-text-secondary)]">
                    Editing <strong>Slide {slideIndex + 1}</strong> ({activeSlide.kind}). Ask AI to tweak a slide, add a chart, or build a brand-new multi-slide story:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "Make this slide more hopeful",
                      "Add a literacy chart",
                      "Shorten this slide",
                      "Build a new story on clean energy",
                    ].map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => handleSendDeckPrompt(chip)}
                        className="px-2.5 py-1.5 rounded-full border border-[var(--hc-rule)] bg-[var(--hc-subtle)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] text-xs font-medium text-[var(--hc-text)] cursor-pointer"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m) => (
                <div
                  key={m.id}
                  className={
                    m.role === "user"
                      ? "ml-8 rounded-2xl bg-[var(--hc-text)] text-white px-3.5 py-2 text-xs"
                      : "mr-4 rounded-2xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] px-3.5 py-2.5 text-xs space-y-2"
                  }
                >
                  {m.patchSummary && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#1F7A4D]/12 text-[#1F7A4D] border border-[#1F7A4D]/25">
                      ✓ {m.patchSummary}
                    </span>
                  )}
                  <div className="leading-relaxed">{m.text}</div>
                  {m.suggestedPrompts && m.suggestedPrompts.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {m.suggestedPrompts.map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => handleSendDeckPrompt(sp)}
                          className="px-2 py-1 rounded-lg bg-[var(--hc-surface)] border border-[var(--hc-rule)] text-[var(--hc-accent)] text-[11px] font-semibold cursor-pointer"
                        >
                          {sp}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Single bottom action bar once edited */}
            {messages.some((m) => m.role === "model") && (
              <div className="px-4 py-2 border-t border-[var(--hc-rule)] flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="flex-1 py-2 rounded-xl bg-[var(--hc-accent)] text-white text-xs font-semibold cursor-pointer"
                >
                  Watch story →
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditorOpen(false);
                    setShareOpen(true);
                  }}
                  className="flex-1 py-2 rounded-xl border border-[var(--hc-rule)] text-[var(--hc-text)] text-xs font-semibold cursor-pointer"
                >
                  Share
                </button>
              </div>
            )}

            {/* Chat Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendDeckPrompt(chatInput);
              }}
              className="px-4 py-3 border-t border-[var(--hc-rule)] flex items-center gap-2 shrink-0"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={`Edit slide ${slideIndex + 1} or build a new story…`}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-subtle)] text-xs sm:text-sm text-[var(--hc-text)] focus:outline-none focus:border-[var(--hc-accent)]"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="px-3.5 py-2 rounded-xl bg-[var(--hc-accent)] text-white text-xs sm:text-sm font-semibold disabled:opacity-40 cursor-pointer"
              >
                Send
              </button>
            </form>
          </aside>
        </div>
      )}

      {/* Multi-Slide Story Share Sheet (Stitched MP4 + Link + Carousel PNG Pack) */}
      {shareOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/35 flex items-end sm:items-center justify-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShareOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-label="Share story"
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[var(--hc-surface)] border border-[var(--hc-rule)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-[var(--hc-text)]">
                  Share story
                </h3>
                <p className="text-xs text-[var(--hc-text-secondary)]">
                  {deck.slides.length} slides · plays in sequence
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareOpen(false)}
                aria-label="Close share dialog"
                className="w-8 h-8 rounded-lg text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex justify-center bg-[var(--hc-subtle)] rounded-xl p-3 border border-[var(--hc-rule)]">
              <canvas
                ref={shareCanvasRef}
                className="max-h-[260px] w-auto rounded-lg border border-[var(--hc-rule)] bg-white"
              />
            </div>

            <div className="inline-flex w-full p-0.5 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)]">
              {(
                [
                  ["portrait", "4:5 Feed"],
                  ["story", "Story 9:16"],
                  ["landscape", "Wide 16:9"],
                ] as const
              ).map(([fmt, lbl]) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setShareFormat(fmt)}
                  className={
                    shareFormat === fmt
                      ? "flex-1 py-1.5 rounded-lg text-xs font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-xs cursor-pointer"
                      : "flex-1 py-1.5 rounded-lg text-xs font-medium text-[var(--hc-text-secondary)] cursor-pointer"
                  }
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                disabled={exportBusy}
                onClick={handleExportMp4}
                className="w-full py-2.5 rounded-xl bg-[var(--hc-accent)] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                Post video (MP4)
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={exportBusy}
                  onClick={handleCopyLink}
                  className="py-2.5 rounded-xl border border-[var(--hc-text)] text-[var(--hc-text)] text-sm font-semibold hover:bg-[var(--hc-subtle)] cursor-pointer"
                >
                  Send link
                </button>
                <button
                  type="button"
                  disabled={exportBusy}
                  onClick={handleExportCarousel}
                  className="py-2.5 rounded-xl border border-[var(--hc-rule)] text-[var(--hc-text)] text-sm font-semibold hover:border-[var(--hc-text)] cursor-pointer"
                >
                  Save slides (PNG)
                </button>
              </div>
            </div>

            {exportStatus && (
              <p className="text-xs text-center text-[var(--hc-text-secondary)]">
                {exportStatus}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
