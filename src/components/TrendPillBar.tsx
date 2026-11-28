import type { AxisMode, Trend } from "../types/trend";
import { MAX_PINNED_RAILS } from "../utils/scales";
import { MarkerIcon } from "./MarkerIcon";

interface TrendPillBarProps {
  activeTrends: Trend[];
  totalCount: number;
  yMode: AxisMode;
  pinnedTrendIds: string[];
  dbSource: "loading" | "supabase" | "fallback";
  sidebarOpen: boolean;
  onHideFromChart: (id: string) => void;
  onTogglePinScale: (id: string) => void;
  onOpenExplorer: () => void;
}

export function TrendPillBar({
  activeTrends,
  totalCount,
  yMode,
  pinnedTrendIds,
  dbSource,
  sidebarOpen,
  onHideFromChart,
  onTogglePinScale,
  onOpenExplorer,
}: TrendPillBarProps) {
  return (
    <div className="bg-[#0F172A] rounded-2xl border border-slate-800/90 shadow-xs px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
        <div className="flex items-center gap-1.5 pr-1 shrink-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Plotted
          </span>
          <span className="text-[11px] font-mono-num text-slate-500">
            ({activeTrends.length})
          </span>
          {dbSource === "supabase" && (
            <span
              className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"
              title={`Synced with Supabase (${totalCount} datasets in library)`}
            />
          )}
        </div>

        {activeTrends.length === 0 ? (
          <button
            type="button"
            onClick={onOpenExplorer}
            className="text-xs text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
          >
            + Select a dataset or create one with AI →
          </button>
        ) : (
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Datasets currently plotted on chart"
          >
            {activeTrends.map((trend) => {
              const pinIdx = pinnedTrendIds.indexOf(trend.id);
              const isPinned = yMode === "multi" && pinIdx >= 0;

              return (
                <div
                  key={trend.id}
                  className="inline-flex items-center rounded-full border overflow-hidden"
                  style={{
                    borderColor: `${trend.color}70`,
                    backgroundColor: `${trend.color}18`,
                  }}
                >
                  <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 text-xs font-medium text-slate-100">
                    <MarkerIcon
                      shape={trend.marker}
                      color={trend.color}
                      size={10}
                    />
                    <span className="max-w-[170px] truncate">{trend.name}</span>
                    <span className="text-[10px] font-mono-num text-slate-400">
                      ({trend.shortUnit})
                    </span>
                  </span>

                  {yMode === "multi" && (
                    <button
                      type="button"
                      aria-pressed={isPinned}
                      aria-label={
                        isPinned
                          ? `Unpin ${trend.name} left Y-axis scale`
                          : `Pin ${trend.name} to left Y-axis scale`
                      }
                      title={
                        isPinned
                          ? `Left Y-Axis #${pinIdx + 1} (click to unpin)`
                          : `Click to pin left Y-axis (up to ${MAX_PINNED_RAILS})`
                      }
                      onClick={() => onTogglePinScale(trend.id)}
                      className={
                        isPinned
                          ? "ui-btn px-1.5 py-0.5 rounded-full text-[10px] font-mono-num font-bold text-slate-950 cursor-pointer"
                          : "ui-btn px-1.5 py-0.5 rounded-full text-[10px] font-mono-num font-semibold bg-slate-900/90 text-slate-400 border border-slate-700 hover:text-slate-100 hover:border-slate-500 cursor-pointer"
                      }
                      style={
                        isPinned ? { backgroundColor: trend.color } : undefined
                      }
                    >
                      {isPinned ? `Y${pinIdx + 1}` : "Y"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onHideFromChart(trend.id)}
                    title={`Hide ${trend.name} from chart`}
                    aria-label={`Hide ${trend.name} from chart`}
                    className="ui-btn pl-1 pr-2 py-1 text-slate-400 hover:text-slate-100 text-xs font-bold cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Compact right-side helper / open-explorer trigger */}
      <div className="flex items-center gap-2 shrink-0">
        {yMode === "multi" && activeTrends.length > 0 && (
          <span className="text-[11px] text-slate-500 hidden xl:inline">
            Click <span className="font-mono-num font-semibold text-slate-300">Y</span> to pin scale
          </span>
        )}
        {!sidebarOpen && (
          <button
            type="button"
            onClick={onOpenExplorer}
            className="ui-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-sky-500/15 text-sky-300 border border-sky-400/30 hover:bg-sky-500/25 cursor-pointer"
          >
            <span>+ Add ({totalCount})</span>
          </button>
        )}
      </div>
    </div>
  );
}
