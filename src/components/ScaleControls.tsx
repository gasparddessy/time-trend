import { TIME_WINDOWS } from "../data/builtinTrends";
import type { AxisMode, TimeWindowId, Trend } from "../types/trend";

interface ScaleControlsProps {
  activeTrends: Trend[];
  yMode: AxisMode;
  onChangeYMode: (mode: AxisMode) => void;
  leftTrendId: string | null;
  rightTrendId: string | null;
  onSelectLeftAxis: (id: string) => void;
  onSelectRightAxis: (id: string) => void;
  yRatio: number;
  onChangeYRatio: (ratio: number) => void;
  p: number;
  onChangeP: (p: number) => void;
  timeWindow: TimeWindowId;
  onChangeTimeWindow: (win: TimeWindowId) => void;
}

const Y_MODES: ReadonlyArray<{ id: AxisMode; label: string }> = [
  { id: "dual", label: "Dual Axis (Absolute)" },
  { id: "relative", label: "Relative (+OoM)" },
  { id: "normalized", label: "Normalized (0–100%)" },
];

const RATIO_PRESETS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1.0, label: "1:1 Locked True OoM" },
  { value: 2.0, label: "2:1 Balanced" },
  { value: 3.2, label: "3.2:1 Fill Height" },
];

const X_PRESETS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1.0, label: "Standard Log (1.0)" },
  { value: 0.55, label: "Closer Ancient (0.55)" },
  { value: 0.35, label: "Compact Ancient (0.35)" },
];

