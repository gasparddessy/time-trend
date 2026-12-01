import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FEATURES } from "../config/features";
import { TIME_WINDOWS, yearsSinceYear } from "../data/builtinTrends";
import { STORY_PRESETS, type StoryPreset } from "../data/stories";
import type {
  AxisMode,
  CardPatch,
  HoverSelection,
  RenderedPoint,
  ShareFormat,
  Story,
  StoryTheme,
  TimeWindowId,
  Trend,
} from "../types/trend";
import { buildOneTapAiSuggestions } from "../utils/aiSuggestions";
import { trackEvent } from "../utils/analytics";
import {
  clearCarouselSessionInteracted,
  isVisitorCardVersion,
  SHEET_CLOSE_RESUME_DELAY_MS,
  shouldAutoSlideCard,
} from "../utils/carouselSession";
import { hasMeaningfulViewParams } from "../utils/urlState";
import {
  isStoryNew,
  markStorySeen,
  saveLastStoryId,
  SEEN_DWELL_THRESHOLD_MS,
} from "../utils/storySelection";
import { getClientDeviceId } from "../utils/deviceId";
import { findOpposingTakesPair } from "../utils/voteDisplay";
import { recordComboClientEvent } from "../utils/comboTracker";
import { computeEraBands } from "../utils/eraBands";
import {
  getCalmSeriesColor,
  getEditorialPalette,
} from "../utils/designTokens";
import {
  CARD_ANIMATION_MS,
  computeCardTimelineFrame,
  formatAnimatedEndValue,
  isXPositionRevealed,
} from "../utils/cardTimeline";
import {
  buildTrendsCsv,
  buildTrendsJson,
  exportChartAsPng,
  exportChartAsSvg,
  triggerDownload,
} from "../utils/exporters";
import {
  formatCompactEndpoint,
  formatValueHuman,
  formatValueSci,
} from "../utils/formatters";
import {
  computeCalmXAxisTicks,
  computeInlineEndpointLabels,
  computeLayout,
  computeMilestoneStems,
  computeYScales,
  easeInOutCubic,
  findNearestRenderedPoint,
  formatPrimaryYAxisUnit,
  interpolateCurveYAtX,
  lerp,
  placeKeyAnnotation,
  resolveSmartScaleProfile,
  resolveStoryKeyMoment,
  selectCanonicalKeyPoint,
  xScaleLinear,
  xScaleSmart,
  yScaleLinear,
  type ScaleOverride,
} from "../utils/scales";
import {
  formatGrowthMultiplier,
  renderStoryCardBlob,
  SHARE_FORMAT_SPECS,
} from "../utils/storyCardRenderer";
import { CardChat } from "./CardChat";
import { SourcesSheet } from "./SourcesSheet";
import {
  StoryCarouselBar,
  type CarouselSlideItem,
} from "./StoryCarouselBar";
import { SvgPowerText } from "./SvgPowerText";

