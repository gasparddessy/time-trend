import { useState } from "react";
import { AiSidebar } from "./components/AiSidebar";
import { HelpModal } from "./components/HelpModal";
import { LogChartSVG } from "./components/LogChartSVG";
import { TrendPillBar } from "./components/TrendPillBar";
import { useGeminiResearcher } from "./hooks/useGeminiResearcher";
import { useTrendsStore } from "./hooks/useTrendsStore";

export default function App() {
  const store = useTrendsStore();
  const [sidebarOpen, setSidebarOpen] = useState(true);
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
    <div className="max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-4">
      {/* Global App Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-sm shrink-0">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 20h18" />
              <path d="M3 20V4" />
              <path d="M5 17c5 0 9-1 11-4s3-7 4-9" stroke="#60a5fa" />
              <circle cx="19.5" cy="4.5" r="2" fill="#60a5fa" stroke="none" />
            </svg>
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 leading-tight">
              LogScale <span className="font-normal text-slate-400 mx-1">—</span>{" "}
              <span className="font-semibold text-slate-700">
                Evolutionary &amp; Technological Trend Comparator
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Compare multi-order-of-magnitude datasets across 2 million years of
              non-linear time
            </p>
          </div>
        </div>

        {/* Right Header Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
            title="Learn how LogScale works"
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
            className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
            title="Reset active view, zoom, and scale controls to default"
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
            className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 shadow-xs cursor-pointer"
          >
            <span>{sidebarOpen ? "Hide Explorer" : "Explore & AI"}</span>
          </button>
        </div>
      </header>

      {/* Main 2-Column Workspace */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        {/* LEFT COLUMN: Slim Active-Only Strip + All-in-One Interactive Chart Card */}
        <section className="w-full lg:flex-1 min-w-0 flex flex-col gap-3">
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
          />
        </section>

        {/* RIGHT COLUMN: Unified Explore Library + Gemini AI Researcher Panel */}
        {sidebarOpen && (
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
            onToggleTrend={store.toggleTrend}
            onRemoveCustomTrend={store.removeCustomTrend}
            onSendMessage={ai.sendMessage}
            onClearChat={ai.clearChat}
            onSwitchToRelative={() => store.setYMode("relative")}
          />
        )}
      </div>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
