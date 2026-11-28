import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { TIME_WINDOWS, yearsSinceYear } from "../data/builtinTrends";
import { STORY_PRESETS, type StoryPreset } from "../data/stories";
import type {
  AxisMode,
  HoverSelection,
  RenderedPoint,
  ShareFormat,
  Story,
  StoryTheme,
  TimeWindowId,
  Trend,
} from "../types/trend";
import { suggestNextComparison } from "../utils/autoFit";
import { trackEvent } from "../utils/analytics";
import { recordComboClientEvent } from "../utils/comboTracker";
import { computeEraBands } from "../utils/eraBands";
import {
  buildTrendsCsv,
  buildTrendsJson,
  exportChartAsPng,
  exportChartAsSvg,
  triggerDownload,
} from "../utils/exporters";
import { formatValueHuman, formatValueSci } from "../utils/formatters";
import { buildHookStyleVariants } from "../utils/hookStyles";
import {
  computeLiveGrowthRate,
  formatLiveGrowthLine,
} from "../utils/liveGrowth";
import { inferMilestoneGlyph } from "../utils/milestoneGlyphs";
import {
  computeChartCallouts,
  computeEndpointBadges,
  computeLayout,
  computeXAxisTicks,
  computeYScales,
  easeInOutCubic,
  findNearestRenderedPoint,
  lerp,
  xScale,
  xScaleLinear,
  yScaleLinear,
} from "../utils/scales";
import {
  renderStoryCardBlob,
  SHARE_FORMAT_SPECS,
} from "../utils/storyCardRenderer";
import { GuessCurveGame } from "./GuessCurveGame";
import { LifetimeModal } from "./LifetimeModal";
import { MarkerIcon, PlotSvgMarker } from "./MarkerIcon";
import { MilestoneSvgGlyph } from "./MilestoneSvgGlyph";
import { MobileShareSheet } from "./MobileShareSheet";
import { ShareModal } from "./ShareModal";
import {
  StoryCarouselBar,
  type CarouselSlideItem,
} from "./StoryCarouselBar";
import { StoryCardPreview } from "./StoryCardPreview";
import { SvgPowerText } from "./SvgPowerText";

const INTRO_SEEN_STORAGE_KEY = "hucurve_intro_seen_v1";

interface LogChartSVGProps {
  activeTrends: Trend[];
  allTrends: Trend[];
  yMode: AxisMode;
  onChangeYMode: (mode: AxisMode) => void;
  pinnedTrendIds: string[];
  yRatio: number;
  onChangeYRatio: (ratio: number) => void;
  p: number;
  onChangeP: (p: number) => void;
  timeWindow: TimeWindowId;
  onChangeTimeWindow: (win: TimeWindowId) => void;
  maxYbp: number;
  windowLabel: string;
  activeStory: StoryPreset | null;
  currentStory: Story;
  yOffsets: Record<string, number>;
  isAutoFit: boolean;
  isEmbed?: boolean;
  isClassroom?: boolean;
  onSelectStory: (story: StoryPreset) => void;
  onApplyAutoFit: (format?: ShareFormat | "workspace") => void;
  onTogglePinScale: (id: string) => void;
  onShiftTrendOffset: (id: string, delta: number) => void;
  onChangeHook: (hook: string | null) => void;
  onChangeHeadline: (headline: string | null) => void;
  onChangeTheme: (theme: StoryTheme) => void;
  onChangeShowCredit: (show: boolean) => void;
  onCompareWithTrend: (trendId: string) => void;
  onOpenExplorer?: () => void;
  onStartRemix?: (sourceId: string) => void;
  onSurpriseMe?: () => void;
  onOpenScrollHistory?: () => void;
  onSaveCard?: () => void;
  externalShareTrigger?: number;
}

const Y_MODES: ReadonlyArray<{ id: AxisMode; label: string; title: string }> = [
  { id: "multi", label: "Real values", title: "True units on 1:1 fair logarithmic left scales" },
  { id: "relative", label: "Growth", title: "Shared growth scale anchored at 0 (orders of magnitude)" },
  { id: "normalized", label: "Shape only", title: "0–100% normalized view to compare curve shapes" },
];

const RATIO_PRESETS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1.0, label: "Fair scale (1:1 true)" },
  { value: 2.0, label: "2:1 Balanced" },
  { value: 3.2, label: "3.2:1 Fill Height" },
];

const X_PRESETS: ReadonlyArray<{ value: number; label: string; title: string }> = [
  { value: 1.0, label: "1.0", title: "Standard Log (p = 1.0)" },
  { value: 0.55, label: "0.55", title: "Closer Ancient (p = 0.55)" },
  { value: 0.35, label: "0.35", title: "Compact Ancient (p = 0.35)" },
];