const GuessCurveGame = lazy(() =>
  import("./GuessCurveGame").then((m) => ({ default: m.GuessCurveGame }))
);
const LifetimeModal = lazy(() =>
  import("./LifetimeModal").then((m) => ({ default: m.LifetimeModal }))
);
const MobileShareSheet = lazy(() =>
  import("./MobileShareSheet").then((m) => ({ default: m.MobileShareSheet }))
);
const ShareModal = lazy(() =>
  import("./ShareModal").then((m) => ({ default: m.ShareModal }))
);
const StoryCardPreview = lazy(() =>
  import("./StoryCardPreview").then((m) => ({ default: m.StoryCardPreview }))
);
const TakeComposerModal = lazy(() =>
  import("./TakeComposerModal").then((m) => ({ default: m.TakeComposerModal }))
);
import type { UiCommunityTake } from "./TakeComposerModal";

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
  onApplyCardPatch?: (patch: CardPatch, summary?: string) => Trend[];
  onRemoveTrend?: (id: string) => void;
  onPromoteHero?: (id: string) => void;
  onUndo?: () => void;
  canUndo?: boolean;
  lastUndoLabel?: string | null;
  onOpenExplorer?: (mode?: "edit_card" | "new_card") => void;
  onQuickEditPrompt?: (prompt: string) => void;
  onStartRemix?: (sourceId: string) => void;
  onSurpriseMe?: () => void;
  onOpenScrollHistory?: () => void;
  onOpenTerms?: () => void;
  onSaveCard?: () => void;
  externalShareTrigger?: number;
  externalSheetOpen?: boolean;
  carouselPresets?: readonly StoryPreset[];
  feedCurrentIndex?: number;
  onAdvanceFeedIndex?: (nextIdx: number) => void;
  curveOfTheWeek?: StoryPreset | null;
  continueStory?: StoryPreset | null;
  onDismissContinue?: () => void;
  /** Phase 17 Part D: Optional deterministic timestamp override (ms) for testing SVG<->Canvas parity */
  overrideTimelineMs?: number | null;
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
  onApplyCardPatch,
  onRemoveTrend,
  onPromoteHero,
  onUndo,
  canUndo = false,
  lastUndoLabel = null,
  onOpenExplorer,
  onQuickEditPrompt,
  onStartRemix,
  onSurpriseMe,
  onOpenScrollHistory,
  onOpenTerms,
  onSaveCard,
  externalShareTrigger = 0,
  externalSheetOpen = false,
  carouselPresets = STORY_PRESETS,
  feedCurrentIndex,
  onAdvanceFeedIndex,
  curveOfTheWeek = null,
  continueStory = null,
  onDismissContinue,
  overrideTimelineMs = null,
}: LogChartSVGProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const morphRafRef = useRef<number | null>(null);
  const introTimerRef = useRef<number | null>(null);
  const touchSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastSwipeAtRef = useRef<number>(0);
  const firstInteractionSentRef = useRef<boolean>(false);
  const mountTsRef = useRef<number>(Date.now());
  const morphTRef = useRef<number>(1);

  const [containerWidth, setContainerWidth] = useState<number>(820);
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerHeight || 900 : 900
  );
  const [hover, setHover] = useState<HoverSelection | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number }>({
    left: 0,
    top: 0,
  });
  const [shareOpen, setShareOpen] = useState(false);
  const [mobileShareOpen, setMobileShareOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [playMenuOpen, setPlayMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [takeDraftText, setTakeDraftText] = useState("");
  const [impInitialKind, setImpInitialKind] = useState<
    "hook" | "data_correction" | "pairing" | "title_callout"
  >("hook");
  const [impInitialText, setImpInitialText] = useState("");
  const [impInitialSource, setImpInitialSource] = useState("");
  const [showEraBands, setShowEraBands] = useState(false);
  const [showAdvancedScale, setShowAdvancedScale] = useState(false);
  const [scaleOverride, setScaleOverride] = useState<ScaleOverride>("auto");
  const [lifetimeOpen, setLifetimeOpen] = useState(false);
  const [lifetimeBirthYear, setLifetimeBirthYear] = useState<number | null>(null);
  const [guessOpen, setGuessOpen] = useState(false);
  const [takeModalOpen, setTakeModalOpen] = useState(false);
  const [carouselStopped, setCarouselStopped] = useState<boolean>(
    () => isEmbed || isClassroom
  );
  const [carouselHoverPaused, setCarouselHoverPaused] = useState(false);
  const [scrolledDown, setScrolledDown] = useState<boolean>(
    () => typeof window !== "undefined" && window.scrollY > 140
  );
  const [pointerTouching, setPointerTouching] = useState<boolean>(false);
  const [tabHidden, setTabHidden] = useState<boolean>(
    () => typeof document !== "undefined" && document.hidden
  );
  const [sheetCooldownActive, setSheetCooldownActive] = useState<boolean>(false);
  const sheetCooldownTimerRef = useRef<number | null>(null);
  const wasSheetOpenRef = useRef<boolean>(false);
  const hasMeaningfulQueryRef = useRef<boolean>(
    typeof window !== "undefined" && hasMeaningfulViewParams(window.location.search)
  );
  const [createSlideActive, setCreateSlideActive] = useState(false);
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

  // Before/After Normal (linear, morphT=0) <-> Humanity Curve (log, morphT=1)
  const [, setViewScale] = useState<"log" | "linear">("log");
  const [morphT, setMorphT] = useState<number>(1);
  const [introPhase, setIntroPhase] = useState<
    "idle" | "linear_hold" | "morphing" | "done_caption"
  >("idle");

  morphTRef.current = morphT;

  const markFirstInteraction = useCallback(
    (source: string) => {
      // Phase 17.1: Never permanently lock out auto-slide on taps/sheets/Next.
      // Auto-slide only pauses temporarily while a sheet is open, finger is down, scrolled down, or tapped.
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

  useEffect(() => {
    if (externalShareTrigger === 0 || activeTrends.length === 0) return;
    markFirstInteraction("header_share");
    if (!FEATURES.moreSheet || (typeof window !== "undefined" && window.innerWidth < 768)) {
      setMobileShareOpen(true);
    } else {
      setShareOpen(true);
    }
  }, [externalShareTrigger, activeTrends.length, markFirstInteraction]);

  // Phase 17.1: Pause while scrolled down (>140px) or tab hidden; resume cleanly when back at top / foreground
  useEffect(() => {
    if (isEmbed || isClassroom) return;
    const onScroll = () => {
      setScrolledDown(window.scrollY > 140);
    };
    const onVis = () => {
      setTabHidden(document.hidden);
    };
    const onTouchStart = () => setPointerTouching(true);
    const onTouchEnd = () => setPointerTouching(false);
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [isEmbed, isClassroom]);

  // WP16.2: Admin-approved featured community takes in the carousel + Curve of the Week takes
  const [featuredTakes, setFeaturedTakes] = useState<UiCommunityTake[]>([]);
  const [activeFeaturedTakeId, setActiveFeaturedTakeId] = useState<string | null>(null);
  const [weekCardTakes, setWeekCardTakes] = useState<UiCommunityTake[]>([]);

  useEffect(() => {
    if (isEmbed || isClassroom) return;
    let cancelled = false;
    fetch("/api/takes?featured=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const list = Array.isArray(data.featuredTakes)
          ? (data.featuredTakes as UiCommunityTake[]).filter(
              (t) => t.status === "published" && Boolean(t.featuredInCarousel)
            )
          : [];
        setFeaturedTakes(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isEmbed, isClassroom]);

  useEffect(() => {
    if (isEmbed || isClassroom || !curveOfTheWeek) return;
    let cancelled = false;
    fetch(`/api/takes?cardKey=${encodeURIComponent(curveOfTheWeek.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setWeekCardTakes(Array.isArray(data.takes) ? data.takes : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [curveOfTheWeek, isEmbed, isClassroom]);

  const carouselFeaturedSlides = useMemo(() => {
    if (!FEATURES.communityTakes) return [];
    return featuredTakes
      .map((tk) => {
        const preset = STORY_PRESETS.find((s) => s.id === tk.cardKey);
        return preset ? { take: tk, preset } : null;
      })
      .filter((x): x is { take: UiCommunityTake; preset: StoryPreset } => Boolean(x))
      .slice(0, 4);
  }, [featuredTakes]);

  const carouselSlides: CarouselSlideItem[] = useMemo(
    () => [
      ...carouselPresets.map((s) => ({ id: s.id, label: s.label })),
      ...carouselFeaturedSlides.map(({ take, preset }) => ({
        id: `featured:${take.id}`,
        label: `${preset.shortLabel} · Take by ${take.authorName}`,
      })),
      ...(FEATURES.communityTakes
        ? [{ id: "__create__", label: "Make your own curve", isCreateSlide: true }]
        : []),
    ],
    [carouselPresets, carouselFeaturedSlides]
  );

  const carouselIndex = useMemo(() => {
    if (createSlideActive) return carouselSlides.length - 1;
    if (activeFeaturedTakeId) {
      const fIdx = carouselFeaturedSlides.findIndex(
        (f) => f.take.id === activeFeaturedTakeId
      );
      if (fIdx >= 0) return carouselPresets.length + fIdx;
    }
    if (
      typeof feedCurrentIndex === "number" &&
      feedCurrentIndex >= 0 &&
      feedCurrentIndex < carouselPresets.length &&
      carouselPresets[feedCurrentIndex]?.id === (activeStory?.id ?? currentStory.id)
    ) {
      return feedCurrentIndex;
    }
    const idx = carouselPresets.findIndex((s) => s.id === activeStory?.id);
    return idx >= 0 ? idx : 0;
  }, [
    createSlideActive,
    carouselSlides.length,
    carouselPresets,
    carouselFeaturedSlides,
    activeFeaturedTakeId,
    activeStory?.id,
  ]);

  // WP14.2: Count a story as seen after 3 seconds on screen & remember last viewed story
  useEffect(() => {
    if (isEmbed || isClassroom || !activeStory?.id) return;
    saveLastStoryId(activeStory.id);
    const timer = window.setTimeout(() => {
      markStorySeen(activeStory.id);
    }, SEEN_DWELL_THRESHOLD_MS);
    return () => window.clearTimeout(timer);
  }, [activeStory?.id, isEmbed, isClassroom]);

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

      const step = (now: number) => {
        const elapsed = now - startTs;
        const progress = Math.min(1, elapsed / durationMs);
        const eased = easeInOutCubic(progress);
        const nextT = lerp(startVal, target, eased);
        setMorphT(nextT);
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
      // Reels / Stories UX: tapping a segment or Prev/Next jumps cleanly WITHOUT killing auto-play
      trackEvent("carousel_advanced", {
        source,
        toIndex: clamped,
        slideId: carouselSlides[clamped]?.id || "unknown",
      });

      if (clamped >= carouselPresets.length + carouselFeaturedSlides.length) {
        setActiveFeaturedTakeId(null);
        setCreateSlideActive(true);
        return;
      }

      if (clamped >= carouselPresets.length) {
        const featuredEntry =
          carouselFeaturedSlides[clamped - carouselPresets.length];
        if (!featuredEntry) return;
        setCreateSlideActive(false);
        setActiveFeaturedTakeId(featuredEntry.take.id);
        onSelectStory(featuredEntry.preset);
        return;
      }

      setCreateSlideActive(false);
      setActiveFeaturedTakeId(null);
      const targetStory = carouselPresets[clamped];
      if (!targetStory) return;
      onAdvanceFeedIndex?.(clamped);
      onSelectStory(targetStory);
      // Phase 17.1: Navigating via Next or swipe keeps auto-slide active and clears any prior pause/cooldown
      hasMeaningfulQueryRef.current = false;
      setTapPaused(false);
      setSheetCooldownActive(false);
      if (sheetCooldownTimerRef.current !== null) {
        window.clearTimeout(sheetCooldownTimerRef.current);
        sheetCooldownTimerRef.current = null;
      }
    },
    [
      carouselPresets,
      carouselFeaturedSlides,
      carouselSlides,
      onAdvanceFeedIndex,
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

  // Legacy first-visit linear-to-log reveal (hidden behind FEATURES.moreSheet; Phase 17 Part D uses unified cardTimeline)
  useEffect(() => {
    if (!FEATURES.moreSheet) return;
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

    const onResize = () => {
      if (typeof window !== "undefined" && window.innerHeight > 0) {
        setViewportHeight(window.innerHeight);
      }
    };
    window.addEventListener("resize", onResize, { passive: true });
    const observer = new ResizeObserver(() => {
      updateWidth();
    });
    observer.observe(el);
    return () => {
      window.removeEventListener("resize", onResize);
      observer.disconnect();
    };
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
    () =>
      computeLayout(
        containerWidth,
        pinnedRailCount,
        activeTrends.length > 0,
        viewportHeight
      ),
    [containerWidth, pinnedRailCount, activeTrends.length, viewportHeight]
  );
  const isMobile = layout.width < 560;
  const useTouchSheet = isCoarsePointer || containerWidth < 640;

  const plotLeft = layout.padLeft;
  const plotRight = layout.width - layout.padRight;
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  // Reset manual Linear/Log override whenever switching to a different card so Smart Auto-Scale always picks the best default
  useEffect(() => {
    setScaleOverride("auto");
  }, [currentStory.id]);

  // Phase B: Live in-app Replay ("Draw + Scale Shock") animation state
  const [replayNonce, setReplayNonce] = useState(0);
  const [replayYMax] = useState<number | null>(null);
  const replayRafRef = useRef<number | null>(null);

  const [tapPaused, setTapPaused] = useState(false);

  // Reset tap-pause when switching stories
  useEffect(() => {
    setTapPaused(false);
    if (replayRafRef.current !== null) {
      cancelAnimationFrame(replayRafRef.current);
      replayRafRef.current = null;
    }
  }, [currentStory.id]);

  const showMilestoneStems = Boolean(currentStory.showMilestoneStems);

  const scaleProfile = useMemo(
    () =>
      resolveSmartScaleProfile({
        activeTrends,
        maxYbp,
        yMode,
        scaleOverride:
          currentStory.scaleMode && currentStory.scaleMode !== "auto"
            ? currentStory.scaleMode
            : scaleOverride,
      }),
    [activeTrends, maxYbp, yMode, scaleOverride, currentStory.scaleMode]
  );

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
        yAxisKind: scaleProfile.yAxisKind,
        overrideYMax: replayYMax,
      }),
    [
      activeTrends,
      yMode,
      pinnedTrendIds,
      yRatio,
      layout,
      yOffsets,
      currentStory.theme,
      scaleProfile.yAxisKind,
      replayYMax,
    ]
  );

  const { seriesPaths, renderedPoints } = useMemo(() => {
    const visiblePts: RenderedPoint[] = [];
    const paths = activeTrends.map((trend) => {
      const yFn = scales.yMapByTrend.get(trend.id);
      const pts: RenderedPoint[] = trend.points.map((pt, pointIndex) => {
        const smartX = xScaleSmart(
          pt.yearsBeforePresent,
          p,
          layout,
          maxYbp,
          scaleProfile
        );
        const smartY = yFn ? yFn(pt.value) : plotBottom;
        const x =
          morphT >= 0.999
            ? smartX
            : lerp(
                xScaleLinear(
                  pt.yearsBeforePresent,
                  layout,
                  scaleProfile.xAxisKind === "linear"
                    ? scaleProfile.linearStartYbp
                    : maxYbp
                ),
                smartX,
                morphT
              );
        const y =
          morphT >= 0.999
            ? smartY
            : lerp(yScaleLinear(pt.value, trend, layout), smartY, morphT);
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
  }, [activeTrends, layout, maxYbp, morphT, p, plotBottom, scales.yMapByTrend, scaleProfile]);

  const eraBands = useMemo(
    () => computeEraBands(p, layout, maxYbp),
    [p, layout, maxYbp]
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

  const xPres = xScaleSmart(1, p, layout, maxYbp, scaleProfile);
  const chartHook = currentStory.headline || currentStory.hook;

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
  const palette = getEditorialPalette(currentStory.theme);
  const canonicalKeyMoment = useMemo(
    () => resolveStoryKeyMoment(currentStory, activeTrends, maxYbp),
    [currentStory, activeTrends, maxYbp]
  );
  const keyMomentTick = useMemo(
    () =>
      canonicalKeyMoment
        ? { label: canonicalKeyMoment.label, ybp: canonicalKeyMoment.ybp }
        : null,
    [canonicalKeyMoment]
  );

  const inlineEndpointLayout = useMemo(
    () =>
      computeInlineEndpointLabels({
        seriesPaths,
        layout,
        isMobile,
      }),
    [seriesPaths, layout, isMobile]
  );

  // WP10 + WP16.4 + Phase 17 Part E: Single canonical key-moment annotation shared with storyCardRenderer.ts
  const primaryKeyAnnotation = useMemo(() => {
    const primary = seriesPaths[0];
    if (!primary || primary.pts.length < 2) return null;

    const bestPt = selectCanonicalKeyPoint(
      primary.pts,
      maxYbp,
      activeTrends[0],
      activeTrends.slice(1),
      canonicalKeyMoment
    );
    if (!bestPt) return null;

    return placeKeyAnnotation({
      px: bestPt.x,
      py: bestPt.y,
      timeLabel: canonicalKeyMoment?.label ?? bestPt.pt.timeLabel,
      milestone: canonicalKeyMoment?.milestone ?? bestPt.pt.milestone,
      seriesPaths,
      endpointBoxes: inlineEndpointLayout.map((e) => e.box),
      layout,
      isMobile,
    });
  }, [
    seriesPaths,
    activeTrends,
    maxYbp,
    canonicalKeyMoment,
    inlineEndpointLayout,
    layout,
    isMobile,
  ]);

  const primaryMilestoneStems = useMemo(() => {
    const primary = seriesPaths[0];
    if (!showMilestoneStems || !primary || primary.pts.length < 3) return [];
    return computeMilestoneStems({
      primaryPts: primary.pts,
      layout,
      isMobile,
      inflectionYbp: currentStory.inflection?.ybp ?? null,
      endpointBoxes: inlineEndpointLayout.map((e) => e.box),
      maxCount: isMobile ? 4 : 6,
    });
  }, [
    showMilestoneStems,
    seriesPaths,
    layout,
    isMobile,
    currentStory.inflection?.ybp,
    inlineEndpointLayout,
  ]);

  // Phase 17 Part D: Unified 6.0s card animation clock (shared with MP4/GIF via cardTimeline.ts)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(
    () =>
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
  );
  const [timelineElapsedMs, setTimelineElapsedMs] = useState<number>(() =>
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)
      ? CARD_ANIMATION_MS
      : 0
  );
  const timelineElapsedRef = useRef<number>(timelineElapsedMs);
  const timelineAutoAdvancedRef = useRef<boolean>(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const anySheetOpen =
    Boolean(externalSheetOpen) ||
    shareOpen ||
    mobileShareOpen ||
    adjustOpen ||
    playMenuOpen ||
    moreMenuOpen ||
    sourcesOpen ||
    chatOpen ||
    lifetimeOpen ||
    guessOpen ||
    takeModalOpen ||
    editingHeader;

  const isVisitorVersion = isVisitorCardVersion(currentStory);

  // Track which card was last animated so in-place edits inside Edit with AI stay on the final frame (#6)
  const prevStoryMetaRef = useRef<{ id: string; baseSlug: string; replayNonce: number }>({
    id: currentStory.id,
    baseSlug: currentStory.remixedFrom || currentStory.presetId || currentStory.id,
    replayNonce,
  });

  // Reset timeline to 0ms ONLY when navigating to a genuinely different card or tapping ↻ Replay.
  // Never restart the animation when closing Edit/Share sheets or editing the current card in-place (#6).
  useEffect(() => {
    const prev = prevStoryMetaRef.current;
    const nextBaseSlug = currentStory.remixedFrom || currentStory.presetId || currentStory.id;
    const isExplicitReplay = replayNonce !== prev.replayNonce;
    const isSameCardEdit =
      !isExplicitReplay &&
      (anySheetOpen ||
        (Boolean(currentStory.remixedFrom) && currentStory.remixedFrom === prev.baseSlug));

    prevStoryMetaRef.current = {
      id: currentStory.id,
      baseSlug: nextBaseSlug,
      replayNonce,
    };

    if (isSameCardEdit) {
      // Keep the edited card calmly on its final frame instead of replaying from 0s
      timelineAutoAdvancedRef.current = false;
      timelineElapsedRef.current = CARD_ANIMATION_MS;
      setTimelineElapsedMs(CARD_ANIMATION_MS);
      return;
    }

    timelineAutoAdvancedRef.current = false;
    const initialMs = prefersReducedMotion ? CARD_ANIMATION_MS : 0;
    timelineElapsedRef.current = initialMs;
    setTimelineElapsedMs(initialMs);
  }, [currentStory.id, currentStory.remixedFrom, currentStory.presetId, replayNonce, prefersReducedMotion, anySheetOpen]);

  // #6 + Auto-slide cooldown: Opening a sheet settles the card on its final frame so closing never restarts it;
  // closing a sheet pauses auto-slide for 5s before resuming.
  useEffect(() => {
    if (anySheetOpen) {
      wasSheetOpenRef.current = true;
      if (sheetCooldownTimerRef.current !== null) {
        window.clearTimeout(sheetCooldownTimerRef.current);
        sheetCooldownTimerRef.current = null;
      }
      setSheetCooldownActive(false);
      // Settle card to final frame while sheet is open so closing never jumps or replays (#6)
      if (timelineElapsedRef.current < CARD_ANIMATION_MS) {
        timelineElapsedRef.current = CARD_ANIMATION_MS;
        setTimelineElapsedMs(CARD_ANIMATION_MS);
      }
      return;
    }

    if (wasSheetOpenRef.current) {
      wasSheetOpenRef.current = false;
      setSheetCooldownActive(true);
      if (sheetCooldownTimerRef.current !== null) {
        window.clearTimeout(sheetCooldownTimerRef.current);
      }
      sheetCooldownTimerRef.current = window.setTimeout(() => {
        sheetCooldownTimerRef.current = null;
        setSheetCooldownActive(false);
      }, SHEET_CLOSE_RESUME_DELAY_MS);
    }
  }, [anySheetOpen]);

  useEffect(() => {
    return () => {
      if (sheetCooldownTimerRef.current !== null) {
        window.clearTimeout(sheetCooldownTimerRef.current);
      }
    };
  }, []);

  const canAutoSlide = shouldAutoSlideCard({
    isEmbed,
    isClassroom,
    isVisitorVersion,
    hasMeaningfulQuery: hasMeaningfulQueryRef.current,
    tapPaused: tapPaused || carouselStopped,
    sheetOpen: anySheetOpen,
    sheetCooldownActive,
    pointerTouching,
    scrolledDown,
    tabHidden,
    prefersReduced: prefersReducedMotion,
    slideCount: carouselSlides.length,
  });

  const timelinePaused =
    tapPaused ||
    anySheetOpen ||
    pointerTouching ||
    tabHidden;

  // Resume auto-slide cleanly when a completed card becomes unpaused (e.g. 5s after closing Share, or back at top)
  useEffect(() => {
    if (
      overrideTimelineMs !== null ||
      !canAutoSlide ||
      timelineElapsedMs < CARD_ANIMATION_MS ||
      timelineAutoAdvancedRef.current
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      if (!timelineAutoAdvancedRef.current) {
        timelineAutoAdvancedRef.current = true;
        handleSelectCarouselIndex(
          (carouselIndex + 1) % carouselSlides.length,
          "auto"
        );
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    overrideTimelineMs,
    canAutoSlide,
    timelineElapsedMs,
    carouselIndex,
    carouselSlides.length,
    handleSelectCarouselIndex,
  ]);

  useEffect(() => {
    if (
      overrideTimelineMs !== null ||
      prefersReducedMotion ||
      timelinePaused ||
      activeTrends.length === 0
    ) {
      return;
    }
    if (timelineElapsedRef.current >= CARD_ANIMATION_MS) {
      return;
    }

    let rafId = 0;
    let lastNow: number | null = null;

    const tick = (now: number) => {
      if (lastNow === null) lastNow = now;
      const dt = Math.min(100, Math.max(0, now - lastNow));
      lastNow = now;
      const next = Math.min(CARD_ANIMATION_MS, timelineElapsedRef.current + dt);
      timelineElapsedRef.current = next;
      setTimelineElapsedMs(next);

      if (next >= CARD_ANIMATION_MS) {
        if (canAutoSlide && !timelineAutoAdvancedRef.current) {
          timelineAutoAdvancedRef.current = true;
          handleSelectCarouselIndex(
            (carouselIndex + 1) % carouselSlides.length,
            "auto"
          );
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    overrideTimelineMs,
    prefersReducedMotion,
    timelinePaused,
    activeTrends.length,
    canAutoSlide,
    carouselSlides.length,
    carouselIndex,
    handleSelectCarouselIndex,
    currentStory.id,
    replayNonce,
  ]);

  const effectiveTimelineMs =
    overrideTimelineMs !== null ? overrideTimelineMs : timelineElapsedMs;

  const timelineFrame = useMemo(
    () =>
      computeCardTimelineFrame({
        story: currentStory,
        activeTrends,
        elapsedMs: effectiveTimelineMs,
        reducedMotion: prefersReducedMotion && overrideTimelineMs === null,
      }),
    [currentStory, activeTrends, effectiveTimelineMs, prefersReducedMotion, overrideTimelineMs]
  );

  const handleReplayCurve = useCallback(() => {
    if (activeTrends.length === 0) return;
    markFirstInteraction("replay_animation");
    setTapPaused(false);
    timelineAutoAdvancedRef.current = false;
    timelineElapsedRef.current = 0;
    setTimelineElapsedMs(0);
    setReplayNonce((n) => n + 1);
  }, [activeTrends.length, markFirstInteraction]);

  useEffect(() => {
    return () => {
      if (replayRafRef.current !== null) {
        cancelAnimationFrame(replayRafRef.current);
      }
    };
  }, []);

  const storyCategoryLabel = (
    activeStory?.shortLabel ||
    activeTrends[0]?.name ||
    "HUMANITY CURVE"
  ).toUpperCase();

  const hasPendingUnverified = useMemo(
    () =>
      activeTrends.some((t) => t.status === "pending" || t.isCustom) ||
      currentStory.source === "ai",
    [activeTrends, currentStory.source]
  );

  // Phase 11: Community takes + 1-tap AI suggestions cycle
  const [cardTakes, setCardTakes] = useState<UiCommunityTake[]>([]);
  const [improvedBy, setImprovedBy] = useState<string[]>([]);
  const [hookCycleIndex, setHookCycleIndex] = useState(0);
  const [takeModalMode, setTakeModalMode] = useState<"take" | "improve">("take");
  const [takeInitialStance, setTakeInitialStance] = useState<
    "optimistic" | "worried" | "contrarian" | "neutral"
  >("neutral");
  const [shareTargetTake, setShareTargetTake] = useState<UiCommunityTake | null>(null);
  const [splitTargetPair, setSplitTargetPair] = useState<{
    hope: UiCommunityTake;
    worry: UiCommunityTake;
  } | null>(null);
  const [likedTakeIds, setLikedTakeIds] = useState<Set<string>>(new Set());
  const sharedTakeIdFromUrl = useMemo(() => {
    if (typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get("take")?.trim();
    return raw && /^[a-z0-9_-]{4,64}$/i.test(raw) ? raw : null;
  }, []);
  const visibleCardTakes = useMemo(
    () =>
      cardTakes.filter(
        (t) => !t.id.startsWith("opening_") || t.id === sharedTakeIdFromUrl
      ),
    [cardTakes, sharedTakeIdFromUrl]
  );
  const orderedCardTakes = useMemo(() => {
    if (!sharedTakeIdFromUrl) return visibleCardTakes;
    const match = visibleCardTakes.find((t) => t.id === sharedTakeIdFromUrl);
    if (!match) return visibleCardTakes;
    return [match, ...visibleCardTakes.filter((t) => t.id !== sharedTakeIdFromUrl)];
  }, [visibleCardTakes, sharedTakeIdFromUrl]);
  const heroTake = useMemo(() => {
    if (activeFeaturedTakeId) {
      const f = featuredTakes.find(
        (t) => t.id === activeFeaturedTakeId && !t.id.startsWith("opening_")
      );
      if (f && f.cardKey === currentStory.id) return f;
    }
    if (sharedTakeIdFromUrl) {
      return orderedCardTakes.find((t) => t.id === sharedTakeIdFromUrl) ?? null;
    }
    return null;
  }, [
    orderedCardTakes,
    activeFeaturedTakeId,
    featuredTakes,
    currentStory.id,
    sharedTakeIdFromUrl,
  ]);

  const weekTopCommunityTake = useMemo(
    () =>
      weekCardTakes
        .filter((t) => !t.id.startsWith("opening_") && t.status === "published")
        .sort((a, b) => b.likes - a.likes)[0] ?? null,
    [weekCardTakes]
  );
  const opposingTakesPair = useMemo(
    () => findOpposingTakesPair(visibleCardTakes),
    [visibleCardTakes]
  );

  useEffect(() => {
    if (isEmbed || isClassroom) return;
    let cancelled = false;
    setImprovedBy([]);
    setHookCycleIndex(0);
    fetch(`/api/takes?cardKey=${encodeURIComponent(currentStory.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setCardTakes(Array.isArray(data.takes) ? data.takes : []);
        setImprovedBy(Array.isArray(data.improvedBy) ? data.improvedBy : []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentStory.id, isEmbed, isClassroom]);

  const oneTapSuggestions = useMemo(
    () =>
      buildOneTapAiSuggestions({
        activeTrends,
        allTrends,
        currentStory,
        timeWindow,
        yMode,
        theme: currentStory.theme,
        hookCycleIndex,
      }),
    [
      activeTrends,
      allTrends,
      currentStory,
      timeWindow,
      yMode,
      hookCycleIndex,
    ]
  );

  const handleLikeTake = async (takeId: string) => {
    if (likedTakeIds.has(takeId)) return;
    setLikedTakeIds((prev) => new Set(prev).add(takeId));
    setCardTakes((prev) =>
      prev.map((t) => (t.id === takeId ? { ...t, likes: t.likes + 1 } : t))
    );
    await fetch("/api/takes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Device-Id": getClientDeviceId(),
      },
      body: JSON.stringify({ action: "like", takeId }),
    }).catch(() => {});
  };

  const handleReportTake = async (takeId: string) => {
    try {
      const res = await fetch("/api/takes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Device-Id": getClientDeviceId(),
        },
        body: JSON.stringify({ action: "report", takeId }),
      });
      const data = res.ok
        ? ((await res.json()) as { held?: boolean })
        : { held: false };
      if (data.held) {
        setCardTakes((prev) => prev.filter((t) => t.id !== takeId));
        showToast("Take held for review.");
      } else {
        showToast("Reported — queued for admin review.");
      }
    } catch {
      showToast("Reported — queued for admin review.");
    }
  };

  return (
    <div
      className="bg-transparent"
      data-testid="card-area"
      onTouchStart={(e) => {
        if (isEmbed || isClassroom || anySheetOpen) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest("button, input, textarea, select, a")) return;
        if (e.touches.length === 1) {
          touchSwipeStartRef.current = {
            x: e.touches[0].clientX,
            y: e.touches[0].clientY,
          };
        }
      }}
      onTouchEnd={(e) => {
        if (isEmbed || isClassroom || anySheetOpen) {
          touchSwipeStartRef.current = null;
          return;
        }
        if (touchSwipeStartRef.current && e.changedTouches.length > 0) {
          const dx = e.changedTouches[0].clientX - touchSwipeStartRef.current.x;
          const dy = e.changedTouches[0].clientY - touchSwipeStartRef.current.y;
          touchSwipeStartRef.current = null;
          // Whole-card horizontal swipe: left -> Next, right -> Previous
          if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.2 && carouselSlides.length > 1) {
            lastSwipeAtRef.current = Date.now();
            if (dx < 0) {
              handleSelectCarouselIndex(
                (carouselIndex + 1) % carouselSlides.length,
                "manual"
              );
            } else {
              handleSelectCarouselIndex(
                (carouselIndex - 1 + carouselSlides.length) % carouselSlides.length,
                "manual"
              );
            }
          }
        }
      }}
    >
      {/* Phase 17 Part A + Live Split-Screen Edit: Single column on mobile or when AI editor is docked on desktop; 60/40 spread otherwise */}
      <div
        className={
          !isEmbed && !isClassroom && !externalSheetOpen
            ? "flex flex-col lg:grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-x-10 lg:items-center"
            : "flex flex-col"
        }
      >
        {/* Left column on desktop (~60%): Thin progress line + Chart (>=60vh) + Legend */}
        <div
          className={
            !isEmbed && !isClassroom && !externalSheetOpen
              ? "contents lg:block lg:col-start-1 lg:min-w-0"
              : "contents"
          }
        >
          {/* Thin progress line for card play time (no number, no dots, no buttons unless flag enabled) */}
          {!isEmbed && !isClassroom && (
            <div className="order-1">
              <StoryCarouselBar
                slides={carouselSlides}
                activeIndex={carouselIndex}
                stoppedPermanently={carouselStopped}
                externalProgress={timelineFrame.progressFraction}
                externalPaused={!canAutoSlide || carouselHoverPaused}
                onSelectIndex={handleSelectCarouselIndex}
                onResumeCarousel={() => {
                  clearCarouselSessionInteracted();
                  setCarouselHoverPaused(false);
                  setCarouselStopped(false);
                  setTapPaused(false);
                }}
                onPauseToggle={(paused) =>
                  trackEvent("carousel_paused", { paused, storyId: currentStory.id })
                }
              />
              {FEATURES.continueChip && continueStory && continueStory.id !== activeStory?.id && (
                <div className="mb-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      markFirstInteraction("continue_chip");
                      onSelectStory(continueStory);
                      onDismissContinue?.();
                    }}
                    className="ui-btn inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
                  >
                    <span>Continue: {continueStory.shortLabel}</span>
                    <span aria-hidden="true">→</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissContinue?.()}
                    className="text-[11px] text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] px-1 cursor-pointer"
                    aria-label="Dismiss continue suggestion"
                  >
                    ×
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Chart SVG + Intro Caption + 2-Line Legend (order-3 on mobile, left col below bar on desktop) */}
          <div className="order-3 min-w-0">
      {statusToast && (
        <div className="mb-2.5 px-3 py-1.5 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] text-xs font-medium inline-flex items-center gap-2">
          <span>{statusToast}</span>
        </div>
      )}

      {/* Inline "See as post" WYSIWYG Preview OR Interactive Chart SVG Wrapper */}
      {postPreviewMode && activeTrends.length > 0 ? (
        <div className="space-y-3 py-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex p-0.5 rounded-lg bg-[var(--hc-subtle)] border border-[var(--hc-rule)] gap-0.5">
              {(["portrait", "story", "landscape", "square"] as const).map(
                (fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setPostPreviewFormat(fmt)}
                    className={
                      postPreviewFormat === fmt
                        ? "px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[var(--hc-text)] text-[var(--hc-bg)] cursor-pointer"
                        : "px-2.5 py-1 rounded-md text-[11px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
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
              className="ui-btn px-3 py-1 rounded-lg text-xs font-semibold bg-[var(--hc-accent)] text-white hover:opacity-95 cursor-pointer"
            >
              Open Share Options →
            </button>
          </div>
          <Suspense fallback={<div className="min-h-[380px] flex items-center justify-center text-xs text-[var(--hc-text-secondary)]">Preparing preview…</div>}>
            <StoryCardPreview
              story={currentStory}
              trends={allTrends}
              format={postPreviewFormat}
              platform="x"
              className="min-h-[380px]"
            />
          </Suspense>
        </div>
      ) : (
      <div
        ref={wrapperRef}
        className="relative w-full outline-none rounded-xl focus:ring-2 focus:ring-blue-500/30 min-h-[280px] sm:min-h-[420px] lg:min-h-[60vh] lg:flex lg:flex-col lg:justify-center"
        tabIndex={0}
        aria-label="Interactive dataset chart. Tap to pause or hover to inspect milestones."
        onMouseLeave={() => {
          if (!useTouchSheet) setHover(null);
        }}
        onKeyDown={handleKeyDown}
      >
        {activeTrends.length > 0 && (
          <>
            {/* Legacy Scale Signifier & Theme/Scale Bar (hidden by default behind FEATURES.scaleToggleAndBadge) */}
            {FEATURES.scaleToggleAndBadge && (
            <div className="mb-1 flex items-center justify-between gap-2 px-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-num text-[var(--hc-text-secondary)] min-w-0">
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      scaleProfile.yAxisKind === "log"
                        ? palette.accent
                        : "#1F7A4D",
                  }}
                  aria-hidden="true"
                />
                <span className="truncate">{scaleProfile.badgeText}</span>
              </div>
              {!isEmbed && (
                <div className="inline-flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleReplayCurve}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[10px] font-semibold text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
                    title="Replay curve animation"
                    aria-label="Replay curve animation"
                  >
                    <span aria-hidden="true">▶</span>
                    <span className="hidden sm:inline">Animate</span>
                  </button>
                  {FEATURES.darkTheme && (
                    <button
                      type="button"
                      onClick={() =>
                        onChangeTheme(currentStory.theme === "dark" ? "light" : "dark")
                      }
                      className="inline-flex items-center px-2 py-0.5 rounded-full bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[10px] font-semibold text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
                      title={
                        currentStory.theme === "dark"
                          ? "Switch to Light Editorial theme"
                          : "Switch to Dark Editorial theme"
                      }
                    >
                      {currentStory.theme === "dark" ? "☀ Light" : "☾ Dark"}
                    </button>
                  )}
                  {scaleProfile.canToggleYScale && (
                    <div
                      className="inline-flex items-center p-0.5 rounded-full bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[10px] font-semibold shrink-0"
                      role="group"
                      aria-label="Choose Y-axis scale"
                    >
                      <button
                        type="button"
                        aria-pressed={scaleProfile.yAxisKind === "linear"}
                        onClick={() => setScaleOverride("linear")}
                        className={
                          scaleProfile.yAxisKind === "linear"
                            ? "px-2 py-0.5 rounded-full bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-2xs cursor-pointer"
                            : "px-2 py-0.5 rounded-full text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                        }
                      >
                        Linear
                      </button>
                      <button
                        type="button"
                        aria-pressed={scaleProfile.yAxisKind === "log"}
                        onClick={() => setScaleOverride("log")}
                        className={
                          scaleProfile.yAxisKind === "log"
                            ? "px-2 py-0.5 rounded-full bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-2xs cursor-pointer"
                            : "px-2 py-0.5 rounded-full text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
                        }
                      >
                        Log ×10
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
            )}

          {timelineFrame.completed && !prefersReducedMotion && overrideTimelineMs === null && !isEmbed && !isClassroom && (
            <button
              type="button"
              onClick={handleReplayCurve}
              aria-label="Replay card animation"
              title="Replay animation"
              className="ui-btn absolute top-1 right-1 z-20 w-7 h-7 rounded-full bg-[var(--hc-surface)]/90 border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:text-[var(--hc-accent)] hover:border-[var(--hc-accent)] flex items-center justify-center text-xs cursor-pointer"
            >
              ↻
            </button>
          )}
          <svg
            ref={svgRef}
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            className="chart-svg w-full h-auto block overflow-visible"
          >
            <defs>
              <clipPath id="main-plot-clip">
                <rect
                  x={plotLeft - 10}
                  y={plotTop - 10}
                  width={
                    timelineFrame.mainDrawProgress < 0.999
                      ? Math.max(4, timelineFrame.mainDrawProgress * plotW + 10)
                      : plotW + 20
                  }
                  height={plotH + 20}
                />
              </clipPath>
              <clipPath id="secondary-plot-clip">
                <rect
                  x={plotLeft - 10}
                  y={plotTop - 10}
                  width={
                    timelineFrame.secondaryDrawProgress < 0.999
                      ? Math.max(4, timelineFrame.secondaryDrawProgress * plotW + 10)
                      : plotW + 20
                  }
                  height={plotH + 20}
                />
              </clipPath>
              <linearGradient id="primary-area-grad" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={
                    currentStory.theme === "dark" &&
                    currentStory.inflection?.shiftRegimeColor
                      ? palette.preInflectionCurve
                      : palette.accent
                  }
                  stopOpacity={palette.areaTopOpacity}
                />
                <stop
                  offset="100%"
                  stopColor={palette.bg}
                  stopOpacity="0"
                />
              </linearGradient>
              {currentStory.inflection?.shiftRegimeColor && (() => {
                const ix = xScaleSmart(
                  currentStory.inflection.ybp,
                  p,
                  layout,
                  maxYbp,
                  scaleProfile
                );
                return (
                  <>
                    <clipPath id="regime-pre-clip">
                      <rect
                        x={plotLeft - 10}
                        y={plotTop - 10}
                        width={Math.max(0, ix - plotLeft + 10)}
                        height={plotH + 20}
                      />
                    </clipPath>
                    <clipPath id="regime-post-clip">
                      <rect
                        x={ix}
                        y={plotTop - 10}
                        width={Math.max(0, plotRight - ix + 14)}
                        height={plotH + 20}
                      />
                    </clipPath>
                  </>
                );
              })()}
            </defs>

            {/* Optional Era Bands (off by default per Part D; 3% opacity when enabled in Adjust) */}
            {showEraBands && (
              <g className="era-bands" opacity={logChromeOpacity}>
                {eraBands.map((band) => (
                  <g key={band.id}>
                    <rect
                      x={band.x1}
                      y={plotTop}
                      width={band.width}
                      height={plotH}
                      fill={palette.textPrimary}
                      fillOpacity="0.03"
                    />
                    {band.width >= (isMobile ? 48 : 66) && (
                      <text
                        x={band.x1 + band.width / 2}
                        y={plotBottom - 7}
                        textAnchor="middle"
                        fill={palette.textSecondary}
                        fillOpacity="0.5"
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
            )}

            {/* Calm Horizontal Hairline Grid (fades in 0.4–0.8s with axes, no labels yet) */}
            {timelineFrame.axesOpacity > 0.01 && (
              <g
                className="grid-group"
                data-timeline-el="axes"
                opacity={timelineFrame.axesOpacity}
              >
                {scales.yAxisKind === "log" &&
                  scales.minorGridYs.map((my, idx) => (
                    <g key={`minor-${idx}`}>
                      <line
                        x1={plotLeft}
                        y1={my}
                        x2={plotRight}
                        y2={my}
                        stroke={palette.gridRule}
                        strokeOpacity="0.38"
                        strokeWidth="0.7"
                        strokeDasharray="2,3"
                      />
                      <line
                        x1={plotLeft - 3.5}
                        y1={my}
                        x2={plotLeft}
                        y2={my}
                        stroke={palette.textSecondary}
                        strokeOpacity="0.35"
                        strokeWidth="0.9"
                      />
                    </g>
                  ))}
                {scales.gridLines.map((tk, idx) => (
                  <line
                    key={`grid-${idx}`}
                    x1={plotLeft}
                    y1={tk.y}
                    x2={plotRight}
                    y2={tk.y}
                    stroke={palette.gridRule}
                    strokeWidth="1"
                  />
                ))}
              </g>
            )}

            {/* #8: Plain unit label next to top of Y-axis visible from 0.4s onward */}
            {timelineFrame.axesOpacity > 0.01 && (() => {
              const yUnitLabel = formatPrimaryYAxisUnit(activeTrends, yMode);
              if (!yUnitLabel) return null;
              return (
                <text
                  x={plotLeft}
                  y={Math.max(11, plotTop - 10)}
                  textAnchor="start"
                  fill={palette.textSecondary}
                  fontSize={isMobile ? "9.5" : "10.5"}
                  fontWeight="500"
                  opacity={logChromeOpacity * timelineFrame.axesOpacity}
                  className="font-mono-num"
                  data-testid="y-axis-unit-label"
                >
                  {yUnitLabel}
                </text>
              );
            })()}

            {/* Calm Left Y-Axis Labels (hidden during 0.4–0.8s axes-only fade) */}
            {yMode === "multi" && timelineFrame.axisLabelsOpacity > 0.01 && (
              <g
                className="left-rails"
                opacity={logChromeOpacity * timelineFrame.axisLabelsOpacity}
              >
                {scales.leftRails.slice(0, 1).map((rail) => (
                  <g key={rail.trendId} data-rail-id={rail.trendId}>
                    {rail.ticks.map((tk, idx) => (
                      <text
                        key={`rail-tk-${idx}`}
                        x={plotLeft - 8}
                        y={tk.y + 3.5}
                        textAnchor="end"
                        fill={palette.textSecondary}
                        fontSize={isMobile ? "9.5" : "10.5"}
                        fontWeight="400"
                        className="font-mono-num"
                      >
                        <SvgPowerText text={tk.label} />
                      </text>
                    ))}
                  </g>
                ))}
              </g>
            )}

            {/* Single Shared Left Axis (Growth / Shape only) */}
            {yMode !== "multi" && timelineFrame.axisLabelsOpacity > 0.01 && (
              <g
                className="left-axis"
                opacity={logChromeOpacity * timelineFrame.axisLabelsOpacity}
              >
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

            {/* Optional "Your Lifetime" band only when birth year is active (red Last 100 Years band removed per Part D) */}
            {lifetimeBirthYear && lifetimeBirthYear >= 1900 && (() => {
              const lifeX = Math.max(
                plotLeft,
                xScaleSmart(
                  yearsSinceYear(lifetimeBirthYear),
                  p,
                  layout,
                  maxYbp,
                  scaleProfile
                )
              );
              const lifeW = Math.max(10, xPres - lifeX);
              return (
                <g className="lifetime-band" opacity={logChromeOpacity}>
                  <rect
                    x={lifeX}
                    y={plotTop}
                    width={lifeW}
                    height={plotH}
                    rx={2}
                    fill={palette.accent}
                    fillOpacity="0.06"
                  />
                  <line
                    x1={lifeX}
                    y1={plotTop}
                    x2={lifeX}
                    y2={plotBottom}
                    stroke={palette.accent}
                    strokeWidth="1.2"
                    strokeDasharray="4,3"
                  />
                  <text
                    x={lifeW < 120 ? plotRight - 4 : lifeX + lifeW / 2}
                    y={plotTop + 14}
                    textAnchor={lifeW < 120 ? "end" : "middle"}
                    fill={palette.accent}
                    fontSize={isMobile ? "9" : "10"}
                    fontWeight="600"
                  >
                    Your lifetime ({lifetimeBirthYear}–Today)
                  </text>
                </g>
              );
            })()}

            {/* Calm Editorial X-Axis (baseline fades in 0.4–0.8s; tick labels appear strictly as line reaches x) */}
            {timelineFrame.axesOpacity > 0.01 && (
              <g className="x-axis" opacity={logChromeOpacity * timelineFrame.axesOpacity}>
                <line
                  x1={plotLeft}
                  y1={plotBottom}
                  x2={plotRight}
                  y2={plotBottom}
                  stroke={palette.rule}
                  strokeWidth="1"
                />
                {timelineFrame.axisLabelsOpacity > 0.01 &&
                  computeCalmXAxisTicks({
                    maxYbp,
                    p,
                    layout,
                    keyMomentTick,
                    isMobile,
                    scaleProfile,
                  }).map((tk) => {
                    const tickFrac = Math.max(
                      0,
                      Math.min(1, (tk.x - plotLeft) / Math.max(1, plotW))
                    );
                    if (!isXPositionRevealed(timelineFrame, tickFrac)) {
                      return null;
                    }
                    return (
                      <g key={tk.label} opacity={timelineFrame.axisLabelsOpacity}>
                        <line
                          x1={tk.x}
                          y1={plotBottom}
                          x2={tk.x}
                          y2={plotBottom + 4}
                          stroke={tk.accent ? palette.accent : palette.rule}
                          strokeWidth={tk.accent ? "1.4" : "1"}
                        />
                        <text
                          x={tk.x}
                          y={plotBottom + 18}
                          textAnchor={tk.anchor}
                          fill={tk.accent ? palette.accent : palette.textSecondary}
                          fontSize={isMobile ? "10" : "11"}
                          fontWeight={tk.accent ? "600" : "400"}
                          className="font-mono-num"
                        >
                          {tk.label}
                        </text>
                      </g>
                    );
                  })}
              </g>
            )}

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

            {/* Optional Phase A Vertical Inflection Divider ("Before / After" dashed line) */}
            {currentStory.inflection && logChromeOpacity > 0.5 && (() => {
              const ix = xScaleSmart(
                currentStory.inflection.ybp,
                p,
                layout,
                maxYbp,
                scaleProfile
              );
              const replayHeadX = timelineFrame.mainCurveVisible
                ? plotLeft + timelineFrame.mainDrawProgress * plotW
                : -Infinity;
              if (
                ix <= plotLeft + 12 ||
                ix >= plotRight - 6 ||
                !timelineFrame.keyMomentReached ||
                replayHeadX < ix - 2
              ) {
                return null;
              }
              const placeLeft = ix > plotLeft + plotW * 0.48;
              const nearRightEdge = ix > plotRight - plotW * 0.25;
              return (
                <g className="inflection-divider" opacity={logChromeOpacity}>
                  <line
                    x1={ix}
                    y1={plotTop + 2}
                    x2={ix}
                    y2={plotBottom}
                    stroke={palette.textSecondary}
                    strokeOpacity="0.48"
                    strokeWidth="1.2"
                    strokeDasharray="4,4"
                  />
                  <text
                    x={placeLeft ? ix - 8 : ix + 8}
                    y={nearRightEdge ? plotTop + 32 : plotTop + 14}
                    textAnchor={placeLeft ? "end" : "start"}
                    fill={palette.textSecondary}
                    stroke={palette.bg}
                    strokeWidth="3"
                    paintOrder="stroke"
                    fontSize={isMobile ? "9.5" : "11"}
                    className="font-editorial italic"
                  >
                    {currentStory.inflection.label}
                  </text>
                </g>
              );
            })()}

            {/* Clipped Calm Editorial Curves (Phase 17 Part D: main 0.8–3.2s, secondary 3.4–4.0s) */}
            <g>
              {seriesPaths.map(({ trend, d, pts }, seriesIdx) => {
                const isMain = seriesIdx === 0;
                const isVisible = isMain
                  ? timelineFrame.mainCurveVisible && timelineFrame.mainDrawProgress > 0
                  : timelineFrame.secondaryVisible && timelineFrame.secondaryDrawProgress > 0;
                if (!isVisible) return null;

                const seriesColor = getCalmSeriesColor(seriesIdx, currentStory.theme);
                const isDimmed =
                  hoveredPoint !== null && hoveredPoint.trendId !== trend.id;
                const useAreaFill =
                  isMain &&
                  (Boolean(currentStory.showAreaFill) ||
                    currentStory.theme === "dark") &&
                  pts.length >= 2;
                const areaD = useAreaFill
                  ? `${d} L ${pts[pts.length - 1].x.toFixed(2)} ${plotBottom.toFixed(2)} L ${pts[0].x.toFixed(2)} ${plotBottom.toFixed(2)} Z`
                  : "";
                const useRegimeSplit =
                  isMain && Boolean(currentStory.inflection?.shiftRegimeColor);

                return (
                  <g
                    key={`${trend.id}-${currentStory.id}-${replayNonce}`}
                    data-trend-id={trend.id}
                    data-timeline-el={isMain ? "main_curve" : "secondary_curve"}
                    clipPath={isMain ? "url(#main-plot-clip)" : "url(#secondary-plot-clip)"}
                    opacity={isDimmed ? 0.35 : 1}
                  >
                    {useAreaFill && (
                      <path
                        d={areaD}
                        fill="url(#primary-area-grad)"
                      />
                    )}
                    {useRegimeSplit ? (
                      <>
                        <path
                          d={d}
                          fill="none"
                          stroke={palette.preInflectionCurve}
                          strokeWidth="2.6"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          clipPath="url(#regime-pre-clip)"
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={seriesColor}
                          strokeWidth="2.7"
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          clipPath="url(#regime-post-clip)"
                        />
                      </>
                    ) : (
                      <path
                        d={d}
                        fill="none"
                        stroke={seriesColor}
                        strokeWidth={isMain ? "2.6" : "1.7"}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    )}
                    {pts.map((pt) => {
                      if (pt.pt.yearsBeforePresent > maxYbp * 1.001) return null;
                      const isActive =
                        hover?.trendId === trend.id &&
                        hover?.pointIndex === pt.pointIndex;
                      if (!isActive) return null;
                      return (
                        <circle
                          key={`${trend.id}::${pt.pointIndex}`}
                          cx={pt.x}
                          cy={pt.y}
                          r={4.5}
                          fill={seriesColor}
                          stroke={palette.bg}
                          strokeWidth="1.5"
                        />
                      );
                    })}
                  </g>
                );
              })}
            </g>

            {/* Phase A: Multi-Milestone Vertical/Angled Leader Stems OR Canonical Single Key-Moment Callout (strictly causal) */}
            {showMilestoneStems && primaryMilestoneStems.length > 0 && logChromeOpacity > 0.6 ? (
              <g
                className="milestone-stems"
                pointerEvents="none"
                opacity={logChromeOpacity}
              >
                {primaryMilestoneStems.map((st, idx) => {
                  const stFrac = Math.max(
                    0,
                    Math.min(1, (st.px - plotLeft) / Math.max(1, plotW))
                  );
                  if (!isXPositionRevealed(timelineFrame, stFrac)) return null;
                  const dotColor =
                    currentStory.inflection?.shiftRegimeColor && !st.isPostInflection
                      ? palette.preInflectionCurve
                      : palette.accent;
                  return (
                    <g key={`stem-${currentStory.id}-${idx}`}>
                      <line
                        x1={st.px}
                        y1={st.py}
                        x2={st.stemEndX}
                        y2={st.stemEndY}
                        stroke={palette.textSecondary}
                        strokeOpacity="0.58"
                        strokeWidth="1"
                      />
                      <circle
                        cx={st.px}
                        cy={st.py}
                        r={3.8}
                        fill={dotColor}
                        stroke={palette.bg}
                        strokeWidth="1.4"
                      />
                      <text
                        x={st.labelX}
                        y={st.labelY}
                        textAnchor={st.anchor}
                        fill={palette.textPrimary}
                        stroke={palette.bg}
                        strokeWidth="3.2"
                        paintOrder="stroke"
                        fontSize={isMobile ? "9.6" : "11"}
                        fontWeight="500"
                      >
                        {st.label}
                      </text>
                    </g>
                  );
                })}
              </g>
            ) : (
              primaryKeyAnnotation &&
              timelineFrame.keyMomentReached &&
              logChromeOpacity > 0.6 && (
                <g
                  className="milestone-callouts"
                  pointerEvents="none"
                  opacity={logChromeOpacity}
                >
                  {timelineFrame.keyMomentDotScale > 0.01 && (
                    <circle
                      data-timeline-el="key_moment_dot"
                      cx={primaryKeyAnnotation.px}
                      cy={primaryKeyAnnotation.py}
                      r={4.2 * timelineFrame.keyMomentDotScale}
                      fill={palette.accent}
                    />
                  )}
                  {timelineFrame.keyMomentLabelOpacity > 0.01 && (
                    <g
                      data-timeline-el="key_moment_label"
                      opacity={timelineFrame.keyMomentLabelOpacity}
                    >
                      <line
                        x1={primaryKeyAnnotation.lineStartX}
                        y1={primaryKeyAnnotation.lineStartY}
                        x2={primaryKeyAnnotation.lineEndX}
                        y2={primaryKeyAnnotation.lineEndY}
                        stroke={palette.textSecondary}
                        strokeWidth="1"
                      />
                      <text
                        x={primaryKeyAnnotation.textX}
                        y={primaryKeyAnnotation.titleY}
                        textAnchor={primaryKeyAnnotation.anchor}
                        fill={palette.textPrimary}
                        stroke={palette.bg}
                        strokeWidth="3.5"
                        paintOrder="stroke"
                        fontSize={isMobile ? "10.5" : "11.5"}
                        fontWeight="600"
                      >
                        {primaryKeyAnnotation.timeLabel}
                      </text>
                      {primaryKeyAnnotation.milestoneLines.map((line, lineIdx) => (
                        <text
                          key={`key-ms-line-${lineIdx}`}
                          x={primaryKeyAnnotation.textX}
                          y={
                            primaryKeyAnnotation.subY +
                            lineIdx * primaryKeyAnnotation.subLineHeight
                          }
                          textAnchor={primaryKeyAnnotation.anchor}
                          fill={palette.textSecondary}
                          stroke={palette.bg}
                          strokeWidth="3.5"
                          paintOrder="stroke"
                          fontSize={isMobile ? "9.8" : "10.8"}
                        >
                          {line}
                        </text>
                      ))}
                    </g>
                  )}
                </g>
              )
            )}

            {/* Phase 17.1 (#7): Year pill + live tip dot tracking the actual drawing tip (tipX, tipY) */}
            {timelineFrame.tipYearLabel && (() => {
              const label = timelineFrame.tipYearLabel;
              const pillW = Math.max(58, label.length * 7.2 + 18);
              const pillH = 22;
              const rawX = plotLeft + timelineFrame.tipXFrac * plotW;
              const primaryPts = seriesPaths[0]?.pts ?? [];
              const tipY = interpolateCurveYAtX(primaryPts, rawX) ?? plotTop + plotH * 0.5;
              const clampedTipX = Math.max(plotLeft, Math.min(plotRight, rawX));
              const clampedTipY = Math.max(plotTop, Math.min(plotBottom, tipY));
              const pillX = Math.max(
                plotLeft + 4,
                Math.min(plotRight - pillW - 4, clampedTipX - pillW / 2)
              );
              const preferAboveY = clampedTipY - pillH - 10;
              const pillY =
                preferAboveY >= plotTop + 2
                  ? preferAboveY
                  : Math.min(plotBottom - pillH - 4, clampedTipY + 12);
              return (
                <g pointerEvents="none" data-timeline-el="tip_year" data-tip-y={Math.round(pillY)}>
                  <circle
                    cx={clampedTipX}
                    cy={clampedTipY}
                    r={4}
                    fill={palette.accent}
                    stroke={palette.surface}
                    strokeWidth="1.5"
                  />
                  <rect
                    x={pillX}
                    y={pillY}
                    width={pillW}
                    height={pillH}
                    rx={11}
                    fill={palette.surface}
                    stroke={palette.accent}
                    strokeWidth="1.2"
                  />
                  <text
                    x={pillX + pillW / 2}
                    y={pillY + 14.5}
                    textAnchor="middle"
                    fill={palette.accent}
                    fontSize="10.5"
                    fontWeight="700"
                    className="font-mono-num"
                  >
                    {label}
                  </text>
                </g>
              );
            })()}

            {/* Direct Inline Right-Edge Endpoint Values + Gentle Breathing Pulse Ring (3.2–6.0s) */}
            {timelineFrame.mainEndDotVisible && (
              <g className="endpoint-badges" opacity={logChromeOpacity}>
                {seriesPaths.map(({ trend, pts }, seriesIdx) => {
                  const isMain = seriesIdx === 0;
                  if (!isMain && !timelineFrame.secondaryEndValueVisible) return null;
                  const latest = pts[pts.length - 1];
                  if (!latest) return null;
                  const relaxed = inlineEndpointLayout.find(
                    (e) => e.trendId === trend.id
                  );
                  const labelX = relaxed?.x ?? plotRight;
                  const labelY = relaxed?.y ?? Math.max(plotTop - 4, latest.y - 10);
                  const labelAnchor = relaxed?.anchor ?? "end";
                  const seriesColor = isMain ? palette.accent : palette.textSecondary;
                  const labelText = isMain
                    ? formatAnimatedEndValue({
                        trend,
                        yMode,
                        progress: timelineFrame.mainEndValueProgress,
                      })
                    : yMode === "relative"
                      ? formatGrowthMultiplier(
                          trend.points[0].value,
                          trend.points[trend.points.length - 1].value
                        )
                      : isMobile && labelAnchor === "start"
                        ? formatCompactEndpoint(latest.pt.value, trend.shortUnit)
                        : formatValueHuman(latest.pt.value, trend.shortUnit);
                  return (
                    <g key={`inline-end-${trend.id}`}>
                      {isMain && (
                        <>
                          {timelineFrame.endDotPulse > 0.01 && (
                            <circle
                              data-timeline-el="end_dot_pulse"
                              cx={latest.x}
                              cy={latest.y}
                              r={6 + timelineFrame.endDotPulse * 5}
                              fill={palette.accent}
                              fillOpacity={0.12 + timelineFrame.endDotPulse * 0.22}
                            />
                          )}
                          <circle
                            data-timeline-el="main_end_dot"
                            cx={latest.x}
                            cy={latest.y}
                            r={3.8}
                            fill={palette.accent}
                            stroke={palette.bg}
                            strokeWidth="1.4"
                          />
                        </>
                      )}
                      <text
                        data-timeline-el={isMain ? "main_end_value" : "secondary_end_value"}
                        x={labelX}
                        y={labelY}
                        textAnchor={labelAnchor}
                        fill={seriesColor}
                        stroke={palette.bg}
                        strokeWidth="4"
                        paintOrder="stroke"
                        fontSize={isMobile ? "10" : "11"}
                        fontWeight={isMain ? "600" : "500"}
                        className="font-mono-num"
                      >
                        <SvgPowerText text={labelText} />
                      </text>
                    </g>
                  );
                })}
              </g>
            )}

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
                if (Date.now() - lastSwipeAtRef.current < 350) return;
                if (introPhase !== "idle") {
                  skipIntro();
                  return;
                }
                setTapPaused((prev) => !prev);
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
                if (e.touches.length > 0) {
                  pickPointAtClientCoords(
                    e.touches[0].clientX,
                    e.touches[0].clientY
                  );
                }
              }}
              onTouchMove={(e) => {
                if (e.touches.length > 0) {
                  pickPointAtClientCoords(
                    e.touches[0].clientX,
                    e.touches[0].clientY
                  );
                }
              }}
            />
          </svg>
          </>
        )}

        {/* WP2: Final Carousel Slide Overlay in calm editorial light theme */}
        {createSlideActive && !isEmbed && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[var(--hc-surface)]/95 backdrop-blur-xs rounded-xl border border-[var(--hc-rule)] p-6 text-center space-y-3">
            <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--hc-accent)]">
              Your turn
            </span>
            <h3 className="font-editorial text-xl sm:text-2xl font-medium text-[var(--hc-text)]">
              Make your own curve
            </h3>
            <p className="text-xs sm:text-sm text-[var(--hc-text-secondary)] max-w-md">
              Combine any two datasets or ask AI to research any historical trend across time — then share your custom card.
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
                  className="ui-btn px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--hc-accent)] text-white hover:opacity-95 cursor-pointer"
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
                  className="ui-btn px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
                >
                  🎲 Surprise me
                </button>
              )}
              <button
                type="button"
                onClick={() => setCreateSlideActive(false)}
                className="ui-btn px-3 py-2 rounded-xl text-xs text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
              >
                Back to chart
              </button>
            </div>
          </div>
        )}

        {/* Empty State Overlay */}
        {activeTrends.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[var(--hc-surface)]/95 rounded-xl p-6 text-center border border-[var(--hc-rule)]">
            <p className="text-sm font-semibold text-[var(--hc-text)]">
              No datasets selected
            </p>
            <p className="text-xs text-[var(--hc-text-secondary)] mt-1">
              Plot a dataset from the library or type any concept to create one with AI.
            </p>
          </div>
        )}

        {/* Floating Tooltip Card (Desktop pointer only; touch/mobile uses bottom sheet below) */}
        <div
          ref={tooltipRef}
          className={`tooltip-card absolute z-30 top-0 left-0 w-72 sm:w-80 bg-[var(--hc-surface)]/98 text-[var(--hc-text)] backdrop-blur-md border border-[var(--hc-rule)] rounded-2xl shadow-xl p-3.5 text-left ${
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
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--hc-text-secondary)] truncate">
                      {hoveredPoint.trend.name}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[var(--hc-text)] leading-tight mt-0.5">
                    {hoveredPoint.pt.era || hoveredPoint.pt.timeLabel}
                  </div>
                </div>
                <span className="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded-full bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] shrink-0">
                  {hoveredPoint.pt.timeLabel}
                </span>
              </div>

              <div className="text-xs font-medium text-[var(--hc-text)] mb-2.5 pb-2 border-b border-[var(--hc-rule)]">
                <span className="text-[var(--hc-text-secondary)] font-normal">Milestone:</span>
                <span className="ml-1">{hoveredPoint.pt.milestone}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 mb-2.5">
                <div className="bg-[var(--hc-subtle)] rounded-xl p-2 border border-[var(--hc-rule)]">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--hc-text-secondary)]">
                    Exact Value
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-[var(--hc-text)] mt-0.5 font-mono-num">
                    {formatValueHuman(
                      hoveredPoint.pt.value,
                      hoveredPoint.trend.shortUnit
                    )}
                  </div>
                  <div className="text-[10px] text-[var(--hc-text-secondary)] font-mono-num">
                    {formatValueSci(
                      hoveredPoint.pt.value,
                      hoveredPoint.trend.unit
                    )}
                  </div>
                </div>
                <div className="bg-[var(--hc-subtle)] rounded-xl p-2 border border-[var(--hc-rule)]">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--hc-text-secondary)]">
                    Logarithmic Scale
                  </div>
                  <div className="text-xs font-bold text-[var(--hc-text)] mt-0.5 font-mono-num">
                    {tooltipStats.logText}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--hc-accent)] font-mono-num">
                    {tooltipStats.oomText}
                  </div>
                </div>
              </div>

              {hoveredPoint.pt.note && (
                <div className="text-xs text-[var(--hc-text-secondary)] leading-relaxed">
                  <span className="font-medium text-[var(--hc-text)]">Context:</span>{" "}
                  <span>{hoveredPoint.pt.note}</span>
                </div>
              )}

              {hoveredPoint.trend.sources &&
                hoveredPoint.trend.sources.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-[var(--hc-rule)] text-[10px] text-[var(--hc-accent)] flex items-center gap-1 flex-wrap">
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

      {/* WP2: Non-overlapping calm intro caption placed BELOW the chart plot area (gated behind FEATURES.moreSheet) */}
      {FEATURES.moreSheet && introPhase !== "idle" && activeTrends.length > 0 && (
        <div className="mt-2 px-3 py-1.5 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] flex items-center justify-between gap-2 text-xs text-[var(--hc-text)]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor:
                  introPhase === "linear_hold" ? "#C2410C" : "#1F7A4D",
              }}
            />
            <span className="font-medium truncate">
              {introPhase === "linear_hold"
                ? "On a normal chart, 99.9% of history is flat."
                : "On Humanity Curve, every era gets room."}
            </span>
          </div>
          <button
            type="button"
            onClick={skipIntro}
            className="text-[11px] font-semibold text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Plain Editorial Legend: one short line per curve (fades in at 4.0s per Part D) */}
      <div
        className="mt-2.5 space-y-1 text-[13px] text-[var(--hc-text)] transition-opacity duration-150"
        style={{ opacity: timelineFrame.legendOpacity }}
        data-timeline-el={timelineFrame.legendOpacity > 0.01 ? "legend" : undefined}
      >
        {activeTrends.map((t, idx) => {
          const mult = formatGrowthMultiplier(
            t.points[0].value,
            t.points[t.points.length - 1].value
          );
          const lineColor = getCalmSeriesColor(idx, currentStory.theme);
          const showLegendActions =
            FEATURES.legendControls && !currentStory.presetId && !isEmbed && !isClassroom;
          return (
            <div key={t.id} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-4 h-[2.5px] rounded-full shrink-0"
                  style={{ backgroundColor: lineColor }}
                  aria-hidden="true"
                />
                <span className="font-medium text-[var(--hc-text)] truncate">{t.name}</span>
                <span className="font-mono-num text-xs text-[var(--hc-text-secondary)] shrink-0">
                  {mult}
                </span>
                {showLegendActions && idx === 0 && activeTrends.length > 1 && (
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--hc-accent)] shrink-0">
                    Main
                  </span>
                )}
              </div>
              {showLegendActions && activeTrends.length > 1 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {idx > 0 && onPromoteHero && (
                    <button
                      type="button"
                      onClick={() => {
                        onPromoteHero(t.id);
                        showToast(`Made ${t.name} the main curve`);
                      }}
                      className="px-2 py-0.5 rounded-full text-[10px] font-medium border border-[var(--hc-rule)] text-[var(--hc-text-secondary)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] cursor-pointer"
                      title={`Make ${t.name} the main orange curve`}
                    >
                      Make main
                    </button>
                  )}
                  {onRemoveTrend && (
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveTrend(t.id);
                        showToast(`Removed ${t.name}`);
                      }}
                      aria-label={`Remove ${t.name} from card`}
                      title={`Remove ${t.name}`}
                      className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--hc-text-secondary)] hover:text-rose-600 hover:bg-[var(--hc-subtle)] text-sm font-bold cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
          </div>
        </div>

        {/* Right column on desktop (~40%, vertically centred) when AI editor is closed; collapses to crisp left-column stack while editing */}
        <div
          className={
            !isEmbed && !isClassroom && !externalSheetOpen
              ? "contents lg:flex lg:flex-col lg:justify-center lg:col-start-2 lg:min-w-0 lg:space-y-4"
              : "contents"
          }
        >
          {/* Minimal Editorial Headline (order-2 above chart on mobile; top of right column on desktop) */}
          <div className="order-2 mb-2 sm:mb-3 lg:mb-0 min-w-0">
            {FEATURES.curveOfTheWeekBadge && !isClassroom && (
              <div className="mb-1 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--hc-accent)]">
                    {storyCategoryLabel}
                  </span>
                  {curveOfTheWeek && activeStory?.id === curveOfTheWeek.id && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--hc-subtle)] text-[var(--hc-text)] border border-[var(--hc-rule)]">
                      Curve of the Week
                    </span>
                  )}
                  {isStoryNew(activeStory) && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--hc-accent)]/10 text-[var(--hc-accent)] border border-[var(--hc-accent)]/30">
                      New
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Legacy Hero Take Quote (hidden behind FEATURES.communityTakes) */}
            {FEATURES.communityTakes && !isClassroom && !isEmbed && heroTake && !editingHeader && (
              <button
                type="button"
                data-first-screen-action="hero-take"
                onClick={() => {
                  markFirstInteraction("hero_take_tap");
                  document
                    .getElementById("takes-section")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className="w-full text-left px-3 py-1.5 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] hover:border-[var(--hc-accent)] transition-colors cursor-pointer"
                title="Jump to takes on this curve"
              >
                <p className="font-editorial italic text-[14px] sm:text-[15px] text-[var(--hc-text)] leading-snug line-clamp-2">
                  &ldquo;{heroTake.text}&rdquo;
                </p>
                <div className="text-[11px] text-[var(--hc-text-secondary)] mt-0.5 truncate">
                  — {heroTake.authorName}
                  {heroTake.authorHandle ? ` @${heroTake.authorHandle}` : ""}
                </div>
              </button>
            )}

            {FEATURES.inlineHeaderEdit && editingHeader && !isClassroom && !isEmbed ? (
              <div className="p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] space-y-2">
                <textarea
                  rows={2}
                  value={chartHook}
                  onChange={(e) => onChangeHook(e.target.value)}
                  placeholder="Write a punchy editorial hook..."
                  className="w-full px-3 py-2 rounded-lg bg-[var(--hc-surface)] border border-[var(--hc-rule)] font-editorial text-lg font-medium text-[var(--hc-text)] focus:outline-none focus:border-[var(--hc-accent)] resize-none"
                  aria-label="Edit chart hook"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingHeader(false)}
                    className="ui-btn px-3 py-1 rounded-lg text-[11px] font-semibold bg-[var(--hc-accent)] text-white cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <h2
                  data-timeline-el={
                    timelineFrame.visibleElements.includes("headline") ? "headline" : undefined
                  }
                  className={
                    isClassroom
                      ? `font-editorial text-3xl sm:text-4xl font-medium text-[var(--hc-text)] leading-[1.14] tracking-tight${currentStory.personalHeadline ? " italic" : ""}`
                      : `font-editorial text-[26px] sm:text-[32px] lg:text-[36px] font-medium text-[var(--hc-text)] leading-[1.14] tracking-tight${currentStory.personalHeadline ? " italic" : ""}`
                  }
                >
                  {timelineFrame.headlineWords.map((w, idx) => (
                    <span key={`${currentStory.id}-hw-${idx}`}>
                      <span style={{ opacity: w.opacity }}>{w.text}</span>
                      {idx < timelineFrame.headlineWords.length - 1 ? " " : ""}
                    </span>
                  ))}
                </h2>
                {currentStory.personalHeadline && (
                  <p
                    data-testid="personal-headline-author"
                    className="mt-1.5 text-[13px] font-medium text-[var(--hc-text-secondary)]"
                  >
                    — {currentStory.headlineAuthor || "Reader's take"}
                  </p>
                )}
              </div>
            )}
          </div>

      {/* Phase 17 Part A: Source line + Two primary buttons ("✦ Edit with AI" · "Share") + "Next →" */}
      {!isEmbed && !isClassroom && activeTrends.length > 0 && (
        <div className="order-4 mt-3 lg:mt-0 space-y-3">
          {/* Small source line: "✓ Data-checked · Sources" or "Unverified data · Sources" (fades in at 4.0s) */}
          <div
            className="flex items-center gap-1.5 text-[13px] text-[var(--hc-text-secondary)] transition-opacity duration-150"
            style={{ opacity: timelineFrame.sourceLineOpacity }}
            data-timeline-el={timelineFrame.sourceLineOpacity > 0.01 ? "source_line" : undefined}
          >
            {hasPendingUnverified ? (
              <span className="font-medium text-[var(--hc-accent)]">
                Unverified data
              </span>
            ) : (
              <span className="font-medium text-[#1F7A4D]">
                <span aria-hidden="true">✓</span> Data-checked
              </span>
            )}
            <span aria-hidden="true">·</span>
            <button
              type="button"
              data-first-screen-action="sources"
              onClick={() => {
                markFirstInteraction("sources_sheet");
                setSourcesOpen(true);
              }}
              className="underline underline-offset-2 hover:text-[var(--hc-text)] cursor-pointer"
            >
              Sources
            </button>
          </div>

          {/* Legacy 1-Tap AI Suggestions (hidden behind FEATURES.oneTapAiChips) */}
          {FEATURES.oneTapAiChips && oneTapSuggestions.length > 0 && onApplyCardPatch && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--hc-text-secondary)]">
                  ✦ Improve in one tap
                </span>
                {canUndo && onUndo && (
                  <button
                    type="button"
                    onClick={() => {
                      onUndo();
                      showToast(lastUndoLabel ? `Undid: ${lastUndoLabel}` : "Undid last change");
                    }}
                    className="text-[11px] font-semibold text-[var(--hc-accent)] hover:underline cursor-pointer"
                  >
                    ↶ Undo{lastUndoLabel ? ` (${lastUndoLabel})` : ""}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {oneTapSuggestions.map((sug) => (
                  <button
                    key={sug.id}
                    type="button"
                    data-first-screen-action="ai-suggestion"
                    onClick={() => {
                      markFirstInteraction("ai_suggestion_tap");
                      onApplyCardPatch(sug.patch, sug.summary);
                      if (sug.kind === "hook") {
                        setHookCycleIndex((n) => n + 1);
                      }
                      showToast(sug.summary);
                    }}
                    className="ui-btn px-3 py-1.5 rounded-full border border-[var(--hc-rule)] bg-[var(--hc-subtle)] hover:border-[var(--hc-accent)] hover:text-[var(--hc-accent)] text-xs font-medium text-[var(--hc-text)] cursor-pointer transition-colors"
                  >
                    {sug.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Two Primary Buttons: "✦ Edit with AI" (primary) · "Share" (hidden on desktop while split-screen AI editor is open) */}
          <div className={`grid grid-cols-[1.5fr_1fr] gap-2.5${externalSheetOpen ? " lg:hidden" : ""}`}>
            <button
              type="button"
              data-first-screen-action="edit-ai"
              onClick={() => {
                markFirstInteraction("edit_with_ai");
                if (onOpenExplorer) onOpenExplorer("edit_card");
                else setChatOpen(true);
              }}
              className="ui-btn min-h-[46px] px-4 py-2.5 rounded-xl bg-[var(--hc-accent)] hover:opacity-95 text-white text-[15px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span aria-hidden="true">✦</span>
              <span>Edit with AI</span>
            </button>
            <button
              type="button"
              data-first-screen-action="share"
              onClick={() => {
                markFirstInteraction("share");
                if (!FEATURES.moreSheet || (typeof window !== "undefined" && window.innerWidth < 768)) {
                  openMobileShareSheet();
                } else {
                  openShareStudio();
                }
              }}
              className="ui-btn min-h-[46px] px-4 py-2.5 rounded-xl border border-[var(--hc-text)] bg-[var(--hc-surface)] text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] text-[15px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>Share</span>
            </button>
          </div>

          {/* Navigation row: Next → on mobile (swipe right goes back); quiet desktop-only ← button alongside Next → */}
          <div className={`flex items-center justify-between gap-2 pt-0.5${externalSheetOpen ? " lg:hidden" : ""}`}>
            <div className="flex items-center gap-3">
              {carouselIndex > 0 && (
                <button
                  type="button"
                  data-desktop-only-nav="prev"
                  aria-label="Previous card"
                  title="Previous card"
                  onClick={() => {
                    const prevIdx =
                      (carouselIndex - 1 + Math.max(1, carouselPresets.length)) %
                      Math.max(1, carouselPresets.length);
                    handleSelectCarouselIndex(prevIdx, "manual");
                  }}
                  className="hidden lg:inline-flex ui-btn min-h-[40px] px-2 py-1.5 rounded-xl text-[14px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] items-center gap-1 cursor-pointer"
                >
                  <span aria-hidden="true">←</span>
                </button>
              )}
              <button
                type="button"
                data-first-screen-action="next-story"
                onClick={() => {
                  const nextIdx = (carouselIndex + 1) % Math.max(1, carouselPresets.length);
                  handleSelectCarouselIndex(nextIdx, "manual");
                }}
                className="ui-btn min-h-[40px] px-1 py-1.5 rounded-xl text-[14px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Next</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
            {FEATURES.moreSheet && (
              <button
                type="button"
                data-first-screen-action="more"
                onClick={() => {
                  markFirstInteraction("more_menu");
                  setMoreMenuOpen(true);
                }}
                className="ui-btn min-h-[40px] px-3 py-1.5 rounded-xl text-[13px] font-medium text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] inline-flex items-center gap-1 cursor-pointer"
                aria-haspopup="dialog"
              >
                <span>More</span>
                <span aria-hidden="true">···</span>
              </button>
            )}
          </div>

          {/* Legacy Community Takes List (hidden behind FEATURES.communityTakes) */}
          {FEATURES.communityTakes && visibleCardTakes.length > 0 && (
            <div id="takes-section" className="pt-2 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
                <span className="font-semibold text-[var(--hc-text)]">
                  {visibleCardTakes.length} {visibleCardTakes.length === 1 ? "take" : "takes"} on this curve
                </span>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      markFirstInteraction("take_open");
                      setChatOpen(true);
                    }}
                    className="font-semibold text-[var(--hc-accent)] hover:underline cursor-pointer"
                  >
                    + Add your take
                  </button>
                  {opposingTakesPair && (
                    <button
                      type="button"
                      onClick={() => {
                        markFirstInteraction("two_takes_split");
                        setShareTargetTake(null);
                        setSplitTargetPair(opposingTakesPair);
                        setTakeModalMode("take");
                        setTakeModalOpen(true);
                      }}
                      className="px-2 py-0.5 rounded-full border border-[var(--hc-rule)] bg-[var(--hc-surface)] hover:border-[var(--hc-accent)] text-[11px] font-semibold text-[var(--hc-accent)] cursor-pointer"
                    >
                      Two takes
                    </button>
                  )}
                  <span className="text-[11px] text-[var(--hc-text-secondary)]">
                    Takes are their authors&apos; own.
                  </span>
                </div>
              </div>
              {orderedCardTakes.slice(0, 4).map((tk) => {
                const isSharedHighlight = sharedTakeIdFromUrl === tk.id;
                return (
                <div
                  key={tk.id}
                  className={
                    isSharedHighlight
                      ? "p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-accent)] space-y-1.5"
                      : "p-3 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)] space-y-1.5"
                  }
                >
                  {isSharedHighlight && (
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--hc-accent)]">
                      Shared take
                    </div>
                  )}
                  <p className="font-editorial italic text-[15px] text-[var(--hc-text)] leading-snug">
                    &ldquo;{tk.text}&rdquo;
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-[var(--hc-text-secondary)]">
                    <span>
                      — {tk.authorName}
                      {tk.authorHandle ? ` @${tk.authorHandle}` : ""}
                      {tk.dataChecked && (
                        <span className="ml-1.5 text-[#1F7A4D] font-semibold">✓ Data-checked</span>
                      )}
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => void handleLikeTake(tk.id)}
                        className="hover:text-[var(--hc-text)] cursor-pointer font-mono-num"
                      >
                        ▲ {tk.likes}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShareTargetTake(tk);
                          setTakeModalMode("take");
                          setTakeModalOpen(true);
                        }}
                        className="font-semibold text-[var(--hc-accent)] hover:underline cursor-pointer"
                      >
                        Share
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReportTake(tk.id)}
                        className="hover:text-rose-600 cursor-pointer"
                      >
                        Report
                      </button>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          )}

          {/* WP16.2: Curve of the Week takes (hidden behind FEATURES.communityTakes) */}
          {FEATURES.communityTakes && curveOfTheWeek && weekTopCommunityTake && (
            <section
              aria-label="Curve of the Week"
              className="mt-3 pt-3 border-t border-[var(--hc-rule)] space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--hc-accent)]">
                  Curve of the Week · {curveOfTheWeek.shortLabel}
                </span>
                {activeStory?.id !== curveOfTheWeek.id && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveFeaturedTakeId(null);
                      onSelectStory(curveOfTheWeek);
                    }}
                    className="text-[11px] font-semibold text-[var(--hc-accent)] hover:underline cursor-pointer"
                  >
                    Open curve →
                  </button>
                )}
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--hc-surface)] border border-[var(--hc-rule)]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)] mb-0.5">
                  Top community take this week
                </div>
                <p className="font-editorial italic text-[13px] text-[var(--hc-text)] leading-snug">
                  &ldquo;{weekTopCommunityTake.text}&rdquo;
                </p>
                <div className="text-[11px] text-[var(--hc-text-secondary)] mt-1">
                  — {weekTopCommunityTake.authorName}
                  {weekTopCommunityTake.authorHandle
                    ? ` @${weekTopCommunityTake.authorHandle}`
                    : ""}
                </div>
              </div>
            </section>
          )}

          {/* WP14.3: Play, Make your own, Adjust, and Suggest improvement live under the calm "More" sheet */}
        </div>
      )}
        </div>
      </div>

      {/* WP15.1: Chat with the card */}
      <CardChat
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        story={currentStory}
        activeTrends={activeTrends}
        allTrends={allTrends}
        keyYearLabel={keyMomentTick?.label ?? null}
        onConfirmTake={({ text, stance }) => {
          setChatOpen(false);
          setShareTargetTake(null);
          setSplitTargetPair(null);
          setTakeModalMode("take");
          setTakeDraftText(text);
          setTakeInitialStance(stance ?? "neutral");
          setTakeModalOpen(true);
        }}
        onConfirmFix={({ kind, suggestion, sourceUrl }) => {
          setChatOpen(false);
          setShareTargetTake(null);
          setSplitTargetPair(null);
          setTakeModalMode("improve");
          setImpInitialKind(kind);
          setImpInitialText(suggestion);
          setImpInitialSource(sourceUrl || "");
          setTakeModalOpen(true);
        }}
        onConfirmCompare={(datasetName) => {
          setChatOpen(false);
          const q = datasetName.trim().toLowerCase();
          const matched = allTrends.find(
            (t) =>
              t.name.toLowerCase() === q ||
              t.name.toLowerCase().includes(q) ||
              q.includes(t.name.toLowerCase()) ||
              t.id.replace(/_/g, " ") === q
          );
          if (matched) {
            onCompareWithTrend(matched.id);
            showToast(`Added ${matched.name} to compare`);
            return;
          }
          if (onQuickEditPrompt) {
            onQuickEditPrompt(`Add ${datasetName}`);
          } else if (onOpenExplorer) {
            onOpenExplorer("edit_card");
          } else {
            handleOpenRemix();
          }
        }}
      />

      {/* WP14.4 + WP15.4: One-tap Sources Sheet */}
      <SourcesSheet
        open={sourcesOpen}
        onClose={() => setSourcesOpen(false)}
        activeTrends={activeTrends}
        factLine={currentStory.factLine}
        hasPendingDataset={hasPendingUnverified}
        improvedByNames={improvedBy}
      />

      {/* WP14.3: Calm "More" Sheet (Play, Make your own, Adjust, Suggest an improvement) */}
      {moreMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end md:items-center md:justify-center md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="More options"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreMenuOpen(false);
          }}
        >
          <div className="w-full max-w-md bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-t-3xl md:rounded-2xl shadow-2xl px-5 pt-3 pb-6 space-y-2">
            <div className="flex flex-col items-center gap-2">
              <span className="w-10 h-1 rounded-full bg-[var(--hc-rule)] md:hidden" aria-hidden="true" />
              <div className="w-full flex items-center justify-between">
                <h3 className="text-[16px] font-semibold text-[var(--hc-text)]">More</h3>
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen(false)}
                  className="ui-btn w-9 h-9 rounded-xl text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] flex items-center justify-center cursor-pointer"
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="divide-y divide-[var(--hc-rule)]">
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  markFirstInteraction("play_menu");
                  setPlayMenuOpen(true);
                }}
                className="w-full text-left py-3 flex items-center justify-between gap-3 hover:text-[var(--hc-accent)] cursor-pointer"
              >
                <div>
                  <div className="text-[14px] font-semibold">Play</div>
                  <div className="text-[12px] text-[var(--hc-text-secondary)]">
                    Why log?, Your lifetime, Guess the curve, Scroll history
                  </div>
                </div>
                <span className="text-[var(--hc-text-secondary)]">→</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  markFirstInteraction("edit_with_ai");
                  if (onOpenExplorer) onOpenExplorer("edit_card");
                  else handleOpenRemix();
                }}
                className="w-full text-left py-3 flex items-center justify-between gap-3 hover:text-[var(--hc-accent)] cursor-pointer"
              >
                <div>
                  <div className="text-[14px] font-semibold">Edit this card with AI</div>
                  <div className="text-[12px] text-[var(--hc-text-secondary)]">
                    Remove or add curves, change main line, or sharpen the title
                  </div>
                </div>
                <span className="text-[var(--hc-text-secondary)]">→</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  markFirstInteraction("make_your_own");
                  if (onOpenExplorer) onOpenExplorer("new_card");
                  else handleOpenRemix();
                }}
                className="w-full text-left py-3 flex items-center justify-between gap-3 hover:text-[var(--hc-accent)] cursor-pointer"
              >
                <div>
                  <div className="text-[14px] font-semibold">+ New card with AI</div>
                  <div className="text-[12px] text-[var(--hc-text-secondary)]">
                    Start fresh from a blank slate with any historical topic
                  </div>
                </div>
                <span className="text-[var(--hc-text-secondary)]">→</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  markFirstInteraction("adjust");
                  markExploreCombo();
                  trackEvent("adjust_opened", { storyId: currentStory.id });
                  setAdjustOpen(true);
                }}
                className="w-full text-left py-3 flex items-center justify-between gap-3 hover:text-[var(--hc-accent)] cursor-pointer"
              >
                <div>
                  <div className="text-[14px] font-semibold">Adjust</div>
                  <div className="text-[12px] text-[var(--hc-text-secondary)]">
                    Time window, scale mode, and axis proportions
                  </div>
                </div>
                <span className="text-[var(--hc-text-secondary)]">→</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  markFirstInteraction("suggest_improvement");
                  setShareTargetTake(null);
                  setTakeModalMode("improve");
                  setTakeModalOpen(true);
                }}
                className="w-full text-left py-3 flex items-center justify-between gap-3 hover:text-[var(--hc-accent)] cursor-pointer"
              >
                <div>
                  <div className="text-[14px] font-semibold">Suggest an improvement</div>
                  <div className="text-[12px] text-[var(--hc-text-secondary)]">
                    Propose a better hook, pairing, or sourced data correction
                  </div>
                </div>
                <span className="text-[var(--hc-text-secondary)]">→</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Calm Play Menu Sheet (Why log?, Your lifetime, Guess the curve, Scroll, Surprise me) */}
      {playMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end md:items-center md:justify-center md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Play with this curve"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPlayMenuOpen(false);
          }}
        >
          <div className="w-full md:max-w-sm bg-[var(--hc-surface)] rounded-t-3xl md:rounded-2xl border border-[var(--hc-rule)] shadow-xl p-4 pb-6 space-y-1">
            <div className="flex items-center justify-between px-2 pb-2 border-b border-[var(--hc-rule)]">
              <h3 className="text-base font-semibold text-[var(--hc-text)]">Play</h3>
              <button
                type="button"
                onClick={() => setPlayMenuOpen(false)}
                className="w-9 h-9 rounded-lg text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] flex items-center justify-center cursor-pointer"
                aria-label="Close play menu"
              >
                ×
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setPlayMenuOpen(false);
                handleReplayWhyLog();
              }}
              className="w-full text-left px-3 py-3 rounded-xl hover:bg-[var(--hc-subtle)] cursor-pointer"
            >
              <div className="text-sm font-medium text-[var(--hc-text)]">Why log?</div>
              <div className="text-xs text-[var(--hc-text-secondary)]">
                Watch a normal chart unfold into a fair log scale
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setPlayMenuOpen(false);
                setLifetimeOpen(true);
              }}
              className="w-full text-left px-3 py-3 rounded-xl hover:bg-[var(--hc-subtle)] cursor-pointer"
            >
              <div className="text-sm font-medium text-[var(--hc-text)]">
                {lifetimeBirthYear ? `Your lifetime (${lifetimeBirthYear})` : "Your lifetime"}
              </div>
              <div className="text-xs text-[var(--hc-text-secondary)]">
                See how much changed since the year you were born
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setPlayMenuOpen(false);
                setGuessOpen(true);
              }}
              className="w-full text-left px-3 py-3 rounded-xl hover:bg-[var(--hc-subtle)] cursor-pointer"
            >
              <div className="text-sm font-medium text-[var(--hc-text)]">Guess the curve</div>
              <div className="text-xs text-[var(--hc-text-secondary)]">
                Draw your prediction for modern history
              </div>
            </button>
            {onOpenScrollHistory && (
              <button
                type="button"
                onClick={() => {
                  setPlayMenuOpen(false);
                  onOpenScrollHistory();
                }}
                className="w-full text-left px-3 py-3 rounded-xl hover:bg-[var(--hc-subtle)] cursor-pointer"
              >
                <div className="text-sm font-medium text-[var(--hc-text)]">Scroll through history</div>
                <div className="text-xs text-[var(--hc-text-secondary)]">
                  Walk 10,000 linear years to feel the flat line
                </div>
              </button>
            )}
            {onSurpriseMe && (
              <button
                type="button"
                onClick={() => {
                  setPlayMenuOpen(false);
                  skipIntro();
                  onSurpriseMe();
                }}
                className="w-full text-left px-3 py-3 rounded-xl hover:bg-[var(--hc-subtle)] cursor-pointer"
              >
                <div className="text-sm font-medium text-[var(--hc-text)]">Surprise me</div>
                <div className="text-xs text-[var(--hc-text-secondary)]">
                  Compare an unexpected pair of datasets
                </div>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Touch / Mobile Non-Blocking Milestone Bottom Sheet */}
      {useTouchSheet && hoveredPoint && tooltipStats && (
        <div
          className="fixed inset-x-0 bottom-0 z-40 p-2.5 sm:p-4 pointer-events-none"
          role="region"
          aria-label="Selected milestone details"
        >
          <div className="pointer-events-auto max-w-lg mx-auto bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-2xl border border-[var(--hc-rule)] shadow-xl p-3.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: hoveredPoint.trend.color }}
                  />
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--hc-text-secondary)] truncate">
                    {hoveredPoint.trend.name}
                  </span>
                  <span className="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded-full bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] shrink-0">
                    {hoveredPoint.pt.timeLabel}
                  </span>
                </div>
                <div className="text-sm font-semibold text-[var(--hc-text)] leading-snug mt-0.5">
                  {hoveredPoint.pt.milestone}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHover(null)}
                className="ui-btn p-1 rounded-lg text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer shrink-0"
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
              <div className="bg-[var(--hc-subtle)] rounded-xl p-2 border border-[var(--hc-rule)]">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--hc-text-secondary)]">
                  Exact Value
                </div>
                <div className="text-xs font-bold text-[var(--hc-text)] mt-0.5 font-mono-num">
                  {formatValueHuman(
                    hoveredPoint.pt.value,
                    hoveredPoint.trend.shortUnit
                  )}
                </div>
              </div>
              <div className="bg-[var(--hc-subtle)] rounded-xl p-2 border border-[var(--hc-rule)]">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-[var(--hc-text-secondary)]">
                  Log Scale
                </div>
                <div className="text-xs font-bold text-[var(--hc-accent)] mt-0.5 font-mono-num">
                  {tooltipStats.oomText}
                </div>
              </div>
            </div>

            {hoveredPoint.pt.note && (
              <p className="text-xs text-[var(--hc-text-secondary)] leading-relaxed">
                {hoveredPoint.pt.note}
              </p>
            )}

            <div className="flex items-center justify-between pt-1 border-t border-[var(--hc-rule)]">
              <button
                type="button"
                onClick={() => stepMilestone(-1)}
                className="ui-btn px-3 py-1 rounded-lg text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
              >
                ← Prev
              </button>
              <span className="text-[11px] text-[var(--hc-text-secondary)] font-mono-num">
                {hoveredPoint.pt.era}
              </span>
              <button
                type="button"
                onClick={() => stepMilestone(1)}
                className="ui-btn px-3 py-1 rounded-lg text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-text)] cursor-pointer"
              >
                Next →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Calm Adjust Modal / Sheet (Desktop + Mobile) */}
      {adjustOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end md:items-center md:justify-center md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Adjust chart settings"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAdjustOpen(false);
          }}
        >
          <div className="w-full md:max-w-md bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-t-3xl md:rounded-2xl shadow-xl border-t md:border border-[var(--hc-rule)] p-4 pb-6 md:p-5 space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex flex-col items-center gap-2">
              <span className="w-10 h-1 rounded-full bg-[var(--hc-rule)] md:hidden" aria-hidden="true" />
              <div className="w-full flex items-center justify-between">
                <h3 className="text-base font-semibold text-[var(--hc-text)]">Adjust</h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      trackEvent("auto_fit_clicked", { source: "adjust" });
                      onApplyAutoFit("workspace");
                      showToast("Auto-fitted chart layout");
                    }}
                    className="ui-btn px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[var(--hc-rule)] text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
                  >
                    {isAutoFit ? "Auto-fit" : "Re-fit"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustOpen(false)}
                    className="ui-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[var(--hc-accent)] cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>

            {/* Tip: Prefer conversational AI edits */}
            {onOpenExplorer && (
              <button
                type="button"
                onClick={() => {
                  setAdjustOpen(false);
                  onOpenExplorer("edit_card");
                }}
                className="w-full text-left px-3 py-2 rounded-xl bg-[var(--hc-accent)]/8 border border-[var(--hc-accent)]/30 text-xs text-[var(--hc-text)] flex items-center justify-between gap-2 hover:bg-[var(--hc-accent)]/12 cursor-pointer"
              >
                <span>
                  <strong className="text-[var(--hc-accent)]">✦ Edit with AI</strong> — remove or add curves, zoom, or rewrite in plain English
                </span>
                <span className="text-[var(--hc-accent)] font-semibold shrink-0">→</span>
              </button>
            )}

            {/* Appearance (Light default / Dark option) */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--hc-rule)] text-xs">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                Appearance
              </span>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[var(--hc-subtle)] border border-[var(--hc-rule)]">
                {(["light", "dark"] as const).map((th) => (
                  <button
                    key={th}
                    type="button"
                    onClick={() => onChangeTheme(th)}
                    className={
                      currentStory.theme === th
                        ? "px-2.5 py-1 rounded-md font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-2xs capitalize cursor-pointer"
                        : "px-2.5 py-1 rounded-md text-[var(--hc-text-secondary)] capitalize cursor-pointer"
                    }
                  >
                    {th}
                  </button>
                ))}
              </div>
            </div>

            {/* Time Window */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                Time Window
              </div>
              <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)]">
                {TIME_WINDOWS.map((win) => (
                  <button
                    key={win.id}
                    type="button"
                    onClick={() => onChangeTimeWindow(win.id)}
                    className={
                      timeWindow === win.id
                        ? "ui-btn py-1.5 rounded-lg text-xs font-semibold bg-[var(--hc-accent)] text-white cursor-pointer"
                        : "ui-btn py-1.5 rounded-lg text-xs font-medium text-[var(--hc-text-secondary)] cursor-pointer"
                    }
                  >
                    {win.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            {/* Y-Axis Mode */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                Y-Axis Mode
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--hc-subtle)] border border-[var(--hc-rule)]">
                {Y_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeYMode(m.id)}
                    className={
                      yMode === m.id
                        ? "ui-btn py-2 rounded-lg text-xs font-semibold bg-[var(--hc-surface)] text-[var(--hc-text)] shadow-2xs cursor-pointer"
                        : "ui-btn py-2 rounded-lg text-xs font-medium text-[var(--hc-text-secondary)] cursor-pointer"
                    }
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Collapsed Advanced Scale Controls (power-user sliders tucked away by default) */}
            <div className="pt-1 border-t border-[var(--hc-rule)]">
              <button
                type="button"
                onClick={() => setShowAdvancedScale((v) => !v)}
                className="w-full py-1.5 flex items-center justify-between text-xs font-semibold text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
              >
                <span>Advanced scale</span>
                <span>{showAdvancedScale ? "▴" : "▾"}</span>
              </button>

              {showAdvancedScale && (
                <div className="pt-2 space-y-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--hc-text-secondary)]">Era background bands</span>
                    <button
                      type="button"
                      onClick={() => setShowEraBands((b) => !b)}
                      className="px-2.5 py-1 rounded-lg border border-[var(--hc-rule)] text-[var(--hc-text)] hover:border-[var(--hc-accent)] cursor-pointer"
                    >
                      {showEraBands ? "On" : "Off"}
                    </button>
                  </div>

                  {yMode === "multi" && activeTrends.length >= 2 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                          Y-Axis Scale Lock
                        </span>
                        <span className="text-xs font-mono-num font-semibold text-[var(--hc-accent)]">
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
                                  ? "ui-btn py-1.5 px-2 rounded-xl text-[11px] font-semibold bg-[var(--hc-accent)] text-white cursor-pointer"
                                  : "ui-btn py-1.5 px-2 rounded-xl text-[11px] font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] cursor-pointer"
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
                        className="w-full h-1.5 bg-[var(--hc-rule)] rounded-lg cursor-pointer"
                        aria-label="Secondary Y-axis stretch ratio"
                      />
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]">
                        Timeline Compression
                      </span>
                      <span className="text-xs font-mono-num font-semibold text-[var(--hc-text)]">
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
                                ? "ui-btn py-1.5 rounded-xl text-xs font-mono-num font-semibold bg-[var(--hc-accent)] text-white cursor-pointer"
                                : "ui-btn py-1.5 rounded-xl text-xs font-mono-num font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] cursor-pointer"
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
                      className="w-full h-1.5 bg-[var(--hc-rule)] rounded-lg cursor-pointer"
                      aria-label="Timeline compression exponent"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Export Actions */}
            <div className="space-y-1.5 pt-2 border-t border-[var(--hc-rule)]">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--hc-text-secondary)]">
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
                  className="ui-btn py-2 px-3 rounded-xl text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] disabled:opacity-40 cursor-pointer"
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
                  className="ui-btn py-2 px-3 rounded-xl text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] disabled:opacity-40 cursor-pointer"
                >
                  SVG Vector
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustOpen(false);
                    handleExportCsv();
                  }}
                  className="ui-btn py-2 px-3 rounded-xl text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] cursor-pointer"
                >
                  CSV Data
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustOpen(false);
                    handleExportJson();
                  }}
                  className="ui-btn py-2 px-3 rounded-xl text-xs font-medium bg-[var(--hc-subtle)] border border-[var(--hc-rule)] text-[var(--hc-text)] cursor-pointer"
                >
                  JSON Data
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate fixed bottom Share bar removed — primary Share CTA sits directly below the legend matching v1-story.png */}

      <Suspense fallback={null}>
        {mobileShareOpen && (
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
        )}

        {lifetimeOpen && (
          <LifetimeModal
            open={lifetimeOpen}
            onClose={() => setLifetimeOpen(false)}
            story={currentStory}
            activeTrends={activeTrends}
            allTrends={allTrends}
            birthYear={lifetimeBirthYear}
            onApplyBirthYear={(yr) => setLifetimeBirthYear(yr)}
          />
        )}

        {guessOpen && (
          <GuessCurveGame
            open={guessOpen}
            onClose={() => setGuessOpen(false)}
            story={currentStory}
            primaryTrend={activeTrends[0] ?? null}
            allTrends={allTrends}
          />
        )}

        {shareOpen && (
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
        )}

        {takeModalOpen && (
          <TakeComposerModal
            open={takeModalOpen}
            initialMode={takeModalMode}
            initialStance={takeInitialStance}
            initialDraftText={takeDraftText}
            initialImprovementKind={impInitialKind}
            initialImprovementText={impInitialText}
            initialImprovementSource={impInitialSource}
            initialShareTake={shareTargetTake}
            initialSplitPair={splitTargetPair}
            onClose={() => {
              setTakeModalOpen(false);
              setShareTargetTake(null);
              setSplitTargetPair(null);
            }}
            story={currentStory}
            trends={allTrends}
            activeTrends={activeTrends}
            hasPendingDataset={hasPendingUnverified}
            onTakePublished={(take) =>
              setCardTakes((prev) => [take, ...prev])
            }
            onOpenTerms={() => onOpenTerms?.()}
          />
        )}
      </Suspense>
    </div>
  );
}
