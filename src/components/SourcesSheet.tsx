import type { Trend } from "../types/trend";
import { getTrendSources } from "../data/curatedSources";

interface SourcesSheetProps {
  open: boolean;
  onClose: () => void;
  activeTrends: Trend[];
  factLine?: string;
  improvedByNames?: string[];
  hasPendingDataset?: boolean;
}

/**
 * WP14.4 + Phase 17 Part B: One-tap Sources sheet opened from "✓ Data-checked · Sources".
 * Shows the factual summary line, method line, 2–3 clickable sources per curve, and any credits.
 */
export function SourcesSheet({
  open,
  onClose,
  activeTrends,
  factLine,
  improvedByNames = [],
  hasPendingDataset = false,
}: SourcesSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end md:items-center md:justify-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Data sources and method"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-[var(--hc-surface)] text-[var(--hc-text)] rounded-t-3xl md:rounded-2xl border border-[var(--hc-rule)] shadow-2xl px-5 pt-3 pb-6 space-y-4 max-h-[85vh] overflow-y-auto">
        <div className="flex flex-col items-center gap-2">
          <span className="w-10 h-1 rounded-full bg-[var(--hc-rule)] md:hidden" aria-hidden="true" />
          <div className="w-full flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h3 className="text-[16px] font-semibold text-[var(--hc-text)]">Sources</h3>
              {!hasPendingDataset ? (
                <span className="text-[11px] font-semibold text-[#1F7A4D]">✓ Data-checked</span>
              ) : (
                <span className="text-[11px] font-semibold text-amber-800">Unverified data</span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="ui-btn w-9 h-9 rounded-xl text-[var(--hc-text-secondary)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-subtle)] flex items-center justify-center cursor-pointer"
              aria-label="Close sources"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="text-xs text-[var(--hc-text-secondary)] leading-relaxed bg-[var(--hc-subtle)] border border-[var(--hc-rule)] rounded-xl p-3 space-y-1.5">
          {factLine && (
            <p className="text-[13px] font-medium text-[var(--hc-text)] leading-snug">
              {factLine}
            </p>
          )}
          <p>
            Values from the sources below, plotted on a fair 1:1 log scale; growth = latest ÷ earliest value.
          </p>
        </div>

        <div className="space-y-3">
          {activeTrends.map((trend) => {
            const sources = getTrendSources(trend).slice(0, 3);
            return (
              <div
                key={trend.id}
                className="p-3 rounded-xl border border-[var(--hc-rule)] bg-[var(--hc-surface)] space-y-1.5"
              >
                <div className="text-xs font-semibold text-[var(--hc-text)]">
                  {trend.name}{" "}
                  <span className="font-normal text-[var(--hc-text-secondary)]">
                    ({trend.unit})
                  </span>
                </div>
                {sources.length > 0 ? (
                  <ul className="space-y-1">
                    {sources.map((src, idx) => (
                      <li key={idx} className="text-xs leading-snug">
                        <a
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--hc-accent)] hover:underline break-words"
                        >
                          {src.title} ↗
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="text-xs text-[var(--hc-text-secondary)]">
                    Curated historical benchmark dataset.
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {improvedByNames.length > 0 && (
          <div className="pt-2 border-t border-[var(--hc-rule)] text-xs text-[var(--hc-text-secondary)]">
            Improved by{" "}
            <span className="font-semibold text-[var(--hc-text)]">
              {improvedByNames.join(", ")}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
