import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { FEATURES } from "./config/features";
import { LogChartSVG } from "./components/LogChartSVG";
import { STORY_PRESETS, type StoryPreset } from "./data/stories";
import { resolveFeaturedStory } from "./utils/storySelection";
import { useGeminiResearcher } from "./hooks/useGeminiResearcher";
import { useTrendsStore } from "./hooks/useTrendsStore";

const AdminStoriesModal = lazy(() =>
  import("./components/AdminStoriesModal").then((m) => ({
    default: m.AdminStoriesModal,
  }))
);
const AiSidebar = lazy(() =>
  import("./components/AiSidebar").then((m) => ({ default: m.AiSidebar }))
);
const HelpModal = lazy(() =>
  import("./components/HelpModal").then((m) => ({ default: m.HelpModal }))
);
const ScrollHistoryPage = lazy(() =>
  import("./components/ScrollHistoryPage").then((m) => ({
    default: m.ScrollHistoryPage,
  }))
);
const StoryGallery = lazy(() =>
  import("./components/StoryGallery").then((m) => ({ default: m.StoryGallery }))
);
const StoryDeckPlayer = lazy(() =>
  import("./components/StoryDeckPlayer").then((m) => ({
    default: m.StoryDeckPlayer,
  }))
);
const WhyPage = lazy(() =>
  import("./components/StaticPages").then((m) => ({ default: m.WhyPage }))
);
const TermsPage = lazy(() =>
  import("./components/StaticPages").then((m) => ({ default: m.TermsPage }))
);
import type { RawTrendInput, SavedCard, Story, Trend } from "./types/trend";
import { trackEvent } from "./utils/analytics";
import {
  fetchEntityRankings,
  markSessionUserDataset,
  sendCardMetric,
  startCardViewTracker,
  type PublicRankedItem,
} from "./utils/cardMetrics";
import {
  deleteSavedCard,
  loadSavedCards,
  saveCardDraft,
} from "./utils/savedCards";
import {
  buildStoryDeckPath,
  CURATED_STORY_DECKS,
  decodeStoryDeckFromUrl,
} from "./data/storyDecks";
import type { StoryDeck } from "./types/storyDeck";
import { APP_PUBLIC_URL, encodeStoryPath } from "./utils/urlState";

function resolveInitialStoryDeck(): StoryDeck | null {
  if (typeof window === "undefined") return null;
  if (!window.location.pathname.startsWith("/story")) return null;
  return (
    decodeStoryDeckFromUrl(window.location.pathname, window.location.search) ??
    CURATED_STORY_DECKS[0]
  );
}

function checkIsStoriesRoute(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.startsWith("/stories");
}

function checkIsScrollRoute(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.startsWith("/scroll");
}

function checkIsWhyRoute(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.startsWith("/why");
}

function checkIsTermsRoute(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.startsWith("/terms");
}

function checkIsEmbedMode(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return params.get("embed") === "1" || params.get("embed") === "true";
}

function checkIsClassroomMode(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return params.get("mode") === "classroom";
}