export function ScaleControls({
  activeTrends,
  yMode,
  onChangeYMode,
  leftTrendId,
  rightTrendId,
  onSelectLeftAxis,
  onSelectRightAxis,
  yRatio,
  onChangeYRatio,
  p,
  onChangeP,
  timeWindow,
  onChangeTimeWindow,
}: ScaleControlsProps) {
  const ratioBadge =
    Math.abs(yRatio - 1.0) < 0.02
      ? "1:1 Locked (1.00×)"
      : `Right Stretched ${yRatio.toFixed(2)}×`;

  const compLabel =
    p >= 0.92
      ? "Standard Log"
      : p <= 0.42
        ? "Compact Ancient"
        : "Closer Ancient";

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Y-Axis Comparison Mode & Ratio Panel (7 cols) */}
      <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Y-Axis Comparison Mode
          </span>
          <div
            className="inline-flex p-0.5 rounded-xl bg-slate-100 border border-slate-200/80"
            role="tablist"
            aria-label="Y-Axis comparison mode"
          >
            {Y_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={yMode === m.id}
                onClick={() => onChangeYMode(m.id)}
                className={
                  yMode === m.id
                    ? "ui-btn px-2.5 py-1 rounded-lg text-xs font-medium bg-white text-slate-900 shadow-xs cursor-pointer"
                    : "ui-btn px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                }
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Dual-Axis Specific Controls */}
        {yMode === "dual" ? (
          <div className="flex flex-col gap-3 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-500">
                  Left Y-Axis Trend
                </span>
                <select
                  value={leftTrendId ?? ""}
                  disabled={activeTrends.length === 0}
                  onChange={(e) => onSelectLeftAxis(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white disabled:opacity-50"
                >
                  {activeTrends.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.shortUnit})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-slate-500">
                  Right Y-Axis Trend
                </span>
                <select
                  value={rightTrendId ?? ""}
                  disabled={activeTrends.length < 2}
                  onChange={(e) => onSelectRightAxis(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:bg-white disabled:opacity-50"
                >
                  {activeTrends.length < 2 ? (
                    <option value="">Activate a 2nd trend</option>
                  ) : (
                    activeTrends.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.shortUnit})
                      </option>
                    ))
                  )}
                </select>
              </label>
            </div>

            {/* Y-Axis Scale Ratio Subpanel */}
            <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600">
                  Right vs. Left Y-Axis Scale Ratio
                </span>
                <span className="text-[11px] font-mono-num font-medium px-2 py-0.5 rounded-full bg-emerald-100/80 text-emerald-800">
                  {ratioBadge}
                </span>
              </div>

              <div className="inline-flex flex-wrap p-0.5 rounded-lg bg-slate-200/70 self-start gap-0.5">
                {RATIO_PRESETS.map((preset) => {
                  const match = Math.abs(preset.value - yRatio) < 0.03;
                  return (
                    <button
                      key={preset.value}
                      type="button"
                      onClick={() => onChangeYRatio(preset.value)}
                      className={
                        match
                          ? "ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-slate-900 shadow-xs cursor-pointer"
                          : "ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      }
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2.5">
                <span className="text-[11px] text-slate-500 whitespace-nowrap">
                  Stretch Right Y:
                </span>
                <input
                  type="range"
                  min={1.0}
                  max={3.5}
                  step={0.05}
                  value={yRatio}
                  onChange={(e) => onChangeYRatio(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                  aria-label="Right Y-axis stretch ratio"
                />
                <span className="text-xs font-mono-num font-semibold text-slate-700 w-11 text-right">
                  {yRatio.toFixed(2)}×
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70 text-xs text-slate-600 leading-relaxed">
            {yMode === "relative" ? (
              <>
                <strong className="text-slate-800">
                  Relative Growth (+OoM):
                </strong>{" "}
                Every active trend is anchored at{" "}
                <span className="font-mono-num font-semibold text-slate-800">
                  0
                </span>{" "}
                at its earliest milestone on a single shared logarithmic Y-axis.
                This enables exact 1:1 visual comparison across unlimited trends
                with completely different units (Joules, People, FLOPS, km/h).
              </>
            ) : (
              <>
                <strong className="text-slate-800">
                  Normalized Shape (0–100%):
                </strong>{" "}
                Each active trend&apos;s logarithmic min-to-max span is mapped
                to{" "}
                <span className="font-mono-num font-semibold text-slate-800">
                  0% – 100%
                </span>{" "}
                vertical height so you can compare curve shapes and inflection
                timing side by side.
              </>
            )}
          </div>
        )}
      </div>

      {/* X-Axis Non-Linear Time & Zoom Window Panel (5 cols) */}
      <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-col justify-between gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            X-Axis Non-Linear Time
          </span>
          <span className="text-[11px] font-mono-num font-medium px-2 py-0.5 rounded-full bg-blue-100/80 text-blue-800">
            {compLabel} (p = {p.toFixed(2)})
          </span>
        </div>

        {/* Time Window Zoom Selector */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-slate-500">
            Time Window Zoom
          </span>
          <div
            className="inline-flex flex-wrap p-0.5 rounded-lg bg-slate-100 border border-slate-200/80 self-start gap-0.5"
            role="group"
            aria-label="X-Axis time window zoom"
          >
            {TIME_WINDOWS.map((win) => (
              <button
                key={win.id}
                type="button"
                aria-pressed={timeWindow === win.id}
                onClick={() => onChangeTimeWindow(win.id)}
                className={
                  timeWindow === win.id
                    ? "ui-btn px-2 py-1 rounded-md text-[11px] font-medium bg-white text-slate-900 shadow-xs cursor-pointer"
                    : "ui-btn px-2 py-1 rounded-md text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                }
              >
                {win.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70 flex flex-col gap-2.5">
          <div className="inline-flex flex-wrap p-0.5 rounded-lg bg-slate-200/70 self-start gap-0.5">
            {X_PRESETS.map((preset) => {
              const match = Math.abs(preset.value - p) < 0.015;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => onChangeP(preset.value)}
                  className={
                    match
                      ? "ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-slate-900 shadow-xs cursor-pointer"
                      : "ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  }
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5">
            <label
              htmlFor="compression-slider"
              className="text-[11px] text-slate-500 whitespace-nowrap"
            >
              Exponent p:
            </label>
            <input
              id="compression-slider"
              type="range"
              min={0.25}
              max={1.0}
              step={0.01}
              value={p}
              onChange={(e) => onChangeP(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-slate-200 rounded-lg cursor-pointer"
              aria-label="Timeline compression exponent"
            />
            <span className="text-xs font-mono-num font-semibold text-slate-700 w-11 text-right">
              p={p.toFixed(2)}
            </span>
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Formula:{" "}
            <span className="font-mono-num text-slate-600">
              t = (log₁₀(ybp) / log₁₀(maxYbp))ᵖ
            </span>
            . Zoom the window or lower <span className="font-mono-num">p</span>{" "}
            to inspect modern inflection points cleanly.
          </p>
        </div>
      </div>
    </div>
  );
}
