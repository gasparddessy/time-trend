import type { Trend } from "../types/trend";
import { MarkerIcon } from "./MarkerIcon";

interface TrendPillBarProps {
  trends: Trend[];
  activeCount: number;
  onToggleTrend: (id: string) => void;
  onEditTrend: (trend: Trend) => void;
  onRemoveCustomTrend: (id: string) => void;
}

export function TrendPillBar({
  trends,
  activeCount,
  onToggleTrend,
  onEditTrend,
  onRemoveCustomTrend,
}: TrendPillBarProps) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Active &amp; Available Trends
        </span>
        <span className="text-[11px] font-mono-num text-slate-500">
          {activeCount} of {trends.length} active
        </span>
      </div>

      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Toggle trends on chart"
      >
        {trends.map((trend) => (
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
                    : "ui-btn inline-flex items-center gap-2 pl-3 pr-2 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 cursor-pointer"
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

              <button
                type="button"
                title={`Inspect & edit ${trend.name} milestones`}
                aria-label={`Edit ${trend.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onEditTrend(trend);
                }}
                className="ui-btn pr-2.5 pl-1 py-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
              </button>
            </div>

            {trend.isCustom && (
              <button
                type="button"
                title={`Remove ${trend.name}`}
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
        ))}
      </div>
    </div>
  );
}