export function LogChartSVG({
  activeTrends,
  allTrends,
  yMode,
  onChangeYMode,
  pinnedTrendIds,
  yRatio,
  onChangeYRatio,
  p,
  onChangeP,
  timeWindow,
  onChangeTimeWindow,
  maxYbp,
  windowLabel,
  activeStory,
  currentStory,
  yOffsets,
  isAutoFit,
  isEmbed = false,
  isClassroom = false,
  onSelectStory,
  onApplyAutoFit,
  onTogglePinScale,
  onShiftTrendOffset,
  onChangeHook,
  onChangeHeadline,
  onChangeTheme,
  onChangeShowCredit,
  onCompareWithTrend,
  onOpenExplorer,
  onStartRemix,
  onSurpriseMe,
  onOpenScrollHistory,
  onSaveCard,
  externalShareTrigger = 0,
}: LogChartSVGProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const morphRafRef = useRef<number | null>(null);
  const introTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const touchSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const firstInteractionSentRef = useRef<boolean>(false);
  const mountTsRef = useRef<number>(Date.now());
  const morphTRef = useRef<number>(1);

  const [containerWidth, setContainerWidth] = useState<number>(820);
  const [hover, setHover] = useState<HoverSelection | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });
  const [shareOpen, setShareOpen] = useState(false);
  const [mobileShareOpen, setMobileShareOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [lifetimeOpen, setLifetimeOpen] = useState(false);
  const [lifetimeBirthYear, setLifetimeBirthYear] = useState<number | null>(null);
  const [guessOpen, setGuessOpen] = useState(false);
  const [carouselStopped, setCarouselStopped] = useState<boolean>(
    () =>
      isEmbed ||
      (typeof window !== "undefined" && window.location.search.length > 0)
  );
  const [carouselHoverPaused, setCarouselHoverPaused] = useState(false);
  const [createSlideActive, setCreateSlideActive] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [postPreviewMode, setPostPreviewMode] = useState(false);
  const [postPreviewFormat, setPostPreviewFormat] =
    useState<ShareFormat>("portrait");
  const [preRenderedPortrait, setPreRenderedPortrait] = useState<{
    blob: Blob;
    url: string;
  } | null>(null);
  const [isCoarsePointer, setIsCoarsePointer] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [editingHeader, setEditingHeader] = useState(false);

  const inlineHookVariants = useMemo(
    () => buildHookStyleVariants(currentStory, activeTrends),
    [currentStory, activeTrends]
  );

  useEffect(() => {
    if (externalShareTrigger === 0 || activeTrends.length === 0) return;
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      setMobileShareOpen(true);
    } else {
      setShareOpen(true);
    }
  }, [externalShareTrigger, activeTrends.length]);

  // Before/After Normal (linear, morphT=0) <-> Humanity Curve (log, morphT=1)
  const [viewScale, setViewScale] = useState<"log" | "linear">("log");
  const [morphT, setMorphT] = useState<number>(1);
  const [introPhase, setIntroPhase] = useState<
    "idle" | "linear_hold" | "morphing" | "done_caption"
  >("idle");

  morphTRef.current = morphT;

  const markFirstInteraction = useCallback(
    (source: string) => {
      // Stop the auto-sliding Stories carousel permanently on the user's first interaction
      setCarouselStopped((prev) => {
        if (!prev) {
          trackEvent("carousel_stopped", { source, storyId: currentStory.id });
        }
        return true;
      });
      if (firstInteractionSentRef.current) return;
      firstInteractionSentRef.current = true;
      const elapsedSec = Math.round((Date.now() - mountTsRef.current) / 1000);
      trackEvent("first_interaction", {
        source,
        within10s: elapsedSec <= 10,
        storyId: currentStory.id,
      });
    },
    [currentStory.id]
  );

  const carouselSlides: CarouselSlideItem[] = useMemo(
    () => [
      ...STORY_PRESETS.map((s) => ({ id: s.id, label: s.label })),
      { id: "__create__", label: "Make your own curve", isCreateSlide: true },
    ],
    []
  );

  const carouselIndex = useMemo(() => {
    if (createSlideActive) return carouselSlides.length - 1;
    const idx = STORY_PRESETS.findIndex((s) => s.id === activeStory?.id);
    return idx >= 0 ? idx : 0;
  }, [createSlideActive, carouselSlides.length, activeStory?.id]);

  const markExploreCombo = useCallback(() => {
    if (activeTrends.length === 0) return;
    recordComboClientEvent({
      trendIds: activeTrends.map((t) => t.id),
      timeWindow,
      yMode,
      event: "explore",
      storyId: currentStory.id,
    });
  }, [activeTrends, timeWindow, yMode, currentStory.id]);

  const cancelMorphAnimations = useCallback(() => {
    if (morphRafRef.current !== null) {
      cancelAnimationFrame(morphRafRef.current);
      morphRafRef.current = null;
    }
    if (introTimerRef.current !== null) {
      window.clearTimeout(introTimerRef.current);
      introTimerRef.current = null;
    }
  }, []);

  const markIntroSeen = useCallback(() => {
    try {
      window.localStorage.setItem(INTRO_SEEN_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors in private browsing
    }
  }, []);

  const animateMorphTo = useCallback(
    (target: 0 | 1, durationMs: number, onComplete?: () => void) => {
      cancelMorphAnimations();
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

      if (prefersReduced || durationMs <= 0) {
        setMorphT(target);
        onComplete?.();
        return;
      }

      const startVal = morphTRef.current;
      const startTs = performance.now();
      let hapticFired = false;

      const step = (now: number) => {
        const elapsed = now - startTs;
        const progress = Math.min(1, elapsed / durationMs);
        const eased = easeInOutCubic(progress);
        const nextT = lerp(startVal, target, eased);
        setMorphT(nextT);
        // Phase 9: Gentle Android haptic tick when reveal crosses the sharpest cliff (~72%)
        if (target === 1 && !hapticFired && nextT >= 0.72) {
          hapticFired = true;
          try {
            if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
              navigator.vibrate(18);
            }
          } catch {
            // Safely ignored on iOS/desktop
          }
        }
        if (progress < 1) {
          morphRafRef.current = requestAnimationFrame(step);
        } else {
          morphRafRef.current = null;
          onComplete?.();
        }
      };

      morphRafRef.current = requestAnimationFrame(step);
    },
    [cancelMorphAnimations]
  );

  const skipIntro = useCallback(() => {
    if (introPhase !== "idle") {
      trackEvent("intro_skipped");
    }
    cancelMorphAnimations();
    markIntroSeen();
    setIntroPhase("idle");
    setViewScale("log");
    setMorphT(1);
  }, [cancelMorphAnimations, introPhase, markIntroSeen]);

  const handleSelectCarouselIndex = useCallback(
    (idx: number, source: "auto" | "manual") => {
      const clamped = Math.max(0, Math.min(carouselSlides.length - 1, idx));
      if (source === "manual") {
        markFirstInteraction("carousel_tap");
      } else {
        trackEvent("carousel_advanced", {
          toIndex: clamped,
          slideId: carouselSlides[clamped]?.id || "unknown",
        });
      }

      if (clamped >= STORY_PRESETS.length) {
        setCreateSlideActive(true);
        return;
      }

      setCreateSlideActive(false);
      const targetStory = STORY_PRESETS[clamped];
      if (!targetStory) return;
      onSelectStory(targetStory);

      // Replay a crisp short normal-to-log reveal on carousel advance (respecting reduced motion)
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      if (!prefersReduced) {
        cancelMorphAnimations();
        setViewScale("linear");
        setMorphT(0);
        morphTRef.current = 0;
        setIntroPhase("linear_hold");
        introTimerRef.current = window.setTimeout(() => {
          setIntroPhase("morphing");
          setViewScale("log");
          animateMorphTo(1, 1500, () => {
            setIntroPhase("idle");
          });
        }, 1100);
      }
    },
    [
      animateMorphTo,
      cancelMorphAnimations,
      carouselSlides,
      markFirstInteraction,
      onSelectStory,
    ]
  );

  const handleOpenRemix = useCallback(() => {
    markFirstInteraction("remix");
    setCreateSlideActive(false);
    const originId = currentStory.presetId || currentStory.id;
    onStartRemix?.(originId);
    setShareOpen(true);
    recordComboClientEvent({
      trendIds: currentStory.trendIds,
      timeWindow: currentStory.timeWindow,
      yMode: currentStory.yMode,
      event: "studio",
      storyId: originId,
    });
  }, [currentStory, markFirstInteraction, onStartRemix]);

  const handleReplayWhyLog = useCallback(() => {
    markIntroSeen();
    markFirstInteraction("why_log");
    setPostPreviewMode(false);
    setHover(null);
    cancelMorphAnimations();
    trackEvent("why_log_replayed", { storyId: currentStory.id });
    trackEvent("normal_view_toggled", { mode: "replay", storyId: currentStory.id });

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    setViewScale("linear");
    setMorphT(0);
    morphTRef.current = 0;
    setIntroPhase("linear_hold");

    introTimerRef.current = window.setTimeout(() => {
      if (prefersReduced) {
        setViewScale("log");
        setMorphT(1);
        setIntroPhase("idle");
        return;
      }
      setIntroPhase("morphing");
      setViewScale("log");
      animateMorphTo(1, 1650, () => {
        setIntroPhase("done_caption");
        introTimerRef.current = window.setTimeout(() => {
          setIntroPhase("idle");
        }, 900);
      });
    }, 1350);
  }, [
    animateMorphTo,
    cancelMorphAnimations,
    currentStory.id,
    markFirstInteraction,
    markIntroSeen,
  ]);

  // First-visit punchy 3.5-4s in-canvas auto-reveal on '/' (skipped on repeat visits, embeds & shared links)
  useEffect(() => {
    if (typeof window === "undefined" || isEmbed) return;
    if (window.location.search.length > 0) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    try {
      if (window.localStorage.getItem(INTRO_SEEN_STORAGE_KEY)) return;
    } catch {
      return;
    }

    setViewScale("linear");
    setMorphT(0);
    morphTRef.current = 0;
    setIntroPhase("linear_hold");

    introTimerRef.current = window.setTimeout(() => {
      setIntroPhase("morphing");
      setViewScale("log");
      animateMorphTo(1, 1800, () => {
        setIntroPhase("done_caption");
        markIntroSeen();
        trackEvent("intro_completed");
        introTimerRef.current = window.setTimeout(() => {
          setIntroPhase("idle");
        }, 1100);
      });
    }, 1350);

    return () => {
      cancelMorphAnimations();
    };
  }, [animateMorphTo, cancelMorphAnimations, isEmbed, markIntroSeen]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(pointer: coarse)");
    const update = () => setIsCoarsePointer(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    const updateWidth = () => {
      if (el.clientWidth > 0) {
        setContainerWidth(el.clientWidth);
      }
    };
    updateWidth();

    const observer = new ResizeObserver(() => {
      updateWidth();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Background pre-render of the 4:5 portrait share card during idle time so mobile share opens in <100ms
  // and calls navigator.share synchronously with zero await before it!
  useEffect(() => {
    if (isEmbed || activeTrends.length === 0) return;
    let cancelled = false;
    let idleId: number | null = null;
    let timerId: number | null = null;

    const runRender = () => {
      renderStoryCardBlob({
        story: currentStory,
        trends: allTrends,
        format: "portrait",
        platform: "x",
      })
        .then((blob) => {
          if (cancelled) return;
          const url = URL.createObjectURL(blob);
          setPreRenderedPortrait((prev) => {
            if (prev?.url) URL.revokeObjectURL(prev.url);
            return { blob, url };
          });
        })
        .catch(() => {
          // Ignore transient pre-render errors
        });
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === "function") {
      idleId = win.requestIdleCallback(runRender, { timeout: 1200 });
    } else {
      timerId = window.setTimeout(runRender, 350);
    }

    return () => {
      cancelled = true;
      if (idleId !== null && typeof win.cancelIdleCallback === "function") {
        win.cancelIdleCallback(idleId);
      }
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isEmbed, activeTrends.length, allTrends, currentStory]);

  const showToast = (msg: string) => {
    setStatusToast(msg);
    setTimeout(() => {
      setStatusToast((cur) => (cur === msg ? null : cur));
    }, 3000);
  };

  const pinnedRailCount =
    yMode === "multi" ? Math.max(1, pinnedTrendIds.length) : 1;

  const layout = useMemo(
    () => computeLayout(containerWidth, pinnedRailCount, activeTrends.length > 0),
    [containerWidth, pinnedRailCount, activeTrends.length]
  );
  const isMobile = layout.width < 560;
  const useTouchSheet = isCoarsePointer || containerWidth < 640;

  const plotLeft = layout.padLeft;
  const plotRight = layout.width - layout.padRight;
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const scales = useMemo(
    () =>
      computeYScales({
        activeTrends,
        yMode,
        pinnedTrendIds,
        yRatio,
        layout,
        yOffsets,
        theme: currentStory.theme,
      }),
    [activeTrends, yMode, pinnedTrendIds, yRatio, layout, yOffsets, currentStory.theme]
  );

  const endpointBadges = useMemo(
    () =>
      computeEndpointBadges(activeTrends, scales.yMapByTrend, layout, yMode),
    [activeTrends, scales.yMapByTrend, layout, yMode]
  );

  const xTicks = useMemo(
    () => computeXAxisTicks(p, layout, isMobile, maxYbp),
    [p, layout, isMobile, maxYbp]
  );

  const { seriesPaths, renderedPoints } = useMemo(() => {
    const visiblePts: RenderedPoint[] = [];
    const paths = activeTrends.map((trend) => {
      const yFn = scales.yMapByTrend.get(trend.id);
      const pts: RenderedPoint[] = trend.points.map((pt, pointIndex) => {
        const logX = xScale(pt.yearsBeforePresent, p, layout, maxYbp);
        const logY = yFn ? yFn(pt.value) : plotBottom;
        const x =
          morphT >= 0.999
            ? logX
            : lerp(xScaleLinear(pt.yearsBeforePresent, layout, maxYbp), logX, morphT);
        const y =
          morphT >= 0.999
            ? logY
            : lerp(yScaleLinear(pt.value, trend, layout), logY, morphT);
        return {
          x,
          y,
          trend,
          pt,
          trendId: trend.id,
          pointIndex,
        };
      });
      for (const rp of pts) {
        if (rp.pt.yearsBeforePresent <= maxYbp * 1.001) {
          visiblePts.push(rp);
        }
      }
      const d = pts
        .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
        .join(" ");
      return { trend, d, pts };
    });

    visiblePts.sort((a, b) => a.x - b.x || a.y - b.y);
    return { seriesPaths: paths, renderedPoints: visiblePts };
  }, [activeTrends, layout, maxYbp, morphT, p, plotBottom, scales.yMapByTrend]);

  // Phase 9: Live growth counter under the chart (pauses when hidden; static with reduced motion)
  const liveGrowthRate = useMemo(
    () => computeLiveGrowthRate(activeTrends),
    [activeTrends]
  );
  const [liveSeconds, setLiveSeconds] = useState(1);
  useEffect(() => {
    setLiveSeconds(1);
    if (!liveGrowthRate) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    ) {
      return;
    }
    const id = window.setInterval(() => {
      if (!document.hidden) {
        setLiveSeconds((s) => s + 1);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [liveGrowthRate]);

  const eraBands = useMemo(
    () => computeEraBands(p, layout, maxYbp),
    [p, layout, maxYbp]
  );

  const chartCallouts = useMemo(
    () => computeChartCallouts(seriesPaths, layout, maxYbp, isMobile),
    [seriesPaths, layout, maxYbp, isMobile]
  );

  const nextSuggestion = useMemo(
    () => suggestNextComparison(activeTrends, allTrends),
    [activeTrends, allTrends]
  );

  const handleChartWheel = (e: React.WheelEvent<SVGRectElement>) => {
    if (!e.ctrlKey && !e.metaKey && !e.shiftKey) return;
    e.preventDefault();
    const order: TimeWindowId[] = ["full", "holocene", "modern", "century"];
    const idx = order.indexOf(timeWindow);
    if (idx < 0) return;
    if (e.deltaY < 0 && idx < order.length - 1) {
      onChangeTimeWindow(order[idx + 1]);
    } else if (e.deltaY > 0 && idx > 0) {
      onChangeTimeWindow(order[idx - 1]);
    }
  };

  const hoveredPoint = useMemo(() => {
    if (!hover) return null;
    return (
      renderedPoints.find(
        (rp) => rp.trendId === hover.trendId && rp.pointIndex === hover.pointIndex
      ) ?? null
    );
  }, [hover, renderedPoints]);

  useEffect(() => {
    if (activeTrends.length === 0 && hover !== null) {
      setHover(null);
    }
  }, [activeTrends.length, hover]);

  const pickPointAtClientCoords = (clientX: number, clientY: number) => {
    const svgEl = svgRef.current;
    if (!svgEl || renderedPoints.length === 0) return;
    const rect = svgEl.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const mx = ((clientX - rect.left) / rect.width) * layout.width;
    const my = ((clientY - rect.top) / rect.height) * layout.height;
    const hit = findNearestRenderedPoint(mx, my, renderedPoints);
    if (hit) {
      markFirstInteraction("chart_point");
      markExploreCombo();
      setHover((prev) =>
        prev && prev.trendId === hit.trendId && prev.pointIndex === hit.pointIndex
          ? prev
          : { trendId: hit.trendId, pointIndex: hit.pointIndex }
      );
    }
  };

  const stepMilestone = (direction: -1 | 1) => {
    if (renderedPoints.length === 0) return;
    let curIdx = -1;
    if (hover) {
      curIdx = renderedPoints.findIndex(
        (rp) => rp.trendId === hover.trendId && rp.pointIndex === hover.pointIndex
      );
    }
    const nextIdx =
      direction === 1
        ? curIdx < 0
          ? 0
          : Math.min(renderedPoints.length - 1, curIdx + 1)
        : curIdx < 0
          ? renderedPoints.length - 1
          : Math.max(0, curIdx - 1);
    const next = renderedPoints[nextIdx];
    if (next) {
      setHover({ trendId: next.trendId, pointIndex: next.pointIndex });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (renderedPoints.length === 0) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      stepMilestone(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepMilestone(-1);
    } else if (e.key === "Escape") {
      setHover(null);
    }
  };

  // Last 100 Years band geometry (clamped to current zoom window)
  const rawX100 = xScale(100, p, layout, maxYbp);
  const x100 = Math.max(plotLeft, rawX100);
  const xPres = xScale(1, p, layout, maxYbp);
  const bandW = Math.max(12, xPres - x100);

  const chartHook = currentStory.hook;
  const chartHeadline = currentStory.headline;
  const chartFrameLine =
    viewScale === "linear" && morphT < 0.5
      ? `Normal linear chart · ${windowLabel} (most of history collapses flat)`
      : currentStory.frameLine;

  const openShareStudio = (fmt: ShareFormat = postPreviewFormat) => {
    markFirstInteraction("share_studio");
    setPostPreviewFormat(fmt);
    setAdjustOpen(false);
    setShareOpen(true);
    recordComboClientEvent({
      trendIds: currentStory.trendIds,
      timeWindow: currentStory.timeWindow,
      yMode: currentStory.yMode,
      event: "studio",
      storyId: currentStory.id,
    });
  };

  const openMobileShareSheet = () => {
    if (activeTrends.length === 0) return;
    markFirstInteraction("mobile_share_sheet");
    setAdjustOpen(false);
    setMobileShareOpen(true);
    trackEvent("mobile_share_sheet_opened", { storyId: currentStory.id });
    recordComboClientEvent({
      trendIds: currentStory.trendIds,
      timeWindow: currentStory.timeWindow,
      yMode: currentStory.yMode,
      event: "studio",
      storyId: currentStory.id,
    });
  };

  useLayoutEffect(() => {
    if (!hoveredPoint || !wrapperRef.current || !svgRef.current) return;

    const wrapRect = wrapperRef.current.getBoundingClientRect();
    const svgRect = svgRef.current.getBoundingClientRect();
    const scaleX = svgRect.width / layout.width || 1;
    const scaleY = svgRect.height / layout.height || 1;

    const pxX = hoveredPoint.x * scaleX;
    const pxY =
      Math.max(plotTop, Math.min(plotBottom, hoveredPoint.y)) * scaleY;

    const ttW = tooltipRef.current?.offsetWidth || 300;
    const ttH = tooltipRef.current?.offsetHeight || 195;

    let left = pxX + 18;
    if (left + ttW > wrapRect.width - 8) {
      left = pxX - ttW - 18;
    }
    left = Math.max(8, Math.min(left, wrapRect.width - ttW - 8));

    let top = pxY - ttH / 2;
    top = Math.max(8, Math.min(top, wrapRect.height - ttH - 8));

    setTooltipPos((prev) =>
      Math.abs(prev.left - left) < 0.5 && Math.abs(prev.top - top) < 0.5
        ? prev
        : { left, top }
    );
  }, [hoveredPoint, layout.height, layout.width, plotBottom, plotTop]);

  const tooltipTransform = `translate(${tooltipPos.left.toFixed(1)}px, ${tooltipPos.top.toFixed(1)}px)`;

  const tooltipStats = useMemo(() => {
    if (!hoveredPoint) return null;
    const { trend, pt } = hoveredPoint;
    const baseVal = Math.max(1e-12, trend.points[0].value);
    const logVal = Math.log10(Math.max(1e-12, pt.value));
    const oomGain = Math.log10(Math.max(1e-12, pt.value) / baseVal);
    return {
      logText: `log₁₀ = ${logVal.toFixed(2)}`,
      oomText:
        Math.abs(oomGain) < 0.05
          ? "0.0 OoM (Baseline)"
          : `${oomGain >= 0 ? "+" : ""}${oomGain.toFixed(1)} OoM`,
    };
  }, [hoveredPoint]);

  const handleExportSvg = () => {
    setAdjustOpen(false);
    if (!svgRef.current) return;
    exportChartAsSvg(svgRef.current);
    showToast("Exported humanity-curve-chart.svg");
  };

  const handleExportPng = async () => {
    setAdjustOpen(false);
    if (!svgRef.current) return;
    try {
      await exportChartAsPng(svgRef.current);
      showToast("Exported humanity-curve-chart.png (2× Retina)");
    } catch {
      showToast("PNG export failed");
    }
  };

  const handleExportCsv = () => {
    setAdjustOpen(false);
    const target = activeTrends.length > 0 ? activeTrends : allTrends;
    triggerDownload(
      buildTrendsCsv(target),
      "humanity-curve-datasets.csv",
      "text/csv;charset=utf-8"
    );
    showToast(`Exported ${target.length} dataset(s) to CSV`);
  };

  const handleExportJson = () => {
    setAdjustOpen(false);
    const target = activeTrends.length > 0 ? activeTrends : allTrends;
    triggerDownload(
      buildTrendsJson(target),
      "humanity-curve-datasets.json",
      "application/json;charset=utf-8"
    );
    showToast(`Exported ${target.length} dataset(s) to JSON`);
  };

  const logChromeOpacity = Math.max(0, Math.min(1, (morphT - 0.5) / 0.5));
  const linearChromeOpacity = Math.max(0, Math.min(1, (0.45 - morphT) / 0.45));
  const isAnimatingMorph = morphT > 0.001 && morphT < 0.999;

  return (
    <div
      className="bg-[#0F172A] rounded-2xl border border-slate-800/90 shadow-lg p-3 sm:p-5"
      onMouseEnter={() => setCarouselHoverPaused(true)}
      onMouseLeave={() => setCarouselHoverPaused(false)}
    >
      {/* Phase 8: Instagram-Stories Style Auto-Sliding Progress Bar */}
      {!isEmbed && !isClassroom && (
        <StoryCarouselBar
          slides={carouselSlides}
          activeIndex={carouselIndex}
          stoppedPermanently={carouselStopped}
          externalPaused={
            carouselHoverPaused ||
            shareOpen ||
            mobileShareOpen ||
            adjustOpen ||
            lifetimeOpen ||
            guessOpen
          }
          onSelectIndex={handleSelectCarouselIndex}
          onPauseToggle={(paused) =>
            trackEvent("carousel_paused", { paused, storyId: currentStory.id })
          }
        />
      )}

      {/* Phase 7 One-Row Toolbar: Story chips on the left · Why log?, Adjust & Share on the right */}
      {!isClassroom && (
      <div className="flex items-center justify-between gap-2 mb-3 pb-2.5 border-b border-slate-800/80">
        <div className="relative flex-1 min-w-0">
          <div
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pr-6"
            role="group"
            aria-label="Curated historical stories"
          >
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 shrink-0 hidden sm:inline mr-0.5">
              Stories
            </span>
            {STORY_PRESETS.map((story) => {
              const isActive = activeStory?.id === story.id;
              return (
                <button
                  key={story.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    skipIntro();
                    markFirstInteraction("story_chip");
                    trackEvent("story_opened", { storyId: story.id, from: "bar" });
                    onSelectStory(story);
                  }}
                  className={
                    isActive
                      ? "ui-btn px-2.5 py-1 rounded-full text-[11px] font-semibold bg-sky-400/15 text-sky-300 border border-sky-400/40 whitespace-nowrap shrink-0 cursor-pointer"
                      : "ui-btn px-2.5 py-1 rounded-full text-[11px] font-medium bg-[#080E1E] text-slate-400 border border-slate-800 hover:text-slate-100 hover:border-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                  }
                >
                  {story.shortLabel}
                </button>
              );
            })}
          </div>
          {/* Right-edge scroll fade hint on narrow screens */}
          <div
            className="pointer-events-none absolute right-0 top-0 bottom-0 w-7 bg-gradient-to-l from-[#0F172A] to-transparent sm:hidden"
            aria-hidden="true"
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* "Why log?" 4s normal-to-log reveal replay button */}
          <button
            type="button"
            disabled={activeTrends.length === 0}
            onClick={handleReplayWhyLog}
            className={
              introPhase !== "idle"
                ? "ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-400/40 cursor-pointer whitespace-nowrap"
                : "ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium bg-[#080E1E] text-slate-300 border border-slate-800 hover:text-white hover:border-slate-700 cursor-pointer whitespace-nowrap"
            }
            title="Replay the 4-second normal-chart vs. log-scale reveal (or press and hold chart on phones)"
          >
            <span>Why log?</span>
          </button>

          {/* Unified Adjust Menu (Scale mode, Fair scale, Auto-fit, See as post, Window, Compression, Export) */}
          <button
            type="button"
            aria-expanded={adjustOpen}
            onClick={() => {
              markFirstInteraction("adjust");
              markExploreCombo();
              trackEvent("adjust_opened", { storyId: currentStory.id });
              setAdjustOpen((o) => !o);
            }}
            className={
              adjustOpen || !isAutoFit || postPreviewMode
                ? "ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-slate-800 border border-sky-400/40 text-sky-300 cursor-pointer whitespace-nowrap"
                : "ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium bg-[#080E1E] border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer whitespace-nowrap"
            }
            aria-label="Adjust chart scale, window, preview, and export"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="4" y1="21" x2="4" y2="14" />
              <line x1="4" y1="10" x2="4" y2="3" />
              <line x1="12" y1="21" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12" y2="3" />
              <line x1="20" y1="21" x2="20" y2="16" />
              <line x1="20" y1="12" x2="20" y2="3" />
              <line x1="1" y1="14" x2="7" y2="14" />
              <line x1="9" y1="8" x2="15" y2="8" />
              <line x1="17" y1="16" x2="23" y2="16" />
            </svg>
            <span>Adjust</span>
          </button>

          {/* Large Primary Share CTA (Desktop >=768px; Mobile uses fixed bottom Share bar) */}
          <button
            type="button"
            disabled={activeTrends.length === 0}
            onClick={() => openShareStudio()}
            className="hidden md:inline-flex ui-btn items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-bold bg-sky-400 text-slate-950 hover:bg-sky-300 disabled:opacity-40 cursor-pointer whitespace-nowrap shadow-md shadow-sky-500/20"
            title="Share branded Story Card and draft post to X, LinkedIn, Instagram, or Threads"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
            </svg>
            <span>Share Card</span>
          </button>
        </div>
      </div>
      )}

      {/* Unified Story Header (Tap-to-Edit Editorial Display Serif Hook + Headline + Polish/Save) */}
      <div className="mb-2.5 sm:mb-3 min-w-0">
        {currentStory.remixedFrom && !isClassroom && (
          <div className="mb-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono-num bg-indigo-500/15 border border-indigo-400/30 text-indigo-300">
            <span>remixed from hucurve.com/s/{currentStory.remixedFrom}</span>
          </div>
        )}

        {editingHeader && !isClassroom && !isEmbed ? (
          <div className="p-3 rounded-2xl bg-[#080E1E] border border-sky-400/40 space-y-2">
            <input
              type="text"
              value={chartHook}
              onChange={(e) => onChangeHook(e.target.value)}
              placeholder="Write a punchy editorial hook..."
              className="w-full px-3 py-1.5 rounded-xl bg-[#0F172A] border border-slate-700 font-editorial text-base sm:text-lg font-semibold text-slate-50 focus:outline-none focus:border-sky-400"
              aria-label="Edit chart hook"
            />
            <input
              type="text"
              value={chartHeadline}
              onChange={(e) => onChangeHeadline(e.target.value)}
              placeholder="Write a concise subtitle..."
              className="w-full px-3 py-1.5 rounded-xl bg-[#0F172A] border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-sky-400"
              aria-label="Edit chart subtitle"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1">
                {(["shocking", "optimistic", "contrarian"] as const).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => onChangeHook(inlineHookVariants[style])}
                    className="ui-btn px-2 py-0.5 rounded-lg text-[11px] font-medium bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 hover:bg-indigo-500/25 capitalize cursor-pointer"
                  >
                    {style}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    onApplyAutoFit("workspace");
                    onChangeHook(inlineHookVariants.shocking);
                    onChangeHeadline(null);
                    showToast("Polished card layout & hook!");
                  }}
                  className="ui-btn px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-sky-500/15 border border-sky-400/35 text-sky-300 hover:bg-sky-500/25 cursor-pointer"
                >
                  ✨ Polish Card
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                {onSaveCard && (
                  <button
                    type="button"
                    onClick={() => {
                      onSaveCard();
                      showToast("Saved to My Cards");
                    }}
                    className="ui-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                  >
                    Save Card
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingHeader(false)}
                  className="ui-btn px-2.5 py-1 rounded-lg text-[11px] font-bold bg-sky-400 text-slate-950 hover:bg-sky-300 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="group flex items-start justify-between gap-2">
            <div
              className={!isClassroom && !isEmbed ? "min-w-0 flex-1 cursor-pointer" : "min-w-0 flex-1"}
              onClick={() => {
                if (!isClassroom && !isEmbed) setEditingHeader(true);
              }}
              title={!isClassroom && !isEmbed ? "Tap to edit hook & headline" : undefined}
            >
              <h2
                className={
                  isClassroom
                    ? "font-editorial text-2xl sm:text-4xl font-semibold text-slate-50 leading-tight tracking-tight"
                    : "font-editorial text-[19px] sm:text-[25px] font-semibold text-slate-50 leading-snug tracking-tight group-hover:text-sky-100 transition-colors"
                }
              >
                {chartHook}
              </h2>
              <p className="text-xs sm:text-[13px] text-slate-300 mt-0.5 leading-snug">
                {chartHeadline}
              </p>
              <p className="hidden sm:block text-[11px] text-slate-500 mt-0.5 leading-snug">
                {chartFrameLine}
              </p>
            </div>
            {!isClassroom && !isEmbed && activeTrends.length > 0 && (
              <div className="flex items-center gap-1 shrink-0 pt-0.5">
                <button
                  type="button"
                  onClick={() => setEditingHeader(true)}
                  className="ui-btn px-2 py-1 rounded-lg text-[10px] font-medium bg-[#080E1E] border border-slate-800 text-slate-400 hover:text-sky-300 hover:border-sky-400/40 cursor-pointer"
                  title="Edit card hook & subtitle"
                >
                  ✎ Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApplyAutoFit("workspace");
                    showToast("Polished card layout!");
                  }}
                  className="ui-btn hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 hover:bg-indigo-500/25 cursor-pointer"
                  title="Auto-fit time window, scale, and callout spacing"
                >
                  ✨ Polish
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {statusToast && (
        <div className="mb-2.5 px-3 py-1.5 rounded-xl bg-sky-400/15 border border-sky-400/30 text-sky-300 text-xs font-medium inline-flex items-center gap-2">
          <span>{statusToast}</span>
        </div>
      )}

      {/* Inline "See as post" WYSIWYG Preview OR Interactive Chart SVG Wrapper */}
      {postPreviewMode && activeTrends.length > 0 ? (
        <div className="space-y-3 py-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex p-0.5 rounded-lg bg-[#080E1E] border border-slate-800 gap-0.5">
              {(["portrait", "story", "landscape", "square"] as const).map(
                (fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setPostPreviewFormat(fmt)}
                    className={
                      postPreviewFormat === fmt
                        ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-sky-400 text-slate-950 cursor-pointer"
                        : "px-2.5 py-1 rounded-md text-[11px] font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
                    }
                  >
                    {SHARE_FORMAT_SPECS[fmt].shortLabel}
                  </button>
                )
              )}
            </div>
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="ui-btn px-3 py-1 rounded-lg text-xs font-bold bg-sky-400 text-slate-950 hover:bg-sky-300 cursor-pointer"
            >
              Open Share Options →
            </button>
          </div>
          <StoryCardPreview
            story={currentStory}
            trends={allTrends}
            format={postPreviewFormat}
            platform="x"
            className="min-h-[380px]"
          />
        </div>
      ) : (
      <div
        ref={wrapperRef}
        className="relative w-full outline-none rounded-xl focus:ring-2 focus:ring-blue-500/30 min-h-[300px] sm:min-h-[460px]"
        tabIndex={0}
        aria-label="Interactive logarithmic dataset chart. Hover or use Left and Right arrow keys to inspect milestones."
        onMouseLeave={() => {
          if (!useTouchSheet) setHover(null);
        }}
        onKeyDown={handleKeyDown}
      >
        {activeTrends.length > 0 && (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            className="chart-svg w-full h-auto block overflow-visible"
          >
            <defs>
              <linearGradient id="cliff-grad" x1="0%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#FB7185" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#FB7185" stopOpacity="0.03" />
              </linearGradient>

              <filter
                id="pt-glow"
                x="-60%"
                y="-60%"
                width="220%"
                height="220%"
              >
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              <filter
                id="curve-glow"
                x="-15%"
                y="-15%"
                width="130%"
                height="130%"
              >
                <feGaussianBlur stdDeviation="2.2" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>

              <clipPath id="plot-clip">
                <rect
                  x={plotLeft - 10}
                  y={plotTop - 10}
                  width={plotW + 20}
                  height={plotH + 20}
                />
              </clipPath>
            </defs>

            {/* Phase 9: Faint Era Bands (Stone Age, Farming, Industrial, Digital) behind data */}
            <g className="era-bands" opacity={logChromeOpacity}>
              {eraBands.map((band) => (
                <g key={band.id}>
                  <rect
                    x={band.x1}
                    y={plotTop}
                    width={band.width}
                    height={plotH}
                    fill={band.fillDark}
                  />
                  {band.width >= (isMobile ? 48 : 66) && (
                    <text
                      x={band.x1 + band.width / 2}
                      y={plotBottom - 7}
                      textAnchor="middle"
                      fill="#94A3B8"
                      fillOpacity="0.38"
                      fontSize={isMobile ? "8" : "9.2"}
                      fontWeight="600"
                      letterSpacing="0.06em"
                    >
                      {band.label.toUpperCase()}
                    </text>
                  )}
                </g>
              ))}
            </g>

            {/* Horizontal Grid Lines */}
            <g className="grid-group">
              {scales.gridLines.map((tk, idx) => (
                <line
                  key={`grid-${idx}`}
                  x1={plotLeft}
                  y1={tk.y}
                  x2={plotRight}
                  y2={tk.y}
                  stroke={tk.stroke}
                  strokeWidth={tk.strokeWidth}
                  strokeDasharray={tk.dashArray}
                />
              ))}
            </g>

            {/* Multi-Rail Stacked Left Y-Axes (Real values mode) */}
            {yMode === "multi" && (
              <g className="left-rails" opacity={logChromeOpacity}>
                {scales.leftRails.map((rail) => {
                  const isHoveredTrend = hoveredPoint?.trendId === rail.trendId;
                  return (
                    <g key={rail.trendId} data-rail-id={rail.trendId}>
                      <line
                        x1={rail.axisX}
                        y1={rail.railTopY}
                        x2={rail.axisX}
                        y2={rail.railBottomY}
                        stroke={rail.color}
                        strokeWidth={isHoveredTrend ? "2" : "1.2"}
                        opacity={isHoveredTrend ? "0.9" : "0.45"}
                      />

                      <text
                        x={rail.axisX - 5}
                        y={Math.max(plotTop - 11, rail.railTopY - 8)}
                        textAnchor="end"
                        fill={rail.color}
                        fontSize={isMobile ? "9" : "10.5"}
                        fontWeight="700"
                        className="font-mono-num"
                      >
                        {rail.shortUnit}
                      </text>

                      {rail.ticks.map((tk, idx) => (
                        <g key={`rail-tk-${idx}`}>
                          <line
                            x1={rail.axisX - 4}
                            y1={tk.y}
                            x2={rail.axisX}
                            y2={tk.y}
                            stroke={rail.color}
                            strokeWidth="1"
                            opacity="0.7"
                          />
                          <text
                            x={rail.axisX - 7}
                            y={tk.y + 3.5}
                            textAnchor="end"
                            fill={rail.color}
                            fontSize={isMobile ? "8.8" : "10.2"}
                            fontWeight={isHoveredTrend ? "600" : "500"}
                            className="font-mono-num"
                          >
                            <SvgPowerText text={tk.label} />
                          </text>
                        </g>
                      ))}
                    </g>
                  );
                })}
              </g>
            )}

            {/* Single Shared Left Axis (Growth / Shape only) */}
            {yMode !== "multi" && (
              <g className="left-axis" opacity={logChromeOpacity}>
                {scales.sharedAxisTicks.map((tk, idx) => (
                  <text
                    key={`sy-${idx}`}
                    x={plotLeft - 9}
                    y={tk.y + 4}
                    textAnchor="end"
                    fill={tk.labelColor}
                    fontSize={isMobile ? "9.5" : "11"}
                    fontWeight={tk.bold ? "600" : "400"}
                    className="font-mono-num"
                  >
                    <SvgPowerText text={tk.label} />
                  </text>
                ))}
                {scales.sharedAxisTitle && (
                  <text
                    x={-(plotTop + plotH / 2)}
                    y={isMobile ? 13 : 16}
                    transform="rotate(-90)"
                    textAnchor="middle"
                    fill={scales.sharedAxisTitle.color}
                    fontSize={isMobile ? "10" : "11.5"}
                    fontWeight="600"
                  >
                    {scales.sharedAxisTitle.text}
                  </text>
                )}
              </g>
            )}

            {/* Shaded Band: Last 100 Years */}
            <g className="cliff-band" opacity={logChromeOpacity}>
              <rect
                x={x100}
                y={plotTop}
                width={bandW}
                height={plotH}
                rx={4}
                fill="url(#cliff-grad)"
              />
              {rawX100 >= plotLeft && (
                <line
                  x1={x100}
                  y1={plotTop}
                  x2={x100}
                  y2={plotBottom}
                  stroke="#FB7185"
                  strokeWidth="1.2"
                  strokeDasharray="4,3"
                  opacity="0.75"
                />
              )}
              <text
                x={bandW < 140 ? plotRight : x100 + bandW / 2}
                y={plotTop - 13}
                textAnchor={bandW < 140 ? "end" : "middle"}
                fill="#FB7185"
                fontSize={isMobile ? "9.5" : "10.5"}
                fontWeight="600"
              >
                Last 100 Years
              </text>

              {/* Phase 8: Shaded "Your Lifetime" band when birth year is active */}
              {lifetimeBirthYear && lifetimeBirthYear >= 1900 && (() => {
                const lifeX = Math.max(
                  plotLeft,
                  xScale(yearsSinceYear(lifetimeBirthYear), p, layout, maxYbp)
                );
                const lifeW = Math.max(10, xPres - lifeX);
                return (
                  <g className="lifetime-band">
                    <rect
                      x={lifeX}
                      y={plotTop}
                      width={lifeW}
                      height={plotH}
                      rx={4}
                      fill="#38BDF8"
                      fillOpacity="0.16"
                    />
                    <line
                      x1={lifeX}
                      y1={plotTop}
                      x2={lifeX}
                      y2={plotBottom}
                      stroke="#38BDF8"
                      strokeWidth="1.6"
                      strokeDasharray="5,3"
                    />
                    <text
                      x={lifeW < 120 ? plotRight - 4 : lifeX + lifeW / 2}
                      y={plotTop + 14}
                      textAnchor={lifeW < 120 ? "end" : "middle"}
                      fill="#38BDF8"
                      fontSize={isMobile ? "9" : "10"}
                      fontWeight="700"
                    >
                      Your lifetime ({lifetimeBirthYear}–Now)
                    </text>
                  </g>
                );
              })()}
            </g>

            {/* X-Axis with Auto-Staggering Collision Avoidance (Log View) */}
            <g className="x-axis" opacity={logChromeOpacity}>
              {xTicks.map((tk) => (
                <g key={tk.label}>
                  <line
                    x1={tk.tx}
                    y1={plotBottom}
                    x2={tk.tx}
                    y2={plotBottom + 5}
                    stroke="#475569"
                    strokeWidth="1"
                  />
                  {tk.staggered && (
                    <polyline
                      points={`${tk.tx.toFixed(1)},${(plotBottom + 5).toFixed(1)} ${tk.tx.toFixed(1)},${(plotBottom + 12).toFixed(1)} ${tk.lx.toFixed(1)},${(tk.ly - 11).toFixed(1)}`}
                      fill="none"
                      stroke="#334155"
                      strokeWidth="1"
                    />
                  )}
                  <text
                    x={tk.lx}
                    y={tk.ly}
                    textAnchor="middle"
                    fill={
                      tk.isHighlight
                        ? "#FB7185"
                        : tk.label === "Present"
                          ? "#E2E8F0"
                          : "#94A3B8"
                    }
                    fontSize={isMobile ? "9.5" : "10.8"}
                    fontWeight={
                      tk.isHighlight || tk.label === "Present" ? "600" : "400"
                    }
                    className="font-mono-num"
                  >
                    {tk.label}
                  </text>
                </g>
              ))}
              <text
                x={plotLeft + plotW / 2}
                y={layout.height - 9}
                textAnchor="middle"
                fill="#64748B"
                fontSize={isMobile ? "10" : "11.5"}
                fontWeight="500"
              >
                Time ({windowLabel})
              </text>
            </g>

            {/* Linear Scale X-Axis Overlay (visible during Normal Linear mode) */}
            {linearChromeOpacity > 0.01 && (
              <g className="linear-axis" opacity={linearChromeOpacity}>
                <line
                  x1={plotLeft}
                  y1={plotBottom}
                  x2={plotRight}
                  y2={plotBottom}
                  stroke="#475569"
                  strokeWidth="1.2"
                />
                <text
                  x={plotLeft}
                  y={plotBottom + 18}
                  textAnchor="start"
                  fill="#94A3B8"
                  fontSize={isMobile ? "9.5" : "10.8"}
                  className="font-mono-num"
                >
                  {windowLabel.split("→")[0].trim()}
                </text>
                <text
                  x={plotLeft + plotW / 2}
                  y={plotBottom + 18}
                  textAnchor="middle"
                  fill="#64748B"
                  fontSize={isMobile ? "9.5" : "10.8"}
                  className="font-mono-num"
                >
                  Linear time
                </text>
                <text
                  x={plotRight}
                  y={plotBottom + 18}
                  textAnchor="end"
                  fill="#E2E8F0"
                  fontSize={isMobile ? "9.5" : "10.8"}
                  fontWeight="600"
                  className="font-mono-num"
                >
                  Present
                </text>
                <text
                  x={plotLeft + plotW / 2}
                  y={layout.height - 9}
                  textAnchor="middle"
                  fill="#FB7185"
                  fontSize={isMobile ? "10" : "11.5"}
                  fontWeight="500"
                >
                  Normal linear scale — 99.9% of history crushed into a flat line
                </text>
              </g>
            )}

            {/* Active Vertical Hover Guide Line */}
            <line
              x1={hoveredPoint ? hoveredPoint.x : 0}
              y1={plotTop}
              x2={hoveredPoint ? hoveredPoint.x : 0}
              y2={plotBottom}
              stroke="#64748B"
              strokeWidth="1.2"
              strokeDasharray="4,4"
              opacity={hoveredPoint ? 1 : 0}
            />

            {/* Clipped Curves & Markers Layer */}
            <g clipPath="url(#plot-clip)">
              {seriesPaths.map(({ trend, d, pts }) => {
                const isDimmed =
                  hoveredPoint !== null && hoveredPoint.trendId !== trend.id;
                return (
                  <g
                    key={trend.id}
                    data-trend-id={trend.id}
                    opacity={isDimmed ? 0.32 : 1}
                  >
                    <path
                      d={d}
                      pathLength={isAnimatingMorph ? undefined : 1}
                      fill="none"
                      stroke={trend.color}
                      strokeWidth={
                        hoveredPoint?.trendId === trend.id ? "3.2" : "2.6"
                      }
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      filter="url(#curve-glow)"
                      className={
                        isAnimatingMorph || introPhase !== "idle"
                          ? undefined
                          : "curve-path-draw"
                      }
                    />
                    {pts.map((pt) => {
                      if (pt.pt.yearsBeforePresent > maxYbp * 1.001) return null;
                      const isActive =
                        hover?.trendId === trend.id &&
                        hover?.pointIndex === pt.pointIndex;
                      return (
                        <PlotSvgMarker
                          key={`${trend.id}::${pt.pointIndex}`}
                          shape={trend.marker}
                          cx={pt.x}
                          cy={pt.y}
                          color={trend.color}
                          isActive={isActive}
                        />
                      );
                    })}
                  </g>
                );
              })}
            </g>

            {/* Living "Present" Endpoint Pulsing Halos (unclipped at plotRight; static with prefers-reduced-motion) */}
            {logChromeOpacity > 0.7 && (
              <g className="present-halos" pointerEvents="none" opacity={logChromeOpacity}>
                {seriesPaths.map(({ trend, pts }) => {
                  const latest = pts[pts.length - 1];
                  if (!latest || latest.pt.yearsBeforePresent > 1.5) return null;
                  const isDimmed =
                    hoveredPoint !== null && hoveredPoint.trendId !== trend.id;
                  return (
                    <circle
                      key={`present-halo-${trend.id}`}
                      data-present-pulse="true"
                      cx={latest.x}
                      cy={latest.y}
                      r={5.5}
                      fill="none"
                      stroke={trend.color}
                      strokeWidth="1.7"
                      opacity={isDimmed ? 0.2 : 0.85}
                      className="present-pulse-ring"
                    />
                  );
                })}
              </g>
            )}

            {/* Direct On-Chart Landmark Milestone Callouts */}
            <g
              className="milestone-callouts"
              pointerEvents="none"
              opacity={logChromeOpacity}
            >
              {chartCallouts.map((c) => {
                const isDimmed =
                  hoveredPoint !== null && hoveredPoint.trendId !== c.trendId;
                const anchorX = Math.max(
                  c.boxX + 4,
                  Math.min(c.boxX + c.boxW - 4, c.px)
                );
                const anchorY =
                  c.boxY + c.boxH < c.py ? c.boxY + c.boxH : c.boxY;
                const glyph = inferMilestoneGlyph(c.label);
                const extraW = glyph ? 13 : 0;
                const drawBoxW = c.boxW + extraW;
                const drawBoxX = Math.min(c.boxX, plotRight - drawBoxW - 4);
                return (
                  <g key={c.id} opacity={isDimmed ? 0.2 : 0.94}>
                    <line
                      x1={c.px}
                      y1={c.py}
                      x2={anchorX}
                      y2={anchorY}
                      stroke={c.color}
                      strokeWidth="1"
                      strokeDasharray="2,2"
                      opacity="0.65"
                    />
                    <rect
                      x={drawBoxX}
                      y={c.boxY}
                      width={drawBoxW}
                      height={c.boxH}
                      rx={5}
                      fill="#070C18"
                      fillOpacity="0.92"
                      stroke={c.color}
                      strokeOpacity="0.65"
                      strokeWidth="1.1"
                    />
                    {glyph && (
                      <MilestoneSvgGlyph
                        glyph={glyph}
                        x={drawBoxX + 9}
                        y={c.boxY + c.boxH / 2}
                        size={9.5}
                        color={c.color}
                      />
                    )}
                    <text
                      x={drawBoxX + (glyph ? 16 : drawBoxW / 2)}
                      y={c.boxY + c.boxH / 2 + 3.2}
                      textAnchor={glyph ? "start" : "middle"}
                      fill="#E2E8F0"
                      fontSize={isMobile ? "8.2" : "9.2"}
                      fontWeight="500"
                    >
                      {c.label}
                    </text>
                  </g>
                );
              })}
            </g>

            {/* Direct Right-Edge Endpoint Value Badges (Anti-Collision) */}
            <g className="endpoint-badges" opacity={logChromeOpacity}>
              {endpointBadges.map((badge) => {
                const isHovered = hoveredPoint?.trendId === badge.trend.id;
                const badgeX = plotRight + (isMobile ? 6 : 12);
                const maxBadgeW = layout.padRight - (isMobile ? 8 : 16);
                const badgeText =
                  badge.text.length > (isMobile ? 11 : 15)
                    ? `${badge.text.slice(0, isMobile ? 10 : 14)}…`
                    : badge.text;
                return (
                  <g
                    key={`badge-${badge.trend.id}`}
                    opacity={hoveredPoint && !isHovered ? 0.4 : 1}
                  >
                    <line
                      x1={plotRight + 2}
                      y1={badge.rawY}
                      x2={badgeX - 1}
                      y2={badge.labelY}
                      stroke={badge.color}
                      strokeWidth="1.1"
                      opacity="0.6"
                    />
                    <rect
                      x={badgeX}
                      y={badge.labelY - 9.5}
                      width={Math.max(44, maxBadgeW)}
                      height={19}
                      rx={6}
                      fill="#070C18"
                      stroke={badge.color}
                      strokeOpacity={isHovered ? "1" : "0.7"}
                      strokeWidth={isHovered ? "1.6" : "1"}
                    />
                    <text
                      x={badgeX + (isMobile ? 4.5 : 6)}
                      y={badge.labelY + 3.5}
                      fill={badge.color}
                      fontSize={isMobile ? "8.5" : "9.8"}
                      fontWeight="600"
                      className="font-mono-num"
                    >
                      <SvgPowerText text={badgeText} />
                    </text>
                  </g>
                );
              })}
            </g>

            {/* Transparent Interaction Overlay */}
            <rect
              x={plotLeft - 12}
              y={plotTop - 10}
              width={plotW + 24}
              height={plotH + 20}
              fill="transparent"
              className="cursor-crosshair touch-none"
              onMouseMove={(e) => {
                if (introPhase === "idle") {
                  pickPointAtClientCoords(e.clientX, e.clientY);
                }
              }}
              onClick={(e) => {
                if (introPhase !== "idle") {
                  skipIntro();
                  return;
                }
                pickPointAtClientCoords(e.clientX, e.clientY);
              }}
              onDoubleClick={() => {
                if (activeTrends.length > 0) {
                  onApplyAutoFit("workspace");
                  showToast("Auto-fitted chart layout");
                }
              }}
              onWheel={handleChartWheel}
              onTouchStart={(e) => {
                if (introPhase !== "idle") {
                  skipIntro();
                  return;
                }
                if (longPressTimerRef.current !== null) {
                  window.clearTimeout(longPressTimerRef.current);
                }
                // Press-and-hold on phones replays "Why log?" normal-to-log reveal
                longPressTimerRef.current = window.setTimeout(() => {
                  longPressTimerRef.current = null;
                  handleReplayWhyLog();
                }, 480);
                if (e.touches.length > 0) {
                  touchSwipeStartRef.current = {
                    x: e.touches[0].clientX,
                    y: e.touches[0].clientY,
                  };
                  pickPointAtClientCoords(
                    e.touches[0].clientX,
                    e.touches[0].clientY
                  );
                }
              }}
              onTouchMove={(e) => {
                if (longPressTimerRef.current !== null) {
                  window.clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = null;
                }
                if (e.touches.length > 0) {
                  pickPointAtClientCoords(
                    e.touches[0].clientX,
                    e.touches[0].clientY
                  );
                }
              }}
              onTouchEnd={(e) => {
                if (longPressTimerRef.current !== null) {
                  window.clearTimeout(longPressTimerRef.current);
                  longPressTimerRef.current = null;
                }
                if (
                  touchSwipeStartRef.current &&
                  e.changedTouches.length > 0
                ) {
                  const dx =
                    e.changedTouches[0].clientX - touchSwipeStartRef.current.x;
                  const dy =
                    e.changedTouches[0].clientY - touchSwipeStartRef.current.y;
                  touchSwipeStartRef.current = null;
                  // Swipe up on chart opens Remix Studio on phones
                  if (dy <= -60 && Math.abs(dx) < 45) {
                    handleOpenRemix();
                  }
                }
              }}
            />
          </svg>
        )}

        {/* Non-Blocking In-Canvas First-Visit Reveal Caption */}
        {introPhase !== "idle" && activeTrends.length > 0 && (
          <div className="absolute top-2.5 inset-x-3 z-30 flex justify-center pointer-events-none">
            <div className="pointer-events-auto inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#070C18]/92 border border-sky-400/40 shadow-2xl backdrop-blur-md text-xs sm:text-[13px] text-slate-100">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  introPhase === "linear_hold" ? "bg-rose-400" : "bg-sky-400"
                }`}
              />
              <span className="font-medium">
                {introPhase === "linear_hold"
                  ? "On a normal chart, 99.9% of history is flat."
                  : "On Humanity Curve, every era gets room."}
              </span>
              <button
                type="button"
                onClick={skipIntro}
                className="text-[11px] font-semibold text-slate-400 hover:text-white pl-1 border-l border-slate-700 cursor-pointer"
              >
                Skip
              </button>
            </div>
          </div>
        )}

        {/* Final Carousel Slide Overlay: "Make your own curve" */}
        {createSlideActive && !isEmbed && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#070C18]/92 backdrop-blur-sm rounded-xl p-6 text-center space-y-3">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/20 border border-indigo-400/40 text-indigo-200">
              Your turn
            </span>
            <h3 className="text-lg sm:text-xl font-bold text-slate-50">
              Make your own curve
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 max-w-md">
              Combine any two datasets or ask AI to research any historical trend across 2 million years — then share your custom card.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {onOpenExplorer && (
                <button
                  type="button"
                  onClick={() => {
                    setCreateSlideActive(false);
                    markFirstInteraction("create_slide_add");
                    onOpenExplorer();
                  }}
                  className="ui-btn px-4 py-2 rounded-xl text-xs font-bold bg-sky-400 text-slate-950 hover:bg-sky-300 cursor-pointer"
                >
                  + Add a curve (AI)
                </button>
              )}
              {onSurpriseMe && (
                <button
                  type="button"
                  onClick={() => {
                    setCreateSlideActive(false);
                    markFirstInteraction("create_slide_surprise");
                    onSurpriseMe();
                  }}
                  className="ui-btn px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 hover:bg-indigo-500/30 cursor-pointer"
                >
                  🎲 Surprise me
                </button>
              )}
              <button
                type="button"
                onClick={() => setCreateSlideActive(false)}
                className="ui-btn px-3 py-2 rounded-xl text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Back to chart
              </button>
            </div>
          </div>
        )}

        {/* Empty State Overlay */}
        {activeTrends.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0F172A]/95 rounded-xl p-6 text-center">
            <p className="text-sm font-semibold text-slate-200">
              No datasets selected
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Plot a dataset from the library or type any concept to create one with AI.
            </p>
          </div>
        )}

        {/* Floating Tooltip Card (Desktop pointer only; touch/mobile uses bottom sheet below) */}
        <div
          ref={tooltipRef}
          className={`tooltip-card absolute z-30 top-0 left-0 w-72 sm:w-80 bg-[#0B1221]/95 backdrop-blur-md border border-slate-700/90 rounded-2xl shadow-2xl p-3.5 text-left ${
            !useTouchSheet && hoveredPoint
              ? "opacity-100 visible"
              : "opacity-0 invisible pointer-events-none"
          }`}
          style={{ transform: tooltipTransform }}
          aria-live="polite"
        >
          {hoveredPoint && tooltipStats && (
            <>
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: hoveredPoint.trend.color }}
                    />
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 truncate">
                      {hoveredPoint.trend.name}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-slate-50 leading-tight mt-0.5">
                    {hoveredPoint.pt.era || hoveredPoint.pt.timeLabel}
                  </div>
                </div>
                <span className="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 shrink-0">
                  {hoveredPoint.pt.timeLabel}
                </span>
              </div>

              <div className="text-xs font-medium text-slate-200 mb-2.5 pb-2 border-b border-slate-800">
                <span className="text-slate-500 font-normal">Milestone:</span>
                <span className="ml-1">{hoveredPoint.pt.milestone}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 mb-2.5">
                <div className="bg-[#0F172A] rounded-xl p-2 border border-slate-800">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500">
                    Exact Value
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-slate-50 mt-0.5 font-mono-num">
                    {formatValueHuman(
                      hoveredPoint.pt.value,
                      hoveredPoint.trend.shortUnit
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 font-mono-num">
                    {formatValueSci(
                      hoveredPoint.pt.value,
                      hoveredPoint.trend.unit
                    )}
                  </div>
                </div>
                <div className="bg-[#0F172A] rounded-xl p-2 border border-slate-800">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500">
                    Logarithmic Scale
                  </div>
                  <div className="text-xs font-bold text-slate-200 mt-0.5 font-mono-num">
                    {tooltipStats.logText}
                  </div>
                  <div className="text-[11px] font-semibold text-sky-400 font-mono-num">
                    {tooltipStats.oomText}
                  </div>
                </div>
              </div>

              {hoveredPoint.pt.note && (
                <div className="text-xs text-slate-300 leading-relaxed">
                  <span className="font-medium text-slate-400">Context:</span>{" "}
                  <span>{hoveredPoint.pt.note}</span>
                </div>
              )}

              {hoveredPoint.trend.sources &&
                hoveredPoint.trend.sources.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-slate-800 text-[10px] text-sky-300 flex items-center gap-1 flex-wrap">
                    <span className="font-semibold uppercase tracking-wide text-slate-500">
                      Sources:
                    </span>
                    {hoveredPoint.trend.sources.slice(0, 2).map((s) => (
                      <span
                        key={s.url}
                        className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/25 truncate max-w-[125px]"
                      >
                        {s.title}
                      </span>
                    ))}
                  </div>
                )}
            </>
          )}
        </div>
      </div>
      )}

      {/* Inline Single-Row Time Axis Controls (Desktop >=768px; mobile uses Adjust sheet) */}
      <div className="hidden md:flex mt-3 px-3 py-2 rounded-xl bg-[#0B1221] border border-slate-800/90 flex-wrap items-center justify-between gap-3">
        {/* Time Window Zoom */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Window
          </span>
          <div
            className="inline-flex p-0.5 rounded-lg bg-[#070C18] border border-slate-800 gap-0.5"
            role="group"
            aria-label="X-Axis time window zoom"
          >
            {TIME_WINDOWS.map((win) => (
              <button
                key={win.id}
                type="button"
                aria-pressed={timeWindow === win.id}
                onClick={() => onChangeTimeWindow(win.id)}
                className={
                  timeWindow === win.id
                    ? "ui-btn px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-800 text-white shadow-xs cursor-pointer"
                    : "ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
                }
              >
                {win.shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Non-Linear Compression Exponent (tucked cleanly under Advanced on first view) */}
        <div className="flex flex-wrap items-center gap-2">
          {!advancedOpen ? (
            <button
              type="button"
              onClick={() => setAdvancedOpen(true)}
              className="ui-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-400 hover:text-slate-100 hover:bg-slate-800/80 cursor-pointer"
            >
              <span>Advanced</span>
              <span className="text-[9px] opacity-70">▸</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setAdvancedOpen(false)}
                className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200 cursor-pointer"
                title="Hide timeline compression controls"
              >
                Compression ▾
              </button>
              <div className="inline-flex p-0.5 rounded-lg bg-[#070C18] border border-slate-800 gap-0.5">
                {X_PRESETS.map((preset) => {
                  const match = Math.abs(preset.value - p) < 0.015;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      title={preset.title}
                      onClick={() => onChangeP(preset.value)}
                      className={
                        match
                          ? "ui-btn px-1.5 py-0.5 rounded-md text-[11px] font-mono-num font-semibold bg-slate-800 text-white shadow-xs cursor-pointer"
                          : "ui-btn px-1.5 py-0.5 rounded-md text-[11px] font-mono-num font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
                      }
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <input
                type="range"
                min={0.25}
                max={1.0}
                step={0.01}
                value={p}
                onChange={(e) => onChangeP(parseFloat(e.target.value))}
                className="w-24 sm:w-28 h-1.5 bg-slate-800 rounded-lg cursor-pointer"
                aria-label="Timeline compression exponent"
              />
              <span className="text-[11px] font-mono-num font-semibold text-slate-300 w-10 text-right">
                p={p.toFixed(2)}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Compact Legend & Keyboard Hint */}
      <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          {activeTrends.map((t) => {
            let axisTag = "";
            if (yMode === "multi") {
              const idx = pinnedTrendIds.indexOf(t.id);
              axisTag = idx >= 0 ? ` · Y${idx + 1}` : "";
            } else if (yMode === "relative") {
              const firstV = t.points[0].value;
              const lastV = t.points[t.points.length - 1].value;
              const gain = Math.log10(lastV / firstV);
              axisTag = ` (${gain >= 0 ? "+" : ""}${gain.toFixed(1)} OoM)`;
            }

            return (
              <div key={t.id} className="inline-flex items-center gap-1.5">
                <MarkerIcon shape={t.marker} color={t.color} size={10} />
                <span className="font-medium text-slate-100">{t.name}</span>
                <span className="text-slate-500 font-mono-num text-[11px]">
                  {t.shortUnit}
                  {axisTag}
                </span>
              </div>
            );
          })}
        </div>

        <span className="hidden sm:inline text-[11px] text-slate-500">
          Hover or <span className="font-mono-num text-slate-300">← / →</span> to inspect · Double-click to Auto-fit
        </span>
        <span className="sm:hidden text-[11px] text-slate-500">
          Tap any point to inspect milestone
        </span>
      </div>

      {/* Phase 9: Live Growth Line under the chart (derived from real latest dataset rate) */}
      {liveGrowthRate && !isEmbed && (
        <div className="mt-2.5 px-3 py-1.5 rounded-xl bg-[#080E1E] border border-slate-800/80 flex items-center gap-2 text-[11px] sm:text-xs text-slate-300">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: liveGrowthRate.color }}
          />
          <span className="font-mono-num">
            {formatLiveGrowthLine(liveGrowthRate, liveSeconds)}
          </span>
        </div>
      )}

      {/* Phase 8 Interactive Play & Remix Bar: Remix, + Add a curve, Your Lifetime, Guess the Curve, Scroll 10k yrs, Surprise me */}
      {!isEmbed && !isClassroom && activeTrends.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleOpenRemix}
            className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-sky-500/15 border border-sky-400/35 text-sky-300 hover:bg-sky-500/25 cursor-pointer"
            title="Open Share Studio with these datasets loaded as a remix"
          >
            <span>↻ Remix</span>
          </button>

          {onOpenExplorer && (
            <button
              type="button"
              onClick={() => {
                markFirstInteraction("add_curve");
                onOpenExplorer();
              }}
              className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium bg-[#080E1E] border border-slate-800 text-slate-200 hover:border-slate-600 hover:text-white cursor-pointer"
            >
              <span>+ Add a curve</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              markFirstInteraction("lifetime_open");
              setLifetimeOpen(true);
            }}
            className={
              lifetimeBirthYear
                ? "ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 cursor-pointer"
                : "ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium bg-[#080E1E] border border-slate-800 text-slate-200 hover:border-cyan-400/40 hover:text-cyan-200 cursor-pointer"
            }
          >
            <span>
              {lifetimeBirthYear
                ? `Your lifetime (${lifetimeBirthYear})`
                : "Your lifetime"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              markFirstInteraction("guess_open");
              setGuessOpen(true);
            }}
            className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-amber-500/15 border border-amber-400/35 text-amber-200 hover:bg-amber-500/25 cursor-pointer"
          >
            <span>Guess the curve</span>
          </button>

          {onOpenScrollHistory && (
            <button
              type="button"
              onClick={() => {
                markFirstInteraction("scroll_history");
                onOpenScrollHistory();
              }}
              className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium bg-[#080E1E] border border-slate-800 text-rose-200 hover:border-rose-400/40 cursor-pointer"
              title="Scroll horizontally through 10,000 years on a flat linear scale"
            >
              <span>Scroll 10k yrs →</span>
            </button>
          )}

          {onSurpriseMe && (
            <button
              type="button"
              onClick={() => {
                skipIntro();
                markFirstInteraction("surprise_me");
                onSurpriseMe();
              }}
              className="ui-btn lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-indigo-500/15 border border-indigo-400/35 text-indigo-200 cursor-pointer"
            >
              <span>🎲 Surprise me</span>
            </button>
          )}
        </div>
      )}

      {/* Deterministic "Try comparing with..." Discovery Pill */}
      {!isClassroom && nextSuggestion && activeTrends.length > 0 && activeTrends.length < 4 && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#0B1221]/80 border border-slate-800/80">
          <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
            <span className="text-slate-400 shrink-0">Try comparing with:</span>
            <button
              type="button"
              onClick={() => {
                skipIntro();
                trackEvent("compare_suggestion_clicked", {
                  trendId: nextSuggestion.trend.id,
                });
                onCompareWithTrend(nextSuggestion.trend.id);
                showToast(`Added ${nextSuggestion.trend.name} and auto-fitted`);
              }}
              className="ui-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-500/15 border border-sky-400/35 text-sky-300 hover:bg-sky-500/25 cursor-pointer"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: nextSuggestion.trend.color }}
              />
              <span>+ {nextSuggestion.trend.name}</span>
            </button>
            <span className="hidden sm:inline text-[11px] text-slate-500 truncate">
              {nextSuggestion.reason}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="hidden sm:inline-flex text-[11px] font-medium text-slate-400 hover:text-sky-300 cursor-pointer shrink-0"
          >
            Open Share Studio →
          </button>
        </div>
      )}

      {/* Touch / Mobile Non-Blocking Milestone Bottom Sheet */}
      {useTouchSheet && hoveredPoint && tooltipStats && (
        <div
          className="fixed inset-x-0 bottom-0 z-40 p-2.5 sm:p-4 pointer-events-none"
          role="region"
          aria-label="Selected milestone details"
        >
          <div className="pointer-events-auto max-w-lg mx-auto bg-[#0B1221] rounded-2xl border border-slate-700 shadow-2xl p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: hoveredPoint.trend.color }}
                  />
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 truncate">
                    {hoveredPoint.trend.name}
                  </span>
                  <span className="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 shrink-0">
                    {hoveredPoint.pt.timeLabel}
                  </span>
                </div>
                <div className="text-sm font-semibold text-slate-50 leading-snug mt-0.5">
                  {hoveredPoint.pt.milestone}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHover(null)}
                className="ui-btn p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer shrink-0"
                aria-label="Close milestone sheet"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                >
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="bg-[#0F172A] rounded-xl p-2 border border-slate-800">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500">
                  Exact Value
                </div>
                <div className="text-xs font-bold text-slate-50 mt-0.5 font-mono-num">
                  {formatValueHuman(
                    hoveredPoint.pt.value,
                    hoveredPoint.trend.shortUnit
                  )}
                </div>
              </div>
              <div className="bg-[#0F172A] rounded-xl p-2 border border-slate-800">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-500">
                  Log Scale
                </div>
                <div className="text-xs font-bold text-sky-400 mt-0.5 font-mono-num">
                  {tooltipStats.oomText}
                </div>
              </div>
            </div>

            {hoveredPoint.pt.note && (
              <p className="text-xs text-slate-300 leading-relaxed">
                {hoveredPoint.pt.note}
              </p>
            )}

            <div className="flex items-center justify-between pt-1 border-t border-slate-800">
              <button
                type="button"
                onClick={() => stepMilestone(-1)}
                className="ui-btn px-3 py-1 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                ← Prev
              </button>
              <span className="text-[11px] text-slate-400 font-mono-num">
                {hoveredPoint.pt.era}
              </span>
              <button
                type="button"
                onClick={() => stepMilestone(1)}
                className="ui-btn px-3 py-1 rounded-lg text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Next →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Adjust Modal / Sheet (Desktop + Mobile: Y-Mode, Scale Lock, Auto-fit, See as post, Window, Compression, Export) */}
      {adjustOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[3px] flex items-end md:items-center md:justify-center md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Adjust chart settings"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdjustOpen(false);
          }}
        >
          <div className="w-full md:max-w-md bg-[#0F172A] rounded-t-3xl md:rounded-2xl shadow-2xl border-t md:border border-slate-800 p-4 pb-6 md:p-5 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex flex-col items-center gap-2">
              <span className="w-10 h-1 rounded-full bg-slate-700 md:hidden" aria-hidden="true" />
              <div className="w-full flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-50">Adjust Chart</h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      trackEvent("auto_fit_clicked", { source: "adjust" });
                      onApplyAutoFit("workspace");
                      showToast("Auto-fitted chart layout");
                    }}
                    className="ui-btn px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 cursor-pointer"
                  >
                    ✦ {isAutoFit ? "Auto-fit" : "Re-fit"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPostPreviewMode((m) => !m);
                      setAdjustOpen(false);
                    }}
                    className="ui-btn px-2.5 py-1 rounded-lg text-xs font-medium bg-indigo-500/15 border border-indigo-400/30 text-indigo-200 cursor-pointer"
                  >
                    {postPreviewMode ? "Chart view" : "See as post"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustOpen(false)}
                    className="ui-btn px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-950 bg-sky-400 cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>

            {/* Y-Axis Mode */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Y-Axis Mode
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#070C18] border border-slate-800">
                {Y_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeYMode(m.id)}
                    className={
                      yMode === m.id
                        ? "ui-btn py-2 rounded-lg text-xs font-semibold bg-slate-800 text-white cursor-pointer"
                        : "ui-btn py-2 rounded-lg text-xs font-medium text-slate-400 cursor-pointer"
                    }
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Scale Lock (Absolute mode with 2+ datasets) */}
            {yMode === "multi" && activeTrends.length >= 2 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Y-Axis Scale Lock
                  </span>
                  <span className="text-xs font-mono-num font-semibold text-emerald-400">
                    {yRatio.toFixed(2)}×
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {RATIO_PRESETS.map((preset) => {
                    const match = Math.abs(preset.value - yRatio) < 0.03;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        onClick={() => onChangeYRatio(preset.value)}
                        className={
                          match
                            ? "ui-btn py-1.5 px-2 rounded-xl text-[11px] font-semibold bg-sky-400 text-slate-950 cursor-pointer"
                            : "ui-btn py-1.5 px-2 rounded-xl text-[11px] font-medium bg-slate-800 text-slate-300 cursor-pointer"
                        }
                      >
                        {preset.value === 1 ? "1:1 Locked" : `${preset.value}:1`}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={3.5}
                  step={0.05}
                  value={yRatio}
                  onChange={(e) => onChangeYRatio(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg cursor-pointer"
                  aria-label="Secondary Y-axis stretch ratio"
                />
              </div>
            )}

            {/* Time Window */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Time Window
              </div>
              <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#070C18] border border-slate-800">
                {TIME_WINDOWS.map((win) => (
                  <button
                    key={win.id}
                    type="button"
                    onClick={() => onChangeTimeWindow(win.id)}
                    className={
                      timeWindow === win.id
                        ? "ui-btn py-1.5 rounded-lg text-xs font-semibold bg-sky-400 text-slate-950 cursor-pointer"
                        : "ui-btn py-1.5 rounded-lg text-xs font-medium text-slate-400 cursor-pointer"
                    }
                  >
                    {win.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* Compression */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Timeline Compression
                </span>
                <span className="text-xs font-mono-num font-semibold text-slate-200">
                  p = {p.toFixed(2)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {X_PRESETS.map((preset) => {
                  const match = Math.abs(preset.value - p) < 0.015;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => onChangeP(preset.value)}
                      className={
                        match
                          ? "ui-btn py-1.5 rounded-xl text-xs font-mono-num font-semibold bg-sky-400 text-slate-950 cursor-pointer"
                          : "ui-btn py-1.5 rounded-xl text-xs font-mono-num font-medium bg-slate-800 text-slate-300 cursor-pointer"
                      }
                    >
                      p = {preset.label}
                    </button>
                  );
                })}
              </div>
              <input
                type="range"
                min={0.25}
                max={1.0}
                step={0.01}
                value={p}
                onChange={(e) => onChangeP(parseFloat(e.target.value))}
                className="w-full h-1.5 bg-slate-800 rounded-lg cursor-pointer"
                aria-label="Timeline compression exponent"
              />
            </div>

            {/* Export Actions */}
            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Export Data &amp; Image
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={activeTrends.length === 0}
                  onClick={() => {
                    setAdjustOpen(false);
                    void handleExportPng();
                  }}
                  className="ui-btn py-2 px-3 rounded-xl text-xs font-medium bg-slate-800 text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  PNG (2× Retina)
                </button>
                <button
                  type="button"
                  disabled={activeTrends.length === 0}
                  onClick={() => {
                    setAdjustOpen(false);
                    handleExportSvg();
                  }}
                  className="ui-btn py-2 px-3 rounded-xl text-xs font-medium bg-slate-800 text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  SVG Vector
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustOpen(false);
                    handleExportCsv();
                  }}
                  className="ui-btn py-2 px-3 rounded-xl text-xs font-medium bg-slate-800 text-slate-200 cursor-pointer"
                >
                  CSV Data
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustOpen(false);
                    handleExportJson();
                  }}
                  className="ui-btn py-2 px-3 rounded-xl text-xs font-medium bg-slate-800 text-slate-200 cursor-pointer"
                >
                  JSON Data
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Mobile Bottom CTA Bar (<768px): Opens Preview-First MobileShareSheet in <100ms */}
      {!isEmbed && !isClassroom && !hoveredPoint && activeTrends.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 md:hidden px-3 py-2.5 bg-[#070C18]/92 backdrop-blur-md border-t border-slate-800 flex items-center gap-2">
          <button
            type="button"
            onClick={openMobileShareSheet}
            className="ui-btn flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-sm font-bold bg-sky-400 text-slate-950 hover:bg-sky-300 shadow-lg shadow-sky-500/20 cursor-pointer"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
            </svg>
            <span>Share this chart</span>
          </button>
        </div>
      )}

      <MobileShareSheet
        open={mobileShareOpen}
        onClose={() => setMobileShareOpen(false)}
        onOpenCustomize={(fmt) => openShareStudio(fmt)}
        onChangeHook={onChangeHook}
        onChangeTheme={onChangeTheme}
        onChangeTimeWindow={onChangeTimeWindow}
        onChangeYMode={onChangeYMode}
        onApplyAutoFit={(fmt) => onApplyAutoFit(fmt)}
        onSaveCard={onSaveCard}
        story={currentStory}
        trends={allTrends}
        activeTrends={activeTrends}
        preRenderedPortraitBlob={preRenderedPortrait?.blob ?? null}
        preRenderedPortraitUrl={preRenderedPortrait?.url ?? null}
      />

      <LifetimeModal
        open={lifetimeOpen}
        onClose={() => setLifetimeOpen(false)}
        story={currentStory}
        activeTrends={activeTrends}
        allTrends={allTrends}
        birthYear={lifetimeBirthYear}
        onApplyBirthYear={(yr) => setLifetimeBirthYear(yr)}
      />

      <GuessCurveGame
        open={guessOpen}
        onClose={() => setGuessOpen(false)}
        story={currentStory}
        primaryTrend={activeTrends[0] ?? null}
        allTrends={allTrends}
      />

      <ShareModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        story={currentStory}
        trends={allTrends}
        activeTrends={activeTrends}
        initialFormat={postPreviewFormat}
        isAutoFit={isAutoFit}
        onApplyAutoFit={(fmt) => onApplyAutoFit(fmt)}
        onChangeHook={onChangeHook}
        onChangeHeadline={onChangeHeadline}
        onChangeP={onChangeP}
        onChangeYMode={onChangeYMode}
        onTogglePinScale={onTogglePinScale}
        onShiftTrendOffset={onShiftTrendOffset}
        onChangeTheme={onChangeTheme}
        onChangeShowCredit={onChangeShowCredit}
      />
    </div>
  );
}
