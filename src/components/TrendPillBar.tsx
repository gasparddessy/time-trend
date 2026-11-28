import type { AxisMode, Trend } from "../types/trend";
import { MAX_PINNED_RAILS } from "../utils/scales";
import { MarkerIcon } from "./MarkerIcon";

interface TrendPillBarProps {
  trends: Trend[];
  activeCount: number;
  yMode: AxisMode;
  pinnedTrendIds: string[];
  dbSource: "loading" | "supabase" | "fallback";
  onToggleTrend: (id: string) => void;
  onTogglePinScale: (id: string) => void;
  onRemoveCustomTrend: (id: string) => void;
}

export function TrendPillBar({
  trends,
  activeCount,
  yMode,
  pinnedTrendIds,
  dbSource,
  onToggleTrend,
  onTogglePinScale,
  onRemoveCustomTrend,
}: TrendPillBarProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Datasets
          </span>
          {dbSource === "supabase" && (
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
              Supabase Synced
            </span>
          )}
          {yMode === "multi" && activeCount > 0 && (
            <span className="text-[11px] text-slate-400 hidden sm:inline">
              · Click <span className="font-mono-num font-semibold text-slate-600">Y</span> on an active pill to pin left axis (up to {MAX_PINNED_RAILS})
            </span>
          )}
        </div>
        <span className="text-[11px] font-mono-num text-slate-500">
          {activeCount} of {trends.length} active
        </span>
      </div>

      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Toggle datasets on chart"
      >
        {trends.map((trend) => {
          const pinIdx = pinnedTrendIds.indexOf(trend.id);
          const isPinned = yMode === "multi" && trend.active && pinIdx >= 0;

          return (
            <div key={trend.id} className="inline-flex items-center">
              <div
                className={
                  trend.active
                    ? "inline-flex items-center rounded-full border shadow-xs overflow-hidden"
                    : "inline-flex items-center rounded-full border border-slate-200 bg-slate-50 overflow-hidden"
                }
                style={
                  trend.active
                    ? {
                        borderColor: trend.color,
                        backgroundColor: `${trend.color}12`,
                      }
                    : undefined
                }
              >
                <button
                  type="button"
                  aria-pressed={trend.active}
                  onClick={() => onToggleTrend(trend.id)}
                  className={
                    trend.active
                      ? "ui-btn inline-flex items-center gap-2 pl-3 pr-2 py-1.5 text-xs font-medium text-slate-900 cursor-pointer"
                      : "ui-btn inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
                  }
                >
                  <MarkerIcon
                    shape={trend.marker}
                    color={trend.active ? trend.color : "#94a3b8"}
                    size={11}
                  />
                  <span>{trend.name}</span>
                  <span className="text-[10px] font-mono-num opacity-65">
                    ({trend.shortUnit})
                  </span>
                </button>

                {trend.active && yMode === "multi" && (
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
                        ? `Pinned as Left Y-Axis #${pinIdx + 1} (click to unpin)`
                        : "Click to pin left Y-axis scale"
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePinScale(trend.id);
                    }}
                    className={
                      isPinned
                        ? "ui-btn mr-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-mono-num font-semibold text-white cursor-pointer"
                        : "ui-btn mr-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-mono-num font-semibold bg-white/80 text-slate-400 border border-slate-200 hover:text-slate-700 hover:border-slate-300 cursor-pointer"
                    }
                    style={
                      isPinned ? { backgroundColor: trend.color } : undefined
                    }
                  >
                    {isPinned ? `Y${pinIdx + 1}` : "Y"}
                  </button>
                )}
              </div>

              {trend.isCustom && (
                <button
                  type="button"
                  title={`Remove ${trend.name} from library`}
                  aria-label={`Remove ${trend.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveCustomTrend(trend.id);
                  }}
                  className="ui-btn -ml-1.5 w-5 h-5 rounded-full bg-white border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-300 flex items-center justify-center text-xs shadow-xs cursor-pointer z-10"
                >
                  ×
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
