import { useEffect, useState } from "react";
import { AdminStoriesModal } from "./components/AdminStoriesModal";
import { AiSidebar } from "./components/AiSidebar";
import { HelpModal } from "./components/HelpModal";
import { LogChartSVG } from "./components/LogChartSVG";
import { ScrollHistoryPage } from "./components/ScrollHistoryPage";
import { StoryGallery } from "./components/StoryGallery";
import { TrendingShelf } from "./components/TrendingShelf";
import { TrendPillBar } from "./components/TrendPillBar";
import type { StoryPreset } from "./data/stories";
import { useGeminiResearcher } from "./hooks/useGeminiResearcher";
import { useTrendsStore } from "./hooks/useTrendsStore";
import type { SavedCard, Story } from "./types/trend";
import { trackEvent } from "./utils/analytics";
import {
  deleteSavedCard,
  loadSavedCards,
  saveCardDraft,
} from "./utils/savedCards";
import { APP_PUBLIC_URL, encodeStoryQuery } from "./utils/urlState";

function checkIsStoriesRoute(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.startsWith("/stories");
}

function checkIsScrollRoute(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.startsWith("/scroll");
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
  const [isEmbed] = useState<boolean>(checkIsEmbedMode);
  const [isClassroom, setIsClassroom] = useState<boolean>(checkIsClassroomMode);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [helpOpen, setHelpOpen] = useState(false);
  const [adminStoriesOpen, setAdminStoriesOpen] = useState(false);
  const [aiFocusTrigger, setAiFocusTrigger] = useState(0);
  const [shareTrigger, setShareTrigger] = useState(0);
  const [savedCards, setSavedCards] = useState<SavedCard[]>(() =>
    loadSavedCards()
  );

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
      setIsClassroom(checkIsClassroomMode());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (isClassroom) {
      trackEvent("classroom_mode_opened", { storyId: store.currentStory.id });
    }
  }, [isClassroom, store.currentStory.id]);

  const navigateToStories = () => {
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/stories")) {
      window.history.pushState(null, "", "/stories");
    }
    setIsScrollRoute(false);
    setIsStoriesRoute(true);
    trackEvent("stories_gallery_opened");
  };

  const navigateToScroll = (storySlug?: string) => {
    const slug = storySlug || store.currentStory.presetId || "weapons";
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", `/scroll?s=${encodeURIComponent(slug)}`);
    }
    setIsStoriesRoute(false);
    setIsScrollRoute(true);
  };

  const navigateToExplorer = () => {
    if (
      typeof window !== "undefined" &&
      (window.location.pathname.startsWith("/stories") ||
        window.location.pathname.startsWith("/scroll"))
    ) {
      const qs = encodeStoryQuery(store.currentStory);
      window.history.pushState(null, "", `/${qs}`);
    }
    setIsStoriesRoute(false);
    setIsScrollRoute(false);
  };

  const handleOpenGalleryStory = (story: StoryPreset | Story) => {
    store.applyStoryPreset(story);
    if (typeof window !== "undefined") {
      const qs = encodeStoryQuery(story);
      window.history.pushState(null, "", `/${qs}`);
    }
    setIsStoriesRoute(false);
    setIsScrollRoute(false);
    trackEvent("story_opened", { storyId: story.id, from: "gallery" });
  };

  const ai = useGeminiResearcher({
    activeTrends: store.activeTrends,
    yMode: store.yMode,
    p: store.p,
    windowLabel: store.timeWindowOption.label,
    onAddAiTrend: store.addAiTrend,
    onActivateExistingTrend: store.activateExistingTrend,
    onApplyAiCard: store.applyAiCard,
  });

  const handleOpenExplorer = () => {
    setSidebarOpen(true);
    setAiFocusTrigger((n) => n + 1);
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
    const fullLink = `${APP_PUBLIC_URL}/${encodeStoryQuery(store.currentStory)}`;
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
    <div className="max-w-[1600px] mx-auto px-2.5 sm:px-5 lg:px-6 py-2.5 sm:py-4">
      {/* Global App Header */}
      <header className="flex items-center justify-between gap-2 sm:gap-3 mb-2.5 sm:mb-3.5">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[#0F172A] border border-slate-700/80 text-white flex items-center justify-center shadow-sm shrink-0">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 20h18" stroke="#475569" />
              <path d="M3 20V4" stroke="#475569" />
              <path d="M5 17c5 0 9-1 11-4s3-7 4-9" stroke="#38BDF8" />
              <circle cx="19.5" cy="4.5" r="2.2" fill="#38BDF8" stroke="none" />
            </svg>
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold tracking-tight text-slate-50 leading-tight truncate">
              Humanity Curve
            </h1>
            <p className="hidden sm:flex items-center gap-1.5 text-xs sm:text-sm text-slate-400">
              <span>2 million years of human progress, on one log scale</span>
              <span className="text-slate-600">·</span>
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="text-slate-300 hover:text-sky-400 font-medium transition-colors cursor-pointer"
              >
                by Gaspard Dessy
              </button>
            </p>
          </div>
        </div>

        {/* Right Header Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={isStoriesRoute ? navigateToExplorer : navigateToStories}
            className={
              isStoriesRoute
                ? "ui-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold bg-sky-500/20 border border-sky-400/40 text-sky-300 cursor-pointer"
                : "ui-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-[#0F172A] border border-slate-800 text-slate-300 hover:bg-slate-800/80 hover:text-white cursor-pointer"
            }
          >
            <span>{isStoriesRoute ? "Explorer" : "Stories"}</span>
          </button>

          {store.isAdmin && (
            <button
              type="button"
              onClick={() => setAdminStoriesOpen(true)}
              className="ui-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-amber-500/15 border border-amber-400/35 text-amber-300 hover:bg-amber-500/25 cursor-pointer"
            >
              <span>Curate</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="ui-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-[#0F172A] border border-slate-800 text-slate-300 hover:bg-slate-800/80 hover:text-white cursor-pointer"
            title="Learn how Humanity Curve works"
            aria-label="How Humanity Curve works"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
              <path d="M12 17h.01" />
            </svg>
            <span className="hidden sm:inline">How it works</span>
          </button>

          <button
            type="button"
            onClick={store.resetView}
            className="hidden sm:inline-flex ui-btn items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-[#0F172A] border border-slate-800 text-slate-300 hover:bg-slate-800/80 hover:text-white cursor-pointer"
            title="Reset active view, zoom, and scale controls to default"
            aria-label="Reset view"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
            </svg>
            <span className="hidden sm:inline">Reset View</span>
          </button>

          {!isStoriesRoute && (
            <button
              type="button"
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((open) => !open)}
              className="ui-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 shadow-xs cursor-pointer"
            >
              <span className="lg:hidden">Data ({store.trends.length})</span>
              <span className="hidden lg:inline">
                {sidebarOpen ? "Hide Datasets" : "Datasets"}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Story Gallery (/stories), Scroll Through History (/scroll), OR Interactive Workspace (/) */}
      {isScrollRoute ? (
        <ScrollHistoryPage
          trends={store.trends}
          initialStorySlug={
            typeof window !== "undefined"
              ? new URLSearchParams(window.location.search).get("s")
              : null
          }
          onOpenFairLogScale={(preset) => handleOpenGalleryStory(preset)}
        />
      ) : isStoriesRoute ? (
        <StoryGallery
          trends={store.trends}
          onOpenStory={handleOpenGalleryStory}
          onBackToExplorer={navigateToExplorer}
          onSurpriseMe={() => {
            store.surpriseMe();
            navigateToExplorer();
          }}
        />
      ) : (
      <>
        {/* Desktop Trending Shelf (Phase 8) */}
        <TrendingShelf
          trends={store.trends}
          activeStoryId={store.currentStory.id}
          onSelectStory={(story) => {
            store.applyStoryPreset(story);
            trackEvent("story_opened", { storyId: story.id, from: "trending_shelf" });
          }}
          onSurpriseMe={store.surpriseMe}
          onOpenGallery={navigateToStories}
        />
      <div className="flex flex-col lg:flex-row gap-3 lg:gap-4 items-start">
        {/* LEFT COLUMN: Chart First on Mobile, Plotted Strip Above on Desktop */}
        <section className="w-full lg:flex-1 min-w-0 flex flex-col gap-2.5 lg:gap-3">
          <div className="order-2 lg:order-1">
            <TrendPillBar
              activeTrends={store.activeTrends}
              totalCount={store.trends.length}
              yMode={store.yMode}
              pinnedTrendIds={store.pinnedTrendIds}
              dbSource={store.dbSource}
              sidebarOpen={sidebarOpen}
              onHideFromChart={store.toggleTrend}
              onTogglePinScale={store.togglePinScale}
              onOpenExplorer={handleOpenExplorer}
            />
          </div>

          <div className="order-1 lg:order-2">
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
              onCompareWithTrend={store.compareWithTrend}
              onOpenExplorer={handleOpenExplorer}
              onStartRemix={store.startRemix}
              onSurpriseMe={store.surpriseMe}
              onOpenScrollHistory={() => navigateToScroll()}
            />
          </div>
        </section>

        {/* RIGHT COLUMN on Desktop / BOTTOM SHEET on Mobile & Tablet (<1024px) */}
        {sidebarOpen && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[3px] flex items-end lg:static lg:inset-auto lg:z-auto lg:bg-transparent lg:backdrop-blur-none lg:block lg:w-[34%] xl:w-[32%] lg:shrink-0"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSidebarOpen(false);
            }}
          >
            <AiSidebar
              trends={store.trends}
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
              onClose={() => setSidebarOpen(false)}
              onToggleTrend={store.toggleTrend}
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
          </div>
        )}
      </div>
      </>
      )}

      {/* Author & Brand Footer (with bottom padding on mobile so sticky Share bar never overlaps) */}
      <footer className="mt-5 pb-16 md:pb-2 pt-3 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
          <span>
            A personal project by{" "}
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="text-slate-300 hover:text-sky-400 font-medium cursor-pointer"
            >
              Gaspard Dessy
            </button>
            , CEO of{" "}
            <a
              href="https://portcities.net/?utm_source=hucurve"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-300 hover:text-sky-400 font-medium"
            >
              Portcities
            </a>
          </span>
        </div>

        <div className="flex items-center gap-3">
          <a
            href="https://x.com/GaspardBelgium?utm_source=hucurve"
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-400 hover:text-sky-400 inline-flex items-center gap-1 font-medium"
            aria-label="Follow Gaspard Dessy on X"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
            </svg>
            <span>@GaspardBelgium</span>
          </a>
          <a
            href="https://www.linkedin.com/in/gasparddessy/?utm_source=hucurve"
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-400 hover:text-sky-400 inline-flex items-center gap-1 font-medium"
            aria-label="Connect with Gaspard Dessy on LinkedIn"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
            </svg>
            <span>LinkedIn</span>
          </a>
        </div>
      </footer>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
      {store.isAdmin && (
        <AdminStoriesModal
          open={adminStoriesOpen}
          onClose={() => setAdminStoriesOpen(false)}
          adminToken={store.adminToken}
        />
      )}
    </div>
  );
}