export default function App() {
  const store = useTrendsStore();
  const [isStoriesRoute, setIsStoriesRoute] = useState<boolean>(
    checkIsStoriesRoute
  );
  const [isScrollRoute, setIsScrollRoute] = useState<boolean>(
    checkIsScrollRoute
  );
  const [isWhyRoute, setIsWhyRoute] = useState<boolean>(checkIsWhyRoute);
  const [isTermsRoute, setIsTermsRoute] = useState<boolean>(checkIsTermsRoute);
  const [activeStoryDeck, setActiveStoryDeck] = useState<StoryDeck | null>(
    resolveInitialStoryDeck
  );
  const [deckEditorInitiallyOpen, setDeckEditorInitiallyOpen] =
    useState<boolean>(false);
  const [isEmbed] = useState<boolean>(checkIsEmbedMode);
  const [isClassroom, setIsClassroom] = useState<boolean>(checkIsClassroomMode);
  // Part D: Co-Editor drawer closed by default; opens in "new_card" or "edit_card" mode
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [sidebarInitialMode, setSidebarInitialMode] = useState<
    "edit_card" | "new_card"
  >("edit_card");
  const [menuOpen, setMenuOpen] = useState<boolean>(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [adminStoriesOpen, setAdminStoriesOpen] = useState(false);
  const [aiFocusTrigger, setAiFocusTrigger] = useState(0);
  const [shareTrigger, setShareTrigger] = useState(0);
  const [savedCards, setSavedCards] = useState<SavedCard[]>(() =>
    loadSavedCards()
  );
  const [datasetRankings, setDatasetRankings] = useState<PublicRankedItem[]>([]);
  const [cardRankings, setCardRankings] = useState<PublicRankedItem[]>([]);

  // Fetch cached 10-min popularity + editorial rankings & admin-approved community cards on mount
  // (Phase 17 Part G: applies strictly to subsequent batches, never mutates the currently shown card)
  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetchEntityRankings("dataset"),
      fetchEntityRankings("card"),
      fetch("/api/stories?sort=trending")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([dsRanks, cRanks, storiesResp]) => {
      if (cancelled) return;
      if (dsRanks.length > 0) setDatasetRankings(dsRanks);
      if (cRanks.length > 0) {
        setCardRankings(cRanks);
        store.applyRankingsToSession(cRanks);
      }
      if (storiesResp && Array.isArray(storiesResp.stories)) {
        store.loadApprovedCommunityIntoFeed(storiesResp.stories);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const datasetRankOrder = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of datasetRankings) map[r.id] = r.rank;
    return map;
  }, [datasetRankings]);

  const cardRankOrder = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of cardRankings) map[r.id] = r.rank;
    return map;
  }, [cardRankings]);

  const curveOfTheWeek = useMemo(
    () => resolveFeaturedStory(STORY_PRESETS, cardRankings),
    [cardRankings]
  );

  // Phase 10 Part A: visibility-aware impression, 5s view & capped dwell tracker
  const activeTrendIdsKey = store.currentStory.trendIds.join(",");
  useEffect(() => {
    if (isStoriesRoute || isScrollRoute) return;
    return startCardViewTracker({
      cardKey: store.currentStory.id,
      trendIds: store.currentStory.trendIds,
    });
  }, [store.currentStory.id, activeTrendIdsKey, isStoriesRoute, isScrollRoute]);

  const handleSaveCurrentCard = () => {
    setSavedCards((prev) => saveCardDraft(store.currentStory, prev));
  };

  const handleDeleteSavedCard = (id: string) => {
    setSavedCards((prev) => deleteSavedCard(id, prev));
  };

  useEffect(() => {
    const onPopState = () => {
      setIsStoriesRoute(checkIsStoriesRoute());
      setIsScrollRoute(checkIsScrollRoute());
      setIsWhyRoute(checkIsWhyRoute());
      setIsTermsRoute(checkIsTermsRoute());
      setIsClassroom(checkIsClassroomMode());
      setActiveStoryDeck(resolveInitialStoryDeck());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (isClassroom) {
      trackEvent("classroom_mode_opened", { storyId: store.currentStory.id });
    }
  }, [isClassroom, store.currentStory.id]);

  // Sync light/dark theme attribute on document root (Phase 17: pure light tokens when darkTheme flag is off)
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.setAttribute(
      "data-theme",
      FEATURES.darkTheme ? store.theme : "light"
    );
  }, [store.theme]);

  const navigateToStories = () => {
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/stories")) {
      window.history.pushState(null, "", "/stories");
    }
    setActiveStoryDeck(null);
    setIsScrollRoute(false);
    setIsWhyRoute(false);
    setIsTermsRoute(false);
    setIsStoriesRoute(true);
    trackEvent("stories_gallery_opened");
  };

  const navigateToScroll = (storySlug?: string) => {
    const slug = storySlug || store.currentStory.presetId || "weapons";
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", `/scroll?s=${encodeURIComponent(slug)}`);
    }
    setActiveStoryDeck(null);
    setIsStoriesRoute(false);
    setIsScrollRoute(true);
  };

  const navigateToWhy = () => {
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", "/why");
    }
    setActiveStoryDeck(null);
    setIsStoriesRoute(false);
    setIsScrollRoute(false);
    setIsTermsRoute(false);
    setIsWhyRoute(true);
  };

  const navigateToTerms = () => {
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", "/terms");
    }
    setActiveStoryDeck(null);
    setIsStoriesRoute(false);
    setIsScrollRoute(false);
    setIsWhyRoute(false);
    setIsTermsRoute(true);
  };

  const handleOpenStoryDeck = (deck: StoryDeck, openEditor = false) => {
    setActiveStoryDeck(deck);
    setDeckEditorInitiallyOpen(openEditor);
    setIsStoriesRoute(false);
    setIsScrollRoute(false);
    setIsWhyRoute(false);
    setIsTermsRoute(false);
    setSidebarOpen(false);
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", buildStoryDeckPath(deck));
    }
    trackEvent("story_opened", { storyId: deck.slug, from: "multi_slide_deck" });
  };

  const navigateToExplorer = () => {
    if (
      typeof window !== "undefined" &&
      (window.location.pathname.startsWith("/stories") ||
        window.location.pathname.startsWith("/story") ||
        window.location.pathname.startsWith("/scroll") ||
        window.location.pathname.startsWith("/why") ||
        window.location.pathname.startsWith("/terms"))
    ) {
      window.history.pushState(null, "", encodeStoryPath(store.currentStory));
    }
    setActiveStoryDeck(null);
    setDeckEditorInitiallyOpen(false);
    setIsStoriesRoute(false);
    setIsScrollRoute(false);
    setIsWhyRoute(false);
    setIsTermsRoute(false);
  };

  const handleOpenGalleryStory = (story: StoryPreset | Story) => {
    store.applyStoryPreset(story);
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", encodeStoryPath(story));
    }
    setIsStoriesRoute(false);
    setIsScrollRoute(false);
    trackEvent("story_opened", { storyId: story.id, from: "gallery" });
  };

  const handleAddAiTrendWithSession = (trend: Trend | RawTrendInput): Trend => {
    const added = store.addAiTrend(trend);
    markSessionUserDataset(added.id);
    return added;
  };

  const ai = useGeminiResearcher({
    activeTrends: store.activeTrends,
    heroTrendId: store.heroTrendId,
    currentHook: store.currentStory.hook,
    currentHeadline: store.currentStory.headline,
    personalHeadline: store.currentStory.personalHeadline,
    headlineAuthor: store.currentStory.headlineAuthor,
    timeWindow: store.timeWindow,
    theme: store.theme,
    yMode: store.yMode,
    p: store.p,
    windowLabel: store.timeWindowOption.label,
    onAddAiTrend: handleAddAiTrendWithSession,
    onActivateExistingTrend: store.activateExistingTrend,
    onApplyAiCard: (params) => {
      const applied = store.applyAiCard(params);
      for (const t of applied) {
        if (t.isCustom) markSessionUserDataset(t.id);
      }
      return applied;
    },
    onApplyCardPatch: (patch, summary) => {
      const applied = store.applyCardPatch(patch, summary);
      for (const t of applied) {
        if (t.isCustom) markSessionUserDataset(t.id);
      }
      return applied;
    },
  });

  const handleOpenExplorer = (mode?: "edit_card" | "new_card") => {
    const resolvedMode =
      mode ?? (store.currentStory.presetId ? "new_card" : "edit_card");
    setSidebarInitialMode(resolvedMode);
    setSidebarOpen(true);
    setAiFocusTrigger((n) => n + 1);
    sendCardMetric({
      cardKey: store.currentStory.id,
      trendIds: store.currentStory.trendIds,
      event: "explore",
    });
  };

  const handleQuickEditPrompt = (prompt: string) => {
    setSidebarInitialMode("edit_card");
    setSidebarOpen(true);
    setAiFocusTrigger((n) => n + 1);
    void ai.sendMessage(prompt, { mode: "edit_card" });
  };

  // Phase 9: Classroom Mode (?mode=classroom) — Full screen, large editorial type, no share UI, 1-page printable card
  if (isClassroom) {
    return (
      <div className="min-h-screen bg-[#070C18] text-slate-100 p-4 sm:p-6 max-w-[1440px] mx-auto flex flex-col justify-between gap-4">
        <div className="no-print flex items-center justify-between gap-3 pb-2 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 border border-emerald-400/35 text-emerald-300">
              Classroom Mode
            </span>
            <span className="text-xs text-slate-400 hidden sm:inline">
              Distraction-free projector &amp; printable 1-page handout
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                trackEvent("classroom_printed", { storyId: store.currentStory.id });
                window.print();
              }}
              className="ui-btn px-3.5 py-1.5 rounded-xl text-xs font-bold bg-sky-400 text-slate-950 hover:bg-sky-300 cursor-pointer"
            >
              Print 1-Page Card
            </button>
            <button
              type="button"
              onClick={() => {
                const params = new URLSearchParams(window.location.search);
                params.delete("mode");
                const qs = params.toString();
                window.history.replaceState(null, "", `/${qs ? `?${qs}` : ""}`);
                setIsClassroom(false);
              }}
              className="ui-btn px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer"
            >
              Exit Classroom
            </button>
          </div>
        </div>

        <LogChartSVG
          activeTrends={store.activeTrends}
          allTrends={store.trends}
          yMode={store.yMode}
          onChangeYMode={store.setYMode}
          pinnedTrendIds={store.pinnedTrendIds}
          yRatio={store.yRatio}
          onChangeYRatio={store.setYRatio}
          p={store.p}
          onChangeP={store.setP}
          timeWindow={store.timeWindow}
          onChangeTimeWindow={store.setTimeWindow}
          maxYbp={store.timeWindowOption.maxYbp}
          windowLabel={store.timeWindowOption.label}
          activeStory={store.activeStory}
          currentStory={store.currentStory}
          yOffsets={store.yOffsets}
          isAutoFit={store.isAutoFit}
          isClassroom
          onSelectStory={store.applyStoryPreset}
          onApplyAutoFit={store.applyAutoFit}
          onTogglePinScale={store.togglePinScale}
          onShiftTrendOffset={store.shiftTrendOffset}
          onChangeHook={store.setCustomHook}
          onChangeHeadline={store.setCustomHeadline}
          onChangeTheme={store.setTheme}
          onChangeShowCredit={store.setShowCredit}
          onCompareWithTrend={store.compareWithTrend}
        />

        <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-800/80">
          <span>Humanity Curve · Fair 1:1 logarithmic scale · hucurve.com</span>
          <span>A personal project by Gaspard Dessy, CEO of Portcities</span>
        </div>
      </div>
    );
  }

  // Compact Embed Shell (/?embed=1) for Substack, Notion, blogs & articles
  if (isEmbed) {
    const fullLink = `${APP_PUBLIC_URL}${encodeStoryPath(store.currentStory)}`;
    return (
      <div className="w-full min-h-screen bg-[#070C18] p-2 sm:p-3 flex flex-col gap-2">
        <LogChartSVG
          activeTrends={store.activeTrends}
          allTrends={store.trends}
          yMode={store.yMode}
          onChangeYMode={store.setYMode}
          pinnedTrendIds={store.pinnedTrendIds}
          yRatio={store.yRatio}
          onChangeYRatio={store.setYRatio}
          p={store.p}
          onChangeP={store.setP}
          timeWindow={store.timeWindow}
          onChangeTimeWindow={store.setTimeWindow}
          maxYbp={store.timeWindowOption.maxYbp}
          windowLabel={store.timeWindowOption.label}
          activeStory={store.activeStory}
          currentStory={store.currentStory}
          yOffsets={store.yOffsets}
          isAutoFit={store.isAutoFit}
          isEmbed
          onSelectStory={store.applyStoryPreset}
          onApplyAutoFit={store.applyAutoFit}
          onTogglePinScale={store.togglePinScale}
          onShiftTrendOffset={store.shiftTrendOffset}
          onChangeHook={store.setCustomHook}
          onChangeHeadline={store.setCustomHeadline}
          onChangeTheme={store.setTheme}
          onChangeShowCredit={store.setShowCredit}
          onCompareWithTrend={store.compareWithTrend}
          onOpenExplorer={handleOpenExplorer}
          onStartRemix={store.startRemix}
          onSurpriseMe={store.surpriseMe}
        />
        <div className="flex items-center justify-between px-1 text-[11px] text-slate-400">
          <span>Humanity Curve · Fair 1:1 log scale</span>
          <a
            href={fullLink}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-400 hover:underline font-semibold"
          >
            Explore interactively on hucurve.com ↗
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`mx-auto px-4 sm:px-6 lg:px-10 py-3 sm:py-5 min-h-screen flex flex-col justify-between transition-[max-width] duration-200 ${
        isWhyRoute || isTermsRoute
          ? "max-w-[720px]"
          : sidebarOpen && !isStoriesRoute && !isScrollRoute
            ? "max-w-[1360px]"
            : isStoriesRoute || isScrollRoute
              ? "max-w-[1080px]"
              : "max-w-[680px] lg:max-w-[1360px]"
      }`}
    >
      {/* Calm Editorial App Header (matching docs/design/v1-story.png) */}
      <header className="relative flex items-center justify-between gap-3 mb-2.5">
        <button
          type="button"
          onClick={navigateToExplorer}
          className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer text-left"
          aria-label="Humanity Curve home"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--hc-accent)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 19c4 0 7-1 8-7s3-7 8-7" />
          </svg>
          <span className="text-[16px] font-semibold tracking-tight text-[var(--hc-text)]">
            Humanity Curve
          </span>
        </button>

        {/* Quiet Top-Right Quick Share Icon + Minimal Hamburger Menu (44x44 touch targets) */}
        <div className="relative flex items-center gap-0.5">
          {!isStoriesRoute && !isScrollRoute && !isWhyRoute && !isTermsRoute && (
            <button
              type="button"
              onClick={() => setShareTrigger((n) => n + 1)}
              aria-label="Share this curve"
              title="Share this curve"
              className="ui-btn w-11 h-11 rounded-xl text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] flex items-center justify-center cursor-pointer"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
                <polyline points="16 6 12 2 8 6" />
                <line x1="12" y1="2" x2="12" y2="15" />
              </svg>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-label="Open navigation menu"
            className="ui-btn w-11 h-11 -mr-2 rounded-xl text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] flex items-center justify-center cursor-pointer"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              {menuOpen ? (
                <path d="M18 6L6 18M6 6l12 12" />
              ) : (
                <>
                  <line x1="4" y1="7" x2="20" y2="7" />
                  <line x1="4" y1="12" x2="20" y2="12" />
                  <line x1="4" y1="17" x2="20" y2="17" />
                </>
              )}
            </svg>
          </button>

          {menuOpen && (
            <nav
              aria-label="Main navigation"
              className="absolute right-0 top-12 z-40 w-56 rounded-2xl bg-[var(--hc-surface)] border border-[var(--hc-rule)] shadow-lg py-1.5 text-sm"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (isStoriesRoute) navigateToExplorer();
                  else navigateToStories();
                }}
                className="w-full text-left px-4 py-2.5 text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
              >
                {isStoriesRoute ? "Back to card" : "All cards"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  if (isStoriesRoute || isScrollRoute || isWhyRoute || isTermsRoute) {
                    navigateToExplorer();
                  }
                  handleOpenExplorer("new_card");
                }}
                className="w-full text-left px-4 py-2.5 text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
              >
                New card with AI
              </button>
              {FEATURES.extendedMenu && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    navigateToScroll();
                  }}
                  className="w-full text-left px-4 py-2.5 text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
                >
                  Scroll through history
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigateToWhy();
                }}
                className="w-full text-left px-4 py-2.5 text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
              >
                Why Humanity Curve
              </button>
              {FEATURES.extendedMenu && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setHelpOpen(true);
                  }}
                  className="w-full text-left px-4 py-2.5 text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer"
                >
                  How it works
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  navigateToTerms();
                }}
                className="w-full text-left px-4 py-2.5 text-[var(--hc-text-secondary)] hover:bg-[var(--hc-subtle)] cursor-pointer"
              >
                Terms &amp; Privacy
              </button>
              {FEATURES.darkTheme && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    store.setTheme(store.theme === "dark" ? "light" : "dark");
                  }}
                  className="w-full text-left px-4 py-2.5 text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] cursor-pointer flex items-center justify-between"
                >
                  <span>Appearance</span>
                  <span className="text-xs text-[var(--hc-text-secondary)] capitalize">
                    {store.theme}
                  </span>
                </button>
              )}
              {FEATURES.extendedMenu && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    store.resetView();
                  }}
                  className="w-full text-left px-4 py-2.5 text-[var(--hc-text-secondary)] hover:bg-[var(--hc-subtle)] cursor-pointer"
                >
                  Reset view
                </button>
              )}
              {store.isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setAdminStoriesOpen(true);
                  }}
                  className="w-full text-left px-4 py-2.5 text-[var(--hc-accent)] font-medium hover:bg-[var(--hc-subtle)] cursor-pointer border-t border-[var(--hc-rule)] mt-1 pt-2.5"
                >
                  Curate stories
                </button>
              )}
            </nav>
          )}
        </div>
      </header>

      {/* Story Gallery (/stories), Scroll (/scroll), /why, /terms, OR Interactive Workspace (/) */}
      {isWhyRoute ? (
        <Suspense fallback={null}>
          <WhyPage onBack={navigateToExplorer} />
        </Suspense>
      ) : isTermsRoute ? (
        <Suspense fallback={null}>
          <TermsPage onBack={navigateToExplorer} />
        </Suspense>
      ) : isScrollRoute ? (
        <Suspense fallback={<div className="py-12 text-center text-xs text-[var(--hc-text-secondary)]">Loading history scroll…</div>}>
          <ScrollHistoryPage
            trends={store.trends}
            initialStorySlug={
              typeof window !== "undefined"
                ? new URLSearchParams(window.location.search).get("s")
                : null
            }
            onOpenFairLogScale={(preset) => handleOpenGalleryStory(preset)}
          />
        </Suspense>
      ) : activeStoryDeck ? (
        <Suspense fallback={<div className="py-12 text-center text-xs text-[var(--hc-text-secondary)]">Loading story…</div>}>
          <StoryDeckPlayer
            initialDeck={activeStoryDeck}
            allTrends={store.trends}
            initialEditorOpen={deckEditorInitiallyOpen}
            onBackToFeed={navigateToStories}
            onOpenDeck={(nextDeck) => handleOpenStoryDeck(nextDeck, false)}
          />
        </Suspense>
      ) : isStoriesRoute ? (
        <Suspense fallback={<div className="py-12 text-center text-xs text-[var(--hc-text-secondary)]">Loading stories…</div>}>
          <StoryGallery
            trends={store.trends}
            cardRankOrder={cardRankOrder}
            curveOfTheWeekId={curveOfTheWeek.id}
            onOpenStory={handleOpenGalleryStory}
            onOpenStoryDeck={(deck, openEditor) =>
              handleOpenStoryDeck(deck, openEditor)
            }
            onBackToExplorer={navigateToExplorer}
            onSurpriseMe={() => {
              store.surpriseMe();
              navigateToExplorer();
            }}
          />
        </Suspense>
      ) : (
      <div className="flex-1 flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-6">
        {/* Main Calm Story Column */}
        <section className="w-full lg:flex-1 min-w-0 flex flex-col gap-3">
          <div>
            <LogChartSVG
              activeTrends={store.activeTrends}
              allTrends={store.trends}
              carouselPresets={store.carouselOrder}
              feedCurrentIndex={store.feedCurrentIndex}
              onAdvanceFeedIndex={store.advanceFeedIndex}
              curveOfTheWeek={curveOfTheWeek}
              continueStory={store.continueStory}
              onDismissContinue={store.dismissContinueStory}
              yMode={store.yMode}
              onChangeYMode={store.setYMode}
              pinnedTrendIds={store.pinnedTrendIds}
              yRatio={store.yRatio}
              onChangeYRatio={store.setYRatio}
              p={store.p}
              onChangeP={store.setP}
              timeWindow={store.timeWindow}
              onChangeTimeWindow={store.setTimeWindow}
              maxYbp={store.timeWindowOption.maxYbp}
              windowLabel={store.timeWindowOption.label}
              activeStory={store.activeStory}
              currentStory={store.currentStory}
              yOffsets={store.yOffsets}
              isAutoFit={store.isAutoFit}
              onSelectStory={store.applyStoryPreset}
              onApplyAutoFit={store.applyAutoFit}
              onTogglePinScale={store.togglePinScale}
              onShiftTrendOffset={store.shiftTrendOffset}
              onChangeHook={store.setCustomHook}
              onChangeHeadline={store.setCustomHeadline}
              onChangeTheme={store.setTheme}
              onChangeShowCredit={store.setShowCredit}
              onSaveCard={handleSaveCurrentCard}
              externalShareTrigger={shareTrigger}
              externalSheetOpen={sidebarOpen}
              onCompareWithTrend={store.compareWithTrend}
              onApplyCardPatch={store.applyCardPatch}
              onRemoveTrend={store.removeTrendFromCard}
              onPromoteHero={store.promoteHeroTrend}
              onUndo={store.undoLastChange}
              canUndo={store.canUndo}
              lastUndoLabel={store.lastUndoLabel}
              onOpenExplorer={handleOpenExplorer}
              onQuickEditPrompt={handleQuickEditPrompt}
              onStartRemix={(sourceId) => {
                sendCardMetric({
                  cardKey: store.currentStory.id,
                  trendIds: store.currentStory.trendIds,
                  event: "remix",
                });
                store.startRemix(sourceId);
              }}
              onSurpriseMe={store.surpriseMe}
              onOpenScrollHistory={() => navigateToScroll()}
              onOpenTerms={navigateToTerms}
            />
          </div>
        </section>

        {/* Live Split-Screen AI Editor on Desktop (no blur/backdrop!) / Unblurred Bottom Sheet on Mobile (<1024px) */}
        {sidebarOpen && (
          <div
            data-testid="ai-editor-container"
            className="fixed inset-0 z-50 bg-black/10 flex items-end lg:static lg:inset-auto lg:z-auto lg:bg-transparent lg:block lg:w-[420px] lg:shrink-0"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSidebarOpen(false);
            }}
          >
            <div className="w-full lg:w-full">
            <Suspense fallback={<div className="p-6 text-xs text-[var(--hc-text-secondary)]">Loading AI editor…</div>}>
              <AiSidebar
                trends={store.trends}
                activeTrends={store.activeTrends}
                heroTrendId={store.heroTrendId}
                initialMode={sidebarInitialMode}
                datasetRankOrder={datasetRankOrder}
                messages={ai.messages}
                isLoading={ai.isLoading}
                geminiConfigured={ai.geminiConfigured}
                dbSource={store.dbSource}
                dbWarning={store.dbWarning}
                modelName={ai.modelName}
                activeCount={store.activeTrends.length}
                yMode={store.yMode}
                focusTrigger={aiFocusTrigger}
                isAdmin={store.isAdmin}
                canUndo={store.canUndo}
                lastUndoLabel={store.lastUndoLabel}
                onUndo={store.undoLastChange}
                onClose={() => setSidebarOpen(false)}
                onToggleTrend={store.toggleTrend}
                onRemoveTrend={store.removeTrendFromCard}
                onPromoteHero={store.promoteHeroTrend}
                onRemoveCustomTrend={store.removeCustomTrend}
                onSendMessage={ai.sendMessage}
                onClearChat={ai.clearChat}
                onSwitchToRelative={() => store.setYMode("relative")}
                onOptimizeView={store.polishCurrentCard}
                onOpenShare={() => setShareTrigger((n) => n + 1)}
                savedCards={savedCards}
                onLoadSavedCard={store.applyStoryPreset}
                onDeleteSavedCard={handleDeleteSavedCard}
              />
            </Suspense>
            </div>
          </div>
        )}
      </div>
      )}

      {/* Calm Editorial Credit Line (matching docs/design/v1-story.png) */}
      <footer className="mt-4 pb-4 pt-3 text-center text-xs text-[var(--hc-text-secondary)]">
        A personal project by{" "}
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] cursor-pointer"
        >
          Gaspard Dessy
        </button>
        , CEO of{" "}
        <a
          href="https://portcities.net/?utm_source=hucurve"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2 text-[var(--hc-text)] hover:text-[var(--hc-accent)]"
        >
          Portcities
        </a>
      </footer>

      <Suspense fallback={null}>
        {helpOpen && <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />}
        {store.isAdmin && adminStoriesOpen && (
          <AdminStoriesModal
            open={adminStoriesOpen}
            onClose={() => setAdminStoriesOpen(false)}
            adminToken={store.adminToken}
          />
        )}
      </Suspense>
    </div>
  );
}
