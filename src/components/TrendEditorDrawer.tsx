import { useEffect, useState } from "react";
import type { RawTrendInput, Trend } from "../types/trend";
import { formatYbpFallback } from "../utils/formatters";
import { MarkerIcon } from "./MarkerIcon";

interface EditableRow {
  id: string;
  ybp: string;
  timeLabel: string;
  era: string;
  milestone: string;
  value: string;
  note: string;
}

interface TrendEditorDrawerProps {
  trend: Trend | null;
  onClose: () => void;
  onSaveTrend: (id: string, updates: RawTrendInput) => void;
}

export function TrendEditorDrawer({
  trend,
  onClose,
  onSaveTrend,
}: TrendEditorDrawerProps) {
  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [shortUnit, setShortUnit] = useState("");
  const [description, setDescription] = useState("");
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!trend) return;
    setName(trend.name);
    setUnit(trend.unit);
    setShortUnit(trend.shortUnit);
    setDescription(trend.description);
    setRows(
      trend.points.map((pt, idx) => ({
        id: `pt_${idx}_${pt.yearsBeforePresent}`,
        ybp: String(pt.yearsBeforePresent),
        timeLabel: pt.timeLabel,
        era: pt.era,
        milestone: pt.milestone,
        value: String(pt.value),
        note: pt.note,
      }))
    );
    setError(null);
  }, [trend]);

  useEffect(() => {
    if (!trend) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [trend, onClose]);

  if (!trend) return null;

  const updateRow = (
    id: string,
    field: keyof Omit<EditableRow, "id">,
    val: string
  ) => {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: val } : row))
    );
  };

  const addRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: `row_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        ybp: "100",
        timeLabel: "100 ya",
        era: "Modern Era",
        milestone: "",
        value: "",
        note: "",
      },
    ]);
  };

  const removeRow = (id: string) => {
    setRows((prev) => (prev.length > 2 ? prev.filter((r) => r.id !== id) : prev));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    const trimmedUnit = unit.trim();
    const trimmedShort = shortUnit.trim() || trimmedUnit;
    if (!trimmedName || !trimmedUnit) {
      setError("Trend Name and Unit are required.");
      return;
    }

    const pts = [];
    for (const r of rows) {
      const ybp = parseFloat(r.ybp);
      const val = parseFloat(r.value);
      if (Number.isFinite(ybp) && ybp >= 1 && Number.isFinite(val) && val > 0) {
        const lbl = r.timeLabel.trim() || formatYbpFallback(ybp);
        pts.push({
          yearsBeforePresent: ybp,
          timeLabel: lbl,
          era: r.era.trim() || lbl,
          milestone: r.milestone.trim() || "Milestone",
          value: val,
          note: r.note.trim(),
        });
      }
    }

    if (pts.length < 2) {
      setError(
        "At least 2 valid milestones with Years Ago ≥ 1 and Value > 0 are required."
      );
      return;
    }

    try {
      onSaveTrend(trend.id, {
        name: trimmedName,
        unit: trimmedUnit,
        shortUnit: trimmedShort,
        description: description.trim(),
        points: pts,
        sources: trend.sources,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save changes.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="editor-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden">
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <MarkerIcon shape={trend.marker} color={trend.color} size={14} />
            <div className="min-w-0">
              <h3
                id="editor-drawer-title"
                className="text-base font-semibold text-slate-900 truncate"
              >
                Inspect &amp; Edit: {trend.name}
              </h3>
              <p className="text-xs text-slate-500">
                {trend.isCustom ? "Custom / AI trend" : "Built-in dataset (edits persist locally; Reset Defaults restores original)"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ui-btn p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="Close editor drawer"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Drawer Form Body */}
        <form
          onSubmit={handleSave}
          className="flex-1 overflow-y-auto custom-scroll p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">
                Trend Name *
              </span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-700">Unit *</span>
              <input
                type="text"
                required
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium text-slate-700">
                Short Unit
              </span>
              <input
                type="text"
                value={shortUnit}
                onChange={(e) => setShortUnit(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs sm:text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-slate-700">
              Description
            </span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
            />
          </label>

          {/* Grounding Sources (if present) */}
          {trend.sources && trend.sources.length > 0 && (
            <div className="bg-blue-50/60 border border-blue-200/70 rounded-xl p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 mb-1.5">
                Grounded Web Sources
              </div>
              <div className="flex flex-wrap gap-1.5">
                {trend.sources.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-blue-200 text-[11px] font-medium text-blue-700 hover:bg-blue-50 hover:border-blue-300"
                  >
                    <span className="truncate max-w-[200px]">{src.title}</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Editable Milestone Table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700">
                Milestones ({rows.length} rows · auto-sorted oldest → newest on save)
              </span>
              <button
                type="button"
                onClick={addRow}
                className="ui-btn text-xs font-medium text-blue-600 hover:text-blue-700 px-2.5 py-1 rounded-lg hover:bg-blue-50 cursor-pointer"
              >
                + Add Milestone
              </button>
            </div>

            <div className="space-y-2.5">
              {rows.map((row, index) => (
                <div
                  key={row.id}
                  className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-3 space-y-2"
                >
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <label className="col-span-3 flex flex-col gap-0.5">
                      <span className="text-[10px] font-medium text-slate-500">
                        Years Ago
                      </span>
                      <input
                        type="number"
                        step="any"
                        min={1}
                        max={2000000}
                        value={row.ybp}
                        onChange={(e) => updateRow(row.id, "ybp", e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-mono-num focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </label>
                    <label className="col-span-2 flex flex-col gap-0.5">
                      <span className="text-[10px] font-medium text-slate-500">
                        Label
                      </span>
                      <input
                        type="text"
                        value={row.timeLabel}
                        onChange={(e) =>
                          updateRow(row.id, "timeLabel", e.target.value)
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </label>
                    <label className="col-span-3 flex flex-col gap-0.5">
                      <span className="text-[10px] font-medium text-slate-500">
                        Era
                      </span>
                      <input
                        type="text"
                        value={row.era}
                        onChange={(e) => updateRow(row.id, "era", e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </label>
                    <label className="col-span-3 flex flex-col gap-0.5">
                      <span className="text-[10px] font-medium text-slate-500">
                        Value (&gt;0)
                      </span>
                      <input
                        type="number"
                        step="any"
                        value={row.value}
                        onChange={(e) =>
                          updateRow(row.id, "value", e.target.value)
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-mono-num focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </label>
                    <div className="col-span-1 flex justify-end pt-3">
                      <button
                        type="button"
                        onClick={() => removeRow(row.id)}
                        disabled={rows.length <= 2}
                        className="text-slate-400 hover:text-rose-600 disabled:opacity-30 text-sm font-bold cursor-pointer px-1"
                        title={`Remove milestone #${index + 1}`}
                      >
                        ×
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={row.milestone}
                      onChange={(e) =>
                        updateRow(row.id, "milestone", e.target.value)
                      }
                      placeholder="Milestone title"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <input
                      type="text"
                      value={row.note}
                      onChange={(e) => updateRow(row.id, "note", e.target.value)}
                      placeholder="Context note (shown in tooltip)"
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {error && (
            <div className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {error}
            </div>
          )}

          {/* Sticky Footer Actions */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="ui-btn px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="ui-btn px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
