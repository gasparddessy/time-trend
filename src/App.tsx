import { useState } from "react";
import { AiSidebar } from "./components/AiSidebar";
import { HelpModal } from "./components/HelpModal";
import { LogChartSVG } from "./components/LogChartSVG";
import { TrendPillBar } from "./components/TrendPillBar";
import { useGeminiResearcher } from "./hooks/useGeminiResearcher";
import { useTrendsStore } from "./hooks/useTrendsStore";

export default function App() {
  const store = useTrendsStore();
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [helpOpen, setHelpOpen] = useState(false);
  const [aiFocusTrigger, setAiFocusTrigger] = useState(0);

  const ai = useGeminiResearcher({
    activeTrends: store.activeTrends,
    yMode: store.yMode,
    p: store.p,
    windowLabel: store.timeWindowOption.label,
    onAddAiTrend: store.addAiTrend,
    onActivateExistingTrend: store.activateExistingTrend,
  });

  const handleOpenExplorer = () => {
    setSidebarOpen(true);
    setAiFocusTrigger((n) => n + 1);
  };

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
            <p className="hidden sm:block text-xs sm:text-sm text-slate-400">
              2 million years of human progress, on one log scale
            </p>
          </div>
        </div>

        {/* Right Header Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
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
            className="ui-btn inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-[#0F172A] border border-slate-800 text-slate-300 hover:bg-slate-800/80 hover:text-white cursor-pointer"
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

          <button
            type="button"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen((open) => !open)}
            className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold bg-sky-400 text-slate-950 hover:bg-sky-300 shadow-xs cursor-pointer"
          >
            <span className="lg:hidden">Datasets ({store.trends.length})</span>
            <span className="hidden lg:inline">
              {sidebarOpen ? "Hide Datasets" : "Datasets"}
            </span>
          </button>
        </div>
      </header>

      {/* Main Workspace: Chart-first on phones (<1024px), 2-Column on Desktop */}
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
              onSelectStory={store.applyStoryPreset}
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
            />
          </div>
        )}
      </div>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
