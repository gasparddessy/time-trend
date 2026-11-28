import type { AxisMode, Trend } from "../types/trend";
import { MarkerIcon } from "./MarkerIcon";

interface TrendPillBarProps {
  trends: Trend[];
  activeCount: number;
  yMode: AxisMode;
  pinnedTrendIds: string[];
  dbSource: "loading" | "supabase" | "fallback";
  onToggleTrend: (id: string) => void;
  onRemoveCustomTrend: (id: string) => void;
}

export function TrendPillBar({
  trends,
  activeCount,
  yMode,
  pinnedTrendIds,
  dbSource,
  onToggleTrend,
  onRemoveCustomTrend,
}: TrendPillBarProps) {
  const pinnedSet = new Set(pinnedTrendIds);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Active &amp; Available Concepts
          </span>
          {dbSource === "supabase" && (
            <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
              Supabase Synced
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
        aria-label="Toggle trends on chart"
      >
        {trends.map((trend) => {
          const isPinned = yMode === "multi" && trend.active && pinnedSet.has(trend.id);

          return (
            <div key={trend.id} className="inline-flex items-center">
              <button
                type="button"
                aria-pressed={trend.active}
                onClick={() => onToggleTrend(trend.id)}
                className={
                  trend.active
                    ? "ui-btn inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border shadow-xs cursor-pointer"
                    : "ui-btn inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                }
                style={
                  trend.active
                    ? {
                        borderColor: trend.color,
                        backgroundColor: `${trend.color}12`,
                        color: "#0f172a",
                      }
                    : undefined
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
                {isPinned && (
                  <span
                    className="text-[9px] uppercase tracking-wider font-semibold px-1.5 py-0.2 rounded-full bg-white/85 border border-slate-200/80 text-slate-600"
                    title="Scale pinned on left Y-axis"
                  >
                    Y
                  </span>
                )}
              </button>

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
