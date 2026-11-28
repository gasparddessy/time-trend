import { useState } from "react";
import { AiSidebar } from "./components/AiSidebar";
import { LogChartSVG } from "./components/LogChartSVG";
import { ManualTrendModal } from "./components/ManualTrendModal";
import { ScaleControls } from "./components/ScaleControls";
import { TrendEditorDrawer } from "./components/TrendEditorDrawer";
import { TrendPillBar } from "./components/TrendPillBar";
import { useGeminiResearcher } from "./hooks/useGeminiResearcher";
import { useTrendsStore } from "./hooks/useTrendsStore";

export default function App() {
  const store = useTrendsStore();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [editingTrendId, setEditingTrendId] = useState<string | null>(null);

  const editingTrend =
    editingTrendId !== null
      ? store.trends.find((t) => t.id === editingTrendId) ?? null
      : null;

  const ai = useGeminiResearcher({
    activeTrends: store.activeTrends,
    yMode: store.yMode,
    p: store.p,
    windowLabel: store.timeWindowOption.label,
    onAddTrend: store.addTrend,
  });

  return (
    <div className="max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-4 sm:py-5">
      {/* Global App Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 mb-4">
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
              Compare multi-order-of-magnitude curves across 2 million years of
              non-linear time
            </p>
          </div>
        </div>

        {/* Right Header Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setManualModalOpen(true)}
            className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 shadow-xs cursor-pointer"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            <span>Manual Trend</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingTrendId(null);
              store.resetDefaults();
            }}
            className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
            title="Reset trends and scale controls to default"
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
            <span className="hidden sm:inline">Reset Defaults</span>
          </button>

          <button
            type="button"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen((open) => !open)}
            className="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 shadow-xs cursor-pointer"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3l1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3z" />
            </svg>
            <span>{sidebarOpen ? "Hide AI Panel" : "AI Researcher"}</span>
          </button>
        </div>
      </header>

      {/* Main 2-Column Workspace */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        {/* LEFT COLUMN: Main Chart & Controls Workspace */}
        <section className="w-full lg:flex-1 min-w-0 flex flex-col gap-4">
          <TrendPillBar
            trends={store.trends}
            activeCount={store.activeTrends.length}
            onToggleTrend={store.toggleTrend}
            onEditTrend={(trend) => setEditingTrendId(trend.id)}
            onRemoveCustomTrend={store.removeCustomTrend}
          />

          <LogChartSVG
            activeTrends={store.activeTrends}
            allTrends={store.trends}
            yMode={store.yMode}
            leftTrendId={store.leftTrendId}
            rightTrendId={store.rightTrendId}
            yRatio={store.yRatio}
            p={store.p}
            maxYbp={store.timeWindowOption.maxYbp}
            windowLabel={store.timeWindowOption.label}
            onImportTrends={store.importTrends}
          />

          <ScaleControls
            activeTrends={store.activeTrends}
            yMode={store.yMode}
            onChangeYMode={store.setYMode}
            leftTrendId={store.leftTrendId}
            rightTrendId={store.rightTrendId}
            onSelectLeftAxis={store.selectLeftAxis}
            onSelectRightAxis={store.selectRightAxis}
            yRatio={store.yRatio}
            onChangeYRatio={store.setYRatio}
            p={store.p}
            onChangeP={store.setP}
            timeWindow={store.timeWindow}
            onChangeTimeWindow={store.setTimeWindow}
          />
        </section>

        {/* RIGHT COLUMN: Collapsible Gemini AI Trend Researcher Sidebar */}
        {sidebarOpen && (
          <AiSidebar
            messages={ai.messages}
            isLoading={ai.isLoading}
            geminiConfigured={ai.geminiConfigured}
            modelName={ai.modelName}
            activeCount={store.activeTrends.length}
            yMode={store.yMode}
            onSendMessage={ai.sendMessage}
            onClearChat={ai.clearChat}
            onSwitchToRelative={() => store.setYMode("relative")}
          />
        )}
      </div>

      {/* Manual Trend Creation Modal */}
      <ManualTrendModal
        open={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        onSubmitTrend={store.addTrend}
      />

      {/* Inline Milestone Editor Drawer */}
      <TrendEditorDrawer
        trend={editingTrend}
        onClose={() => setEditingTrendId(null)}
        onSaveTrend={store.updateTrend}
      />
    </div>
  );
}
