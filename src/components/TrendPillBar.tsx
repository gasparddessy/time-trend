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
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
        <div className="flex items-center gap-1.5 pr-1 shrink-0">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Plotted
          </span>
          <span className="text-[11px] font-mono-num text-slate-400">
            ({activeTrends.length})
          </span>
          {dbSource === "supabase" && (
            <span
              className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
              title={`Synced with Supabase (${totalCount} datasets in library)`}
            />
          )}
        </div>

        {activeTrends.length === 0 ? (
          <button
            type="button"
            onClick={onOpenExplorer}
            className="text-xs text-blue-600 hover:text-blue-700 font-medium cursor-pointer"
          >
            + Select a dataset or search with AI →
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
                  className="inline-flex items-center rounded-full border shadow-2xs overflow-hidden"
                  style={{
                    borderColor: trend.color,
                    backgroundColor: `${trend.color}12`,
                  }}
                >
                  <span className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 text-xs font-medium text-slate-900">
                    <MarkerIcon
                      shape={trend.marker}
                      color={trend.color}
                      size={10}
                    />
                    <span className="max-w-[170px] truncate">{trend.name}</span>
                    <span className="text-[10px] font-mono-num opacity-60">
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
                          ? "ui-btn px-1.5 py-0.5 rounded-full text-[10px] font-mono-num font-semibold text-white cursor-pointer"
                          : "ui-btn px-1.5 py-0.5 rounded-full text-[10px] font-mono-num font-semibold bg-white/85 text-slate-400 border border-slate-200 hover:text-slate-700 hover:border-slate-300 cursor-pointer"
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
                    className="ui-btn pl-1 pr-2 py-1 text-slate-400 hover:text-slate-700 text-xs font-bold cursor-pointer"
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
          <span className="text-[11px] text-slate-400 hidden xl:inline">
            Click <span className="font-mono-num font-semibold text-slate-600">Y</span> to pin scale
          </span>
        )}
        {!sidebarOpen && (
          <button
            type="button"
            onClick={onOpenExplorer}
            className="ui-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200/80 hover:bg-blue-100 cursor-pointer"
          >
            <span>+ Add ({totalCount})</span>
          </button>
        )}
      </div>
    </div>
  );
}
