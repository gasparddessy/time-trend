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

  const handleOpenAddDataset = () => {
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
          {!sidebarOpen && (
            <button
              type="button"
              onClick={handleOpenAddDataset}
              className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs cursor-pointer"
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
              >
                <path d="M12 3l1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3z" />
              </svg>
              <span>Add Dataset</span>
            </button>
          )}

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
            <span>{sidebarOpen ? "Hide AI Panel" : "AI Researcher"}</span>
          </button>
        </div>
      </header>

      {/* Main 2-Column Workspace */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        {/* LEFT COLUMN: Datasets Bar + All-in-One Interactive Chart Card */}
        <section className="w-full lg:flex-1 min-w-0 flex flex-col gap-3.5">
          <TrendPillBar
            trends={store.trends}
            activeCount={store.activeTrends.length}
            yMode={store.yMode}
            pinnedTrendIds={store.pinnedTrendIds}
            dbSource={store.dbSource}
            onToggleTrend={store.toggleTrend}
            onTogglePinScale={store.togglePinScale}
            onRemoveCustomTrend={store.removeCustomTrend}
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

        {/* RIGHT COLUMN: Collapsible Gemini AI Dataset Researcher Sidebar */}
        {sidebarOpen && (
          <AiSidebar
            messages={ai.messages}
            isLoading={ai.isLoading}
            geminiConfigured={ai.geminiConfigured}
            dbSource={store.dbSource}
            dbWarning={store.dbWarning}
            modelName={ai.modelName}
            activeCount={store.activeTrends.length}
            yMode={store.yMode}
            focusTrigger={aiFocusTrigger}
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
